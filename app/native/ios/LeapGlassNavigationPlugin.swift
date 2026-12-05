import Capacitor
import UIKit
import WebKit

@available(iOS 26.0, *)
@objc(LeapGlassNavigationPlugin)
final class LeapGlassNavigationPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "LeapGlassNavigationPlugin"
    let jsName = "LeapGlassNavigation"
    let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "update", returnType: CAPPluginReturnPromise)]
    private var navigation: GlassNavigationView?

    @objc func update(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard call.getBool("visible") == true else {
                self.navigation?.isHidden = true
                call.resolve()
                return
            }
            guard let webView = self.bridge?.webView, webView.bounds.width > 0,
                  let x = call.getDouble("x"), let y = call.getDouble("y"),
                  let width = call.getDouble("width"), let height = call.getDouble("height"),
                  let viewportWidth = call.getDouble("viewportWidth"),
                  let lens = call.getArray("lensFrame", Double.self), lens.count == 4,
                  let iconFrames = call.getArray("iconFrames", Double.self), iconFrames.count == 16,
                  let highlighted = call.getInt("highlighted"), (0..<4).contains(highlighted),
                  let selected = call.getInt("selected"), (0..<4).contains(selected),
                  ([x, y, width, height, viewportWidth] + lens + iconFrames).allSatisfy({ $0.isFinite }),
                  width > 0, height > 0, viewportWidth > 0 else {
                self.navigation?.isHidden = true
                call.reject("无法同步 iOS 原生导航栏")
                return
            }
            let navigation = self.navigation ?? GlassNavigationView(glassEffect: UIGlassEffect(style: .regular))
            if let masks = call.getArray("iconMasks", String.self) {
                let images = masks.compactMap { mask in Data(base64Encoded: mask).flatMap { UIImage(data: $0) } }
                guard masks.count == 4, images.count == 4 else {
                    self.navigation?.isHidden = true
                    call.reject("无法读取导航图标")
                    return
                }
                navigation.setIcons(images)
            }
            guard navigation.hasIcons else {
                call.reject("导航图标尚未加载")
                return
            }
            let scale = webView.bounds.width / CGFloat(viewportWidth)
            func frame(_ values: [Double], at offset: Int = 0) -> CGRect {
                CGRect(x: CGFloat(values[offset]) * scale, y: CGFloat(values[offset + 1]) * scale,
                       width: CGFloat(values[offset + 2]) * scale, height: CGFloat(values[offset + 3]) * scale)
            }
            let focus = call.getArray("focusFrame", Double.self)
            let dark = call.getBool("dark") == true
            navigation.frame = CGRect(x: CGFloat(x) * scale, y: CGFloat(y) * scale,
                                      width: CGFloat(width) * scale, height: CGFloat(height) * scale)
            navigation.overrideUserInterfaceStyle = dark ? .dark : .light
            navigation.update(lens: frame(lens), iconFrames: (0..<4).map { frame(iconFrames, at: $0 * 4) },
                              highlighted: highlighted, selected: selected, dark: dark,
                              moving: call.getBool("moving") == true,
                              reduceMotion: call.getBool("reduceMotion") == true,
                              focused: focus.flatMap { $0.count == 4 && $0.allSatisfy { $0.isFinite } ? frame($0) : nil })
            if navigation.superview !== webView { webView.addSubview(navigation) }
            navigation.isHidden = false
            self.navigation = navigation
            call.resolve()
        }
    }
}

@available(iOS 26.0, *)
private final class GlassNavigationView: UIVisualEffectView {
    private let indicator = UIView()
    private let lensEffect = UIVisualEffectView(effect: UIGlassEffect(style: .clear))
    private let lensShade = UIView()
    private let icons = (0..<4).map { _ in UIImageView() }
    private let focus = UIView()
    private var selectedIndex: Int?
    private var moving = false
    private var pulsing = false
    private var pulseRevision = 0
    private var lensInFront = false
    var hasIcons: Bool { icons.allSatisfy { $0.image != nil } }

    init(glassEffect: UIGlassEffect) {
        super.init(effect: glassEffect)
        cornerConfiguration = .capsule()
        // The web buttons remain the only hit targets and accessibility elements.
        isUserInteractionEnabled = false
        accessibilityElementsHidden = true
        lensEffect.cornerConfiguration = .capsule()
        lensShade.backgroundColor = .black
        pin(lensShade, to: lensEffect.contentView)
        pin(lensEffect, to: indicator)
        focus.layer.borderWidth = 2
        contentView.addSubview(indicator)
        for icon in icons {
            icon.contentMode = .scaleAspectFit
            contentView.addSubview(icon)
        }
        contentView.addSubview(focus)
    }

    required init?(coder: NSCoder) { return nil }

    private func pin(_ view: UIView, to parent: UIView) {
        view.translatesAutoresizingMaskIntoConstraints = false
        parent.addSubview(view)
        NSLayoutConstraint.activate([
            view.leadingAnchor.constraint(equalTo: parent.leadingAnchor),
            view.trailingAnchor.constraint(equalTo: parent.trailingAnchor),
            view.topAnchor.constraint(equalTo: parent.topAnchor),
            view.bottomAnchor.constraint(equalTo: parent.bottomAnchor),
        ])
    }

    func setIcons(_ images: [UIImage]) {
        for (icon, image) in zip(icons, images) { icon.image = image.withRenderingMode(.alwaysTemplate) }
    }

    private func color(_ hex: Int, alpha: CGFloat = 1) -> UIColor {
        UIColor(red: CGFloat(hex >> 16) / 255, green: CGFloat(hex >> 8 & 255) / 255,
                blue: CGFloat(hex & 255) / 255, alpha: alpha)
    }

    private func updateLensOrder() {
        let inFront = moving || pulsing
        guard lensInFront != inFront else { return }
        lensInFront = inFront
        if inFront {
            contentView.insertSubview(indicator, belowSubview: focus)
        } else {
            contentView.insertSubview(indicator, belowSubview: icons[0])
        }
    }

    func update(lens: CGRect, iconFrames: [CGRect], highlighted: Int, selected: Int, dark: Bool,
                moving: Bool, reduceMotion: Bool, focused: CGRect?) {
        self.moving = moving
        indicator.frame = lens
        lensShade.layer.cornerRadius = lens.height / 2
        let restingShade: Float = dark ? 0.28 : 0.08
        lensShade.layer.opacity = moving ? 0 : restingShade
        if reduceMotion || UIAccessibility.isReduceMotionEnabled {
            if pulsing { pulseRevision += 1; pulsing = false }
            lensEffect.layer.removeAnimation(forKey: "selection")
            lensShade.layer.removeAnimation(forKey: "selection")
        } else if let selectedIndex, selectedIndex != selected, !isHidden, window != nil {
            pulsing = true
            pulseRevision += 1
            let revision = pulseRevision
            let pulse = CAKeyframeAnimation(keyPath: "transform.scale")
            pulse.values = [1.0, 1.18, 0.98, 1.0]
            pulse.keyTimes = [0, 0.35, 0.78, 1]
            pulse.timingFunctions = [
                CAMediaTimingFunction(name: .easeOut), CAMediaTimingFunction(name: .easeInEaseOut),
                CAMediaTimingFunction(name: .easeOut),
            ]
            pulse.duration = 0.30
            CATransaction.begin()
            CATransaction.setCompletionBlock { [weak self] in
                guard let self, self.pulseRevision == revision else { return }
                self.pulsing = false
                self.updateLensOrder()
            }
            lensEffect.layer.add(pulse, forKey: "selection")
            let shade = CAKeyframeAnimation(keyPath: "opacity")
            shade.values = [Float(0), Float(0), restingShade]
            shade.keyTimes = [0, 0.35, 1]
            shade.duration = pulse.duration
            lensShade.layer.add(shade, forKey: "selection")
            CATransaction.commit()
        }
        selectedIndex = selected
        updateLensOrder()
        if let focused {
            focus.isHidden = false
            focus.frame = focused
            focus.layer.cornerRadius = focused.height / 2
            focus.layer.borderColor = UIColor.systemBlue.resolvedColor(with: traitCollection).cgColor
        } else {
            focus.isHidden = true
        }
        for index in icons.indices {
            icons[index].tintColor = index == highlighted ? color(dark ? 0x8bc9ec : 0x176b9b) : color(dark ? 0xc0cad2 : 0x53616e)
            icons[index].frame = iconFrames[index]
        }
    }
}
