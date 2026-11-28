---
kind: sharkbay_task
taskId: A6P3K8-u3960864-m81ae10
taskTag: A6P3K8
mode: quick
title: 添加项目后立即选中新项目
status: completed
actor: SharkUI
githubUserId: 3960864
machine: 81ae10
agent: Codex GPT-6
sessionId: 01a22102-014e-7530-bb46-e1f1d32734a5
branch: main
createdAt: 2026-11-28T15:20:55Z
updatedAt: 2026-11-28T16:59:55Z
completedAt: 2026-11-28T16:59:55Z
commits:
  - ebe4191f073ca55f6091388ea38724e560f1db23
---

## Summary

Web UI 和桌面 App 添加本地目录或克隆仓库后立即选中对应项目，窄屏直接显示新项目工作区。取消保留当前选择。提交 ebe4191 已部署至 103 的 Web UI 和桌面 App。

## Files
- src/renderer/App.tsx
- electron/ipc.ts
- src/renderer/workflow.ts
- tests/renderer-workflow.test.ts
- release/test-A6P3K8/（忽略的签名部署构建）
- 103:/Applications/SharkBay.app
- 103:运行中的 Runtime 的 WebUI 资源
- 103:~/.sharkbay/install/select-project-A6P3K8/（安装与回退）

## Work
- 使用 CodeGraph 定位两个客户端共用的添加和扫描流程；参考 W6P8N3-u3960864-m81ae10 的 Web 添加/克隆实现、F4C8R2-u3960864-m81ae10 的项目切换焦点、J6P9TR-u3960864-m81ae10 的项目空工作区。
- 已有接管修复 A/B 客户端验证与源码修改留在工作区，保留这些改动。
- 计划先在隔离浏览器和桌面验证有旧项目时的选择行为，再改共用刷新选择和移动端返回行为，最后验证添加、克隆与取消。

- 两端之前都在扫描完成后保留旧选择。已接入共用的按路径优先选择，窄屏成功后沿用切换项目时的面板关闭行为。桌面路径转为真实目录，便于扫描匹配符号链接目标。

- 共用选择函数支持优先路径，并忽略比新扫描更早发出的迟到响应。

- 用户授权提交并更新 103。按项目选择修复单独提交；参考 P6K9T4-u3960864-m81ae10 和 U6M4R8-u3960864-m81ae10，保留 103 上先前的 Web UI 接管修复与 Runtime 进程，并更新桌面客户端。

- 已提交 ebe4191f073ca55f6091388ea38724e560f1db23，仅包含项目选择四个文件。桌面从该提交构建，WebUI 从相同代码加此前已部署的接管修复构建。

- 已部署 103 的新 WebUI 资源，旧入口已备份，Runtime PID 89564 持续运行。独立提交快照正在签名和公证桌面包。

- Apple 公证完成后传输并验证桌面包；正常退出旧桌面，备份后替换并启动桌面 PID 8946，运行中的 Runtime 继续由原进程提供服务。

## Verification
- 修复前在隔离 Electron 和 390px Chrome 复现：添加和克隆后仍停留在 sandbox，窄屏 Projects 面板保持打开。

- npm run build、npm run typecheck、git diff --check、708 项单元测试及 23 项 Runtime 集成测试通过。
- 隔离 Electron 和 390px Chrome 端到端覆盖本地添加、克隆和取消；桌面测试注入原生目录对话框的返回值，使用真实 IPC、Runtime 和界面，覆盖符号链接选中目标目录。已检查两端截图。
- 独立浏览器模拟初始项目扫描在添加之后才返回，验证该响应不会切回上一项目。

- 103 LAN 的 HTML 与 JS 逐字节匹配构建，Chrome 加载新资源、连接 WebSocket 并读取项目与终端列表成功。

- 独立提交快照类型检查及 24 项定向测试通过。桌面 ASAR 的 IPC、入口 HTML 和 JS 与该提交构建逐字节一致；隔离包测试确认独立 Runtime、真实 PTY、桌面退出后 PTY 存活。
- 本机及 103 严格签名、公证与 Gatekeeper 验证通过，传输 ZIP 和装机 ASAR 的 SHA-256 唯一匹配。103 启动日志确认新桌面连接 Runtime、显示窗口并完成初次项目扫描；Runtime PID 始终为 89564，切换瞬间没有正在运行的终端。
- 装机完成后复核 103 的 Web 入口、桌面签名和文件，旧 App 和旧 Web 入口均已备份。Git diff --check 通过；本地提交未推送。

## Notes
- 将本地目录和克隆视为同一添加动作；成功后切换工作区。
- 初次实现阶段在隔离实例验证，本轮继续完成提交与 103 部署。
