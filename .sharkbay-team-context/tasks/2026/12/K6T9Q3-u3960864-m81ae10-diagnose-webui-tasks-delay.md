---
kind: sharkbay_task
taskId: K6T9Q3-u3960864-m81ae10
taskTag: K6T9Q3
mode: task
title: 排查 103 WebUI 右侧 Tasks 显示延迟
status: completed
actor: SharkUI
githubUserId: 3960864
machine: 81ae10
agent: Codex GPT-6
sessionId: 01a288ca-a901-79c2-a16e-de60424d9ed0
branch: main
createdAt: 2026-12-18T12:04:37Z
updatedAt: 2026-12-18T12:07:13Z
completedAt: 2026-12-18T12:07:13Z
---

## Summary
103 WebUI Tasks 慢主要因为列表请求携带所有任务的完整内容，未压缩，下载完成才显示。15 秒轮询叠加在途请求，全量任务推送还可能超过 WebSocket 2 MiB 队列上限。

## Files
- .sharkbay/tasks/K6T9Q3-u3960864-m81ae10-diagnose-webui-tasks-delay.md

## Work
- 已核对 T8P4W2-u3960864-m81ae10、R9P4W7-u3960864-m81ae10 和 W7K3N8-u3960864-m81ae10。用 CodeGraph 定位 TasksDetailTab 与 getTasks，计划对比线上命令响应及列表显示时刻。
- 查阅 NNJDN0-u3960864-m81ae10。Tasks 激活时立即并发读取任务及协议状态，getTasks 读取本地及镜像，回复包含原始 Markdown、正文和分段。
- 对比 103 回环和局域网接口，使用隔离 Chrome 测量真实页面，屏蔽终端列表和输入以免接管用户终端。
- 核对界面每 15 秒重复刷新、任务标题额外读取与全量事件广播。被动观察 103 任务目录及独立 WebSocket 的时间关系，并用内存编译的本地 HTTP 服务复现队列上限。

## Verification
- 103 本机 447 条任务 3,909,162 B，接口约 90 ms。局域网直连首包 106 ms，下载 16,921 ms，解析 18 ms，无压缩。285 条响应 2,788,671 B，103 本机合计 43 ms。四个可见项目均已测量，第五个配置项未出现在界面，接口拒绝读取。
- 隔离 Chrome 访问 103，点击至首批 DOM 行出现分别为 26 条 1.105 s、285 条 17.445 s、447 条 26.169 s。285 和 447 条在收到响应头后下载分别用时 17.326 s 和 26.040 s，JSON 解析结束后 10 ms、17 ms 出现行节点。协议状态先于列表完成，两次慢请求均在 15 s 触发重复请求，耗时有重叠。
- 103 本机独立 WS 在 447 条项目镜像最后一条文件事件后 256 ms 异常关闭（1006）。本地隔离服务发送模拟 0.11 MB 事件成功，2.79 MB、3.91 MB 均触发 2 MiB 发送队列断开（1006）。

## Notes
- 限于诊断，保护 103 的运行会话。不记录项目任务正文或认证信息。
- 时间为当前机器 Chrome 至 103 的样本，未操作用户 Ubuntu。建议列表只传摘要、按需读取详情、合并在途请求、推送变化通知或增量。不修改产品代码或部署。
