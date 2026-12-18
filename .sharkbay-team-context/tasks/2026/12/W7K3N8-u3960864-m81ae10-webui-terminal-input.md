---
kind: sharkbay_task
taskId: W7K3N8-u3960864-m81ae10
taskTag: W7K3N8
mode: task
title: 修复 WebUI 终端滚轮、选字与复制粘贴
status: completed
actor: SharkUI
githubUserId: 3960864
machine: 81ae10
agent: Codex GPT-6
sessionId: 01a288ca-a901-79c2-a16e-de60424d9ed0
branch: main
createdAt: 2026-12-18T10:57:21Z
updatedAt: 2026-12-18T12:04:01Z
completedAt: 2026-12-18T12:04:01Z
commits:
  - 27c8c40b1c97df452ac7451ae41e10ee23ddbcdc
  - 5b186425b12c76be2e2edd4d26df09a2fc242c3f
---

## Summary
修复 Linux 桌面 WebUI 的 Codex 滚轮翻页和松开左键自动复制，选区内 Ctrl+C 不会打断 Codex。已按用户要求将当前完整工作区（含共享防休眠）部署到 103，WebUI、Runtime 和桌面 App 均已切换到 1.0.1 工作区构建，相关改动已分两次提交并推送至 origin/main。

## Files
- src/renderer/App.tsx
- src/renderer/terminal-observer.ts
- scripts/verify-shared-runtime.mjs
- docs/current-facts.md
- 103 上 Runtime 1.0.0 的 dist/renderer/index.html 与 assets/main-BQoYAiDV.js
- 103 的 ~/.sharkbay/install/webui-W7K3N8/（入口备份、校验清单与备用完整包）
- 103 上 ~/Library/LaunchAgents/xyz.sharkbay.runtime.plist 与 ~/Library/Application Support/SharkBay/runtime-migration/ 的新 Runtime 和 profile.json
- 103 上 /Applications/SharkBay.app（完整桌面版）
- electron/ipc.ts
- electron/preload.mts
- src/main/caffeinate.ts
- src/main/review-runs.ts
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
- 已查 P6K9T4-u3960864-m81ae10、C6V2P8-u3960864-m81ae10、K7V4M2-u3960864-m81ae10、P3B7K2-u3960864-m81ae10、T4B9QX-u3960864-m81ae10，保留控制权、图片粘贴和终端回底部行为。
- 用 CodeGraph 定位 XTermSurface、createXTerm 与 bindTerminalObserver，计划分别验证普通回滚、全屏交互、复制粘贴和中断。
- 用户确认使用 Codex。已查 M8Q7K4-u0-m666b54、C8R4N7-u3960864-m81ae10 和 docs/current-facts.md，保留普通终端的应用鼠标处理、旁观模式及桌面控制权。
- 用临时项目、回环模型服务和真实 Chrome（覆盖 navigator.platform 为 Linux x86_64）复现。选择器、滚轮与终端快捷键将在共享运行时测试中覆盖。
- 在 Linux WebUI 的 Codex 终端复用 xterm 本地选区。控制端备用屏幕将垂直滚轮转换为 PageUp/PageDown，普通屏幕和观察端沿用本地滚动，Ctrl+C 只在有选区时交给浏览器。
- 补充 Ctrl+滚轮、横向滚动和触控板小幅滚动回归，并将 Linux 浏览器平台模拟移到刷新前，覆盖 xterm 初始化。docs/current-facts.md 记录交互约定。
- 将鼠标处理限定到 Linux WebUI 中标记为 Codex 的非粗指针终端，保持其他 CLI、Electron 和触屏原有策略。
- 用户希望选字即复制。已核对同步记录 W7K3N8-u3960864-m81ae10，沿用 Linux 桌面 WebUI Codex 范围。计划验证鼠标完成选择时只写一次剪贴板，保留选区和中断保护。
- 在活动的 Linux WebUI Codex 终端中记录左键选字，窗口收到松开事件后复用 copyText 复制非空文本。保留选区，失败显示原有错误提示，不因搜索高亮触发写入。
- 用户授权部署到 103。核对同步任务 W7K3N8-u3960864-m81ae10、P6K9T4-u3960864-m81ae10、U6M4R8-u3960864-m81ae10，隔离提取本任务两处前端改动，按现网版本验证基线，备份并原子切换 WebUI，不重启 Runtime。
- 复现 103 现用版本：7c905a6 的源码在临时目录撤去 2460f40 的侧栏改动，保留 A6P3K8-u3960864-m81ae10，入口、JS 和 CSS 逐字节匹配。
- 用户将部署范围扩大至所有工作区改动（含 R8C2W4-u3960864-m81ae10 的共享防休眠）。另打包 WebUI、Runtime 与桌面 App。103 有 2 个 Codex 和 1 个 Shell，正在确认可否中断后切换。
- 用户选择先热更新终端修复，完整工作区版本传到 103 但暂不重启。主机当前使用 1.0.0，PID 89564。已按 U9R4L7-u3960864-m81ae10 的构建方式在隔离目录打包完整 1.0.1 工作区快照。
- 103 已备份首页与原始文件摘要，旧资源保留。校验新增 JS 后仅原子切换 index.html。完整 Runtime 包已另传至 full/ 并在 103 验证摘要。
- 103 既有桌面测试包与初次目录构建均无 app-update.yml。改用 electron-builder ZIP 分发目标，启用项目的 desktop 更新源，不向 GitHub 发布。Electron 的 locale.pak 作为资源随框架封装，最终校验整个签名包。
- 用户确认已结束会话，授权重启 103 Runtime，继续完成全工作区版本切换。计划用自带更新器加载指定工作区包，保留旧 Runtime、服务配置与旧 App，核实原地址及新功能。
- 切换前再次核对无活跃终端，正常退出桌面进程，按 scripts/verify-runtime-update.mjs 的本地包加载方式将已校验的工作区归档交给 1.0.1 更新器。未更改公共发布渠道，保留原 Runtime 和 LaunchAgent、迁移记录备份。
- 完成桌面 ZIP 签名和 Apple 公证。103 备份旧 App 并启动新 App，清理临时构建与解包目录，保留可回退文件和完整包。
- 用户要求提交并推送 103 对应的工作区改动。复核 W7K3N8-u3960864-m81ae10 与 R8C2W4-u3960864-m81ae10，计划按共享防休眠与终端修复拆分提交并核对 origin/main。
- 分拆 App.tsx 中的两组改动，分别提交 Runtime 统一防休眠（27c8c40）及 Linux WebUI Codex 终端修复与回归（5b18642）。
- 已将两个提交从 main 正常推送到 SharkUI/SharkBay 的 main。

## Verification
- 本机隔离 PTY 中 Codex CLI 0.175.0 启用备用屏幕、全鼠标跟踪和 SGR 编码，xterm 自身没有历史行。
- 修改前，真实 Codex 收到 Esc 后仍使用备用屏幕。Chrome 拖动只发鼠标序列，复制得到空串。单次 -120 滚轮输入只发一个 SGR 事件，首屏行号未变，第二次才前移一行。PTY 单独验证 PageUp/PageDown 可直接前后翻页。
- 新增共享 Runtime 回归在修复前如期失败：拖选得空串，Ctrl+C 发送中断，粘贴为空，滚轮未触发翻页。其余已有 Chrome/Electron 断言通过。
- 修复后共享 Runtime Chrome/Electron 脚本通过。回环模型输出 90 行，真实 Codex 中断后 Chrome 滚轮令首行 84 → 77 → 84，拖选可读、中文多行粘贴仅一次，无选区 Ctrl+C 发送中断。
- Node 22 类型检查通过。首轮单测 713/714，teamwork-mirror 临时目录事件等待超时，单独重跑该文件 5/5 通过，待全量复测。
- 真实 Codex 与隔离 Chrome 复测：触控板小幅累积、缩放和横向手势、剪贴板 PNG 附件正常。切换到旁观时滚轮无输入、可拖选，接管后可翻页、选字。
- 全量重跑单测 95 文件 714 项通过，Node 22 类型检查、完整构建、共享 Runtime Chrome/Electron 脚本与 git diff --check 通过。构建仅报告已有主包体积警告。
- Codex --no-alt-screen 临时检查第一次拖到滚动后的空行，按新行坐标重测已通过。滚动本地历史没有写入 PTY。
- 最终版本的类型检查、Vite 构建、隔离 Chrome/Electron 共享 Runtime 回归和差异检查通过。截图重定向至测试临时目录，既有验证文件未覆盖。
- 追加自动复制断言在修改前失败，松开左键后浏览器还没有写入选区。
- 自动复制回归通过，单击、拖动过程中无写入，松开后写入一次。Chrome 与真实 Codex 测试在隔离剪贴板模拟下覆盖双击、重复选同一内容、终端外松开、无 Clipboard API 的 HTTP 回退与权限拒绝。拒绝时选区保留，Ctrl+C 未发送中断。
- 自动复制改动后 Vite 构建、共享 Runtime Chrome/Electron 回归、类型检查、714 项单测及 git diff --check 通过。未操作真实 Ubuntu 桌面或系统剪贴板，未部署、提交。
- 纯终端版隔离类型检查、构建通过。首次共享 UI 验证在既有 Electron 中文行宽断言超时，待复查。
- 第二次纯终端构建验证通过中文行宽和观察端断言，但接管 UI 等待超时。继续通过隔离 HOME 与真实 Codex 复核。
- 纯终端版真实 Codex 0.175.0 和 Chrome 模拟 Linux 通过翻页、HTTP 复制回退、拒绝权限、双击、选区外松开和粘贴中断检查。临时脚本给窗口布局多留 800 ms 后原有 Electron 与 Chrome 全部断言通过。
- 103 LAN 的入口和全部引用资源与热更新构建一致。独立 Chrome 加载 main-BQoYAiDV.js、WebSocket connected，未接管任何终端。切换前后 4 个 PTY PID 相同，后续复查原先 3 个会话均在，Runtime PID 89564、Desktop PID 8946 没有变化。
- 完整快照与工作区的全部跟踪差异和新增文件一致。Node 22 构建、25 项集成测试、51 项宿主测试通过。103 上的 1.0.1 Runtime 归档 SHA-256 与本地一致，含完整 WebUI 的 main-0FHKkNXr.js，未启动。
- 103 的 terminal.list 已返回 0 项。完整桌面 ZIP 构建的 app-update.yml 与正式 1.0.1 渠道相同，ASAR 中的 WebUI、IPC 与 preload 均与工作区构建一致。
- 新 Runtime PID 33777，LaunchAgent、原 profile 和配置文件路径、LAN 17777、进程可执行路径及归档回执一致。103 首页、JS、CSS 和图片逐字节匹配完整构建。隔离 Chrome 已连接，防休眠状态 Auto，未接管终端。
- 本地成品 App 与配套 Runtime 已通过 verify-packaged-runtime 隔离检查。103 上 ZIP 和 ASAR 与本地 SHA-256 一致，严格签名、公证票据、Gatekeeper 与更新配置校验通过。
- 桌面 PID 35926 启动日志确认连接 Runtime、显示窗口和初次项目扫描。复查 PID 33777 不变，服务 plist 有效，浏览器仍加载完整工作区资源，WebSocket 和 power.getStatus 正常。最终工作区与构建快照一致，git diff --check 通过。
- 推送前复测 Node 22 三套类型检查和 95 文件 714 项单测全部通过。两次提交的合并差异与提交前工作区的二进制补丁摘要一致，git diff --check 通过。
- git ls-remote 确认远端 main 与本地 HEAD 均为 5b18642，分支领先和落后均为 0，工作区干净。

## Notes
- 保留工作区 R8C2W4-u3960864-m81ae10 的未提交修改。
- 鼠标事件优先留给 xterm 选字，Codex 内部点击交互需用键盘。验证在 macOS Chrome 模拟 Linux 平台并派发剪贴板事件，未在 Ubuntu 真机实测。
- 以上线完整构建为最终状态。安装包、旧 App、旧入口、plist、迁移记录备份保留在 103 的 ~/.sharkbay/install/webui-W7K3N8/。沿用 1.0.1 版本号，未创建公开发行版。
