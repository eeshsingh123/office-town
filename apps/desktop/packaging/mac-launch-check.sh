#!/usr/bin/env bash
# Nobody tests the Mac build on a real Mac yet (D-116), so CI installs it the way a person does,
# from the disk image into Applications, opens it, and checks the app and its core stay running.
set -euo pipefail

installers="apps/desktop/out/package/installers"
dmg=$(ls "$installers"/*.dmg)
codesign --verify --deep --strict "$installers"/mac-arm64/*.app

hdiutil attach "$dmg" -nobrowse -mountpoint /Volumes/office-town >/dev/null
cp -R "/Volumes/office-town/Office Town.app" /Applications/
hdiutil detach /Volumes/office-town >/dev/null

"/Applications/Office Town.app/Contents/MacOS/Office Town" >launch.log 2>&1 &
app=$!
sleep 30

if ! kill -0 "$app" 2>/dev/null; then
  echo "The app quit within 30 seconds of opening:"
  cat launch.log
  exit 1
fi
if ! pgrep -f "core/main.mjs" >/dev/null; then
  echo "The app opened, but its core is not running:"
  cat launch.log
  exit 1
fi
echo "The app and its core are running."
kill "$app"
