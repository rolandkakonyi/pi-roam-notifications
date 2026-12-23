# Pi Notifications

Web Push and optional native Mac alerts for new requests in the Pi Roam machine owner's **Waiting for me** list. Tap an alert to open the request. The Pi server must be running; no Pi window or Radius Remote Access is required.

Follow the [installation instructions](https://github.com/rolandkakonyi/pi-roam-notifications#install), including the npm dependency install for folder sources.

- **Web Push:** open Pi Roam at its primary HTTPS address in a browser. On iPhone or iPad, add it to the Home Screen and open it there. Sign in as the machine owner. Choose **Your settings → Inbox notifications → Enable Web Push and send a test**. Repeat on each device. Alerts use the browser's push service and omit workspace, session and request contents. A private address such as Tailscale must be reachable when opening a request.
- **Web Push on the server Mac:** choose **Open web alerts in the desktop app** in that browser's notification settings. The click opens a tab, then brings Pi Roam forward on the server Mac without a helper. Older alerts (over five minutes) open only in the browser.
- **Native Mac:** install the helper on the Mac running Pi Roam. Use **⌘K → Send test Inbox notification on the server Mac** to grant permission or check delivery. Native alerts show workspace and session names and open the desktop app.

Turn either channel off under **Your settings → Inbox notifications**. To stop delivery to a lost browser, revoke its sign-in. Disable the plugin to stop all submissions.
