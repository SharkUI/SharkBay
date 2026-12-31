---
kind: sharkbay_task
taskId: H4K8P2-u3960864-m81ae10
taskTag: H4K8P2
mode: task
title: 支持远端 WebUI 向 Kiro CLI 粘贴图片
status: completed
completedAt: 2026-12-31T08:44:10Z
actor: SharkUI
githubUserId: 3960864
machine: 81ae10
agent: Codex GPT-6
sessionId: 01a2cb3f-ce58-7e21-bb2c-d5b6bc44cfcb
branch: main
createdAt: 2026-12-31T08:39:55Z
updatedAt: 2026-12-31T08:44:10Z
---

## Summary
已在本地实现 WebUI 的 Kiro 图片粘贴。底栏可暂存、移除并随文字发送，终端内直接粘贴会添加图片且不提交，无需访问 Runtime 主机剪贴板。

## Files
- src/renderer/App.tsx
- src/server/http-server.ts
- tests/web-runtime-integration.test.ts
- docs/current-facts.md

## Work
- 核对 C6V2P8-u3960864-m81ae10、K7V4M2-u3960864-m81ae10、V8C2P6-u3960864-m81ae10、W7K3N8-u3960864-m81ae10、F7K3T9-u3960864-m81ae10。先验证 Kiro 3.14 图片输入方式，再复用已有 WebUI 上传和终端控制权检查。
- CodeGraph 定位 XTermSurface 和 writeCodexAttachments。计划让 WebUI 的 Kiro 底栏复用附件草稿，终端内只插入图片，使用现有两条上传路由。
- WebUI 终端和底部输入框支持 Kiro 粘贴图片。底栏使用会话草稿，点击发送时上传。Runtime 使用 Kiro 绝对路径和 Codex file URL，维持原有鉴权、格式校验与自动清理。补充 docs/current-facts.md。
- 补测 Kiro 纯图片、普通文件拒绝及旁观者保护。

## Verification
- 本地隔离 KIRO_HOME、真实 Kiro CLI 3.14.0 V3 PTY 下，绝对路径生成图片附件，file URL 为纯文字，同时粘贴两张图与中文显示正常。
- 新增 Kiro PTY 回归在修改前收到 409，未进入图片校验。修改后 Codex、Kiro 两项定向测试通过，npm run typecheck、npm run verify:webui 和 git diff --check 通过。
- 隔离 Chrome、编译后 WebUI/Runtime 与真实 Kiro CLI 3.14.0，关闭 Clipboard API 后模拟浏览器 PNG 粘贴。底栏可暂存和移除，两条上传各 200，Kiro 同时显示两张 99 B 图片与中文。测试 PTY 记录并截住最后一次回车，未向模型发送。
- npm run test:integration 27 项通过，运行时仍提示 MaxListenersExceededWarning。
- Chrome 另测 JPEG，直接粘贴一张、底栏追加两张并按 Enter，真实 Kiro 同时显示三张图片及中文，测试拦截最终回车。
- Node 22 下 npm test 717 项、npm run test:host 52 项、最终类型检查和 git diff --check 通过。未部署或提交。

## Notes
- 不依赖 Runtime 主机剪贴板。
