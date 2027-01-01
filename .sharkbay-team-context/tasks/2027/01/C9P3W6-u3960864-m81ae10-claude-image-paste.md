---
kind: sharkbay_task
taskId: C9P3W6-u3960864-m81ae10
taskTag: C9P3W6
mode: task
title: 支持 WebUI 向 Claude Code 粘贴图片
status: completed
completedAt: 2027-01-01T11:35:01Z
commits:
  - ddb824c205ce713c4c19f66a6ae9860dcb74edb2
actor: SharkUI
githubUserId: 3960864
machine: 81ae10
agent: Codex GPT-6
sessionId: 01a2cb3f-ce58-7e21-bb2c-d5b6bc44cfcb
branch: main
createdAt: 2027-01-01T11:25:53Z
updatedAt: 2027-01-01T11:35:01Z
---

## Summary
Claude Code 的远端 WebUI 图片粘贴已部署至 103，底栏发送前会等待 Claude 确认附件。正式 HTTPS 验收通过后已提交 ddb824c 并推送至 origin/main。

## Files
- .sharkbay/tasks/C9P3W6-u3960864-m81ae10-claude-image-paste.md
- src/renderer/App.tsx
- src/server/http-server.ts
- tests/web-runtime-integration.test.ts
- docs/current-facts.md
- src/runtime/terminal-state.ts
- src/shared/application-api.ts
- 103 的 ~/.sharkbay/install/webui-C9P3W6/、迁移 Runtime、profile.json 和 ~/Library/LaunchAgents/xyz.sharkbay.runtime.plist

## Work
- 查阅 H4K8P2-u3960864-m81ae10、V8C2P6-u3960864-m81ae10、K7V4M2-u3960864-m81ae10 和 W7K3N8-u3960864-m81ae10。WebUI 和 Runtime 均缺少 Claude 支持，先验证真实 CLI 识别方式和提交时序。
- 用隔离 HOME、真实 Claude Code 2.1.351 及本机模拟模型端复现同时粘贴与回车只提交文字。绝对路径可生成原生图片，等待当前输入区图片标记后再发文字和回车。
- 统一 Kiro 和 Claude 的 WebUI 图片校验；Claude 通过当前输入区计数确认附件，防止读取历史记录或过早回车。加入多图和异步 PTY 用例。
- 更新 current-facts.md，补充等待中重复上传与控制权切换时中止提交的集成检查。
- 用户要求先部署 103，正式验收通过再提交、推送。核对 S6H8Q3-u3960864-m81ae10 和 R7K2A9-u3960864-m81ae10，按已部署版本 48b877f 加本次补丁构建，保留此前未部署的 Kiro Artifact 改动范围。
- 103 无活动终端，PID 86755，已备份 LaunchAgent 和迁移状态。隔离打包并在主机使用 stageMigrationPackage 完成预装。
- 使用 103 上的隔离 Chrome、真实 Claude Code 2.1.358、临时 HOME 和回环模型进行预装验收。首次断言误取先到的辅助请求，调整到原始中文输入消息并核对图片字节数。
- 更新锁和 stopIfIdle 保护下切换 Runtime，PID 86755 → 44338，保留旧服务及备份。正式验收通过后准备提交与部署相同的六文件补丁。
- 已提交 ddb824c，并快进推送至 origin/main。103 使用 48b877f 加本次补丁，未部署独立的 Kiro Artifact 更改 a0cbfcc。

## Verification
- 修改前 Claude 用例因 409 而未进入图片校验；修改后 Codex、Kiro、Claude 三项通过。Node 22 下 npm run typecheck、npm run verify:webui 通过。
- 临时项目、隔离 Chromium、编译后的 Runtime/WebUI 和真实 Claude Code 2.1.351，在禁用 Clipboard API 时派发浏览器粘贴事件。直接贴 PNG 不发送，底栏移除和重贴 JPEG 后追加 PNG 与中文，回环测试端收到三个 image 块和中文。另测仅提交一张 JPEG 成功。
- 390px WebUI 和非 bare 真实 Claude Code 2.1.351 也收到 3 个 image 与中文。编译后 WebUI 和无响应 PTY 实测 5 秒超时返回 409，保留底栏草稿，未写入回车。
- 最终 npm test 718 项、npm run test:host 53 项、npm run test:integration 28 项（含等待中重复粘贴和控制权转移）、npm run typecheck 和 git diff --check 通过。集成测试仍有既有的 MaxListenersExceededWarning。仅本地验证，未提交或部署。
- 48b877f 加 9a476c8d… 补丁通过 verify:webui 及 pack:runtime:migration。归档 19a2a7ad…、114 个文件和原生模块校验成功，dist-runtime 只变化 terminal-state、http-server 和 application-api。
- 隔离 Chrome 粘贴底栏 PNG 和 JPEG、终端 PNG，两接口均 200，原始测试消息含三张图片（99、99、795 字节）及中文，不含剪贴板的附带文本。
- 103 正式 HTTPS 入口隔离 Chrome 实测：终端粘贴未自动发送，底栏图文提交，两个接口 200，Claude Code 2.1.358 发出的消息含三张图片和中文，无多余文本。测试后 0 个终端。
- 确认 profile、LaunchAgent 仅可执行路径变化，未遗留更新日志。114 项校验通过，LAN 与 HTTPS 的 5 个静态文件逐字节匹配，git diff --check 和未提交补丁一致性检查通过。
- git diff --binary HEAD^ HEAD 与部署补丁逐字节相同。git ls-remote、origin/main 和 HEAD 均为 ddb824c205ce713c4c19f66a6ae9860dcb74edb2，工作区干净。

## Notes
- 只在本地验证，使用临时环境和合成图片。
