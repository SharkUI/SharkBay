---
kind: sharkbay_task
taskId: Q4W8C2-u3960864-m81ae10
taskTag: Q4W8C2
mode: quick
title: 调整本机 Codex 自动压缩阈值
status: completed
actor: SharkUI
githubUserId: 3960864
machine: 81ae10
agent: Codex GPT-6
sessionId: 01a2c744-bab7-7131-bf58-a701ef117462
branch: main
createdAt: 2026-12-30T14:09:25Z
updatedAt: 2026-12-30T14:09:30Z
completedAt: 2026-12-30T14:09:30Z
---

## Summary
已将本机用户级 Codex 自动压缩阈值调整为 180000 tokens。

## Files
- ~/.codex/config.toml

## Work
- 确认目标是用户级配置，保留其他设置及现有会话。
- 添加全局 model_auto_compact_token_limit = 180000。

## Verification
- 使用 tomllib 比较配置，确认仅新增目标键，文件权限保持 0600。
- codex features list 正常退出，未触发实际远程压缩。

## Notes
- 仅调整触发时机，远程压缩连接问题需另行判断。
