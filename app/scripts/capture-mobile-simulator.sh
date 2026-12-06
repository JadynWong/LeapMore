#!/bin/bash
set -euo pipefail

platform="$1"
bundle="com.leapmore.app"
output="$RUNNER_TEMP/leapmore-screenshots"
mkdir -p "$output"

case "$platform" in
  ios)
    app="$RUNNER_TEMP/ios-simulator/Build/Products/Debug-iphonesimulator/App.app"
    entry="$app/public/index.html"
    device="$(xcrun simctl list devices available -j | node --input-type=module -e '
      import fs from "node:fs";
      const { devices } = JSON.parse(fs.readFileSync(0, "utf8"));
      const phones = Object.entries(devices).filter(([runtime]) => runtime.includes(".iOS-26"))
        .flatMap(([, entries]) => entries).filter(d => d.name.startsWith("iPhone"));
      const device = phones.find(d => d.name === "iPhone 17") ?? phones[0];
      if (!device) throw Error("No iOS 26 iPhone simulator available");
      console.log(device.udid);
    ')"
    xcrun simctl boot "$device"
    xcrun simctl bootstatus "$device" -b
    xcrun simctl status_bar "$device" override --time '9:41' --dataNetwork wifi \
      --wifiMode active --wifiBars 3 --batteryState discharging --batteryLevel 100
    ;;
  android)
    entry="android/app/src/main/assets/public/index.html"
    adb shell settings put secure anr_show_background 0
    launcher="$(adb shell cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.HOME | tail -n 1 | tr -d '\r')"
    if [[ "$launcher" == */* ]]; then
      adb shell am force-stop "${launcher%%/*}"
    fi
    adb shell settings put global sysui_demo_allowed 1
    adb shell am broadcast -a com.android.systemui.demo -e command enter
    adb shell am broadcast -a com.android.systemui.demo -e command clock -e hhmm 0941
    ;;
  *) echo "Unknown simulator platform: $platform" >&2; exit 1 ;;
esac

original="$(mktemp)"
cp "$entry" "$original"
trap 'cp "$original" "$entry"; rm -f "$original"' EXIT

for scene in home-default records-default home-glass; do
  page="${scene%-*}"
  style="${scene##*-}"
  node --input-type=module - "$original" "$entry" "$page" "$style" <<'NODE'
import { readFileSync, writeFileSync } from 'node:fs';
const [original, entry, page, style] = process.argv.slice(2);
const document = readFileSync(original, 'utf8');
if (!document.includes('<head>')) throw Error('Simulator fixture could not find the HTML head');
const fixture = `<script>(() => {
  for (const [key, value] of Object.entries({
    mode: 'demo', activeVehicle: 'demo-c10', theme: 'light', experimentalLiquidGlass: ${style === 'glass'},
    recordPeriod: 'month', recordListViews: { trips: 'simple', charges: 'simple' },
  })) localStorage.setItem('leapmore.' + key, JSON.stringify(value));
  const page = ${JSON.stringify(page)};
  history.replaceState(null, '', '#/' + page);
  const readiness = setInterval(() => {
    const viewport = document.querySelector('.app-screen.with-nav > .app-view');
    const content = viewport?.querySelector(page === 'home' ? '.home-cards' : '.record-panel');
    if (!content || !viewport.querySelector(page === 'home' ? '.home-cards > *' : '.record-day')) return;
    clearInterval(readiness);
    content.querySelectorAll('.record-day').forEach(day => { day.open = true; });
    setTimeout(() => { viewport.scrollTop = viewport.scrollHeight; }, 650);
  }, 100);
  setTimeout(() => clearInterval(readiness), 8000);
})();</script>`;
writeFileSync(entry, document.replace('<head>', '<head>' + fixture));
NODE

  screenshot="$output/$platform-$scene.png"
  if [[ "$platform" == ios ]]; then
    xcrun simctl terminate "$device" "$bundle" || true
    xcrun simctl install "$device" "$app"
    xcrun simctl launch "$device" "$bundle"
    sleep 12
    xcrun simctl io "$device" screenshot "$screenshot"
  else
    (cd android && bash ./gradlew :app:assembleDebug)
    adb shell am force-stop "$bundle"
    adb install -r android/app/build/outputs/apk/debug/app-debug.apk
    adb shell am start -W -n "$bundle/.MainActivity"
    sleep 10
    focus="$(adb shell dumpsys window | grep 'mCurrentFocus=' || true)"
    if [[ "$focus" != *"$bundle/"* ]]; then
      printf 'Cannot capture %s: LeapMore does not have window focus (%s)\n' "$scene" "$focus" >&2
      exit 1
    fi
    adb exec-out screencap -p > "$screenshot"
  fi
  test -s "$screenshot"
done
