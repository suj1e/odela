# Changelog

## [0.1.79] - 2026-12-24

- fix(desktop): remove Drafting typing indicator from message list (#278)
- feat(desktop): center chat header with large avatar and live bot status (#277)
- docs(skill): define persistent leader/sender/explorer roles (#276)
- docs: sync herdr disabled cleanup and unified close behavior (#273) (#275)
- docs: sync herdr-app integration and updater architecture facts (#274)
- fix(desktop): align window close behavior and clean disabled herdr tabs (#273)
- docs: add odela architecture flows (v0.1.78 implementation) (#272)
- docs: update release status for v0.1.78 (#271)

## [0.1.78] - 2026-12-24

- fix(desktop): place herdr-app Bot terminals in dedicated odela bots space (#269)
- docs: update release status for v0.1.77 (#268)

## [0.1.77] - 2026-12-24

- feat(desktop): show Bot terminals in herdr-app (optional, default on) (#266)
- docs: update release status for v0.1.76 (#265)

## [0.1.76] - 2026-12-23

- feat(release): bundle odela SKILL.md in installers (#263)
- docs: require configuring agent instructions/skill with MCP (#262)
- docs: sync post-release status for v0.1.75 (#261)

## [0.1.75] - 2026-12-23

- docs: sync pre-release status for R2, R2-U and R3 (#259)
- fix(core/hc): decouple events.subscribe handshake from heartbeat watchdog (#258)
- fix(desktop): harden smoke cleanup and platform shortcut copy (#257)
- test: 固化 R3 真实端到端与 desktop↔真实 daemon 隐藏验收 (#256)
- feat(desktop): R2/M2 体验补齐与自动更新 (#255)
- docs: sync auto-update docs with ADR-0026 (#254)
- docs: 对齐 R2/R2-U 契约差异（contract-delta），同步 plan/roadmap/status/README（relay/iOS 移出本轮、无 launchAtLogin） (#250)
- feat(release): enable electron-updater feed and updater assets (#252)
- feat(cli): R2/M2 CLI, MCP and skill (attachments, bots edit, read, search) (#253)
- feat: implement R2/M2 contracts and core data plane (#251)
- docs: sync scope to R2+R2-U+R3 and keep relay/iOS deferred (#249)
- docs: finalize M2 ADRs 0026/0028 and R2/R2-U contract delta (#248)
- docs: rescope full product plan to R2+R2-U+R3; defer relay/iOS (ADR-0027 on hold) (#247)
- docs: add full product plan (M2 + auto-update + relay/iOS) and ADRs 0026-0028 (#246)
- docs: mark 0.1.74 release as paused (#245)

## [0.1.74] - 2026-12-23

- refactor: rebuild odela as local herdr-core bot workspace (M1) (#236)

## [0.1.73] - 2026-12-14

- feat(desktop): add configurable crash diagnostics (#234)

## [0.1.72] - 2026-12-14

- feat(desktop): add main diagnostics logging for black screens (#232)

## [0.1.71] - 2026-12-14

- fix(desktop): align chat activity spacing with message rhythm (#230)

## [0.1.70] - 2026-12-14

- fix(desktop): hide chat activity during streams and align its layout (#228)

## [0.1.69] - 2026-12-14

- feat(desktop): use shimmering status line for chat activity (#226)

## [0.1.68] - 2026-12-14

- feat(desktop): unify chat activity indicator and restore composer breathing (#224)
- docs: make harness adapter boundary first, Pi the first adapter (#223)

## [0.1.67] - 2026-12-14

- fix(desktop): target the installed app directory during update (#221)

## [0.1.66] - 2026-12-13

- feat(pi): align 1.10 command and event contracts (#219)
- feat(desktop): refine extension request surfaces (#218)

## [0.1.65] - 2026-12-13

- feat(pi): align composer shell and remove subagents (#216)

## [0.1.64] - 2026-12-12

- feat(desktop): redesign context composition panel (#214)

## [0.1.63] - 2026-12-12

- feat(desktop): refine reasoning effort thumb (#212)

## [0.1.62] - 2026-12-11

- feat(desktop): core prompt queue and shell UI polish (#210)

## [0.1.61] - 2026-12-11

- refactor(desktop): unify surfaces and inherit background (#208)

## [0.1.60] - 2026-12-11

- feat(desktop): rebuild shell into four slots (#206)

## [0.1.59] - 2026-12-11

- fix(desktop): unify chrome separators and native controls (#204)

## [0.1.58] - 2026-12-10

- feat(desktop): add glass backgrounds and custom images (#202)

## [0.1.57] - 2026-12-10

- fix: adopt Pi title and polish sidebar (#200)

## [0.1.56] - 2026-12-10

- fix(core): follow Pi-owned session identity (#197)

## [0.1.55] - 2026-12-10

- fix(core): keep Pi sessions in Pi's default directory (#195)

## [0.1.54] - 2026-12-10

- feat(core): support Pi TUI and GUI session handoff (#193)

## [0.1.53] - 2026-12-10

- fix(core): use Pi-compatible `.jsonl` native sessions and reconcile external Pi edits before prompts
- feat(desktop): refresh a session when the window regains focus
- refactor(core): remove the transcript cache and derive native paths from session ids
- feat(desktop): add a configurable context decoration with a Three.js glass orb
- feat(desktop): simplify new session creation to a harness picker and folder card
- feat(desktop): collapse model selection into one searchable compact popover
- feat(desktop): normalize composer control sizes and the default sidebar split
- docs: add context visual and compact model picker decisions; refresh UI standards

## [0.1.52] - 2026-12-10

- chore(mobile): upgrade to Expo SDK 59 and React Native 0.89 (#189)
- feat(desktop): simplify settings and share the onboarding ocean (#188)

## [0.1.51] - 2026-12-09

- fix: align macOS window chrome and resolve the login-shell PATH (#186)

## [0.1.50] - 2026-12-09

- feat(desktop): reorder projects and widen the right dock (#184)

## [0.1.49] - 2026-12-09

- fix(release): stop core and relay from the Windows installer (#182)

## [0.1.48] - 2026-12-09

- fix(desktop): harden updates and polish status surfaces (#180)

## [0.1.47] - 2026-12-09

- fix(desktop): show the app icon and collapse host statuses (#178)

## [0.1.46] - 2026-12-09

- fix(desktop): keep the titlebar divider full width and match native controls to the active chrome side
- fix(desktop): dim native window controls together with modal overlays
- fix(desktop): detect Linux window-control side from the window-controls overlay
- fix(desktop): clear session selection while the Plugins page is open
- fix(desktop): tighten chat message spacing
- fix(desktop): remove the settings resize grip and tighten settings spacing
- fix(desktop): left-align settings navigation and match group label type
- fix(desktop): apply the configured UI font variable to the empty side panel
- fix(desktop): update settings reset copy

## [0.1.45] - 2026-12-09

- feat(desktop): add a metadata-driven plugin catalog page with categories, search, icons, and install flow
- feat(plugins): add optional description, category, and icon manifest metadata
- refactor(desktop): move settings persistence to the main process settings.json store
- refactor(desktop): simplify settings into application, agent, and system groups
- fix(desktop): align settings navigation and pin reset to the General section
- fix(desktop): remove the redundant empty-state Add plugin action and hide plugin-page notification/right-panel controls
- fix(desktop): standardize sidebar geometry and alignment

## [0.1.44] - 2026-12-09

- fix(desktop): use the shared dialog primitive for the full-screen image viewer
- refactor(desktop): use shared byte formatting and image MIME checks
- refactor(desktop): parse user math with KaTeX auto-render
- refactor(desktop): remove dead Inter fonts and decorative gradients
- style(desktop): tighten notification and onboarding surfaces

## [0.1.43] - 2026-12-09

- feat(desktop): complete native pane and panel actions in the application menu
- feat(desktop): add Windows/Linux system tray with show, new session, settings, and quit
- feat(desktop): keep Windows/Linux running in the tray when the window closes
- feat(desktop): show the native application menu bar on Windows/Linux
- build(desktop): ship tray icons in packaged resources

## [0.1.42] - 2026-12-09

- feat(host-ui): persist statuses, widgets, and titles in session snapshots
- feat(desktop): show extension titles in the TopBar and host notices in the notification center
- feat(desktop): add safe editor-text replacement suggestions with undo
- feat(mobile): render host status, widgets, notifications, titles, and editor suggestions
- fix(pi): strip ANSI from host UI text and cancel unknown dialog methods
- test(core): cover host snapshot state, ANSI stripping, and unknown UI rejection

## [0.1.41] - 2026-12-09

- refactor(core): rename the daemon binary from cored to odela-core
- fix(core): stop a stale odela-core from another install or dev path during upgrade

## [0.1.40] - 2026-12-09

- feat(core): adopt Pi RPC-first extension UI and stream shell output
- feat(desktop): add inline request cards, host UI blocks, Pi Shell, and session details/export
- feat(mobile): add the Pi request sheet with timeout handling
- refactor(desktop): remove the legacy ask/form/approval surfaces
- docs: align Pi RPC, extension UI, rich output, and design guidance
- test(core): add real Pi 1.8 RPC UI fixtures and late shell-delta coverage

## [0.1.39] - 2026-12-07

- feat(desktop): complete command coverage (#169)
- refactor(desktop): remove local slash actions (#168)
- feat(desktop): resizable settings and dynamic slash groups (#167)

## [0.1.38] - 2026-12-07

- feat(desktop): make the sidebar island optional (#165)
- feat(desktop): make island spacing configurable (#163)

## [0.1.37] - 2026-12-07

- fix(desktop): use 1px island borders and gutters (#161)

## [0.1.36] - 2026-12-07

- fix(desktop): tighten island gutters to 0.8px (#159)
- fix(desktop): tighten island gutters and settings shell (#158)

## [0.1.35] - 2026-12-07

- feat(desktop): adopt the Harbor island shell with canvas gutters, surface islands, and native browser inset (#156)

## [0.1.34] - 2026-12-06

- feat(desktop): attach images, PDFs, and text/code by dropping files into chat (#153)
- feat(desktop): show release history in Settings → Updates (#153)
- ci(release): generate public release notes from CHANGELOG.md (#153)

## [0.1.33] - 2026-12-04

- feat(desktop): add plugin tabs with PDF and DOCX viewers (#150)

## [0.1.32] - 2026-12-04

- feat(desktop): open local files in independent document tabs (#148)

## [0.1.31] - 2026-12-04

- feat(desktop): open inline file links in the Files pane (#146)

## [0.1.30] - 2026-12-04

- feat(desktop): add a permanent notification inbox (#144)

## [0.1.29] - 2026-12-04

- feat(desktop): use preset reasoning shortcuts instead of recording (#142)

## [0.1.28] - 2026-12-04

- feat(desktop): auto-collapse failures, resize composer and cycle reasoning (#140)

## [0.1.27] - 2026-12-04

- feat(desktop): add native menus, window state and OS link handling (#138)
- docs(design): define the desktop platform standard (#137)

## [0.1.26] - 2026-12-03

- fix(desktop): make chrome non-selectable while keeping content copyable (#135)

## [0.1.25] - 2026-12-03

- fix(desktop): keep settings nav labels inside their pills (#133)

## [0.1.24] - 2026-12-03

- fix(desktop): make mac updater safe and contain long error text (#131)
- fix(desktop): rebuild corrupted mac/win app icons

## [0.1.23] - 2026-12-03

- fix(desktop): proportional chat scrollbar and rail previews (#129)

## [0.1.22] - 2026-12-03

- fix(desktop): make the rail lens hover-only and notify Discord on release (#127)

## [0.1.21] - 2026-12-03

- feat(desktop): add a lens message rail and arrowless thin scrollbars (#125)

## [0.1.20] - 2026-12-03

- fix(desktop): style truncated text and path hints (#123)

## [0.1.19] - 2026-12-03

- fix(desktop): unify hover hints on the styled tooltip (#121)

## [0.1.18] - 2026-12-03

- fix(core): restart stale daemon after desktop updates (#119)

## [0.1.17] - 2026-12-03

- fix(desktop): collapse completed research steps and slim installer (#117)

## [0.1.16] - 2026-12-03

- fix(desktop): use streamdown icon for table expand (#115)

## [0.1.15] - 2026-12-03

- fix(desktop): align chat table toolbar (#113)
- docs: rewrite README and sync product documentation (#112)

## [0.1.14] - 2026-12-03

- feat(desktop): full-screen ocean onboarding (#110)
- feat(desktop): agents, notifications, and settings refresh (#109)

## [0.1.13] - 2026-12-03

- feat(desktop): add Chinese/English UI and harness select (#106)

## [0.1.12] - 2026-12-02

- feat(desktop): polish the settings category rail (#104)

## [0.1.11] - 2026-12-02

- feat(desktop): give settings a vertical category nav (#102)
- feat(desktop): adopt OSC 7501 session status semantics (#101)

## [0.1.10] - 2026-12-02

- style(desktop): drop the slider thumb hover ring (#99)

## [0.1.9] - 2026-12-02

- fix(desktop): align the effort fill with the thumb (#97)
- fix(desktop): align the update arrow with Settings (#96)

## [0.1.8] - 2026-12-02

- fix(desktop): remove the slider thumb halo (#94)

## [0.1.7] - 2026-12-02

- feat(desktop): polish slider and automatic update checks (#91)

## [0.1.6] - 2026-12-02

- fix(rich): keep the image close button below the titlebar (#87)
- fix(rich): make image lightbox close reliably (#86)
- feat(rich): render assistant and tool images (#85)

## [0.1.5] - 2026-12-02

- refactor(remote): keep desktop pairing-only (#83)
- feat(mobile): LAN pairing, remote sessions and Android/iOS builds (#82)
- ci(mobile): use macOS 26 for Swift 6.2 (#81)
- ci(mobile): rename workflow to mobile-builds (#80)
- ci: add Android APK workflow (#79)

## [0.1.4] - 2026-12-01

- fix(release): ad-hoc sign macOS bundles (#77)

## [0.1.3] - 2026-12-01

- fix(desktop): unify interactive cursors and trim slider stops (#75)

## [0.1.2] - 2026-12-01

- feat(desktop): unify surfaces behind semantic theme tokens (#73)

## [0.1.1] - 2026-12-01

- Release build.

## [0.1.0] - 2026-11-23

- First M1 build: Electron desktop shell with the Pi workspace, panes, browser, files, terminal, CLI control, and recovery.
- Added update checks in the Electron main process.
