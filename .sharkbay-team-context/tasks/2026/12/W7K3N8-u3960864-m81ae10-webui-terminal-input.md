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
updatedAt: 2026-12-18T11:12:20Z
completedAt: 2026-12-18T11:12:20Z
---

## Summary
Linux 桌面 WebUI 的 Codex 终端支持滚轮翻阅历史，鼠标选中文字后松开左键即自动复制并保留选区。有选区时 Ctrl+C 不会中断 Codex，Ctrl+V 保留浏览器粘贴。

## Files
- src/renderer/App.tsx
- src/renderer/terminal-observer.ts
- scripts/verify-shared-runtime.mjs
- docs/current-facts.md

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

## Notes
- 保留工作区 R8C2W4-u3960864-m81ae10 的未提交修改。
- 鼠标事件优先留给 xterm 选字，Codex 内部点击交互需用键盘。验证在 macOS Chrome 模拟 Linux 平台并派发剪贴板事件，未在 Ubuntu 真机实测。未部署或提交。
