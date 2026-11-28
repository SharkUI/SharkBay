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
updatedAt: 2026-11-28T15:27:15Z
completedAt: 2026-11-28T15:27:15Z
---

## Summary

Web UI 和桌面 App 添加本地目录或克隆仓库后立即选中对应项目，窄屏直接显示新项目工作区。取消保留当前选择。

## Files
- src/renderer/App.tsx
- electron/ipc.ts
- src/renderer/workflow.ts
- tests/renderer-workflow.test.ts

## Work
- 使用 CodeGraph 定位两个客户端共用的添加和扫描流程；参考 W6P8N3-u3960864-m81ae10 的 Web 添加/克隆实现、F4C8R2-u3960864-m81ae10 的项目切换焦点、J6P9TR-u3960864-m81ae10 的项目空工作区。
- 已有接管修复 A/B 客户端验证与源码修改留在工作区，保留这些改动。
- 计划先在隔离浏览器和桌面验证有旧项目时的选择行为，再改共用刷新选择和移动端返回行为，最后验证添加、克隆与取消。

- 两端之前都在扫描完成后保留旧选择。已接入共用的按路径优先选择，窄屏成功后沿用切换项目时的面板关闭行为。桌面路径转为真实目录，便于扫描匹配符号链接目标。

- 共用选择函数支持优先路径，并忽略比新扫描更早发出的迟到响应。

## Verification
- 修复前在隔离 Electron 和 390px Chrome 复现：添加和克隆后仍停留在 sandbox，窄屏 Projects 面板保持打开。

- npm run build、npm run typecheck、git diff --check、708 项单元测试及 23 项 Runtime 集成测试通过。
- 隔离 Electron 和 390px Chrome 端到端覆盖本地添加、克隆和取消；桌面测试注入原生目录对话框的返回值，使用真实 IPC、Runtime 和界面，覆盖符号链接选中目标目录。已检查两端截图。
- 独立浏览器模拟初始项目扫描在添加之后才返回，验证该响应不会切回上一项目。

## Notes
- 将本地目录和克隆视为同一添加动作；成功后切换工作区。
- 本轮未创建提交，未更新 103 或日常安装。
