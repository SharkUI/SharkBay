---
kind: sharkbay_task
taskId: C9P3W6-u3960864-m81ae10
taskTag: C9P3W6
mode: task
title: 支持 WebUI 向 Claude Code 粘贴图片
status: completed
completedAt: 2027-01-01T11:29:53Z
actor: SharkUI
githubUserId: 3960864
machine: 81ae10
agent: Codex GPT-6
sessionId: 01a2cb3f-ce58-7e21-bb2c-d5b6bc44cfcb
branch: main
createdAt: 2027-01-01T11:25:53Z
updatedAt: 2027-01-01T11:29:53Z
---

## Summary
远端 WebUI 的 Claude Code 终端和底部输入框已支持粘贴 PNG/JPEG。底栏提交会等待当前输入区确认图片后再送出文字和回车，超时保留浏览器草稿。

## Files
- .sharkbay/tasks/C9P3W6-u3960864-m81ae10-claude-image-paste.md
- src/renderer/App.tsx
- src/server/http-server.ts
- tests/web-runtime-integration.test.ts
- docs/current-facts.md
- src/runtime/terminal-state.ts
- src/shared/application-api.ts

## Work
- 查阅 H4K8P2-u3960864-m81ae10、V8C2P6-u3960864-m81ae10、K7V4M2-u3960864-m81ae10 和 W7K3N8-u3960864-m81ae10。WebUI 和 Runtime 均缺少 Claude 支持，先验证真实 CLI 识别方式和提交时序。
- 用隔离 HOME、真实 Claude Code 2.1.351 及本机模拟模型端复现同时粘贴与回车只提交文字。绝对路径可生成原生图片，等待当前输入区图片标记后再发文字和回车。
- 统一 Kiro 和 Claude 的 WebUI 图片校验；Claude 通过当前输入区计数确认附件，防止读取历史记录或过早回车。加入多图和异步 PTY 用例。
- 更新 current-facts.md，补充等待中重复上传与控制权切换时中止提交的集成检查。

## Verification
- 修改前 Claude 用例因 409 而未进入图片校验；修改后 Codex、Kiro、Claude 三项通过。Node 22 下 npm run typecheck、npm run verify:webui 通过。
- 临时项目、隔离 Chromium、编译后的 Runtime/WebUI 和真实 Claude Code 2.1.351，在禁用 Clipboard API 时派发浏览器粘贴事件。直接贴 PNG 不发送，底栏移除和重贴 JPEG 后追加 PNG 与中文，回环测试端收到三个 image 块和中文。另测仅提交一张 JPEG 成功。
- 390px WebUI 和非 bare 真实 Claude Code 2.1.351 也收到 3 个 image 与中文。编译后 WebUI 和无响应 PTY 实测 5 秒超时返回 409，保留底栏草稿，未写入回车。
- 最终 npm test 718 项、npm run test:host 53 项、npm run test:integration 28 项（含等待中重复粘贴和控制权转移）、npm run typecheck 和 git diff --check 通过。集成测试仍有既有的 MaxListenersExceededWarning。仅本地验证，未提交或部署。

## Notes
- 只在本地验证，使用临时环境和合成图片。
