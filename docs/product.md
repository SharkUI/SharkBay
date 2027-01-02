# Product Notes

SharkBay is a lightweight GitHub-native development coordination tool for individuals and small teams using coding-agent CLIs across multiple repositories. GitHub remains its identity, permission and collaboration source; local state represents execution context. The default install provides a local runtime and browser workbench. The optional desktop app connects to that same runtime.

The [current facts table](current-facts.md) defines current behavior and separates implemented capabilities from historical proposals.

## Current Product Surface

- **Projects**: manually add project directories and remove them from the workspace.
- **Project list**: show repository icon, name, path or agent status, dirty state, running services, and terminal activity.
- **Terminal workspace**: keep per-project terminal tabs alive while switching projects and Settings.
- **Development services**: expose detected `dev` and `dev:*` commands as service pills.
- **Browser tabs**: open web URLs in embedded project browser tabs.
- **TASKS tab**: show task records, raw Markdown, and protocol issues that require attention.
- **Git tab**: show repository facts, dirty files, and recent reflog history.
- **Files tab**: lazily browse project files and edit and save supported text files in the built-in CodeMirror editor.
- **Settings**: manage configured projects, project status, and appearance theme.

## Project Discovery

SharkBay supports one project source: exact directories selected by the user. Configured projects are resolved, enriched with local metadata, and sorted by project name. Removing a project from the left project-card context menu or Settings removes only the SharkBay workspace entry, after confirmation.

## Task Protocol

On a new supported Agent launch, SharkBay prepares the local `.sharkbay` harness and injects a prompt to read its protocol. It restores missing managed files and upgrades verified official copies. The Tasks tab shows local changes that need a decision. Uninstalling in SharkBay disables automatic installation for that project on the host. Use Tasks to reinstall. Team sync connects in the background through the remote `sharkbay-team-context` branch when GitHub permissions allow it.

Task Protocol does not replace Git commits or code review. It gives humans and agents a compact local record of current work, verification, files touched, and future context.

SharkBay automatically registers status hooks when it launches a supported Agent CLI. Users can disable them per agent in SharkBay. The CLI’s own trust and settings still apply. SharkBay uses session configuration where available. dsh-TUI reports status directly through OSC 7501 in its terminal. Disabling status for dsh-TUI sets `DSH_TUI_PROGRAM_STATUS=0` for that launch. Kiro V3 gets one standalone hooks file, and Kiro V2 gets hooks in the selected profile or a SharkBay profile based on Kiro’s built-in default. OpenCode uses a session plugin where available and otherwise gets one auto-discovered user plugin.

## Product Boundaries

- Electron and WebUI are clients of the same local runtime; the standalone Runtime listens on loopback by default. When LAN access is enabled, devices on the trusted local network can operate host projects and terminals without a connection grant.
- The desktop app currently has an `1180px` minimum window width.
- It only operates on user-configured projects.
- Agent CLIs run in runtime-owned terminal sessions that clients can observe; disconnecting a client does not stop those sessions.
- It does not sync repository data unless a feature explicitly requires it, such as task protocol.
- It includes a focused text editor and terminal-based workflows; it does not implement a full IDE.
