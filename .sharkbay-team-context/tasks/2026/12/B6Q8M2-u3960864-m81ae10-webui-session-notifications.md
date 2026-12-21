---
kind: sharkbay_task
taskId: B6Q8M2-u3960864-m81ae10
taskTag: B6Q8M2
mode: task
title: WebUI 标题为每个 Agent 会话显示状态方块
status: completed
actor: SharkUI
githubUserId: 3960864
machine: 81ae10
agent: Codex GPT-6
sessionId: 01a288ca-a901-79c2-a16e-de60424d9ed0
branch: main
createdAt: 2026-12-21T04:17:01Z
updatedAt: 2026-12-21T04:25:07Z
completedAt: 2026-12-21T04:25:07Z
---

## Summary
WebUI 标题在 SharkBay 后按优先级为每个打开的 Agent 会话显示 ▣、▪、▫ 或 ·。已热更新至 103，保留现有 favicon 和全部 3 个终端会话，未添加通知。

## Files
- .sharkbay/tasks/B6Q8M2-u3960864-m81ae10-webui-session-notifications.md
- src/renderer/App.tsx
- src/renderer/workflow.ts
- tests/renderer-workflow.test.ts
- docs/current-facts.md
- 103 的 ~/.sharkbay/install/webui-B6Q8M2/（旧入口、摘要清单、部署文件）
- 103 当前 Runtime 的 dist/renderer/index.html 和 assets/main-OTOyi5Qg.js

## Work
- 复核 T8B5Q3-u3960864-m81ae10、O7S4K2-u3960864-m81ae10 和 C9H4QX-u3960864-m81ae10。用 CodeGraph 定位 RuntimeStatus、isAgentAttention、focusTerminalSession 和标题数据来源，沿用现有 Agent 状态及 Island 的会话范围。
- 确认桌面浏览器原生通知需要安全上下文和用户授权。计划验证 Chrome 的 HTTP 局域网限制及回环地址访问，保留现有 Host 与 Origin 限制。
- 共用 Island 的已打开 Agent 终端列表，保留无状态终端，按关注、工作、完成、空闲排列 ▣ ▪ ▫ ·，排除普通 Shell。
- 用户明确只做标题方块，取消通知需求。未添加通知开关、扩展、权限请求或服务改动。保留每个 Agent 一格的显示和原有断线行为。
- 更新 docs/current-facts.md 及单测，复测三种 Agent 状态组合和断线恢复。
- 用户要求部署。复核 B6Q8M2-u3960864-m81ae10 与 T8B5Q3-u3960864-m81ae10，在 103 热更新方块版 WebUI，保留 Runtime、终端和原 favicon，不引入通知。
- 在 103 备份原入口，校验新 JS 在回环地址可读取后原子替换 index.html，保留旧资源。

## Verification
- 先添加多会话回归，在原逻辑下失败。修复后 renderer-workflow 8 项通过。隔离 Chrome 及本地 Runtime 在两个项目、三个 Agent、一个普通 Shell 触发状态变化，显示 SharkBay ▣▪▫，关掉 Agent 后恢复 SharkBay。
- 在 macOS Chrome 独立配置下仅获取权限状态。103 局域网 HTTP 不是安全上下文，返回 denied。本机回环地址返回 default，可请求授权。本地 17777 已被占用，未修改或重启任何服务。
- Chrome 用三个 Agent 和一个 Shell 复测。后台实时刷新为 SharkBay ▣▪▫，断开测试 WebSocket 后恢复 SharkBay，连接恢复后回到相同状态，关闭所有 Agent 后仅余标题。favicon 与原图一致。
- Node 22 三套类型检查、Vite 构建、95 个文件 716 项单测以及 git diff --check 均通过。
- 隔离重建 2e4a1d6 与当前工作区。103 现用入口和 4 个资源的 SHA-256 与前版相同，新构建与通过测试的本地产物一致。114 项定向回归和 git diff --check 均通过。切换前有 3 个终端。
- 正式 LAN 地址的 HTML、JS、CSS 和两张图片均与本地构建逐字节一致。Chrome 连接成功，favicon 正常。加载 103 的资源配合本地隔离终端验证后台多会话、断线清除、重连恢复、关闭会话和普通 Shell 不占位，显示 SharkBay ▣▪▫。
- 切换前后复核 Runtime PID 18285 及全部三个终端 PID 均保持不变，工作区差异摘要未变。

## Notes
- 排除普通 Shell 和其他非 Agent 标签。系统提醒避免包含提示词或终端输出。
- 仅本地工作区，未部署、未提交。
- 方块版已部署至 103，旧入口在 ~/.sharkbay/install/webui-B6Q8M2/index.before.html。已打开的页面刷新生效。没有提交或推送源码。
