---
kind: sharkbay_task
taskId: T8B5Q3-u3960864-m81ae10
taskTag: T8B5Q3
mode: task
title: 在 WebUI 标签页显示 Agent 工作状态和 SharkBay 图标
status: completed
actor: SharkUI
githubUserId: 3960864
machine: 81ae10
agent: Codex GPT-6
sessionId: 01a288ca-a901-79c2-a16e-de60424d9ed0
branch: main
createdAt: 2026-12-19T09:48:49Z
updatedAt: 2026-12-21T03:40:24Z
completedAt: 2026-12-21T03:40:24Z
---

## Summary
WebUI 标题显示跨项目汇总的红、蓝、绿状态点，favicon 复用圆形 SharkBay 图标。已热更新到 103，原有 Runtime 和 3 个终端均保留。

## Files
- .sharkbay/tasks/T8B5Q3-u3960864-m81ae10-webui-tab-status.md
- index.html
- src/renderer/App.tsx
- docs/current-facts.md
- src/renderer/workflow.ts
- tests/renderer-workflow.test.ts
- 103 的 ~/.sharkbay/install/webui-T8B5Q3/（入口备份、校验清单和部署文件）
- 103 当前 Runtime 的 dist/renderer/index.html、assets/main-BSl5yE9t.js 和 assets/shark-DRFE9LSb.png

## Work
- 复核 O7S4K2-u3960864-m81ae10、I6P8Q3-u3960864-m81ae10 和 M9R2QK-u3960864-m81ae10，使用 CodeGraph 定位 Agent 终端、项目状态和 Island 的数据流。沿用现有状态证据，保持桌面窗口标题。
- 核对 docs/agent-status.md，标题保留 SharkBay，图标固定采用默认 Morning 应用图标。正在确认多会话的点数及颜色。
- 检查现有资源，README.md 中明确标为 SharkBay icon 的 resources/shark.png 是 24 KB 圆形图标，沿用此资源供标签页显示，避免加载约 596 KB 的桌面版 Morning 图标。
- 按三色单点方案对所有项目的 Agent 终端汇总，按 App 的优先级显示，等待、阻塞与失败合并为红色，工作或监控蓝色，完成绿色。无有效状态或断线时恢复 SharkBay。
- 用共享 AGENT_STATUS_RANK 和 AGENT_STATUS_TONE 汇总终端已有显示状态。仅在 WebUI 连接且标题发生变化时写入状态标题，断开时清除点。更新文档及 renderer 工作流单测。
- 用户授权部署到 103。核对 T8B5Q3-u3960864-m81ae10、N4Q7C2-u3960864-m81ae10 和 K6T9Q3-u3960864-m81ae10。比对工作区与 103 的现用构建，备份后只更新前端，复查 Chrome 载入的标签页图标和状态。
- 在隔离目录重建 173d8cf 和含标题、图标的当前工作区。计划先添加新版静态资源，校验可读取后原子替换入口，保留旧 JavaScript 供已打开的页面使用。
- 在 103 备份入口和摘要清单，先校验新 JS 和 PNG，再原子替换 index.html。旧资源保留，未重启 Runtime。

## Verification
- Vite 已解析图标为独立 PNG，沿用带哈希的相对资源路径。
- 实现前 Chrome 中 PTY 发送 working，项目和标签均为蓝色，网页标题仍为 SharkBay。新增单测因缺少 webUiTitle 如期失败。
- 实现后针对性测试 114 项、全量 95 文件 716 项、三套类型检查、Vite 构建和 git diff --check 通过。构建只有已有主包较大的提示。
- macOS Chrome 加载本地隔离 Runtime 构建，favicon 可解码且与 resources/shark.png 字节一致。使用两个临时项目和真实 PTY 的 OSC 状态信号，验证工作、阻塞、恢复、混合状态、完成、窄屏、关闭会话以及普通 Shell。离线模拟未中断 WebSocket，改为主动断开测试连接后验证断线清除和重连恢复，未出现页面异常。
- 在同一 Chrome 窗口新开另一个标签页切到前台，验证原页面在后台仍能更新红、蓝、绿三种标题，切回后保留完成状态，关闭最后一个终端后恢复无点标题。
- 103 的 PID 18285 正在服务 3 个终端，现有 4 个静态文件与 173d8cf 构建完全一致。新版隔离构建与上次通过验证的产物逐字节相同，114 项针对性回归通过。
- 103 实际地址返回的入口、主 JS、CSS、两个 PNG 与工作区构建均逐字节一致。Chrome 连接正式地址正常，解码 512 × 512 的 SharkBay favicon，未接管用户终端，未出现页面错误。
- 在本地隔离 Runtime 中全页面拦截导致测试连接关闭。改为保留同版入口，直接从 103 加载全部静态资源，Chrome 后台标签正确切换 🔵 → 🔴 → 🔵 → 🟢，关闭最后会话恢复 SharkBay。未拦截的本地构建复测也通过。
- 切换前后 Runtime PID 18285 与 3 个终端 PID 一致。git diff --check 正常，源代码补丁摘要未变。

## Notes
- 仅修改 WebUI 显示，使用隔离的 Chrome 和本地测试环境。
- 标题将 App 的黄色等待与红色失败合并为需处理，未改 App 或 Island 现有映射。本地完成，未部署、未提交。
- 103 备份位于 ~/.sharkbay/install/webui-T8B5Q3/。已打开页面刷新后生效，未提交或推送源码。
