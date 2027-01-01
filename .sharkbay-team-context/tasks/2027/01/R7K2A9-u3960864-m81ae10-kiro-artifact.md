---
kind: sharkbay_task
taskId: R7K2A9-u3960864-m81ae10
taskTag: R7K2A9
mode: task
title: 排查 Kiro CLI 无法完成 Artifact
status: completed
completedAt: 2027-01-01T04:31:48Z
actor: SharkUI
githubUserId: 3960864
machine: 81ae10
agent: Codex GPT-6
sessionId: 01a2cb3f-ce58-7e21-bb2c-d5b6bc44cfcb
branch: main
createdAt: 2027-01-01T04:25:35Z
updatedAt: 2027-01-01T04:31:48Z
---

## Summary
修复 WebUI 和父会话创建 Kiro Artifact 时缺少 chat 子命令的问题。保留原有信任与授权流程。仅本地验证，未部署或提交。

## Files
- .sharkbay/tasks/R7K2A9-u3960864-m81ae10-kiro-artifact.md
- src/main/artifact-runs.ts
- src/runtime/application-runtime.ts
- tests/artifact-runs.test.ts
- tests/web-runtime-integration.test.ts

## Work
- 参考 A5T8R2-u3960864-m81ae10、W8N4R2-u3960864-m464da1、F7K3T9-u3960864-m81ae10、H4K8P2-u3960864-m81ae10，区分 WebUI 创建和父会话发起的 Artifact。
- 103 的两次 Artifact 终端被关闭后均触发失败通知。查 CQOXIE-u3960864-m81ae10，普通会话已在命令中加 chat，两处 Runtime 创建 Artifact 时仅传可执行路径。修复两处共用的启动命令，不改变授权。
- 两个入口共用 artifactLaunchCommand，只有 Kiro 增加 chat，保留路径引用。用户选择仅在本地修复验证，不部署、不提交、不推送。
- 在临时仓库用隔离 Runtime 和模拟 Kiro 可执行文件验证父会话与 WebUI 两种流程，已清理临时目录。

## Verification
- 本地隔离 PTY 对比 Kiro CLI 3.14.0，同一合成 Artifact 提示直接传入返回 2，显式 chat 正常进入 workspace trust。
- 两个测试在实现前因缺少 chat 失败。修复后 npm run typecheck、npm run build:runtime 通过。
- npm test 718 项、npm run test:host 52 项、npm run test:integration 27 项全部通过。集成测试输出 ApplicationRuntime 的 MaxListenersExceededWarning。
- 真实 Kiro CLI 3.14.0 对旧命令报 unrecognized subcommand，使用编译后的 artifactLaunchCommand 进入 Trust this workspace，未确认信任或调用模型。
- 隔离 Runtime 两次收到 chat 和单一提示参数，两个 HTML 页面均可预览，artifact.sh complete 后父终端收到完成通知及回车。git diff --check 通过。

## Notes
- 只读检查现有会话，隔离复现。
