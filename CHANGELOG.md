# Changelog

## [Unreleased]

- New and existing `share.sh` file pages now support preview and download for 30 days from link creation.

## [1.1.0] — 2027-01-01

- Paste PNG and JPEG images into Claude Code and Kiro CLI from a remote WebUI. Stage images in the prompt bar or paste directly into the terminal without sending. Claude Code waits for image attachments before submitting the prompt.
- Share a single project file with `share.sh`. The built-in service returns a link valid for 24 hours with a browser preview for supported formats and a download option for the original file.
- See each agent’s status in the WebUI tab title. Task lists use cached summaries and load details when opened.
- Control macOS sleep prevention from the shared Runtime.
- Copy Codex selections locally in macOS and Linux browsers, retry blocked copies, and use the mouse wheel to page through full-screen Codex sessions.
- Kiro V3 reports permission waits and native session IDs. Kiro Artifact sessions start with the required `chat` subcommand.

## [1.0.1] — 2026-11-30

- Update Runtime and WebUI with `sharkbay update`. A release bootstrap supports existing 1.0.0 installations, including migrated Macs. Installed projects, settings and service registration carry forward.
- Plain project folders use the same compact sidebar layout as repositories. Adding a project selects it immediately.
- Codex activity follows automatically continued turns. Web terminal takeover and reconnection preserve drafts, focus and input control.

## [1.0.0] — 2026-11-28

### Changed
- Runtime and WebUI ship as a standalone npm tarball. The optional Apple Silicon desktop app connects to that Runtime. Closing or updating Desktop leaves Runtime terminals running.
- Terminal observers can scroll, copy, and hide tabs locally while another client controls the terminal.

### Fixed
- The standalone Runtime and Desktop handle large control replies without disconnecting the desktop client.
- Observer terminals fill the available viewport, and Chinese terminal text stays visible at the right edge.

### Upgrade Note
- On 0.3.13 and earlier, install [0.3.14](https://github.com/SharkUI/SharkBay/releases/tag/v0.3.14) and complete its Runtime migration first. The migrated service uses the Runtime pinned by the bridge. Installations using the standalone 1.0.0 tarball also get the large-reply Runtime fix.

## [0.3.14] — 2026-11-25

### Upgrade Note
- Prepares existing macOS installations for the standalone Runtime and WebUI. Existing terminals can keep running while the app updates and the Runtime downloads.
- When prompted, finish active work, restart your Mac, and open SharkBay to complete the migration with your existing projects and settings.
- After the Runtime migration, SharkBay can offer the 1.0 desktop update when it becomes available.

## [0.3.13] — 2026-11-20

### Added
- The Codex prompt bar in the desktop app and WebUI shares one attachment picker. Choose or paste files, remove attachments from an individual draft, and send them with an optional prompt. PNG and JPEG files become visual attachments. Codex receives host paths for other files.
- Attach up to four files totaling 64 MiB per prompt. Each PNG or JPEG is limited to 8 MiB.
- Desktop General settings can hide the Island notification area independently of notification sounds.

### Fixed
- Paste clipboard images directly into the Codex terminal in the WebUI.
- Submit Codex prompts with a single Enter press while preserving line breaks.
- Refresh the Tasks view when switching projects in the WebUI.

### Upgrade Note
- Finish active terminal work and explicitly stop the previous shared runtime before starting this version. Updating or reopening the desktop app alone can reuse an older runtime.
- Requires macOS 13 Ventura or later on Apple Silicon (arm64).

## [0.3.12] — 2026-11-18

### Added
- Add existing host project folders or clone repositories directly from the WebUI using the same runtime commands as the desktop app.
- The WebUI folder picker groups parent/home navigation and path entry in one toolbar, with a scrolling folder list and fixed Cancel/Confirm actions. Dark themes and short viewports are supported.

### Changed
- Local and LAN browsers can open `http://<host-ip>:17777/` directly without a connection grant or session cookie. Command-line startup and connections to an existing daemon print ordinary addresses.
- Host/Origin checks, command validation and terminal control ownership remain enforced. Other networks still require authorization; revoking grants/sessions does not revoke local/LAN network trust.

### Fixed
- The controlling renderer answers terminal queries while the runtime's headless emulator replies only when no controller is attached, avoiding duplicate input to interactive coding-agent CLIs.

### Upgrade Note
- Finish active terminal work and explicitly stop the previous shared runtime before starting this version. Updating or reopening the desktop app alone can reuse an older runtime and will not activate these changes.
- Reachable devices on local/private networks can operate host projects and terminals. Limit access to the host network and port accordingly.
- Requires macOS 13 Ventura or later on Apple Silicon (arm64).

## [0.3.11] — 2026-11-18

### Fixed
- Agent status now consistently attributes hook, terminal and transcript events to the right session, preserves explicit completion and approval outcomes, and rejects stale updates.
- The desktop shows its loading window before runtime initialization completes; slow or failed Telegram initialization no longer delays the workspace. Startup phase timing is recorded for diagnosis.
- All browser API and WebSocket access, including local and LAN clients, requires a host-issued connection grant and session cookie. Revoking access also rejects in-flight commands and disconnects sessions.
- Managed task, artifact and protocol writes reject unsafe paths; linked Git worktrees support protocol installation and team synchronization without changing the user's staging area.
- Job cancellation and timeouts, CodeGraph process cleanup, plugin cache invalidation, and token-usage persistence handle failure and shutdown more reliably.
- Telegram approvals and terminal takeover are bound to the correct user, message and turn; polling cancellation, background errors and output retention are bounded.
- Creating a file or folder no longer overwrites an existing item, and Git filenames containing Unicode, whitespace or control characters are parsed correctly.

### Changed
- macOS builds now require macOS 13 Ventura or later.
- Updated Electron and build dependencies, removed unused plugin and pricing modules, and separated isolated tests from host and full-runtime integration tests.
- Desktop builds clean obsolete compiled modules before packaging. CodeGraph remains manually triggered.

### Upgrade Note
- Finish active terminal work and explicitly stop the previous shared runtime before starting this version. Updating or reopening the desktop app alone can reuse an older runtime and will not activate these fixes.
- Direct unauthenticated LAN access from 0.3.8–0.3.10 has been removed. Open a fresh host-issued browser connection link after upgrading.

## [0.3.10] — 2026-11-17

### Fixed
- Starting Review from a project now resolves `local:` and `file:` project URIs before accessing the filesystem, preventing an `ENOENT` error beneath the packaged application directory. Native paths and configured-project boundaries remain supported.

### Upgrade Note
- Finish active terminal work and explicitly stop the previous shared runtime before starting this version to activate the Review fix. Updating or reopening the desktop app alone reuses an existing runtime.

## [0.3.9] — 2026-11-17

### Fixed
- WebUI initial loading no longer downloads an unminified, uncompressed JavaScript bundle. Production builds now minify assets, and the runtime serves gzip to browsers that accept it.
- Content-hashed static assets are cached for repeat visits; entry HTML and API responses stay fresh across upgrades.

### Upgrade Note
- Finish active terminal work and stop the previous runtime before starting this version to activate compressed static responses and caching. Updating or reopening the desktop app alone reuses an existing runtime.

## [0.3.8] — 2026-11-17

### Changed
- Local and LAN browsers can open the WebUI directly without a one-use connection link or session cookie.
- Interactive runtime startup prints plain local and LAN addresses.
- Host, Origin and terminal control checks remain enforced; non-LAN clients retain the existing authorization requirement.

### Fixed
- LAN terminals reconnect without requiring a new connection link, and authorization expiry or revocation does not interrupt LAN sessions.

### Upgrade Note
- Finish active terminal work and stop the previous runtime before starting this version to activate direct LAN access. Updating or reopening the desktop app alone reuses an existing runtime.

## [0.3.7] — 2026-11-17

### Added
- The WebUI accepts direct LAN IPv4 connections with one-use browser authorization. Interactive runtime startup prints both local and LAN connection links.

### Changed
- The standalone WebUI and app-started runtime use fixed port `17777` by default, while explicit port overrides remain supported.
- The runtime listens on all IPv4 interfaces. Host and Origin checks remain enforced for HTTP commands and WebSocket connections.
- Project start launchers use a compact three-column layout.

### Fixed
- WebUI commands work over LAN HTTP without requiring the secure-context-only `crypto.randomUUID()` API.
- Copy URL and Copy Path work over HTTP when the Clipboard API is unavailable, and failed copies report an error.

### Upgrade Note
- Finish active terminal work and explicitly stop the previous runtime before starting this version to activate the fixed port and LAN listener. Updating or reopening the desktop app alone reuses an existing runtime.
- Other devices need a fresh connection link and network access to the host port. Project development URLs are not rewritten or proxied, and custom domain access is not included.

## [0.3.6] — 2026-11-15

### Added
- A shared local Node runtime lets the macOS app and browser WebUI connect to the same projects and live terminal sessions. Closing the desktop client leaves terminals running; each terminal has one controller and read-only observers.
- The WebUI supports phones and tablets with full-screen project navigation, touch terminal keys, and an input area that stays visible while observing or reconnecting.

### Changed
- Packaged applications include the Node runtime and its production dependencies, so browser access and terminals work without a separate Node installation.

### Fixed
- Terminals synchronized to another client use the current theme, color scheme, and font settings instead of initial defaults.
- Terminal snapshots reset ANSI parser and color state in output order, preventing stale colors during attach, resize, or takeover.
- Closed browser tabs are removed reliably, and the WebUI restores its project sidebar correctly.

### Upgrade Note
- When upgrading from the previous desktop-owned backend, finish active work and quit the old app before opening this release. Shared-runtime sessions keep running when the new desktop client closes; use the explicit runtime stop action when you want to end them.

## [0.3.5] — 2026-11-13

### Added
- Agent-initiated Artifacts can asynchronously create a self-contained HTML deliverable for a task, open it in the built-in browser, and notify the originating agent when ready.
- A sidebar keep-awake control offers Off, On, and Auto modes; Auto keeps the Mac awake while an agent is working.

### Changed
- Island waits three seconds for a stable stopped or approval state before automatically expanding, reducing transient notifications.
- The project list fades at its scroll edges.

### Fixed
- Codex completion banners supersede older progress indicators so finished turns stop showing as working, while fresh working hooks remain authoritative.
- App-generated Codex suggestion sessions no longer appear in the session list.

## [0.3.4] — 2026-09-17

### Added
- Projects with no open tabs now show direct Terminal and installed-Agent launchers plus GitHub, Harness, and Hooks readiness with setup actions.

### Changed
- New project workspaces remain available for setup and launch instead of opening an empty terminal automatically.

### Removed
- The legacy Site interface, generation pipeline, and Site-specific dependencies and tests have been removed. Existing generated Site output remains untouched.

## [0.3.3] — 2026-09-16

### Added
- Automatic application updates check GitHub Releases at startup and every four hours, download newer stable versions in the background, and install on restart or normal quit. The app menu includes manual update checking, with download progress and retry controls in the sidebar.

### Changed
- The GitHub sidebar shows the three newest open issues and pull requests, with separate total counts and links to the complete lists.

### Upgrade Note
- Versions before 0.3.3 need one manual installation of this release to enable automatic updates for future releases.

## [0.3.2] — 2026-08-22

### Added
- A project-local semantic interface design skill now guides UI and interaction work from stable user mental models through rendered verification.

### Changed
- Reasonix replaces CodeWhale throughout agent detection, installation, launch options, product icons, Task Protocol bootstrap, session restore, Review selection, and status hooks. Reasonix support includes YOLO mode and preserves existing user hook configuration.
- Persistent runtime overhead is lower through active-repository sync limits, coalesced teamwork syncs, throttled terminal working-directory inspection, selected-project-only refresh, and reduced island animation frame rates.

### Fixed
- Codex task sessions now use the exact launch-scoped session identifier, improving task ownership links and restored-session targeting.

## [0.3.1] — 2026-07-15

### Added
- Agent-initiated Review orchestration can launch an asynchronous read-only reviewer, show it in a background Review tab, validate its report, and notify the originating agent terminal. Review supports any installed agent and precisely reconnects to live or restored task owners.
- An optional General setting keeps the Mac awake while at least one SharkBay agent terminal is working.

### Changed
- Runtime overhead is lower through visibility-aware workspace, task, session, and diagnostics refresh; adaptive transcript polling; delayed token usage backfill; and reduced terminal cwd inspection.
- Packaged app contents are smaller, terminal appearance settings persist, and local `npm run pack` builds skip code signing.
- Active task status is easier to distinguish, and agent terminal tabs show the newest linked task title.

### Fixed
- OpenCode and CodeWhale Review sessions submit delayed bootstrap prompts reliably with agent-specific timing.
- Task detail Review and Create artifact actions now use matching typography.

## [0.3.0] — 2026-07-06

### Added
- One-line install via Homebrew: `brew install --cask SharkUI/tap/sharkbay`.

### Changed
- macOS builds are now code-signed with a Developer ID Application certificate and notarized by Apple, so SharkBay launches without Gatekeeper warnings on any Mac.

## [0.2.9] — 2026-07-05

### Added
- Prompt history recall now searches the active terminal for robust prompt fragments, making recalled prompts easier to locate even when agent output wraps or adds leading gutters.
- Terminal tabs show a floating scroll-to-bottom button when you are far above the latest output.

### Changed
- Read-only GitHub remotes can install SharkBay Task Protocol in local-only mode, with clearer wording around local-only protocol behavior.

### Fixed
- Built-in browser links that request a new window now open as new internal browser tabs instead of the system browser.
- Built-in browser pages on local/private HTTPS hosts can continue through certificate errors, improving self-signed NAS and development service access while keeping public-host certificate checks intact.
- Kiro terminal approval detection now waits for settled live approval footer output, avoiding false positives from replayed scrollback or incidental text.
- Codex session id parsing handles helper output more reliably.

## [0.2.8] — 2026-06-30

### Added
- Telegram remote control: operate your SharkBay agent sessions from a self-hosted Telegram bot. Add a BotFather token in Settings → Telegram and pair your account, then from Telegram: `/sessions` to attach to an open session, `/resume` to restore a past one, `/new` to start a fresh session (pick project → agent), and `/tasks` to read the session's task records. Chat with the agent with live progress, a typing indicator, and inline approval buttons; replies and task docs render as Telegram markdown, with clean answers reconstructed from agent transcripts (Kiro, Claude, Codex).
- In-tab search: Cmd+F finds within terminal and browser tabs, with a popover showing match count, navigation, and per-tab state.
- Agent tab restore across app restarts: terminal and agent tabs are preserved and restored on relaunch.

### Changed
- Island auto-expands on attention states and auto-collapses while you keep working; clicking an island session clears its stopped/approval indicator.

### Fixed
- Task context menu and Review submenu no longer clip at the right screen edge.
- Restored agent tabs keep their titles and stay "unknown" until activity.
- Cleaner development shutdown with no orphaned process.

## [0.2.7] — 2026-06-21

### Added
- Task Artifact action: generate self-contained HTML artifacts from tasks and record them back into task files
- Task artifact and review indexes in the local knowledge site
- Remote repository cloning from the Add Project modal
- In-app Share button for local artifact and site HTML pages

### Changed
- Default appearance now uses the Morning theme and macOS packaging uses the Morning app icon
- Add Project and task detail views have tighter typography, layout, and dialog controls
- Browser column minimum width is now 360px for more stable embedded page layouts
- Task Share terminology has been renamed to Artifact, with synced task artifacts shown alongside local task records
- README now links to the SharkBay website

### Fixed
- Agent terminals stay pinned to the bottom briefly after prompt submission while CLI output redraws
- Share button icon is clearer and more legible

## [0.2.6] — 2026-06-18

### Added
- Read-only task review: right-click a task to launch a review agent session (using the task's own agent or another installed one) that writes its report to `.sharkbay/reviews/<taskTag>-<code>.md` without joining the task protocol

### Changed
- Codex launch option replaces the Skip approval toggle with YOLO mode (`--yolo`, bypassing approvals and sandbox) and warns to use an isolated environment

### Fixed
- Project icons resolve from monorepo workspace package directories (e.g. `web/public/icon.png`) instead of falling back to the default icon
- Stale persisted launch flags no longer offered by an agent are filtered out, fixing Codex rejecting conflicting approval flags

## [0.2.5] — 2026-06-15

### Added
- Git panel now shows GitHub open pull requests, open issues, and latest release when `gh` is installed and authenticated
- Island status-change sounds for agent completion and approval transitions
- General settings for separate agent completion and approval sound toggles, including preview buttons

### Changed
- CodeGraph indexing is now maintained automatically: unindexed local Git projects initialize on selection, and dirty worktree changes sync after a 5-minute debounce
- Repository details include the latest GitHub release tag when available

### Fixed
- Packaged app can find `gh` from GUI-launched PATHs and lets `gh` find `git`
- Dock click restores the hidden main window while the island window is still visible
- Clicking the island no longer surfaces the main window on macOS unless a session is explicitly selected
- Restored/resumed agent sessions pick the latest matching status for island and tab indicators
- Stopped agent state clears when the user interacts with the terminal or prompt input
- SharkBay shells opt out of the Kiro wrapper by exporting `PROCESS_LAUNCHED_BY_Q=1`

## [0.2.4] — 2026-06-10

### Added
- App update hint: check GitHub latest release on startup; show subtle bottom-left link when a newer version is available for 48+ hours

### Changed
- Delay auto-clear of stopped/approval state by 300s on tab/window focus; prompt input cancels the timer and clears immediately

## [0.2.3] — 2026-06-08

### Added
- Island overlay: macOS Dynamic Island–style floating notch displaying live agent session states
- Animated shark mark with glow ring driven by session state
- Per-session prompt history with persistence for agent sessions
- Appearance settings with Theme, Color Scheme (526 options), and Font sub-tabs
- CJK font support with system-installed font filtering
- shell:openExternal IPC for terminal URL context menu
- Harness bootstrap prompt appends system locale language instruction
- Detect Kiro approval state from terminal output
- CodeGraph cancellable job lifecycle with detached process groups
- Incremental transcript indexing via size+mtime skip for token usage

### Changed
- Rename session states: idle→stopped, attention→approval, awaiting→unknown
- Attention (red) glow animation speed increased by 100%
- Island expanded panel removes sessions header, count, and divider
- Font tab simplified to list + preview layout with keyboard navigation
- Filter Kiro sub-agent sessions from Sessions tab
- Project status pill derived from agent tab lights
- Prompt history max length increased from 200 to 10000 chars
- CodeGraph auto-init gated behind opt-in setting
- Disable dock badge and bounce notifications

### Fixed
- Island transparent areas pass through mouse events correctly
- Preserve attention/idle state when SharkBay loses window focus
- Prompt history persists on quit, uses hook session id for agent history
- Font preview uses local state for immediate rendering
- Deduplicate prompt history recording
- Pass hookSessionId through restore flow for immediate history load
- Re-resolve terminal mapping when session is re-restored
- Cancel CodeGraph jobs before killing core on app exit
- Active-tab auto-clear of stopped/approval state re-enabled

## [0.2.2] — 2026-06-05

### Added
- Cursor CLI support with detection, hook connector, bootstrap injection, session restore, and settings panel entry
- New Worktree project context-menu action for creating a branch worktree and registering it as a SharkBay project
- Terminal bottom input history with separate shell and shared agent history buckets per project
- Command+T shortcut for opening a new shell terminal tab in the current project
- Drag reordering for terminal tabs

### Changed
- Bottom prompt input forwards leading slash commands directly to active agent terminals
- Reduced spacing around the Projects sidebar header
- Removed legacy harness entry-block uninstall cleanup code

### Fixed
- IME composition Enter no longer submits the bottom prompt input
- Files panel refresh now preserves expanded folder children after create, delete, and rename operations
- Cursor hook mapping keeps before* hook events as tool-start activity
- `.deepseek/` local files are ignored and no longer tracked

## [0.2.1] — 2026-05-31

### Added
- Sessions detail panel for browsing and restoring agent sessions per project
- Hook-based agent status system (working/idle/attention indicators)
- Bottom prompt input bar for agent CLI terminals
- OpenCode hook connector via JS plugin
- Auto-derive session title from first meaningful user prompt
- Session model version display for Claude, Kiro, and Gemini
- Right-click context menu in file tree panel
- Init action prompts in Sessions, Git, and Files detail panels
- Protocol install without git; team sync gated on GitHub remote
- AGENTS.md bootstrap support for directing agents to project conventions
- GitHub avatar caching in localStorage

### Changed
- Rename DeepSeek to CodeWhale
- Require protocol file for bootstrap injection
- Remove agent CLI download shortcut
- Remove terminal status fallback

### Fixed
- Hook PID-based session→tab resolution replacing heuristic tab mapping
- Stable socket path to survive app restarts
- Stale session silent expiry instead of emitting idle
- Idle dot suppression on active tab
- Active tab idle excluded from project pill aggregation
- Tab focus clears idle dot correctly
- Per-session status dot on agent tabs
- Session-id injection skipped when command has --resume
- Terminal input bar growth no longer triggers terminal redraw
- Bottom input focus maintained on tab switch
- Codex hook config schema
- Kiro hooks installed into agent config instead of settings.json
- Kiro tools wildcard included in sharkbay agent config
- Gemini nested hook format and CodeWhale session restore match
- Session model label formatting
- Local-only install identity resolution preventing harness drift
- .sharkbay exclude entry added when git appears after protocol install

## [0.2.0] — 2026-05-28

### Added
- Dock badge count and bounce for projects needing attention
- `--trust-all-tools` launch option for Kiro CLI

### Changed
- Rename Teamwork to Task Protocol across documentation and source

### Removed
- Remote machine (SSH) functionality
- Stack detail panel and unused profiles IPC bridge

### Fixed
- Startup flash: defer window.show, parallelize scan, fix terminal toolbar layout

## [0.1.1] — 2026-05-28

### Added
- CodeGraph project indexing support with init, PATH handling, and gitignore management
- Token usage tracking with SQLite storage and detail window
- Agent CLIs settings panel with install, launch options, and permission flags
- Task session restore affordance
- DeepSeek, Kiro, Qwen, and OpenCode session id support

### Changed
- Switch PTY to @lydell/node-pty with Bun runtime fallback
- Upgrade command-path resolver to load PATH from user's login shell
- Redesign settings to Codex-style layout with SVG theme cards
- Rename bundled plugin metadata
- Release under GPLv3

### Fixed
- BrowserView bounds under zoom
- nvm command discovery (PR #11)
- Token usage cache accounting
- Restored session id lookup
- Agent launch: quote command path separately from flags
- Renderer minification crash with xterm.js
- opencode launch with delayedBootstrapPrompt

## [0.1.0] — 2026-05-09

Initial public release. macOS workbench for multi-agent vibe coding with support for Claude Code, Codex, Gemini, Kiro, DeepSeek, Qwen, and OpenCode.
