---
kind: sharkbay_task
taskId: H4K8P2-u3960864-m81ae10
taskTag: H4K8P2
mode: task
title: 支持远端 WebUI 向 Kiro CLI 粘贴图片
status: completed
completedAt: 2026-12-31T10:38:09Z
commits:
  - f9ac4b17946397e4c072b1ad452ed9056da7ffbd
actor: SharkUI
githubUserId: 3960864
machine: 81ae10
agent: Codex GPT-6
sessionId: 01a2cb3f-ce58-7e21-bb2c-d5b6bc44cfcb
branch: main
createdAt: 2026-12-31T08:39:55Z
updatedAt: 2026-12-31T10:38:09Z
---

## Summary
已在 103 部署并验证 Kiro CLI 的 WebUI 图片粘贴，底栏和终端均支持浏览器 PNG/JPEG，无需主机剪贴板。验收通过后提交 f9ac4b1 并推送至 origin/main。

## Files
- src/renderer/App.tsx
- src/server/http-server.ts
- tests/web-runtime-integration.test.ts
- docs/current-facts.md
- 103 的 ~/.sharkbay/install/webui-H4K8P2/、迁移 Runtime、profile.json 和 ~/Library/LaunchAgents/xyz.sharkbay.runtime.plist

## Work
- 核对 C6V2P8-u3960864-m81ae10、K7V4M2-u3960864-m81ae10、V8C2P6-u3960864-m81ae10、W7K3N8-u3960864-m81ae10、F7K3T9-u3960864-m81ae10。先验证 Kiro 3.14 图片输入方式，再复用已有 WebUI 上传和终端控制权检查。
- CodeGraph 定位 XTermSurface 和 writeCodexAttachments。计划让 WebUI 的 Kiro 底栏复用附件草稿，终端内只插入图片，使用现有两条上传路由。
- WebUI 终端和底部输入框支持 Kiro 粘贴图片。底栏使用会话草稿，点击发送时上传。Runtime 使用 Kiro 绝对路径和 Codex file URL，维持原有鉴权、格式校验与自动清理。补充 docs/current-facts.md。
- 补测 Kiro 纯图片、普通文件拒绝及旁观者保护。
- 用户要求部署到 103，成功后提交并推送。参考 C8N4W7-u3960864-m81ae10，核对现役服务、备份和空闲会话，本次部署范围为 Runtime 和 WebUI。
- 用户结束 Codex 后，确认 103 终端数为 0，备份服务与迁移配置。基于 bea82a4 和本次四个文件补丁独立打包，保留 1.0.1 版本与旧服务目录。
- 在 103 用 stageMigrationPackage 预装并隔离验收。用现有安装逻辑和更新锁在 stopIfIdle 保护下切换同版本归档，Runtime PID 17925 → 77037。未改桌面 App 或网关。
- 按用户条件在正式验收通过后准备提交并推送本次四个文件。
- 已创建 f9ac4b1，提交差异与部署补丁逐字节一致。
- main 已快进推送至 origin/main，旧版 Runtime 和 ~/.sharkbay/install/webui-H4K8P2/ 备份保留。

## Verification
- 本地隔离 KIRO_HOME、真实 Kiro CLI 3.14.0 V3 PTY 下，绝对路径生成图片附件，file URL 为纯文字，同时粘贴两张图与中文显示正常。
- 新增 Kiro PTY 回归在修改前收到 409，未进入图片校验。修改后 Codex、Kiro 两项定向测试通过，npm run typecheck、npm run verify:webui 和 git diff --check 通过。
- 隔离 Chrome、编译后 WebUI/Runtime 与真实 Kiro CLI 3.14.0，关闭 Clipboard API 后模拟浏览器 PNG 粘贴。底栏可暂存和移除，两条上传各 200，Kiro 同时显示两张 99 B 图片与中文。测试 PTY 记录并截住最后一次回车，未向模型发送。
- npm run test:integration 27 项通过，运行时仍提示 MaxListenersExceededWarning。
- Chrome 另测 JPEG，直接粘贴一张、底栏追加两张并按 Enter，真实 Kiro 同时显示三张图片及中文，测试拦截最终回车。
- Node 22 下 npm test 717 项、npm run test:host 52 项、最终类型检查和 git diff --check 通过。未部署或提交。
- 隔离构建 npm run verify:webui、npm run pack:runtime:migration 成功。补丁 SHA-256 为 85bf5e1a…，Runtime 归档为 e7e17de7…。
- 103 上安装包 SHA-256、114 个构建文件、原生模块校验通过。Chrome 在隔离实例及正式 https://ai.shark.zj.cn/sharkbay/ 均通过两个上传接口，实测 Kiro 3.14.0 显示两张图。测试拦截回车，结束后终端数为零。
- LAN、HTTPS 入口和全部静态资源与打包文件一致，迁移记录和 LaunchAgent 除可执行路径外保持一致，更新日志已清除。
- git ls-remote、origin/main、HEAD 均为 f9ac4b17946397e4c072b1ad452ed9056da7ffbd。git diff --check 通过，工作区干净。

## Notes
- 不依赖 Runtime 主机剪贴板。
