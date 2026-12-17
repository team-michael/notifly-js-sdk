# Changelog

## [Unreleased]

### Added

-   Add `notifly.setEventLoggingEnabled(false)` to skip custom event uploads while keeping local counts, popup evaluation and internal SDK events active. The setting defaults to `true` on page load and stays in memory across user changes. Re-enabling affects new calls only. Skipped events do not contribute to server-side segments, journeys or conversions. Server-rendered popups may still send the triggering event name and parameters for personalization.

## [2.24.1]

### Fixed

-   Retry event uploads without keepalive when a fetch failure may be caused by the browser’s keepalive payload limit.

## [2.24.0]

### Changed

-   Use the shared KMP evaluator for web popup segment conditions, event triggers, and cancellation predicates.

### Fixed

-   Match popup triggers and cancellation events when event parameters are passed as class instances.
-   Respect campaign removal and hiding from SSE sync while the page is loading, and select the next eligible campaign when the preferred one expires.

## [2.23.0]

### Changed

-   Allow SDK initialization, API requests, SSE connections, and service worker events without legacy username/password or JWT. Preserve and migrate existing stored credentials when present.
-   Keep user properties, campaigns, and event counts in memory and fetch user state from the server on each SDK initialization.
-   Encrypt persisted SDK username/password and identifiers with AES-256-GCM. Verify migrated data before removing legacy plaintext identifiers and cached user state.
-   Defer identity migration when required WebCrypto APIs or a compatible active service worker are unavailable. Service Worker `v1.5.0` supports both legacy and encrypted identities.

### Migration

-   Update existing Notifly service workers to the crypto-compatible version before migrating identities.
-   After migration, downgrading to SDK `2.22.0` or earlier can generate a new device ID and recreate plaintext credentials because those versions cannot read encrypted identities. Rollback versions of both the SDK and service worker must retain encrypted-identity support.

## [2.22.0]

### Added

-   Handle web popup consent buttons by recording reserved consent properties and requesting browser notification permission. Close the web popup immediately without waiting for the permission response or subscription registration.
-   Add `setPopupActionHandler(handler | null)` to observe popup clicks, close, hide, and web push consent actions while preserving the SDK's default behavior.

## [2.21.1]

### Added

-   Warn when `setUserProperties` receives custom keys containing characters other than ASCII letters, digits, or underscores (or an empty key). Known built-in keys remain exempt, and warnings do not block or modify property updates.

## [2.21.0]

### Added

-   Support KMP-based popup personalization with Liquid, catalogs, Connected Content, and render-abort handling.
-   Publish shared Core as `notifly-core-sdk` and unify user ID transition handling.

### Changed

-   Skip unchanged user-property updates within five seconds.
-   Upgrade the popup renderer to `2.5.0`, preserving static popups and handling cancellation, identity changes, and display ordering.
-   Update Core build and publication pipelines, with separate stable and prerelease channels.

## [2.21.0-alpha.1]

### Added

-   Expose shared KMP Core as a separate `notifly-core-sdk` npm package, versioned together with the JS SDK.

### Changed

-   Use the shared Core policy to detect user ID changes while preserving anonymous user ID normalization.
-   Publish Core alongside the full SDK with an exact matching version dependency.
-   Publish alpha versions under the npm `alpha` tag and skip production Service Worker deployment for prereleases.

## [2.20.0]

### Fixed

-   Include a successfully uploaded local event in in-web message event-count segment evaluation
    -   Update local event counts before evaluating `count X` and `count X in Y days` conditions for local events
    -   Preserve the existing evaluation order for server-triggered SSE events, and do not update counts or evaluate messages when an upload fails

## [2.19.0]

### Added

-   **Real-time campaign data sync over SSE**
    -   Open a long-lived SSE channel from the SDK to Notifly server. When campaign state changes server-side (e.g. a new in-web message is triggered or a popup is updated), the SDK refreshes its local campaign data immediately instead of waiting for the next event-driven fetch.
    -   On reconnect, the SDK sends `Last-Event-ID` so the server can replay popup entries that were missed during the disconnect window, recovering messages that fired while offline.
    -   If the SSE channel cannot reach OPEN state within the fallback threshold, the SDK falls back to the legacy event-driven sync path automatically.

### Changed

-   Reconnect backoff uses full jitter (100ms ~ 10s) across all attempts to disperse reconnect bursts after server-side disconnects such as rolling deploys.
-   Reduce SSE verbose logging. Keep: `connected`, `disconnected`, `sync received` + error logs.

## [2.18.1]

### Fixed

-   Prevent duplicate timer queuing for the same in-web message campaign within the delay window
    -   When the same trigger event fires multiple times before the scheduled timer fires, only the latest timer is kept (cancel-and-replace)
    -   Aligns behavior with iOS / Android SDK and removes short-interval repeat exposures observed in production

## [2.18.0]

### Added

-   Support cancellation conditions for in-web message campaigns
    -   Scheduled web popups (with delay) can now be cancelled when a cancellation event is triggered
    -   Reuses existing triggering condition matching logic for cancellation evaluation

## [2.17.8]

### Added

-   Add `link_open_mode` support for in-web popup links
    -   When `link_open_mode` is set to `'blank'`, links open in external browser with `target="_blank"`
    -   Default behavior (`'self'`) is unchanged for backward compatibility

## [2.17.7]

### Fixed

-   Fix web popup user segment condition evaluation bugs
    -   Fix falsy value (false, 0, "") being converted to null during user attribute extraction
    -   Fix condition evaluation always returning false when comparison value is falsy
    -   Fix null user attribute with `<>` operator now correctly returns true (server behavior match)
    -   Add `NOT_INCLUDE` (array does not contain) operator support

## [2.17.6]

### Fixed

-   Replace indexedDB with local session

# Changelog

## [2.17.5]

### Added

-   Handle external user ID mismatch between database and SDK

## [2.17.4]

### Added

-   Add `templateName` event param to `in_web_message_show` event

## [2.17.3]

### Changed

-   Only send diffs when the sdk type is Cafe24 JS

## [2.17.2]

### Added

-   Add `isInternalEvent` flag to `logEvent` method

## [2.17.1]

### Fixed

-   Fix bug when `allowUserSuppliedLogEvent` is set to `true`

## [2.17.0]

### Added

-   Add `allowUserSuppliedLogEvent` option to allow user to supply log event

## [2.16.0]

### Changed

-   Ensure userAttribute comparisons with null or undefined return false to prevent exceptions.

## [2.15.1]

### Changed

-   Update notifly-web-message-renderer version (v2.3.0)
    -   fix darkmode web popup issue

## [2.13.0]

### Changed

-   Change API hostname for tracking events
-   Remove redundant set user ID API calls

## [2.12.1]

### Fixed

-   Fix external user ID-based segmentation issue
-   **Note:** `2.11.x` versions have a critical bug that causes external user ID-based segmentation to not work properly. Please update to `2.12.1` to fix this issue.

## [2.12.0]

### Added

-   SDK now supports in-web-message template v3
    -   Animation effect is available
    -   Auto dismiss feature is available

## [2.10.4]

### Changed

-   Increase timestamp precision to microseconds

## [2.10.3]

### Changed

-   Listens to `DOMContentLoaded` event only when `document.readyState` is `loading`

## [2.10.2]

### Added

-   Add `onlyIfChanged` option to `setUserId` and `removeUserId` methods

## [2.10.1]

### Improved

-   Make user profile management more robust

## [2.10.0]

### Added

-   Advanced triggering condition is available for in-web messages
    -   `triggering_event` field has been deprecated, use `triggering_conditions` instead
    -   `last_updated_timestamp` field has been deprecated, use `updated_at` instead
-   API request header now contains `X-Notifly-SDK-Version` to identify SDK version
    -   Format: `Notifly/${SDK_TYPE}/${SDK_VERSION}` (e.g., `Notifly/js/2.10.0`)

## [2.9.4]

### Fixed

-   Fix unhandled exception when browser terminates unexpectedly

## [2.9.0 - 2.9.3]

### Warning

-   **DO NOT USE THESE VERSIONS**

## [2.8.4]

### Changed

-   Remove IndexedDB versioning to prevent bugs when browser has a higher version of IndexedDB

## [2.8.3]

### Fixed

-   Fix storage hanging indefinitely when the browser shuts down unexpectedly for mobile Safari

## [2.8.2]

### Fixed

-   Fix storage hanging indefinitely when the browser shuts down unexpectedly

## [2.8.1]

### Fixed

-   Fix bug when the application is running in multiple tabs
-   Fix bug when the user is switched from guest to registered user
-   Add project ID validation to prevent invalid project IDs

## [2.8.0]

### Added

-   Support more languages for web push notification permission request popup
    -   `ko` (Korean)
    -   `en` (English)
    -   `ja` (Japanese)
    -   `zh` (Chinese)
-   Support default language for web push notification permission request popup

## [2.7.8]

### Fixed

-   Fix campaign message being displayed even when the campaign is either expired or not in an active state

## [2.7.6]

### Fixed

-   Fix unexpected behavior when session has been expired

## [2.7.5]

### Added

-   Add `setSdkVersion` method to set SDK version
-   Change `requestPermisson` method name to `requestPermission`

## [2.7.3]

### Added

-   Add `js-flutter` SDK type

## [2.7.1]

### Added

-   Support `random_bucket_number` segmentation

## [2.7.0]

### Added

-   Add `requestPermisson` method to manually trigger web push notification permission request popup
-   Support customization of web push notification permission request popup design

## [2.6.1]

### Changed

-   Change updating policy: user states are saved when the window is hidden

## [2.6.0]

### Improved

-   Improve stability of user state management
-   Implement triggering event filters for in-web messages
