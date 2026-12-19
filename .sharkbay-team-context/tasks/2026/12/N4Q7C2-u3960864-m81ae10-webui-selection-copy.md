---
kind: sharkbay_task
taskId: N4Q7C2-u3960864-m81ae10
taskTag: N4Q7C2
mode: task
title: 让 WebUI 终端按选区直接复制
status: completed
actor: SharkUI
githubUserId: 3960864
machine: 81ae10
agent: Codex GPT-6
sessionId: 01a288ca-a901-79c2-a16e-de60424d9ed0
branch: main
createdAt: 2026-12-19T08:11:43Z
updatedAt: 2026-12-19T08:39:45Z
completedAt: 2026-12-19T08:39:45Z
commits:
  - 173d8cf8b56dbf42fd0d0c912c2efc256dfb6d35
---

## Summary
macOS Chrome 中的 WebUI Codex 终端在松开左键时直接复制完整 xterm 选区到浏览器所在电脑。已热更新至 103 并推送至 origin/main，原有 Runtime 进程和 Tasks 优化均保留。

## Files
- .sharkbay/tasks/N4Q7C2-u3960864-m81ae10-webui-selection-copy.md
- src/renderer/App.tsx
- src/renderer/terminal-observer.ts
- scripts/verify-shared-runtime.mjs
- docs/current-facts.md
- 103 的 ~/.sharkbay/install/webui-N4Q7C2/（旧入口、文件摘要和部署文件）
- 103 当前 Runtime 的 dist/renderer/index.html 和 dist/renderer/assets/main-PXhHPyVj.js

## Work
- 查阅 W7K3N8-u3960864-m81ae10、K6T9Q3-u3960864-m81ae10。CodeGraph 定位 XTermSurface、copyText、createXTerm。现有 copyText 对选区文本无过滤；检查 xterm 取值和触发路径。
- 以 103 同版为基线，隔离验证选择、重复复制和 Ctrl+C 保护，保留 Tasks 相关未提交改动。
- 用户补充实际环境为 macOS Chrome。核对 xterm 的应用鼠标模式与浏览器 copy 事件，通过真实 Chrome 的 Codex 全屏模式复现，检查多行、中文及空格。
- 在共享 Runtime Chrome 测试中补 macOS 的多行、缩进、中文、空行、自动复制和手动 copy 事件，模拟 LAN HTTP 回退，避免操作真实剪贴板。
- 将 Linux 的 WebUI Codex 本地鼠标处理扩展至 macOS 桌面浏览器，继续直接使用 terminal.getSelection()。保留手机、其他 CLI 和桌面 App 原有模式。
- 用户补充看到 host clipboard。已查 103 Codex 0.179.0，对照官方源码 transcript_view/composer_gap.rs 和 clipboard_copy.rs，确认该提示由 Codex 本机剪贴板确认路径产生，WebUI 本地选区无需该路径。
- 用户授权部署。复核 N4Q7C2-u3960864-m81ae10、K6T9Q3-u3960864-m81ae10 和 W7K3N8-u3960864-m81ae10。按 103 现有 Tasks 版本核对基线，备份后仅热更新 WebUI，保留 Runtime 进程和终端。
- 在独立临时目录从 5b18642 复现上次 Tasks 线上版和本轮修复版。只发布前端，保留旧版资源与回滚入口。
- 备份并校验 103 的旧入口和旧资源，先放置并读取验证新 JS，再原子替换 index.html。未重启 Runtime 或更换桌面 App。
- 用户要求本地提交。核对 N4Q7C2-u3960864-m81ae10 和 K6T9Q3-u3960864-m81ae10，计划在 Tasks 提交后单独提交 macOS 复制修复和对应回归，并核对总差异与部署时一致。
- 本地提交 173d8cf 包含 macOS 复制修复、共享 Runtime 浏览器回归和文档四个文件，位于 Tasks 提交 8cc9f33 之后。
- 用户授权推送。已核对 K6T9Q3-u3960864-m81ae10 与 N4Q7C2-u3960864-m81ae10，准备将本地两笔提交一起推送到 origin/main。

## Verification
- macOS Chrome（MacIntel）隔离回放 Codex 的全屏与 SGR 鼠标模式。多行正向、反向和重复拖选均发送 11 条鼠标报告，自动复制无写入，浏览器 copy 事件得到空串。
- 修复后同一三行中英文在 macOS Chrome 正选、反选、重复、松开在外部均取到一致文字，鼠标报告为 0。模拟 clipboard.writeText 和 HTTP execCommand 两条路径通过，双击、中文局部、行首缩进与空选区正常。类型检查及 Vite 构建通过。
- 共享脚本原始启动多次停于空白页面，隔离浏览器使用模拟钥匙串后可以加载，首次联测在已有接管按钮点击时序处超时，继续复测。
- 连续 276 字符含中文跨三行自动折行，正向拖选后自动及手动 copy 文本逐字一致。715 项单测通过。共享联测曾在重新接管后因恢复时序出现手动复制选区不稳定，调整 Mac 测试独立创建受控终端，再次验证。
- 共享 Runtime 原有 Electron 整行中文或历史渲染断言偶发失败。隔离 HOME、使用模拟钥匙串、禁用后台限速并在本次运行中等待桌面绘制和接管布局就绪后，完整联测通过 SHARED_RUNTIME_UI_OK。包含 Linux 的复制、粘贴、中断、滚轮，以及 macOS 独立终端的多行自动及手动复制。未改原有断言。
- 撤掉额外等待及前台切换后，仅使用临时目录、模拟钥匙串和后台限速启动参数重新完成完整联测，SHARED_RUNTIME_UI_OK。git diff --check、node --check scripts/verify-shared-runtime.mjs 通过。
- 103 Runtime 1.0.1，PID 18285，0 个会话。复现的旧包全部四个文件与 103 的 SHA-256 一致，新包全部四个文件与本地已验证的构建一致，CSS 和图片未变。
- 切换前后 PID 均为 18285，终端数均为 0。103 回环和局域网 17777 均提供新入口，局域网下载的入口、JS、CSS 和图片与已测试构建逐字节相同。
- 隔离 Chrome 首次测试因测试拦截器阻断 terminal.loadPromptHistory 产生错误，放行这项只读请求后复测通过。macOS Chrome 加载 main-PXhHPyVj.js，摘要一致，WebSocket 已连接，显示 4 个项目，无页面异常。未操作远端会话。git diff --check 通过，工作区补丁摘要不变。
- Node 22 三套类型检查、715 项单测、node --check scripts/verify-shared-runtime.mjs 与 git diff --check 通过。从 5b18642 至 173d8cf 的合并补丁 SHA-256 与 103 热更新时工作区一致。工作区干净，main 领先 origin/main 两笔提交。
- git push 完成，git ls-remote 确认远端 main 与本地均为 173d8cf，包含 8cc9f33。工作区干净。

## Notes
- 不操作用户当前会话或真实剪贴板。
- 仅修改本地工作区，未提交或部署。WebUI 内 Codex 应用鼠标事件由本地选区操作接管，CLI 内使用键盘操作。
- 最终已热更新 103，旧入口保留在 ~/.sharkbay/install/webui-N4Q7C2/index.before.html，旧 JS 仍可用。已打开的页面刷新后生效。本轮未提交或发布。
- 后续已完成本地提交，未推送。
- 已将 173d8cf 推送至 SharkUI/SharkBay 的 main。
