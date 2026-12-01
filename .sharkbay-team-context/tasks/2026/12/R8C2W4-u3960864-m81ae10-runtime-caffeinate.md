---
kind: sharkbay_task
taskId: R8C2W4-u3960864-m81ae10
taskTag: R8C2W4
mode: task
title: 由 runtime 统一管理网页和 App 的防休眠开关
status: completed
actor: SharkUI
githubUserId: 3960864
machine: 81ae10
agent: Codex GPT-6
sessionId: 01a22fc2-74b8-7040-83d4-0938b3a7b3a5
branch: main
createdAt: 2026-12-01T06:04:08Z
updatedAt: 2026-12-01T06:11:58Z
completedAt: 2026-12-01T06:11:58Z
---

## Summary
macOS runtime 统一管理防休眠，网页与 App 的咖啡杯实时显示并切换同一 Off、On、Auto 模式，所有客户端关闭后继续按模式运行。

## Files
- electron/ipc.ts
- electron/preload.mts
- src/main/caffeinate.ts
- src/main/review-runs.ts
- src/renderer/App.tsx
- src/renderer/bridge/web-bridge.ts
- src/renderer/codex-input-state.ts
- src/renderer/types.ts
- src/runtime/agent-runtime.ts
- src/runtime/application-input.ts
- src/runtime/application-runtime.ts
- src/runtime/terminal-state.ts
- src/shared/application-api.ts
- src/shared/application-events.ts
- src/shared/caffeinate.ts
- src/shared/codex-input-state.ts
- src/shared/ipc-channels.ts
- src/shared/types.ts
- tests/codex-input-state.test.ts
- tests/ipc-channels.test.ts
- tests/runtime-startup.test.ts
- tests/web-runtime-integration.test.ts
- tsconfig.node.json

## Work
- 查阅 C8T4R9-u3960864-m81ae10 和 H6B3P8-u3960864-m464da1，沿用三模式和侧栏状态栏。
- 计划验证宿主生命周期、跨客户端切换和自动模式。
- 已接通共享配置命令、宿主状态快照与变更通知，迁移原生进程生命周期，沿用 Review、hook 和 Codex 终端屏幕工作状态。
- 依据既有的两种传输实现验证跨客户端同步，在隔离的测试配置内验证多个工作终端分别退出。

## Verification
- 通过三套 TypeScript 类型检查、完整构建以及 Node 22 上全部 25 项 runtime 集成测试。Node 24 与本机已有 SQLite 二进制 ABI 不兼容，切回匹配的 Node 22。
- Node 22 全部 714 项单元测试、51 项宿主测试通过，git diff --check 通过。
- 隔离配置的 Chrome 和 Electron 实测启动恢复 On、Chrome 切 Off、Electron 切 Auto、Chrome 再切 On。通过宿主 PID 核对两端退出后同一个 caffeinate 进程仍在，runtime 退出后释放。

## Notes
- 只在测试实例运行新版本，未重启用户正在使用的 runtime；本任务未生成提交。
