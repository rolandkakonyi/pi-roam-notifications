#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"

./build.sh
app="$HOME/Applications/Pi Notifications.app"
if [[ -e "$app" ]] && [[ "$(plutil -extract CFBundleIdentifier raw "$app/Contents/Info.plist")" != 'local.pi-notifications' ]]; then
    printf 'Refusing to overwrite an unrelated app at %s\n' "$app" >&2
    exit 1
fi
mkdir -p "$HOME/Applications"
ditto '.build/Pi Notifications.app' "$app"
codesign --verify --strict "$app"
# Register the bundle for cold notification clicks without sending a notification.
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "$app"
printf 'Installed %s\n' "$app"
