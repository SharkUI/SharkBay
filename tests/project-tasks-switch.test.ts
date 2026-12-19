import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ProjectCandidate, ProtocolStatus, TaskViewModel, TaskSummary } from "../src/shared/types.js";
import type { TaskListItem, TasksChangedEvent } from "../src/renderer/types.js";

const source = ts.createSourceFile("App.tsx", readFileSync(new URL("../src/renderer/App.tsx", import.meta.url), "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const names = ["ProjectDetailPane", "TasksDetailTab", "localPathFromCandidate", "localPathFromProjectUri", "taskPill"];
const declarations = source.statements.filter((node): node is ts.FunctionDeclaration => ts.isFunctionDeclaration(node) && Boolean(node.name && names.includes(node.name.text)));
// Mount the real detail pane and Tasks component without loading xterm or Electron.
const script = ts.transpileModule(declarations.map((node) => node.getText(source)).join("\n"), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React },
}).outputText;

let tree: ReactTestRenderer;
afterEach(() => { act(() => tree?.unmount()); tree = undefined!; });
const task = (title: string): TaskViewModel => ({
  taskId: "A1B2C3-u1-mtest", taskTag: "A1B2C3", title, mode: "task", status: "active", sync: "local",
  owner: { githubLogin: "fixture" }, sourceKind: "local-md", sourcePath: "task.md", readOnly: false,
  frontmatter: {}, bodyMarkdown: "", rawMarkdown: "",
});
function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function fixture() {
  const listeners = new Set<(event: TasksChangedEvent) => void>();
  const api = {
    getTasks: vi.fn(async ({ repoPath }: { repoPath: string }): Promise<TaskListItem[]> => [task(repoPath)]),
    getTask: vi.fn(async ({ repoPath, taskId }: { repoPath: string; taskId: string }) => ({ ...task(repoPath), taskId })),
    cachedTasks: vi.fn((_repoPath: string): TaskSummary[] | undefined => undefined),
    getStatus: vi.fn(async (): Promise<Pick<ProtocolStatus, "installed" | "harnessUpdate" | "autoInstallDisabled"> & { lastError?: string }> =>
      ({ installed: false, harnessUpdate: { required: false, files: [] } })),
    onTasksChanged: (callback: (event: TasksChangedEvent) => void) => { listeners.add(callback); return () => { listeners.delete(callback); }; },
  };
  const empty = () => null;
  const Pane = runInNewContext(`${script}\nProjectDetailPane`, {
    React, ...React, getBridge: () => ({ protocol: api }),
    detailTabs: [{ id: "git", label: "Git" }, { id: "tasks", label: "Tasks" }],
    startVisibleRefreshInterval: () => () => {}, taskDetailRefreshIntervalMs: 15000,
    cx: (...values: unknown[]) => values.filter(Boolean).join(" "), asMessage: (error: Error) => error.message,
    taskRestoreCommand: () => null, taskDetailCommits: () => [], inferAgentSessionRestoreAgent: () => null,
    formatTaskDetailTime: () => undefined,
    GitDetailTab: empty, SessionsDetailTab: empty, FilesDetailTab: empty,
    TaskDetailSummarySection: empty, TaskDetailFact: empty, TaskDetailFilesSection: empty,
    TaskDetailWorkSection: empty, TaskDetailListSection: empty, TaskDetailArtifactsSection: empty, TaskDetailReviewsSection: empty,
  }) as React.ComponentType<any>;
  const setToast = vi.fn();
  const render = async (name: string) => {
    const candidate = { id: name, uri: `local:/${name}`, providerKind: "local" } as ProjectCandidate;
    await act(async () => {
      const pane = React.createElement(Pane, { candidate, detail: null, agentClis: [], setToast });
      if (tree) tree.update(pane); else tree = create(pane);
    });
  };
  const selectTasks = async () => { await act(async () => tree.root.findByProps({ id: "project-detail-tab-tasks" }).props.onClick()); };
  const titles = () => tree.root.findAllByProps({ className: "task-title" }).map((entry) => entry.children.join(""));
  return { api, render, selectTasks, titles, setToast, listeners };
}

describe("project Tasks identity", () => {
  it("shows cached web rows, fetches only the open record and ignores stale details", async () => {
    const f = fixture();
    const row: TaskSummary = { taskId: "A", taskTag: "A1B2C3", title: "Cached A", status: "active", sync: "local",
      owner: { githubLogin: "fixture" }, sourcePath: "a.md", revision: "1" };
    f.api.cachedTasks.mockImplementation((repoPath) => repoPath === "/A" ? [row] : undefined);
    f.api.getTasks.mockReturnValueOnce(new Promise(() => {}));
    await f.render("A"); await f.selectTasks();
    expect(f.titles()).toEqual(["Cached A"]);
    expect(f.api.getTask).not.toHaveBeenCalled();
    const pending = deferred<TaskViewModel>();
    f.api.getTask.mockReturnValueOnce(pending.promise);
    await act(async () => tree.root.findByProps({ className: "queue-item" }).props.onClick());
    expect(f.api.getTask).toHaveBeenCalledWith({ repoPath: "/A", taskId: "A" });
    f.api.getTask.mockResolvedValueOnce({ ...task("New"), taskId: "A", rawMarkdown: "new record" });
    await act(async () => { for (const cb of f.listeners) cb({ repoPath: "/A", tasks: [{ ...row, revision: "2" }] }); });
    await act(async () => { pending.resolve({ ...task("Old"), taskId: "A", rawMarkdown: "old record" }); });
    expect(tree.root.findByType("pre").children).toEqual(["new record"]);
    expect(f.api.getTask).toHaveBeenCalledTimes(2);
    f.api.getTask.mockRejectedValueOnce(new Error("Detail unavailable"));
    await act(async () => { for (const cb of f.listeners) cb({ repoPath: "/A", tasks: [{ ...row, revision: "3" }] }); });
    expect(f.titles()).toEqual(["Cached A"]);
    expect(f.setToast).toHaveBeenCalledWith({ tone: "error", message: "Detail unavailable" });
    await f.render("B");
    expect(f.titles()).toEqual(["/B"]);
  });

  it("shows the team sync blocker alongside usable local tasks", async () => {
    const f = fixture();
    const reason = "Team sync needs write access to the GitHub repository on origin.";
    f.api.getStatus.mockResolvedValue({ installed: true, lastError: reason, harnessUpdate: { required: false, files: [] } });
    await f.render("A"); await f.selectTasks();

    const status = tree.root.findByProps({ role: "status" });
    expect(status.findByType("p").children).toEqual([reason]);
    expect(f.titles()).toEqual(["/A"]);
    expect(tree.root.findAllByType("button").some((button) => button.children.includes("Install Protocol"))).toBe(false);
  });

  it("only asks for user action for customized files or an explicitly disabled Harness", async () => {
    const f = fixture();
    await f.render("A"); await f.selectTasks();
    expect(tree.root.findAllByType("h4")).toHaveLength(0);
    f.api.getStatus.mockResolvedValue({
      installed: true,
      harnessUpdate: { required: true, files: [{ path: "review.sh", reason: "outdated" }, { path: "protocol.md", reason: "changed" }] },
    });
    await act(async () => { for (const callback of f.listeners) callback({ repoPath: "/A", tasks: [task("/A")] }); });
    expect(tree.root.findByType("h4").children).toEqual(["Local Harness Changes"]);
    expect(tree.root.findByProps({ className: "summary-text protocol-harness-files" }).children).toEqual(["protocol.md"]);
    f.api.getStatus.mockResolvedValue({ installed: false, autoInstallDisabled: true, harnessUpdate: { required: false, files: [] } });
    await act(async () => { for (const callback of f.listeners) callback({ repoPath: "/A", tasks: [] }); });
    expect(tree.root.findByType("h4").children).toEqual(["Task Protocol Disabled"]);
  });

  it("clears the previous task detail and protocol status while the new project loads", async () => {
    const f = fixture(); await f.render("A"); await f.selectTasks();
    expect(f.titles()).toEqual(["/A"]);
    act(() => tree.root.findByProps({ className: "queue-item" }).props.onClick());
    expect(tree.root.findByType("h3").children).toEqual(["/A"]);
    const next = deferred<TaskViewModel[]>();
    f.api.getTasks.mockReturnValueOnce(next.promise);
    f.api.getStatus.mockReturnValueOnce(new Promise(() => {}));
    await f.render("B");
    expect(tree.root.findAllByType("h3")).toHaveLength(0);
    expect(f.titles()).toEqual([]);
    expect(tree.root.findAllByType("h4")).toHaveLength(0);
    expect(tree.root.findByProps({ id: "project-detail-tab-tasks" }).props["aria-selected"]).toBe(true);
    await act(async () => { next.resolve([task("/B")]); });
    expect(f.titles()).toEqual(["/B"]);
    expect(f.api.getTasks.mock.calls.map(([input]) => input.repoPath)).toEqual(["/A", "/B"]);
  });

  it("does not retain old tasks when switching with Tasks hidden and the next request fails", async () => {
    const f = fixture(); await f.render("A"); await f.selectTasks();
    await act(async () => tree.root.findByProps({ id: "project-detail-tab-git" }).props.onClick());
    await f.render("B");
    f.api.getTasks.mockRejectedValueOnce(new Error("B unavailable"));
    await f.selectTasks();
    expect(f.titles()).toEqual([]);
    expect(f.setToast).toHaveBeenCalledWith({ tone: "error", message: "B unavailable" });
  });

  it("ignores requests and task events from a project left during rapid A/B/A switching", async () => {
    const f = fixture(), oldA = deferred<TaskViewModel[]>(), oldB = deferred<TaskViewModel[]>();
    f.api.getTasks.mockReturnValueOnce(oldA.promise).mockReturnValueOnce(oldB.promise);
    await f.render("A"); await f.selectTasks(); await f.render("B"); await f.render("A");
    expect(f.titles()).toEqual(["/A"]);
    await act(async () => { oldA.resolve([task("stale A")]); oldB.resolve([task("stale B")]); });
    expect(f.titles()).toEqual(["/A"]);
    expect(f.listeners.size).toBe(1);
    act(() => { for (const callback of f.listeners) callback({ repoPath: "/B", tasks: [task("B event")] }); });
    expect(f.titles()).toEqual(["/A"]);
    act(() => { for (const callback of f.listeners) callback({ repoPath: "/A", tasks: [task("A updated")] }); });
    expect(f.titles()).toEqual(["A updated"]);
  });
});
