## [Unreleased]

### Added

- Opt-in Web Push for the machine owner's browsers and Home Screen web apps, with exact Inbox links.
- Inbox notification settings for browser subscriptions and independent native Mac alerts.
- Optional handoff from browser notifications to Pi Roam on the server Mac without the native helper.

### Changed

- Folder installations, including native-only ones, require `npm ci --omit=dev --ignore-scripts` in the checkout root before loading or updating the plugin.

## [0.1.0]

### Added

- Local macOS alerts for actionable Pi Roam Inbox requests.
- Open the selected request from a notification with or without a Radius link.
