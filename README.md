# Pi Notifications

Get a macOS notification when a new [Pi Roam](https://pi.dev/) Inbox request is waiting for you. Click the banner to open that request in the desktop app. The Pi Roam server watches the Inbox even when no window is open.

This is an independent community plugin, not an official Pi Roam component. It runs on the **Mac hosting your Pi server** and notifies the machine owner. Sessions using SSH machines on the same Pi are included. It doesn't send alerts to other devices.

## Install

You need a Mac running macOS 13 or later, the Pi Roam desktop app (1.10.x or 1.11.x), and Swift 6 with the macOS SDK. Run Pi Roam as the signed-in desktop user. No npm install, paid Apple developer account, or Radius Remote Access is required.

1. Clone the repository to a permanent location and build the helper:

   ```sh
   git clone https://github.com/rolandkakonyi/pi-roam-notifications.git
   cd pi-roam-notifications
   ./macos/install.sh
   printf '%s/plugin\n' "$PWD"
   ```

   The script builds and ad-hoc signs **Pi Notifications.app**, copies it to `~/Applications`, and registers it for notification clicks. It doesn't install a background service.

2. Open **Plugins → Add plugin** in Pi Roam. Paste the absolute path printed above, ending in `/plugin`, not the repository root. Keep the checkout in place: Pi Roam loads server and page code directly from it. Only install code you trust.
3. As a Pi owner, press **⌘K → Send test Inbox notification on the server Mac**. Allow notifications when prompted. Only a test asks for permission.
4. Ask a session to send you an Inbox question. Click the **Pi Roam · Request waiting** banner and confirm the Inbox selects the question.

## What to expect

- The first time the plugin starts, it silently records existing requests. After that it follows **Inbox → Waiting for me**, across workspaces. It remembers successful submissions across restarts while the requests remain actionable. Failed submissions retry with backoff.
- Notifications show workspace and session names, which may be visible on the lock screen. They omit the question, answers, and reason. Use **System Settings → Notifications → Pi Notifications** to restrict previews.
- With a supported Radius link, the desktop app resolves the link. Otherwise the helper activates Pi Roam and sends the request ID through the local Pi server's `server.sock` using macOS's `/usr/bin/nc`. This opens no network port. The server must be running.
- The latest local click waits up to 30 seconds for the machine owner's desktop window. The window can claim it only once. Browser tabs don't navigate. A test from ⌘K opens the Inbox list rather than a specific request.

## Troubleshooting

**No banner:** Check Notification Center first. If the alert is there, enable banners for **Pi Notifications** and allow the app in the active Focus mode. If it isn't there, check that the plugin is enabled and run the helper independently:

```sh
"$HOME/Applications/Pi Notifications.app/Contents/MacOS/Pi Notifications" test
```

**Clicking opens only the app:** The standalone helper test has no request to select. Try a new Inbox question with the server running. Check that the installed helper and plugin come from the same checkout.

## Update or remove

To update, review the incoming changes, run `git pull --ff-only` from the checkout, rerun `./macos/install.sh`, then apply the plugin changes in Pi Roam. Review other pending plugin changes before using **Apply**.

To stop notifications, disable **Pi Notifications** in Pi Roam. To uninstall, remove its folder source from **Plugins**, then move `~/Applications/Pi Notifications.app` to the Trash. You can now remove the checkout.

## Contributing

Use Node.js 26.15.1 or later and npm from the repository root. Run these checks on macOS:

```sh
npm ci --ignore-scripts
npm run check
npm test
swift test --package-path macos
./macos/build.sh
```

The server integration tests use a temporary Pi and a recording executable in its isolated home. The Swift tests check notification contents, permission handling, and click destinations. These checks do not install the helper or ask for notification permission. For delivery or routing changes, also run the live test in the installation steps.

For a bug report, include the macOS and Pi Roam versions, whether the standalone test worked, and what happened when you clicked a real alert. Redact workspace names, session titles, request IDs, local paths, and private URLs from logs or screenshots. Keep pull requests focused and include a regression test when practical.

## License

Pi Notifications is available under the [MIT License](LICENSE). This license covers the plugin and macOS helper, not Pi Roam itself.
