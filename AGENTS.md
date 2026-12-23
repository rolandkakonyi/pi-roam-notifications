# Pi Notifications

Use the **Contributing** section of `README.md` for development setup and
`.github/workflows/checks.yml` for the full CI sequence. Keep changes focused
and add a regression test for behavior changes when practical.

## Keep validation isolated

- Pi Roam loads the plugin directly from its checkout. If that checkout is in
  live use, work in a separate worktree. Use temporary Pi servers and the
  recording helper in `test/server.test.ts` for automated delivery tests.
- Without explicit approval, do not run `./macos/install.sh`, apply plugin
  changes to a live Pi, change settings or permissions, register a real device,
  or send a real notification. This includes test notifications.
- Delivery or routing changes also need the live click-through check described
  in `README.md`. If not authorized, leave it for the user and report it as
  pending.
- Redact request content and IDs, workspace and session names, local paths,
  private URLs, subscriptions and keys from shared logs and screenshots.

## Choose checks by change

Run commands from the repository root. For plugin development, use Node.js
that satisfies `engines.node` in `package.json` and run `npm ci --ignore-scripts`.

- **Plugin or TypeScript tests:** run `npm run check` and `npm test`. Outside
  macOS, the native integration tests in `test/server.test.ts` are skipped.
  Use the macOS CI result before claiming native coverage.
- **Browser behavior:** when browser tests are present, set `CHROMIUM_BIN` to
  the Chromium executable path and run
  `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN="$CHROMIUM_BIN" npm test` instead of
  plain `npm test`, which skips them.
- **Native helper or packaging:** on macOS with Swift 6 and the macOS SDK, run
  `swift test --package-path macos` and `./macos/build.sh`. The build verifies
  the signed bundle without installing it. For changes to how the plugin
  invokes the helper or handles clicks, run both plugin and native checks.
- **Documentation only:** verify referenced paths and commands against the
  current checkout. No live test is needed.

Report what passed, what failed, and which relevant checks were skipped and why.
