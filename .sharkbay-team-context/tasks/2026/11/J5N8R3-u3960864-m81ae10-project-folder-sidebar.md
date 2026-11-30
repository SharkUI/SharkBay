---
kind: sharkbay_task
taskId: J5N8R3-u3960864-m81ae10
taskTag: J5N8R3
mode: task
title: 普通项目目录沿用侧栏项目树布局
status: completed
actor: SharkUI
githubUserId: 3960864
machine: 81ae10
agent: Codex GPT-6
sessionId: 01a22c06-be2a-7463-9579-df66be2b971b
branch: main
createdAt: 2026-11-30T10:45:44Z
updatedAt: 2026-11-30T11:02:57Z
completedAt: 2026-11-30T11:02:57Z
commits:
  - 2460f408dd6123ab2ca1abc03f9824bbb81817ff
---

## Summary

普通目录与 Git 仓库现共用紧凑的项目行。选中普通目录后展开 Project folder，活动状态随选择在父行与子行之间移动。

## Files

- src/renderer/App.tsx
- src/styles/app.css
- docs/current-facts.md

## Work

- 参考 S4W8B2-u0-m854bf2 和 F7W2P4-u0-m854bf2 的项目与工作树层级。普通目录选中后显示 Project folder，活动状态跟随展开或收起的位置。
- Desktop 和 WebUI 复用同一项目行、活动徽章和选中样式。目录子行沿用项目选择操作，Git 仓库仍按需读取工作树。更新项目侧栏的现状说明。
- 用户要求提交并推送。仅暂存本次侧栏改动；当前 main 已含任务 A6P3K8-u3960864-m81ae10 的本地提交 ebe4191。
- 已提交 2460f40 并推送至 origin/main。

## Verification

- `git diff --check` 通过。
- 类型检查、Vite 生产构建和 88 项工作树协议及代理状态测试通过。
- 使用隔离 Runtime 打开 Electron 和 Chrome，实测普通目录与 Git 主工作树切换；Chrome 另核对键盘选中、目录菜单与 Git 分支、窄屏抽屉，确认目录不请求 Git 工作区。通过测试状态事件检查 Working 在父行与子行仅出现一次，并查看两种状态的截图。
- 单独导出暂存快照，类型检查和该快照的 85 项相关测试通过。git ls-remote 确认远端 main 指向 2460f40。

## Notes

- 当前工作区已有其他任务的未提交改动。
