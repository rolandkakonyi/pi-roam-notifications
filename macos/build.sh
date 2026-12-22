#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"

swift build -c release
app='.build/Pi Notifications.app'
mkdir -p "$app/Contents/MacOS"
plutil -lint Info.plist
cp Info.plist "$app/Contents/Info.plist"
cp .build/release/PiNotifications "$app/Contents/MacOS/Pi Notifications"
codesign --force --sign - "$app"
codesign --verify --strict "$app"
printf 'Built %s/%s\n' "$PWD" "$app"
