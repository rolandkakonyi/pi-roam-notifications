# Pi Notifications

Get notified when a new [Pi Roam](https://pi.dev/) Inbox request is waiting for you. Tap the notification to open that request. The server watches **Waiting for me** across workspaces, including sessions on SSH machines attached to the same Pi, even when no page is open.

This independent community plugin notifies the **machine owner**. Use Web Push on individual browsers and phones, native alerts on the Mac running Pi Roam, or both. Neither requires Radius Remote Access.

## Install

You need Pi Roam 1.10.x or 1.11.x and Node.js 26.15.1 or later with npm. On the machine running your Pi server:

1. Clone the repository to a permanent location and install the delivery dependency:

   ```sh
   git clone https://github.com/rolandkakonyi/pi-roam-notifications.git
   cd pi-roam-notifications
   npm ci --omit=dev --ignore-scripts
   printf '%s/plugin\n' "$PWD"
   ```

2. In **Plugins → Add plugin**, paste the absolute path ending in `/plugin`, not the repository root. Keep the checkout in place: Pi Roam loads server and page code directly from it. Only install code you trust.
3. Set up at least one delivery method below. Installing the plugin alone never requests browser permission.

## Web Push

1. Open Pi Roam in a browser using the **first HTTPS host** in Pi's **Public address** settings. For a private Pi, [Tailscale Serve](https://tailscale.com/kb/1312/serve) can provide HTTPS to your tailnet. Configure the proxy and Pi to use the same host. You don't need Funnel or a public internet listener. A browser on the server itself can also use its loopback address.
2. **iPhone or iPad:** open the HTTPS address in Safari, use **Share → Add to Home Screen**, and launch Pi Roam from that icon. Use a current OS supported by Pi Roam. Sign in as the machine owner in the web app, using **Sign in another device** if needed.
3. On each device, go to **Your settings → Inbox notifications → Enable Web Push and send a test**. Allow notifications. The test opens the Inbox list. Ask a session a new question and tap the resulting alert to check exact request selection. The device needs access to Pi when you open the link, including a working tailnet connection for a Tailscale address.
4. Return to the same settings to test or turn off that browser. To revoke access from a lost device, end its sign-in under **Sign-ins and security**. If the primary address changes, enable notifications again at the new origin.

The plugin supports [Declarative Web Push](https://webkit.org/blog/16535/meet-declarative-web-push/) where available. Otherwise it registers a worker scoped to `/pi-notifications/`, leaving Pi Roam's offline worker in place. The server accepts Apple, Google, Mozilla and Microsoft push endpoints. Your Pi needs outbound HTTPS access to the relevant provider. No separate mobile app or paid Apple developer account is required.

### Open web alerts in the Mac desktop app

In a Mac browser on the **same Mac that runs Pi**, enable Web Push and choose **Open web alerts in the desktop app**. This is a per-browser preference. The web alert still opens a tab at the exact request. Once signed in, the tab asks the server Mac to bring Pi Roam forward and select the request. This uses macOS `open`, not the Swift helper. Turn off native alerts to avoid duplicate banners.

The browser cannot tell whether it is on the server Mac. Enabling this on a different Mac brings the app forward on the **server**, not the Mac you clicked on. Each alert carries a one-use identifier bound to the receiving sign-in. After five minutes or a server restart, the link still opens the browser but won't activate the desktop app.

### Delivery and privacy

- Web alerts say **Pi Roam · Request waiting**. They omit the question, answers, reason, workspace and session names. The encrypted payload includes the request URL, never a sign-in token. The browser's push service can see delivery metadata such as timing and the subscription endpoint.
- Pi stores its signing key and subscriptions in the server's private data. Protect that data and its backups. The plugin checks the owner's sign-in before sending. A provider can still deliver an alert it accepted before revocation. A click always requires a valid Pi sign-in.
- Each subscription starts with the existing backlog marked seen. Successful submissions are remembered per destination while requests remain actionable. Provider acceptance is not a guarantee of display. Unavailable providers retry with backoff; expired subscriptions are removed on a 404 or 410.

## Optional native Mac alerts

For notifications that open the **desktop app** without opening a browser tab, use macOS 13 or later with Swift 6 and the macOS SDK on the server Mac. Run Pi Roam as the signed-in desktop user.

1. Run `./macos/install.sh` from the checkout. It builds and ad-hoc signs **Pi Notifications.app**, copies it to `~/Applications`, and registers it for clicks. It doesn't install a background service.
2. Reopen Pi Roam if needed, then press **⌘K → Send test Inbox notification on the server Mac**. Allow notifications. Only this test requests permission.
3. Installed helpers start enabled. Under **Your settings → Inbox notifications** you can turn off native alerts independently, for example to avoid duplicates on a Mac using Web Push.

Native alerts show workspace and session names, not the question or reason. Restrict previews in **System Settings → Notifications → Pi Notifications**. With a supported Radius link the desktop app resolves the link. Otherwise the helper opens Pi Roam and sends the request ID through the local Pi server's `server.sock` using `/usr/bin/nc`. No network port is opened. The latest click waits up to 30 seconds for the owner's local desktop window and can be claimed only once. Browser tabs don't navigate.

## Troubleshooting

**No web alert:** Check browser permission, OS notification settings and Focus mode. On iOS use the Home Screen web app, not a Safari tab. Retry the test there. If another app already owns the push subscription, remove it in that app or use another browser profile. The plugin never replaces a different signing key's subscription automatically.

**No native banner:** Check Notification Center and Focus mode. Run `"$HOME/Applications/Pi Notifications.app/Contents/MacOS/Pi Notifications" test` to test the helper independently. That standalone test has no request to select.

**Plugin won't load:** Run `npm ci --omit=dev --ignore-scripts` at the repository root, even for native-only installs. The lockfile keeps the Web Push dependency inside the plugin folder, where Pi's loader requires it.

## Update or remove

Review incoming changes, then run `git pull --ff-only` and `npm ci --omit=dev --ignore-scripts` at the repository root. If using the native helper, rerun `./macos/install.sh`. Apply the plugin changes in Pi Roam after checking for unrelated pending changes. Restart Pi Roam if prompted.

To stop delivery, disable the plugin. Before uninstalling, turn off Web Push on each browser and native alerts if enabled. Remove the folder source from **Plugins**. If installed, move `~/Applications/Pi Notifications.app` to the Trash. You can now remove the checkout.

## Contributing

From the repository root:

```sh
npm ci --ignore-scripts
npm run check
npm test
# Include the browser test with a Chromium executable:
PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' npm test
# Native helper, on macOS only:
swift test --package-path macos
./macos/build.sh
```

Tests use temporary Pi servers, simulated push subscriptions and providers, and a recording executable in an isolated home. They don't install the helper or ask for notification permission. For delivery or routing changes, also run the live tests above. Redact workspace names, session titles, request IDs, local paths, private URLs, subscriptions and keys from bug reports.

## License

[MIT](LICENSE). This license covers the plugin and macOS helper, not Pi Roam itself.
