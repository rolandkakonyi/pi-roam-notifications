#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"

swift build -c release
app='.build/Pi Notifications.app'
icons='.build/SparkBell.iconset'
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources" "$icons"
plutil -lint Info.plist
for size in 16 32 128 256 512; do
    sips -s format png -Z "$size" SparkBell.svg --out "$icons/icon_${size}x${size}.png" >/dev/null
    sips -s format png -Z "$((size * 2))" SparkBell.svg --out "$icons/icon_${size}x${size}@2x.png" >/dev/null
done
iconutil -c icns "$icons" -o "$app/Contents/Resources/$(plutil -extract CFBundleIconFile raw Info.plist)"
cp Info.plist "$app/Contents/Info.plist"
cp .build/release/PiNotifications "$app/Contents/MacOS/Pi Notifications"
codesign --force --sign - "$app"
codesign --verify --strict "$app"
printf 'Built %s/%s\n' "$PWD" "$app"
