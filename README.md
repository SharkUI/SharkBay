<p align="center">
  <img src="resources/shark.png" width="128" height="128" alt="SharkBay icon">
</p>

<h1 align="center">SharkBay</h1>

<p align="center">
  <strong>GitHub-native workbench for multi-agent development</strong>
</p>

<p align="center">
  <a href="https://sharkbay.xyz">sharkbay.xyz</a>
</p>

<p align="center">
  <img src="docs/screenshot.png" width="720" alt="SharkBay screenshot">
</p>

## Install SharkBay

### macOS desktop

On a new installation, install the Runtime below and start it before opening
the desktop app. Download [the latest SharkBay release](https://github.com/SharkUI/SharkBay/releases/latest)
for macOS 13 Ventura or later on Apple Silicon (arm64), or install the desktop
app with Homebrew:

```bash
brew install --cask SharkUI/tap/sharkbay
```

### Upgrade from 0.3.x

On 0.3.13 or earlier, manually install and open [0.3.14](https://github.com/SharkUI/SharkBay/releases/tag/v0.3.14)
first. On 0.3.14, let the Runtime finish downloading in the background. When
SharkBay says it is ready, finish active work, restart your Mac, and reopen
SharkBay to complete the migration. Your projects and settings carry over, and
the migrated Runtime includes Node.js. Once migration is complete, the app
offers the 1.0 desktop update. Complete these steps before using `brew upgrade`
to replace an older desktop app.

### Standalone Runtime + WebUI

The standalone npm package targets macOS and Linux on x64 or arm64 with Node.js
22.12+ in the 22.x series. Install the package from the GitHub Release and
start it with:

```bash
npm install -g https://github.com/SharkUI/SharkBay/releases/latest/download/sharkbay-runtime.tgz
sharkbay serve
```

Open `http://127.0.0.1:17777/`. Use `sharkbay service enable` to run it in the
background and start it at login, or `sharkbay service disable` to stop it and
disable login startup. Use `--lan` with `serve` or `service enable` to make the
workbench available on a trusted local network. Reachable devices on that
network can operate host projects and terminals.

### Update Runtime and WebUI

Run `sharkbay update` from a terminal outside SharkBay. It checks the latest stable
GitHub release, verifies the download and restarts an idle registered service.
Finish open SharkBay terminals first. If you use foreground `sharkbay serve`,
stop it before updating and start it again afterwards. Refresh browser tabs to load the new WebUI.

For a 1.0.0 installation or a migrated Mac without a `sharkbay` command on
PATH, run the official updater from the release:

```bash
curl -fsSL https://github.com/SharkUI/SharkBay/releases/latest/download/sharkbay-update.sh | sh
```

The updater preserves the service's profile, configuration, port and LAN setting.
On a migrated Mac it uses the bundled Node installation. Desktop continues to
check its own update channel. See the [changelog](CHANGELOG.md) for release details.

## Features

### Shared Runtime and Browser Access

The macOS app and WebUI connect to one local Node runtime. One client controls each terminal while others observe. Closing the desktop client leaves sessions running, and you can take control from another connected client.

The WebUI adapts to phones and tablets with full-screen project navigation, touch terminal keys, and preserved input drafts across reconnects.

The npm CLI listens on loopback at port `17777` by default. With `--lan`, open `http://<host-ip>:17777/` on another device on the trusted network. The older bundled Runtime listens on all IPv4 interfaces by default. Host and Origin checks apply on both paths.

### Multi-Agent Support

Launch and manage multiple AI coding agents from one workspace.

Supported agents: **Claude Code** · **Codex** · **Gemini** · **Kiro** · **dsh-TUI** · **Qwen** · **OpenCode** · **Cursor CLI**

For [dsh-TUI](https://github.com/ccch1mneyyy/dsh-TUI), SharkBay detects `dsh-tui` or `dst`. Its install action installs both `@deepseek-ai/dsh` and `@deepseek-harness-tui/dsh-tui`. Check the [Node.js and pnpm requirements](https://github.com/ccch1mneyyy/dsh-TUI/blob/main/docs/getting-started.en.md) before first launch.

### Agent Status

Real-time hook-based status indicators (working/stopped/approval) — see what each agent is doing without switching terminals.

### Island Overlay

macOS Dynamic Island–style floating notch displaying live agent session states with animated shark mark and glow ring — always visible, click-through transparent areas.

### Appearance

Theme, color scheme (526 options), and font customization — including CJK fonts with instant preview and keyboard navigation.

### Bottom Prompt Input

Dedicated input bar at the bottom of agent terminals for composing prompts with comfortable editing, slash-command forwarding, and project-scoped history.

### Multi-Project Workspace

Manage local projects in a unified sidebar. Add, remove, and switch between repositories instantly.

Create a new branch worktree from a project context menu and register it as a SharkBay project in one step.

### Terminal Tabs

Open a new shell tab with Cmd+T, keep per-project tabs alive, and reorder terminal tabs by dragging.

### GitHub-Compatible Task Protocol

Project-local `.sharkbay` harness with Markdown task records, synced through a GitHub remote branch. Works with any agent that reads files.

### Sessions

Browse all agent sessions per project — see model versions, auto-generated titles, and restore any previous session with one click.

### Team Context Sharing

Task records provide shared context across agents and team members, synced through a GitHub remote branch.

### Integrated Browser

Embedded browser tabs for local dev servers and web URLs, right next to your terminals — no app-switching.

### Dev Environment Quick Launch

Auto-discovers `dev` / `dev:*` scripts from `package.json` and Python CLI web commands. Start and stop services without leaving the workbench.

### Git at a Glance

Branch name, dirty state, changed files, and recent reflog activity — all visible in the project panel without running commands.

### Quick File Editor

Built-in CodeMirror editor with syntax highlighting for 20+ languages. Open, edit, and save project files in tabs — Cmd+S to save, dirty state tracking, 5 MB file support.

## Documentation

- [Product notes](docs/product.md)
- [Architecture](docs/architecture.md)
- [Development guide](docs/development.md)
- [Testing](docs/testing.md)
- [Release and packaging](docs/release.md)
- [Task Protocol](docs/tasks.md)
- [Agent guide](docs/agents.md)
- [Roadmap](docs/roadmap.md)

## Tech Stack

Electron · React · TypeScript · Vite · xterm · @lydell/node-pty · CodeMirror

## Development Requirements

- macOS
- Node.js >= 22.12
- Git
- `gh` CLI (only for team context sync)

Coding-agent CLIs use your existing local installations and accounts. GitHub remains the identity and collaboration system for task-context sync.

## Development

```bash
npm install
npm run dev
```

## Checks

```bash
npm run typecheck
npm test
npm run build
```

## Packaging

```bash
npm run pack    # unpacked app for smoke testing
npm run dist    # distributable macOS artifacts in release/
```

## License

SharkBay is licensed under the GNU General Public License v3.0 only. See [LICENSE](LICENSE).
