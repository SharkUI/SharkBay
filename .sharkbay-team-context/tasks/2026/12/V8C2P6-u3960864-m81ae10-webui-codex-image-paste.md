---
kind: sharkbay_task
taskId: V8C2P6-u3960864-m81ae10
taskTag: V8C2P6
mode: task
title: 排查 103 WebUI 的 Codex 终端图片粘贴失效
status: completed
actor: SharkUI
githubUserId: 3960864
machine: 81ae10
agent: Codex GPT-6
sessionId: 01a2b154-d080-7f52-acd3-b8196bae42b0
branch: main
createdAt: 2026-12-26T07:51:31Z
updatedAt: 2026-12-26T08:09:50Z
completedAt: 2026-12-26T08:09:50Z
---

## Summary
已在 103 部署 HTTPS 网关修复，Codex 终端粘贴图片和底部附件请求均送至 SharkBay。隔离实测两张图片送达，正式入口路由及控制权校验通过，原有 5 个终端进程保持运行。

## Files
- .sharkbay/tasks/V8C2P6-u3960864-m81ae10-webui-codex-image-paste.md
- ../shark.zj.cn/deploy/ai-https/server.mjs
- ../shark.zj.cn/deploy/ai-https/server.test.mjs
- ../shark.zj.cn/AGENTS.md
- ../shark.zj.cn/docs/work-register.md
- ../shark.zj.cn/deploy/ai-https/README.md
- ../shark.zj.cn/docs/service-map.md
- 103 ~/Services/shark-ai-https/server.mjs
- 103 ~/Services/shark-ai-https/deployments/V8C2P6/

## Work
- 复核 C6V2P8-u3960864-m81ae10、K7V4M2-u3960864-m81ae10、W7K3N8-u3960864-m81ae10、N4Q7C2-u3960864-m81ae10、T8B5Q3-u3960864-m81ae10 与 U6M4R8-u3960864-m81ae10。计划核对现网版本，用隔离终端区分浏览器、上传和 Codex CLI 行为。
- CodeGraph 定位 XTermSurface、writeCodexAttachments。macOS 局域网使用浏览器的 Command+V 事件，上传 PNG/JPEG 后服务端将 file URL 以 bracketed paste 送入当前 PTY。
- 通过 103 上的独立浏览器、临时配置、隔离终端和回环测试模型验证现用程序。未接管正式终端。
- 确认 Chrome 实际使用 ai.shark.zj.cn/sharkbay/。按 SBW9N4-u3960864-m8c3ff3 定位共享网关。server.mjs 缺两个上传路由，落入 8080 其他服务。跨仓修复另记 V8C2P6-u3960864-m8c3ff3。
- 在 shark.zj.cn 补齐两个 POST 接口并去除桌面专用令牌头。SharkBay 本仓库无需修改源代码。
- 更新网关仓库的运行说明和任务总账，保留 103 现役配置及其他人员的本地改动。
- 用户已确认部署。核对前后端进程和网关摘要，备份旧网关后只切换 server.mjs，验证正式入口、模型服务、WebSocket 和终端连续性。
- 103 在部署锁内校验旧版及现役 provider，备份旧文件，原子替换 server.mjs。仅重启 HTTPS 网关，PID 37474 → 68765，未改动模型和 SharkBay。
- 同步网关运行关系、服务手册、根入口和工作总账，记录恢复点及验证范围。

## Verification
- 103 WebUI HTTP 200，main-OTOyi5Qg.js 与本地 SHA-256 一致。Runtime 1.0.1 PID 18285，自 12 月 18 日启动；临时附件根存在，最近目录为 12 月 21 日。103 Codex 0.180.0，本机默认 CLI 0.175.0。
- 103 Codex 0.180.0 能识别 file URL 和绝对路径，两张图片均送达回环测试端。本机 0.175.0 也能识别。
- 103 隔离环境首次因自定义临时目录过长导致 Unix socket 创建失败。恢复标准临时目录，独立 Chrome 模拟 LAN 无 Clipboard API 并派发 PNG paste 事件，上传 200，出现 [Image #1]，未自动提交，回车后测试端收到 input_image。
- HTTPS 两个上传接口对空探测请求均返回 404，直连 17777 返回预期的 409 CLIENT_NOT_CONNECTED。未对用户终端发送输入。
- 代理测试修复前复现目标为 8080，改后 7 项相关测试、语法检查和差异检查通过。
- 103 独立临时实例使用候选 server.mjs 和现役 nextchat-provider.mjs，回环模拟 HTTPS 的 Host/Origin，Chrome 向 Codex 0.180.0 终端与底部输入栏各粘贴一张测试 PNG。两个 POST 均 200，终端粘贴不自动发送，点击提交后测试模型收到两项 input_image。
- 103 的 Node 25 与现役 provider 通过 5 项网关测试。隔离进程与临时测试目录已清理，两个仓库 git diff --check 通过。正式入口复测仍为 404，Runtime、网关与模型进程未变。
- 部署前复跑 7 项网关相关测试通过。部署后主机与候选 server.mjs 的 SHA-256 相同，现役 provider 摘要未变。可信 HTTPS 首页、能力、模型列表及 WSS hello 正常。
- 正式入口用独立 WSS 客户端向随机无效终端 ID 发出 PNG 与 multipart 请求，两者均到达 SharkBay 并被控制权保护拦截（409 TERMINAL_OBSERVER）。GET 返回 405，无来源与跨站 POST 返回 403。
- Runtime 18285 和模型 22432 未重启，4 个 Codex、1 个 Shell 的 PID 和受控状态不变，两个网关到 Runtime 的连接已恢复。
- 最终复查线上与备份摘要、网关监听、部署锁释放及原有终端状态通过。两仓 git diff --check 通过。未执行回退，未创建 Git 提交。

## Notes
- 避免触碰用户现有终端与剪贴板。
- 待用户确认共享 HTTPS 网关的短暂中断后再部署。未提交。
- 用户已授权并完成部署。旧网关在 103 ~/Services/shark-ai-https/deployments/V8C2P6/server.before.mjs。正式验证未向用户终端粘贴图片。
