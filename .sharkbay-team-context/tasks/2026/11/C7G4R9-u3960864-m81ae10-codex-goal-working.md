---
kind: sharkbay_task
taskId: C7G4R9-u3960864-m81ae10
taskTag: C7G4R9
mode: task
title: 修复 Codex 自动续跑时误显示 Done
status: completed
actor: SharkUI
githubUserId: 3960864
machine: 81ae10
agent: Codex GPT-6
sessionId: 01a22102-014e-7530-bb46-e1f1d32734a5
branch: main
createdAt: 2026-11-28T17:02:40Z
updatedAt: 2026-11-30T11:08:59Z
completedAt: 2026-11-30T11:08:59Z
commits:
  - 86a239378b967b4831bbca1793db44f802fbb71a
---

## Summary

修复 Codex 目标任务自动开启新回合时仍显示上一轮 Done；同一个终端标签和选中 worktree 随已绑定 rollout 的当前回合更新。

## Files
- src/main/hooks/codex-turn-reader.ts
- src/main/hooks/state-manager.ts
- src/main/hooks/types.ts
- tests/agent-status.test.ts
- docs/agent-status.md

## Work
- 查阅 A9S4R7-u3960864-m81ae10、S6C9D4-u3960864-m81ae10、W6P2D8-u3960864-m81ae10 及 Orca 的 Codex transcript 回合读取。
- 对照本机运行终端的诊断与 rollout 事件元数据，确认旧回合 task_complete 紧接着自动 task_started；进度已跨多个回合，但无新 prompt hook 或 OSC 状态。复现标签及 worktree 共用的源证据误留 Done。
- 计划先写完整续跑回归，再让现有增量读取识别已绑定会话的新回合，最后验证会话边界、迟到事件以及两层状态投影。

- 已绑定的 Codex rollout 持续读取结构化回合开始和结束，采用最新明确回合；同批次跳过过时结束，已有完成结果和会话边界继续独立处理。

- 用户要求将本任务列出的五个文件独立提交，再与 P6K9T4-u3960864-m81ae10 的提交一并推送至 main。
- 五个文件已提交为 86a2393，并随 7c905a6 推送至 origin/main。

## Verification
- 修复前连续目标和恢复历史两项回归失败。新增 3 项回归后，npm test 711 项、Runtime 集成 23 项、构建、类型检查和 git diff --check 通过。

- 真实 Chrome 连隔离 Runtime 和真实 Git worktree，使用生成的 hook CLI 和临时 rollout 重放，标签与选中的 worktree 均按 Working → Done → Working → Done 更新；隔离实例已清理。
- 现场 Runtime PID 7031 未重启，源码修复尚未加载到现有会话。无提交或部署。

- 提交前类型检查、711 项单元测试、23 项 Web Runtime 集成测试和暂存差异检查通过。推送后远端 main 已核实，工作区干净。

## Notes
- 现场仅检查回合与状态元数据。保持运行中的用户 Runtime 和终端会话。
