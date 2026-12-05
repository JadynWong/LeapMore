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
                  let selection = call.getDouble("selection"), let highlighted = call.getInt("highlighted"),
                  let labels = call.getArray("labels", String.self), let symbols = call.getArray("symbols", String.self),
                  labels.count == 4, labels.count == symbols.count, labels.indices.contains(highlighted),
                  [x, y, width, height, viewportWidth, selection].allSatisfy({ $0.isFinite }),
                  width > 0, height > 0, viewportWidth > 0 else {
                self.navigation?.isHidden = true
                call.reject("无法同步 iOS 原生导航栏")
                return
            }
            let navigation = self.navigation ?? GlassNavigationView(glassEffect: UIGlassEffect(style: .regular))
            if navigation.superview !== webView { webView.addSubview(navigation) }
            let scale = webView.bounds.width / CGFloat(viewportWidth)
            navigation.frame = CGRect(x: CGFloat(x) * scale, y: CGFloat(y) * scale,
                                      width: CGFloat(width) * scale, height: CGFloat(height) * scale)
            navigation.overrideUserInterfaceStyle = call.getBool("dark") == true ? .dark : .light
            navigation.update(labels: labels, symbols: symbols, selection: CGFloat(selection),
                              highlighted: highlighted, focused: call.getInt("focused"))
            navigation.isHidden = false
            self.navigation = navigation
            call.resolve()
        }
    }
}

@available(iOS 26.0, *)
private final class GlassNavigationView: UIVisualEffectView {
    private let indicator = UIView()
    private let icons = (0..<4).map { _ in UIImageView() }
    private let labels = (0..<4).map { _ in UILabel() }
    private let focus = UIView()
    private var symbolNames: [String] = []

    init(glassEffect: UIGlassEffect) {
        super.init(effect: glassEffect)
        cornerConfiguration = .capsule()
        // The web buttons remain the only hit targets and accessibility elements.
        isUserInteractionEnabled = false
        accessibilityElementsHidden = true
        indicator.backgroundColor = .secondarySystemFill
        focus.layer.borderWidth = 2
        contentView.addSubview(indicator)
        contentView.addSubview(focus)
        for (icon, label) in zip(icons, labels) {
            icon.contentMode = .scaleAspectFit
            label.textAlignment = .center
            label.font = .systemFont(ofSize: 11, weight: .medium)
            contentView.addSubview(icon)
            contentView.addSubview(label)
        }
    }

    required init?(coder: NSCoder) { return nil }

    func update(labels titles: [String], symbols: [String], selection: CGFloat, highlighted: Int, focused: Int?) {
        if symbols != symbolNames {
            for (icon, symbol) in zip(icons, symbols) {
                icon.image = UIImage(systemName: symbol, withConfiguration: UIImage.SymbolConfiguration(pointSize: 20, weight: .medium))
            }
            symbolNames = symbols
        }
        let inner = bounds.insetBy(dx: 6, dy: 6)
        let cell = inner.width / CGFloat(icons.count)
        let position = max(0, min(CGFloat(icons.count - 1), selection))
        indicator.frame = CGRect(x: inner.minX + position * cell, y: inner.minY, width: cell, height: inner.height)
        indicator.layer.cornerRadius = inner.height / 2
        if let focused, icons.indices.contains(focused) {
            focus.isHidden = false
            focus.frame = CGRect(x: inner.minX + CGFloat(focused) * cell, y: inner.minY, width: cell, height: inner.height)
            focus.layer.cornerRadius = inner.height / 2
            focus.layer.borderColor = UIColor.systemBlue.resolvedColor(with: traitCollection).cgColor
        } else {
            focus.isHidden = true
        }
        for index in icons.indices {
            let active = index == highlighted
            let tint: UIColor = active ? .systemBlue : .secondaryLabel
            let center = inner.minX + (CGFloat(index) + 0.5) * cell
            let size: CGFloat = active ? 25 : 22
            icons[index].tintColor = tint
            icons[index].frame = CGRect(x: center - size / 2, y: inner.midY - 7 - size / 2, width: size, height: size)
            if labels[index].text != titles[index] { labels[index].text = titles[index] }
            labels[index].textColor = tint
            labels[index].frame = CGRect(x: center - cell / 2, y: inner.midY + 8, width: cell, height: 15)
        }
    }
}
