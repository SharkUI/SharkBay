---
kind: sharkbay_task
taskId: D3K7WT-u3960864-m81ae10
taskTag: D3K7WT
mode: task
title: 将 Share 文件链接有效期延长至 30 天
status: completed
completedAt: 2027-01-02T13:10:03Z
actor: SharkUI
githubUserId: 3960864
machine: 81ae10
agent: Codex GPT-6
sessionId: 01a2d683-aa6f-7980-bdba-7ed5767a2af7
branch: main
createdAt: 2027-01-02T13:09:00Z
updatedAt: 2027-01-02T13:16:04Z
---

## Summary
已将 share.sh 生成的协议说明和更新日志改为自创建起 30 天有效。

## Files
- src/main/harness.ts
- tests/harness.test.ts
- CHANGELOG.md

## Work
- 参考 S6H8Q3-u3960864-m81ae10，更新 share.sh 协议说明，与内置服务的 30 天有效期保持一致。
- 新增协议安装断言，修正分享页链接的描述。保留已有 1.1.0 发布记录和无关改动。
- 检查 CLI 探测和安装、启动参数、会话恢复、原生状态开关、后台任务、UI、旧连接器移除和协议，核对本地缓存的 dsh-TUI 0.22.2 状态上报默认值。

## Verification
- 新增断言在旧协议下失败，修改后 npm run test:host -- tests/harness.test.ts 31 项通过，npm run typecheck 及 git diff --check 通过。

## Notes
- 有效期从首次创建时计算。
