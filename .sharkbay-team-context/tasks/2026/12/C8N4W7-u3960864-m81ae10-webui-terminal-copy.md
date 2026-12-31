---
kind: sharkbay_task
taskId: C8N4W7-u3960864-m81ae10
taskTag: C8N4W7
mode: task
title: 排查 103 WebUI 终端文字复制失败
status: completed
completedAt: 2026-12-31T08:08:48Z
commits:
  - bea82a45b9eaf18d90131536c7c8736454b72a3c
actor: SharkUI
githubUserId: 3960864
machine: 81ae10
agent: Codex GPT-6
sessionId: 01a2c747-4b77-7c92-8204-ecb46d822a20
branch: main
createdAt: 2026-12-30T13:44:59Z
updatedAt: 2026-12-31T08:08:48Z
---

## Summary
已修复 WebUI 中 Codex 慢拖选后自动复制被阻止时无法直接重试的问题。103 完整工作区版本已核验，复制修复已提交并推送至 origin/main。

## Files
- .sharkbay/tasks/C8N4W7-u3960864-m81ae10-webui-terminal-copy.md
- src/renderer/App.tsx
- src/styles/app.css
- scripts/verify-shared-runtime.mjs
- docs/current-facts.md
- 103 的 ~/.sharkbay/install/webui-C8N4W7/、迁移 Runtime、LaunchAgent、WebUI 及 /Applications/SharkBay.app

## Work
- 参考 N4Q7C2-u3960864-m81ae10、W7K3N8-u3960864-m81ae10 和 B6Q8M2-u3960864-m81ae10。核查 103 静态资源，隔离测试本地选区和浏览器剪贴板路径。
- 用户确认为 macOS Chrome 的 Codex 终端，有高亮但剪贴板仍是旧内容。检查本地选择手势、HTTP 复制分支和旧测试中的 execCommand 模拟。
- 确认慢拖选时浏览器拒绝自动复制，计划保留原拖选路径，失败时提供一次点击复制当前选区，换选区即取消。用户要求验证后仅热更新 103 WebUI。
- 按用户补充要求将 103 发布范围扩大到当前工作区全部改动，包括 F7K3T9-u3960864-m81ae10 的 Kiro 修复。准备自包含 Runtime 与桌面包；切换前复核终端状态。
- 自动复制被拒时显示 Copy selection，复用当前选区，选区变化、手动复制或成功重试时收起。同步文档和共享 Runtime 浏览器回归。103 旧入口和迁移配置已备份，先热更新 JS、CSS 和入口，旧资源保留。
- 已将相同版本的工作区 Runtime 用 stageMigrationPackage 在 103 本地校验安装到独立目录。保留旧 Runtime、桌面与服务配置备份。桌面 ZIP 沿用 desktop 更新源和签名配置，不发布 GitHub Release。
- 中断后接手原任务。核实本机 main 为 f4f4b0c，四个未提交文件与记录相符。复核 W7K3N8-u3960864-m81ae10 的部署流程，先核查 103 实际运行版本、终端数量和原构建，仅补未完成步骤。
- 实际切换已在中断前完成，保留 103 的进程和备份，不重新部署。继续只读核对 LAN、WebSocket 与已安装文件。
- 用户要求提交并推送。已核对团队镜像 C8N4W7-u3960864-m81ae10，工作区差异摘要与 103 验收时相同，仅提交原任务的四个文件。
- 在 main 提交 bea82a4，包含 WebUI 复制重试、样式、回归测试与行为文档。
- 已将 main 快进推送到 origin/main。

## Verification
- 103 在线 JS 与本机 main-OTOyi5Qg.js 字节一致。macOS Chrome Headless Shell 私有剪贴板实测，控制与只读终端快速拖选成功，按住 5.5 秒时用户激活失效，execCommand 返回 false，内容仍为旧值；随后浏览器 Copy 命令成功。
- 103 的 17777 服务由 PID 18285 提供。前端热更新不重启 Runtime，完整部署需在无会话时切换。
- 旧实现 Chrome 真实剪贴板回归缺少可重试按钮，按预期失败。103 首次核实无 PTY，桌面正在运行。
- Node 22 构建、类型检查、717 项单测、52 项宿主测试、26 项集成测试、git diff --check 均通过，集成测试有已有的监听器数量警告。临时隔离 HOME 并使用模拟钥匙串、关闭后台限速后共享 Chrome/Electron 联测通过。私有剪贴板实测控制端与观察端点击重试均逐字匹配，Command+C 也成功。103 热更新后 5 个静态文件与本地一致，PID 18285 不变，Runtime 归档校验通过并预装。
- 103 LAN 实际页面 Chrome 载入新资源、WebSocket 已连接，HTTP 环境 navigator.clipboard 为 undefined。慢选后 Command+C 复制内容与预期一致。已签名桌面的 ASAR、配套 Runtime 与本机构建一致，隔离 verify-packaged-runtime 控制台及 PTY 测试通过。
- 接手时 103 的 LaunchAgent 和迁移 profile 均指向 60261b74…，启动参数保留。Runtime PID 17925，控制接口正常，terminal.list 为 0。桌面 PID 17936，ASAR 和更新源与原构建一致。两份安装包校验、codesign、stapler 和 Gatekeeper 均通过。
- 103 的 bin、dist-runtime 和 dist 全部文件摘要与原打包目录一致，归档回执匹配。LAN WebSocket hello 成功。主 JS 首次请求超过 5 秒，放宽超时后 9.1 秒下载完成，入口及四个资源均为 HTTP 200，逐字节匹配工作区，包含 Copy selection。git diff --check 通过。
- node --check scripts/verify-shared-runtime.mjs、git diff --check 和 git diff --cached --check 通过，提交前后补丁 SHA-256 与 103 验收时一致。
- git ls-remote 确认远端 main、origin/main 和本地 HEAD 均为 bea82a45b9eaf18d90131536c7c8736454b72a3c，工作区干净。

## Notes
- 保留用户当前终端与剪贴板。
- 103 的 ~/.sharkbay/install/webui-C8N4W7/ 保留旧 App、入口、LaunchAgent、profile 和新安装包，旧 Runtime 仍在迁移目录。四个源码、样式、文档和测试文件保留未提交状态。未发布 GitHub Release。
- 后续按用户要求完成四个文件的提交和推送，103 部署未变。
