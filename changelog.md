## 1.7.5

- fixed bug with infinite loop
- fixed bug with alpha core
- other bugfixes

## 1.7.4

- bugfixes

## 1.7.3

- Updated the bundled Mihomo core to v1.19.35 with fixes for IPv6 in TUN mode and DNS lookups during connection resets.
- Fixed reuse of expired XHTTP connections, UDP routing loops and case-sensitive domain matching in Mihomo.
- Fixed update checksum filenames to match the packages published on GitHub.

## 1.7.2

- Reduced idle CPU and GPU usage on the home screen and improved sorting for large connection lists.
- Fixed speed readings after pausing and resuming. Closing connections for one process now leaves other processes alone.
- Improved recovery from failed settings writes, damaged configuration files and renderer crashes.
- Fixed a race that could restore a deleted subscription after a background refresh.
- Improved Mihomo shutdown and isolated local controller sockets for different macOS users.
- Added a lightweight macOS menu for service mode and retained the full tray when background features need it.
- Bundled Mihomo v1.19.34 with checksum verification.
- The interface now supports English and Russian. Users who selected Simplified Chinese will see English.

## 1.7.1

- hotfix

## 1.7.0

- redesigned pages: settings, rules, modal edit & add profile
- service mode enabled by default
- new headers
- new bugs

## 1.6.1

- bugfixes

## 1.6.0

- bugfixes
- perfomance optimizations
- new bugs

## 1.5.0

- alerts about kernel issues (configuration, antivirus, etc.)
- updating the profile even when the HWID limit is reached
- the look of the logs has been improved
- the size of the storage space has been reduced
- fixed logs size issue
- mixed/socks/etc ports from the profile are now being used
- minor fixes

## 1.4.1

- hotfix

## 1.4.0

- fixed bug with proxy providers
- added new headers: expand-proxy-groups, profile-web-page-name
- minor ui fixes
- added alert about expiring subscription
- new bugs :)

## 1.3.1

- fixed system proxy
- fixed bug from issue #89

## 1.3.0

- new update notifier
- improved ui on proxies page
- added default values for route-exclude-address
- added headers for hiding global mode and downloading custom css
- added yaml view in rules editor
- improved hwid (for Remnawave v2.8.0)
- fix setup public dns on macos
- added translations in monaco editor
- fixed ui for overrided GLOBAL selector



## 1.2.0

- reduced memory usage
- fix problem with deeplink alert after restart with autostart enabled
- implement hot reloading config
- fix bug with adding a rule at the end
- fixed an issue with retrieving data via a proxy
- fixed an issue with profile updates (please test)
- ui fixes
- other optimizations
