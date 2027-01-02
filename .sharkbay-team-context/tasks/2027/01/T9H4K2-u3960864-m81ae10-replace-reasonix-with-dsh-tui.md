---
kind: sharkbay_task
taskId: T9H4K2-u3960864-m81ae10
taskTag: T9H4K2
mode: task
title: 将 Reasonix 支持替换为 dsh-tui
status: completed
actor: SharkUI
githubUserId: 3960864
machine: 81ae10
agent: Codex GPT-6
sessionId: 01a2d4f7-324b-7833-b0b5-2a6930689cd2
branch: main
createdAt: 2027-01-02T05:56:08Z
updatedAt: 2027-01-02T06:06:25Z
completedAt: 2027-01-02T06:06:25Z
---

## Summary
已将 Reasonix 替换为 dsh-TUI，支持命令检测、安装、任务启动、Review、Artifact、原生会话恢复及可关闭的终端状态上报。

## Files
- README.md
- docs/execution-target-profiles.md
- docs/product.md
- docs/tasks.md
- docs/testing.md
- src/core/core-service.ts
- src/main/agent-clis.ts
- src/main/harness.ts
- src/main/hooks/bridge.ts
- src/main/hooks/connectors/reasonix.ts
- src/main/hooks/session-launch.ts
- src/main/terminal.ts
- src/plugins/bundled/agent-detector.ts
- src/renderer/App.tsx
- src/runtime/agent-runtime.ts
- src/runtime/application-runtime.ts
- src/shared/agent-session-restore.ts
- src/shared/session-hooks.ts
- tests/agent-session-restore.test.ts
- tests/artifact-runs.test.ts
- tests/harness.test.ts
- tests/hooks-connectors.test.ts
- tests/install-tool.test.ts
- tests/reasonix-hooks.test.ts
- tests/review-control-server.test.ts
- tests/review-runs.test.ts
- tests/terminal-bootstrap.test.ts
- tests/web-runtime-integration.test.ts
- src/main/project-setup.ts
- tests/agent-detector.test.ts
- tests/terminal.test.ts
- .sharkbay/harness/agent-session-id.sh
- .sharkbay/harness/managed-files.json

## Work
- 已查阅 R9X4K7-u3960864-m81ae10、D7N4K8-u3960864-m854bf2、B7Q4M9-u3960864-m854bf2，确认涉及检测、安装、终端、会话、Hooks 和后台任务。
- 对照 O7S4K2-u3960864-m81ae10 和 dsh-TUI 0.22.2 发布包，采用交互模式 -- 提示、DSH_SESSION_ID 和 --resume <id>，沿用 OSC 7501 状态并保留开关。
- 已替换检测、安装、图标、Bootstrap、会话恢复和状态配置，移除原连接器。参考 F7K3T9-u3960864-m81ae10，隔离父进程的 DSH 会话变量。
- 已迁移 Review、Artifact、安装和恢复测试，保留共享 Hook 桥接隔离测试，新增 dsh-TUI 原生状态与关闭开关的 Web Runtime 集成用例。
- 本地受管脚本仍为旧版，按已记录指纹仅更新 agent-session-id.sh 及其对应指纹，保留现有 protocol.md。
- README 已注明安装包和上游运行要求。本机未全局安装 CLI，未登录或调用模型。

## Verification
- 在临时目录运行 @deepseek-harness-tui/dsh-tui 0.22.2 的 --version 和 --help，检查 DSH 0.4.0-rc.2 shell 环境实现。
- 默认 Node 24 与现有 better-sqlite3 ABI 不匹配，参照 N8K4V7-u3960864-m81ae10 使用 Node 22.23.5。npm test 705 项通过，npm run test:integration 并行时 Kiro 超时，单独重跑 29 项通过。npm run build 通过。真实 0.22.2 启动器配合隔离 DSH 测试替身验证首次提示与按 ID 恢复。
- npm run test:host 曾出现临时脚本超时，隔离环境及默认 zsh 重跑均通过 53 项。npm run typecheck、git diff --check、本地受管脚本 ID 测试和活跃文件残留检查均通过。

## Notes
- 保留历史审计、发行记录和用户本地配置。
