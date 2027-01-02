---
kind: sharkbay_task
taskId: H8D2TN-u3960864-m81ae10
taskTag: H8D2TN
mode: quick
title: 本机全局安装 dsh-TUI 和 DSH 引擎
status: completed
completedAt: 2027-01-02T14:05:53Z
actor: SharkUI
githubUserId: 3960864
machine: 81ae10
agent: Codex GPT-6
sessionId: 01a2d683-aa6f-7980-bdba-7ed5767a2af7
branch: main
createdAt: 2027-01-02T13:58:00Z
updatedAt: 2027-01-02T14:05:53Z
---

## Summary
已为当前用户安装 dsh-TUI 0.22.2 与 DSH 0.4.0-rc.2，使用独立 Node 24.24.0 和独立 DSH_HOME，SharkBay 已识别。

## Files
- ~/.local/share/dsh-tui-cli/
- ~/.local/bin/{dsh,dsh-tui,dst}
- ~/.local/share/dsh-tui-cli/home/profiles/dsh-tui/
- ~/.dsh/storages/workspace.json.pre-dsh-tui-H8D2TN

## Work
- 参考 T9H4K2-u3960864-m81ae10 和 P7X2QH-u3960864-m81ae10，按 SharkBay 安装配方操作。未检测到已有命令。
- 默认安装遇到 ETARGET，当前 Node 24.14.1 也低于引擎要求。采用独立 Node 24.24.0 及指定版本，保留默认环境。
- 已安装启动器和引擎，按启动器的首次运行命令安装独立 profile。按上游提示备份已有工作区配置。
- 通过本地 npm 缓存和锁文件哈希校验恢复下载。默认 DSH_HOME 下存在 0.1.0-rc.6 旧插件，安装器拒绝加载；隔离新引擎的 DSH_HOME，保留原配置和兼容性检查。
- 完成离线插件安装，提供 dsh-tui、dst 和 dsh 三个用户命令。

## Verification
- Node 安装包 SHA-256 匹配，登录 shell 下 dsh-tui、dst、dsh 版本正常，SharkBay listAvailableAgentClis 已识别。首次 doctor 提示需初始化 profile。
- 重新运行 doctor 通过，profile 与启动器版本一致。隔离终端启动至登录页，未调用模型。原 workspace.json 比对一致，默认 Node 仍为 24.14.1。

## Notes
- 无需修改项目依赖。
