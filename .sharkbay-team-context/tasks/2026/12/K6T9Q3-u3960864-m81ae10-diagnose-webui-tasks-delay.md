---
kind: sharkbay_task
taskId: K6T9Q3-u3960864-m81ae10
taskTag: K6T9Q3
mode: task
title: 排查并优化 103 WebUI 右侧 Tasks 显示延迟
status: completed
actor: SharkUI
githubUserId: 3960864
machine: 81ae10
agent: Codex GPT-6
sessionId: 01a288ca-a901-79c2-a16e-de60424d9ed0
branch: main
createdAt: 2026-12-18T12:04:37Z
updatedAt: 2026-12-19T08:39:45Z
completedAt: 2026-12-19T08:39:45Z
commits:
  - 8cc9f33deb884432d763464adbd02322c2bd1ac8
---

## Summary
已修复 WebUI Tasks 全量传输和大事件导致的延迟及断连，按项目缓存版本化摘要列表，按需获取详情，压缩任务响应，WebSocket 仅推送变更通知。已部署至 103 并推送至 origin/main。

## Files
- .sharkbay/tasks/K6T9Q3-u3960864-m81ae10-diagnose-webui-tasks-delay.md
- src/shared/types.ts
- src/shared/application-api.ts
- src/shared/task-detail-helpers.ts
- src/runtime/application-input.ts
- src/runtime/application-runtime.ts
- src/runtime/task-runtime.ts
- src/server/http-server.ts
- src/renderer/types.ts
- src/renderer/App.tsx
- src/renderer/bridge/web-bridge.ts
- tests/web-runtime-integration.test.ts
- tests/project-tasks-switch.test.ts
- docs/current-facts.md
- 103 的 ~/.sharkbay/install/tasks-K6T9Q3/（备份和部署包）
- 103 的 ~/Library/Application Support/SharkBay/runtime-migration/ 与 ~/Library/LaunchAgents/xyz.sharkbay.runtime.plist

## Work
- 已核对 T8P4W2-u3960864-m81ae10、R9P4W7-u3960864-m81ae10 和 W7K3N8-u3960864-m81ae10。用 CodeGraph 定位 TasksDetailTab 与 getTasks，计划对比线上命令响应及列表显示时刻。
- 查阅 NNJDN0-u3960864-m81ae10。Tasks 激活时立即并发读取任务及协议状态，getTasks 读取本地及镜像，回复包含原始 Markdown、正文和分段。
- 对比 103 回环和局域网接口，使用隔离 Chrome 测量真实页面，屏蔽终端列表和输入以免接管用户终端。
- 核对界面每 15 秒重复刷新、任务标题额外读取与全量事件广播。被动观察 103 任务目录及独立 WebSocket 的时间关系，并用内存编译的本地 HTTP 服务复现队列上限。
- 用户同意修改。参考 P9W3L6-u3960864-m81ae10，保留桌面完整记录与原有任务合并语义。先写列表、详情和连接回归，随后实现轻量列表、按需详情、通知、缓存与压缩，再隔离验证性能。
- 增加 protocol.listTasks 的版本校验和单条 protocol.getTask 查询，保持项目路径验证与桌面 getTasks。WebUI 只广播项目失效通知，任务 HTTP 复用 gzip。
- 右栏与终端标题按项目共用缓存和在途请求，按点击获取详情并防止旧响应覆盖新版本。新增下载中变化、重新校验和桌面兼容回归。
- 已更新 docs/current-facts.md。补充重连期间失败请求的重新校验与详情失败时返回列表的回归。
- 完成隔离的新旧构建与 Chrome 对照，清理临时项目及旧版构建目录。
- 用户确认部署至 103。复核 K6T9Q3-u3960864-m81ae10 和 W7K3N8-u3960864-m81ae10，检查会话，备份当前版，更新 Runtime 及配套 WebUI，保留桌面端与配置。
- 从 5b18642 和本轮 13 个文件差异在独立目录打包，未修改正式发行物。在 103 备份 LaunchAgent、profile 和迁移决策，旧包目录保留。新包传入后用内置 staging 安装在独立 SHA-256 路径。
- 使用内置更新器在单次 Node 进程内按归档 SHA-256 识别同版本构建，指定本地已校验安装包，不修改正式更新源或磁盘上的更新器。旧 PID 33777 启动切换前终端数为 0，stopIfIdle 后启用新包，保留原 Desktop。
- 验证正式地址、项目切换和真实同步通知，清理本地临时构建，保留 103 的安装包、旧版目录与备份。
- 用户要求本地提交。核对 K6T9Q3-u3960864-m81ae10 和 N4Q7C2-u3960864-m81ae10，按 Tasks 已部署版本单独暂存列表、详情、压缩、测试与文档改动。
- 在共享的 App.tsx 和 current-facts.md 中仅暂存 Tasks 改动，连同相关实现与回归共 13 个文件提交为 8cc9f33。
- 用户授权推送。已核对 K6T9Q3-u3960864-m81ae10 与 N4Q7C2-u3960864-m81ae10，准备将本地两笔提交一起推送到 origin/main。

## Verification
- 103 本机 447 条任务 3,909,162 B，接口约 90 ms。局域网直连首包 106 ms，下载 16,921 ms，解析 18 ms，无压缩。285 条响应 2,788,671 B，103 本机合计 43 ms。四个可见项目均已测量，第五个配置项未出现在界面，接口拒绝读取。
- 隔离 Chrome 访问 103，点击至首批 DOM 行出现分别为 26 条 1.105 s、285 条 17.445 s、447 条 26.169 s。285 和 447 条在收到响应头后下载分别用时 17.326 s 和 26.040 s，JSON 解析结束后 10 ms、17 ms 出现行节点。协议状态先于列表完成，两次慢请求均在 15 s 触发重复请求，耗时有重叠。
- 103 本机独立 WS 在 447 条项目镜像最后一条文件事件后 256 ms 异常关闭（1006）。本地隔离服务发送模拟 0.11 MB 事件成功，2.79 MB、3.91 MB 均触发 2 MiB 发送队列断开（1006）。
- 改动前两项新回归如期失败，WebUI 无缓存行，Runtime 不支持摘要列表接口。
- 新增大任务及静态 gzip 集成用例通过。项目切换与辅助方法 13 项通过，三套类型检查通过。
- 完整构建、CLI 与真实 PTY、715 项单测、51 项宿主测试、26 项集成测试通过。首次临时测速脚本缺少隔离配置，创建空配置后复测。
- 同一台 Chrome 加载 447 条模拟记录，70 ms 延迟和 170,000 B/s 下行。旧版 5b18642 为 3,644,910 B、28,494 ms、重复请求两次。新版约 55 KB、502 ms、首屏一次请求。详情 228 ms，重新打开 47 ms，未变响应含头部 348 B，打开的记录自动更新，WS 未断开。
- 最终版 Chrome 复测 447 条列表 55,395 B、729 ms，缓存 133 ms，详情 339 ms，实时更新正常。最终 Node 22 三套类型检查、构建、CLI 真实 PTY 检查、715 项单测、51 项宿主测试、26 项集成测试及 git diff --check 均通过。构建包体积及集成测试监听器警告未阻断。
- 103 Runtime 33777，桌面 35926，切换准备阶段终端为 0。归档 41772d72178f3de715e7964c622580e957ce280506d164d829dda6bc9ec9e3b5 校验通过。远端 WebUI 静态文件和 Runtime 改动模块摘要均等于本地产物，SQLite、PTY、CLI 检查正常。
- 103 新 PID 18285，迁移 profile 仅变更 Node 路径，原配置摘要一致，LAN 17777 和 Auto 防休眠正常。LaunchAgent、归档回执、WebUI 页面与全部引用资源一致。桌面 PID 35926 已自动重连新 Runtime 的 control.sock。
- Chrome 访问正式 103，加载 main-Bx8Kzca3.js。448 行 gzip 47,789 B，点击到行节点 254 ms、双帧 430 ms，打开详情 106 ms，缓存重访 10 ms、双帧 207 ms，版本未变仅传输 348 B。289 行 gzip 30,509 B、双帧 209 ms。连接保持正常，测试屏蔽终端连接操作。
- 正式服务收到 448 条项目的真实同步通知，仅 107 B，WS 仍处于 OPEN，后续摘要列表读取与条件查询均正常。git diff --check 通过，差异摘要与构建前一致。
- 提交前 Node 22 三套类型检查与 715 项单测通过。git diff --cached --check 通过，5b18642 到 8cc9f33 的二进制补丁摘要与 103 的 Tasks 部署基线完全一致。
- git push 完成，git ls-remote 确认远端 main 与本地均为 173d8cf，包含 8cc9f33。工作区干净。

## Notes
- 103 沿用 1.0.1 工作区构建。备份位于 ~/.sharkbay/install/tasks-K6T9Q3/，桌面 App 未替换，未新增提交或发布。
- 线上测量来自本机 Chrome，未操作用户 Ubuntu。已打开页面需刷新加载新版。
- 后续已完成本地提交，未推送。
- 已将 8cc9f33 推送至 SharkUI/SharkBay 的 main。
