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
updatedAt: 2026-11-30T10:50:38Z
completedAt: 2026-11-30T10:50:38Z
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

## Verification

- `git diff --check` 通过。
- 类型检查、Vite 生产构建和 88 项工作树协议及代理状态测试通过。
- 使用隔离 Runtime 打开 Electron 和 Chrome，实测普通目录与 Git 主工作树切换；Chrome 另核对键盘选中、目录菜单与 Git 分支、窄屏抽屉，确认目录不请求 Git 工作区。通过测试状态事件检查 Working 在父行与子行仅出现一次，并查看两种状态的截图。

## Notes

- 当前工作区已有其他任务的未提交改动。
