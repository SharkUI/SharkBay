import type { CaffeinateStatus } from "../src/shared/caffeinate.js";
import { contextBridge, ipcRenderer } from "electron";
import { appChannels } from "../src/shared/app-events.js";
import type { AttachmentPromptInput } from "../src/shared/application-api.js";
import { ipcChannels as channels } from "../src/shared/ipc-channels.js";
import type { AppUpdateState } from "../src/shared/app-updates.js";
import type { PluginSummary } from "../src/plugins/plugin-host.js";
import type {
  AgentCli,
  AgentProjectStatusEvent,
  AppConfig,
  AppearanceThemeInput,
  CaffeinateModeInput,
  StatusChangeNotificationsInput,
  TerminalAppearanceInput,
  BrowserActionInput,
  BrowserCloseInput,
  BrowserCreateInput,
  BrowserFindInput,
  BrowserFoundInPageEvent,
  BrowserNavigateInput,
  BrowserResizeInput,
  BrowserSession,
  BrowserStopFindInput,
  BrowserUpdateEvent,
  FindPopoverOpenInput,
  CodeGraphProjectStatus,
  DeleteFileInput,
  DeleteFileResult,
  InstallToolInput,
  InstallToolResult,
  InstallRecipe,
  ListInstallRecipesInput,
  DiagnosticsSnapshot,
  InstallLogEvent,
  PathExistsInput,
  PathExistsResult,
  CloneProjectInput,
  CloneProjectResult,
  ProjectConfigInput,
  ProjectScanInput,
  ProjectDetail,
  ProjectSetupStatus,
  GitHubInfo,
  GitWorkspace,
  ProjectFilesInput,
  ProjectFilesResult,
  ReadFileInput,
  ReadFileResult,
  RenameFileInput,
  RenameFileResult,
  ReviewRunStartedEvent,
  ReviewRunUpdatedEvent,
  ReviewRun,
  ReviewStartInput,
  WriteFileInput,
  WriteFileResult,
  RenameProjectInput,
  RemoveProjectInput,
  CreateWorktreeInput,
  CreateWorktreeResult,
  ScanProjectsResult,
  TaskViewModel,
  TerminalCloseInput,
  TerminalCreateInput,
  TerminalDataEvent,
  TerminalExitEvent,
  TerminalInput,
  TerminalResizeInput,
  TerminalSession,
  TerminalUpdateEvent,
  ArtifactReadyEvent,
  ArtifactRunStartedEvent,
  TasksGetInput,
  ProtocolInstallInput,
  ProtocolStatus,
  TasksChangedEvent,
  ProtocolUninstallInput,
  ProtocolUninstallResult,
  GitHubIdentity,
  UsageReportFilter,
  UsageReportResult,
  UsageSummary,
  HookSessionViewModel,
  TelegramConfigView,
  TelegramPairCodeResult,
  TelegramRevokeUserInput,
  TelegramSetEnabledInput,
  TelegramSetTokenInput,
  TelegramSetTokenResult
} from "../src/shared/types.js";

function createAppEventSubscription(channel: string) {
  const listeners = new Set<() => void>();
  let pending = false;
  ipcRenderer.on(channel, () => {
    if (!listeners.size) {
      pending = true;
      return;
    }
    listeners.forEach((callback) => callback());
  });
  return (callback: () => void) => {
    listeners.add(callback);
    if (pending) {
      pending = false;
      queueMicrotask(callback);
    }
    return () => listeners.delete(callback);
  };
}

const onOpenSettings = createAppEventSubscription(appChannels.openSettings);
const onNewTerminalTab = createAppEventSubscription(appChannels.newTerminalTab);
const onOpenFind = createAppEventSubscription(appChannels.openFind);
const onFindClosed = createAppEventSubscription(appChannels.findClosed);

const focusTerminalSessionListeners = new Set<(id: string) => void>();
ipcRenderer.on(appChannels.focusTerminalSession, (_ev, id: string) => {
  focusTerminalSessionListeners.forEach((cb) => cb(id));
});
const onFocusTerminalSession = (callback: (id: string) => void) => {
  focusTerminalSessionListeners.add(callback);
  return () => focusTerminalSessionListeners.delete(callback);
};

type RestoreAgentSessionPayload = { cwdUri: string; projectName: string; agentId: string; hookSessionId: string };
const restoreAgentSessionListeners = new Set<(payload: RestoreAgentSessionPayload) => void>();
ipcRenderer.on(appChannels.restoreAgentSession, (_ev, payload: RestoreAgentSessionPayload) => {
  restoreAgentSessionListeners.forEach((cb) => cb(payload));
});
const onRestoreAgentSession = (callback: (payload: RestoreAgentSessionPayload) => void) => {
  restoreAgentSessionListeners.add(callback);
  return () => restoreAgentSessionListeners.delete(callback);
};

type LaunchAgentSessionPayload = { cwdUri: string; projectName: string; agentId: string };
const launchAgentSessionListeners = new Set<(payload: LaunchAgentSessionPayload) => void>();
ipcRenderer.on(appChannels.launchAgentSession, (_ev, payload: LaunchAgentSessionPayload) => {
  launchAgentSessionListeners.forEach((cb) => cb(payload));
});
const onLaunchAgentSession = (callback: (payload: LaunchAgentSessionPayload) => void) => {
  launchAgentSessionListeners.add(callback);
  return () => launchAgentSessionListeners.delete(callback);
};

function invoke<Result>(channel: string, payload?: unknown): Promise<Result> {
  return ipcRenderer.invoke(channel, payload) as Promise<Result>;
}

let runtimeState: "connected" | "disconnected" = "connected";
let runtimeClientId = "";
const runtimeOwners = new Map<string, string | null>();
const controlListeners = new Set<() => void>();
const notifyControl = () => controlListeners.forEach((callback) => callback());
ipcRenderer.on(channels.terminalControl, (_event, value: { sessionId: string; ownerId: string | null }) => { runtimeOwners.set(value.sessionId, value.ownerId); notifyControl(); });
ipcRenderer.on(channels.runtimeConnection, (_event, value: "connected" | "disconnected") => { runtimeState = value; notifyControl(); });
const listRuntimeTerminals = async () => {
  const hello = await ipcRenderer.invoke(channels.runtimeHello); runtimeClientId = hello.clientId;
  const terminals: import("../src/shared/application-api.js").RuntimeTerminal[] = await ipcRenderer.invoke(channels.runtimeList);
  runtimeOwners.clear(); for (const terminal of terminals) runtimeOwners.set(terminal.session.id, terminal.ownerId);
  notifyControl(); return terminals;
};
const runtime = {
  host: "electron" as const,
  dispose: () => {},
  connection: () => runtimeState,
  onConnection: (callback: (state: "connected" | "disconnected") => void) => { callback(runtimeState); const listener = (_event: unknown, state: "connected" | "disconnected") => callback(state); ipcRenderer.on(channels.runtimeConnection, listener); return () => ipcRenderer.removeListener(channels.runtimeConnection, listener); },
  onControl: (callback: () => void) => { controlListeners.add(callback); return () => controlListeners.delete(callback); },
  onNotice: (callback: (message: string) => void) => { const listener = (_event: unknown, message: string) => callback(message); ipcRenderer.on(channels.runtimeNotice, listener); return () => ipcRenderer.removeListener(channels.runtimeNotice, listener); },
  onTerminalsChanged: (callback: (terminals: import("../src/shared/application-api.js").RuntimeTerminal[]) => void) => {
    const changed = () => { void listRuntimeTerminals().then(callback).catch(() => {}); };
    ipcRenderer.on(channels.terminalUpdate, changed); ipcRenderer.on(channels.terminalExit, changed);
    return () => { ipcRenderer.removeListener(channels.terminalUpdate, changed); ipcRenderer.removeListener(channels.terminalExit, changed); };
  },
  listTerminals: listRuntimeTerminals,
  attachTerminal: (sessionId: string) => { void ipcRenderer.invoke(channels.runtimeAttach, { sessionId }).catch((error) => console.error(error.message)); },
  canControl: (sessionId: string) => runtimeState === "connected" && !!runtimeClientId && runtimeOwners.get(sessionId) === runtimeClientId,
  takeControl: async (sessionId: string) => { await ipcRenderer.invoke(channels.runtimeClaim, { sessionId }); await listRuntimeTerminals(); await ipcRenderer.invoke(channels.runtimeAttach, { sessionId }); },
  submitAttachmentPrompt: (input: AttachmentPromptInput): Promise<void> => ipcRenderer.invoke(channels.terminalSubmitAttachments, input),
  previewUrl: (url: string) => url,
};
const sharkBayApi = {
  runtime,
  updates: {
    getState: () => invoke<AppUpdateState>(channels.appUpdateGetState),
    check: () => invoke<AppUpdateState>(channels.appUpdateCheck),
    install: () => invoke<void>(channels.appUpdateInstall),
    onChanged: (callback: (state: AppUpdateState) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, state: AppUpdateState) => callback(state);
      ipcRenderer.on(channels.appUpdateChanged, listener);
      return () => ipcRenderer.removeListener(channels.appUpdateChanged, listener);
    },
  },
  app: {
    onOpenSettings,
    onNewTerminalTab,
    onFocusTerminalSession,
    onRestoreAgentSession,
    onLaunchAgentSession,
    onOpenFind,
    onFindClosed,
  },
  config: {
    listRoots: () => invoke<AppConfig>(channels.listRoots),
    addProject: (input: ProjectConfigInput) => invoke<AppConfig>(channels.addProject, input),
    cloneProject: (input: CloneProjectInput) => invoke<CloneProjectResult>(channels.cloneProject, input),
    removeProject: (input: RemoveProjectInput) => invoke<AppConfig>(channels.removeProject, input),
    renameProject: (input: RenameProjectInput) => invoke<AppConfig>(channels.renameProject, input),
    pickProjectFolder: () => invoke<{ cancelled: boolean; paths: string[] }>(channels.pickProjectFolder),
    createWorktree: (input: CreateWorktreeInput) => invoke<CreateWorktreeResult>(channels.createWorktree, input),
    openWorktree: (input: { repoPath: string; worktreePath: string }) => invoke<AppConfig>(channels.openWorktree, input),
    removeWorktree: (input: { repoPath: string; worktreePath: string }) => invoke<AppConfig>(channels.removeWorktree, input),
    deleteLocalBranch: (input: { repoPath: string; branch: string }) => invoke<AppConfig>(channels.deleteLocalBranch, input),
    setAppearanceTheme: (input: AppearanceThemeInput) => invoke<AppConfig>(channels.setAppearanceTheme, input),
    setStatusChangeNotifications: (input: StatusChangeNotificationsInput) => invoke<AppConfig>(channels.setStatusChangeNotifications, input),
    setIslandEnabled: (input: { enabled: boolean }) => invoke<AppConfig>(channels.setIslandEnabled, input),
    getCaffeinateStatus: () => invoke<CaffeinateStatus>(channels.getCaffeinateStatus),
    onCaffeinateChanged: (callback: (status: CaffeinateStatus) => void) => {
      const listener = (_event: unknown, status: CaffeinateStatus) => callback(status);
      ipcRenderer.on("power:changed", listener);
      return () => ipcRenderer.removeListener("power:changed", listener);
    },
    setCaffeinateMode: (input: CaffeinateModeInput) => invoke<AppConfig>(channels.setCaffeinateMode, input),
    setTerminalAppearance: (input: TerminalAppearanceInput) => invoke<AppConfig>(channels.setTerminalAppearance, input)
  },
  projects: {
    getSetupStatus: (input: { repoPath: string }) => invoke<ProjectSetupStatus>(channels.projectSetupStatus, input),
    scan: (input?: ProjectScanInput) => invoke<ScanProjectsResult>(channels.scanProjects, input),
    getDetail: (input: { projectUri: string }) => invoke<ProjectDetail>(channels.getProjectDetail, input),
    getGitHub: (input: { projectUri: string }) => invoke<GitHubInfo>(channels.readProjectGitHub, input),
    getGitWorkspace: (input: { repoPath: string }) => invoke<GitWorkspace>(channels.getGitWorkspace, input),
    fetchGitBranches: (input: { repoPath: string }) => invoke<void>(channels.fetchGitBranches, input),
    listFiles: (input: ProjectFilesInput) => invoke<ProjectFilesResult>(channels.listProjectFiles, input),
    readFile: (input: ReadFileInput) => invoke<ReadFileResult>(channels.readProjectFile, input),
    writeFile: (input: WriteFileInput) => invoke<WriteFileResult>(channels.writeProjectFile, input),
    deleteFile: (input: DeleteFileInput) => invoke<DeleteFileResult>(channels.deleteProjectFile, input),
    renameFile: (input: RenameFileInput) => invoke<RenameFileResult>(channels.renameProjectFile, input)
  },
  codeGraph: {
    getStatus: (input: { projectUri: string }) => invoke<CodeGraphProjectStatus>(channels.codeGraphGetStatus, input),
    ensureStatus: (input: { projectUri: string }) => invoke<CodeGraphProjectStatus>(channels.codeGraphEnsureStatus, input)
  },
  terminal: {
    create: (input: TerminalCreateInput) => invoke<TerminalSession>(channels.createTerminal, input),
    input: (input: TerminalInput) => invoke<TerminalSession>(channels.terminalInput, input),
    inputFire: (input: TerminalInput) => { ipcRenderer.send(channels.terminalInput, input); },
    recordPrompt: (input: { terminalSessionId: string; text: string }) => { ipcRenderer.send(channels.recordSessionPrompt, input); },
    recordPromptHistoryEntry: (input: { key: string; text: string }) => { ipcRenderer.send(channels.recordPromptHistoryEntry, input); },
    loadPromptHistory: (input: { sessionId: string }) => invoke<string[]>(channels.loadSessionPromptHistory, input),
    resize: (input: TerminalResizeInput) => invoke<TerminalSession>(channels.resizeTerminal, input),
    close: (input: TerminalCloseInput) => invoke<TerminalSession>(channels.closeTerminal, input),
    onData: (callback: (event: TerminalDataEvent) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: TerminalDataEvent) => callback(payload);
      ipcRenderer.on(channels.terminalData, listener);
      return () => ipcRenderer.removeListener(channels.terminalData, listener);
    },
    onExit: (callback: (event: TerminalExitEvent) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: TerminalExitEvent) => callback(payload);
      ipcRenderer.on(channels.terminalExit, listener);
      return () => ipcRenderer.removeListener(channels.terminalExit, listener);
    },
    onUpdate: (callback: (event: TerminalUpdateEvent) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: TerminalUpdateEvent) => callback(payload);
      ipcRenderer.on(channels.terminalUpdate, listener);
      return () => ipcRenderer.removeListener(channels.terminalUpdate, listener);
    },
    onArtifactReady: (callback: (event: ArtifactReadyEvent) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: ArtifactReadyEvent) => callback(payload);
      ipcRenderer.on(channels.openArtifact, listener);
      return () => ipcRenderer.removeListener(channels.openArtifact, listener);
    },
    onArtifactStarted: (callback: (event: ArtifactRunStartedEvent) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: ArtifactRunStartedEvent) => callback(payload);
      ipcRenderer.on(channels.artifactRunStarted, listener);
      return () => ipcRenderer.removeListener(channels.artifactRunStarted, listener);
    }
  },
  reviews: {
    start: (input: ReviewStartInput) => invoke<ReviewRunStartedEvent>(channels.startReview, input),
    cancel: (input: { runId: string }) => invoke<ReviewRun>(channels.cancelReview, input),
    onStarted: (callback: (event: ReviewRunStartedEvent) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: ReviewRunStartedEvent) => callback(payload);
      ipcRenderer.on(channels.reviewRunStarted, listener);
      return () => ipcRenderer.removeListener(channels.reviewRunStarted, listener);
    },
    onUpdated: (callback: (event: ReviewRunUpdatedEvent) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: ReviewRunUpdatedEvent) => callback(payload);
      ipcRenderer.on(channels.reviewRunUpdated, listener);
      return () => ipcRenderer.removeListener(channels.reviewRunUpdated, listener);
    }
  },
  browser: {
    create: (input: BrowserCreateInput) => invoke<BrowserSession>(channels.createBrowser, input),
    navigate: (input: BrowserNavigateInput) => invoke<BrowserSession>(channels.browserNavigate, input),
    resize: (input: BrowserResizeInput) => invoke<BrowserSession>(channels.browserResize, input),
    close: (input: BrowserCloseInput) => invoke<BrowserSession>(channels.browserClose, input),
    goBack: (input: BrowserActionInput) => invoke<BrowserSession>(channels.browserGoBack, input),
    goForward: (input: BrowserActionInput) => invoke<BrowserSession>(channels.browserGoForward, input),
    reload: (input: BrowserActionInput) => invoke<BrowserSession>(channels.browserReload, input),
    find: (input: BrowserFindInput) => invoke<void>(channels.browserFind, input),
    stopFind: (input: BrowserStopFindInput) => invoke<void>(channels.browserStopFind, input),
    openFindPopover: (input: FindPopoverOpenInput) => invoke<void>(channels.findPopoverOpen, input),
    closeFindPopover: () => invoke<void>(channels.findPopoverClose),
    onUpdate: (callback: (event: BrowserUpdateEvent) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: BrowserUpdateEvent) => callback(payload);
      ipcRenderer.on(channels.browserUpdate, listener);
      return () => ipcRenderer.removeListener(channels.browserUpdate, listener);
    },
    onFoundInPage: (callback: (event: BrowserFoundInPageEvent) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: BrowserFoundInPageEvent) => callback(payload);
      ipcRenderer.on(channels.browserFoundInPage, listener);
      return () => ipcRenderer.removeListener(channels.browserFoundInPage, listener);
    }
  },
  agents: {
    listClis: (input?: { cwdUri?: string }) => invoke<AgentCli[]>(channels.listAgentClis, input),
    listInstallRecipes: (input: ListInstallRecipesInput) => invoke<InstallRecipe[]>(channels.listInstallRecipes, input),
    installTool: (input: InstallToolInput) => invoke<InstallToolResult>(channels.installTool, input),
    setHooksEnabled: (input: { agentId: string; enabled: boolean }) => invoke<void>(channels.setHooksEnabled, input),
    onStatus: (callback: (event: AgentProjectStatusEvent) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: AgentProjectStatusEvent) => callback(payload);
      ipcRenderer.on(channels.agentStatus, listener);
      return () => ipcRenderer.removeListener(channels.agentStatus, listener);
    },
    onInstallLog: (callback: (event: InstallLogEvent) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: InstallLogEvent) => callback(payload);
      ipcRenderer.on(channels.installLog, listener);
      return () => ipcRenderer.removeListener(channels.installLog, listener);
    }
  },
  targets: {
    pathExists: (input: PathExistsInput) => invoke<PathExistsResult>(channels.pathExistsOnTarget, input)
  },
  plugins: {
    list: () => invoke<PluginSummary[]>(channels.listPlugins),
    setEnabled: (input: { pluginId: string; enabled: boolean }) => invoke<PluginSummary[]>(channels.setPluginEnabled, input)
  },
  diagnostics: {
    read: () => invoke<DiagnosticsSnapshot>(channels.readDiagnostics)
  },
  protocol: {
    getTasks: (input: TasksGetInput) => invoke<TaskViewModel[]>(channels.protocolGetTasks, input),
    getStatus: (input: { repoPath: string }) => invoke<ProtocolStatus>(channels.protocolGetStatus, input),
    install: (input: ProtocolInstallInput) => invoke<ProtocolStatus>(channels.protocolInstall, input),
    enable: (input: { repoPath: string }) => invoke<ProtocolStatus>(channels.protocolEnable, input),
    uninstall: (input: ProtocolUninstallInput) => invoke<ProtocolUninstallResult>(channels.protocolUninstall, input),
    resolveIdentity: () => invoke<GitHubIdentity>(channels.protocolResolveIdentity),
    syncNow: (input: { repoPath: string }) => invoke<void>(channels.protocolSyncNow, input),
    updateHarness: (input: { repoPath: string }) => invoke<ProtocolStatus>(channels.protocolUpdateHarness, input),
    onTasksChanged: (callback: (event: TasksChangedEvent) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: TasksChangedEvent) => callback(payload);
      ipcRenderer.on(channels.protocolTasksChanged, listener);
      return () => ipcRenderer.removeListener(channels.protocolTasksChanged, listener);
    }
  },
  hooks: {
    getSessions: (input: { repoPath: string }) => invoke<HookSessionViewModel[]>(channels.hookGetSessions, input),
  },
  telegram: {
    getConfig: () => invoke<TelegramConfigView>(channels.telegramGetConfig),
    setToken: (input: TelegramSetTokenInput) => invoke<TelegramSetTokenResult>(channels.telegramSetToken, input),
    setEnabled: (input: TelegramSetEnabledInput) => invoke<TelegramConfigView>(channels.telegramSetEnabled, input),
    generatePairCode: () => invoke<TelegramPairCodeResult>(channels.telegramGeneratePairCode),
    revokeUser: (input: TelegramRevokeUserInput) => invoke<TelegramConfigView>(channels.telegramRevokeUser, input),
    onStatusChanged: (callback: (view: TelegramConfigView) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: TelegramConfigView) => callback(payload);
      ipcRenderer.on(channels.telegramStatusChanged, listener);
      return () => ipcRenderer.removeListener(channels.telegramStatusChanged, listener);
    },
  },
  usage: {
    getSummary: (input?: { periodDays?: number }) => invoke<UsageSummary>(channels.usageGetSummary, input),
    getReport: (input: UsageReportFilter) => invoke<UsageReportResult>(channels.usageGetReport, input),
  },
  dock: {
    updateBadge: (count: number) => { ipcRenderer.send(channels.dockBadgeUpdate, count); },
    contentReady: () => { ipcRenderer.send(channels.contentReady); },
    syncIslandTabs: (tabs: Array<{ sessionId: string; title: string; projectName: string; agentId?: string; state: string; lastPrompt?: string; hookSessionId?: string }>) => { ipcRenderer.send(channels.islandTabsSync, tabs); },
    notifyIslandKeyboardActivity: () => { ipcRenderer.send(channels.islandUserKeyboardActivity); },
  },
  shell: {
    openExternal: (input: { url: string }) => invoke<void>(channels.openExternal, input),
  },
  share: {
    create: (input: { fileUrl: string }) => invoke<{ url: string }>(channels.shareArtifact, input),
    popover: (input: {
      anchor: { x: number; y: number; width: number; height: number };
      state: { status: "loading" } | { status: "done"; url: string } | { status: "error"; message: string };
      theme?: string;
    }) => invoke<void>(channels.sharePopover, input),
    onOpenUrl: (callback: (url: string) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, url: string) => callback(url);
      ipcRenderer.on(channels.shareOpenUrl, listener);
      return () => ipcRenderer.removeListener(channels.shareOpenUrl, listener);
    },
  }
};

contextBridge.exposeInMainWorld("sharkBay", sharkBayApi);

export type SharkBayApi = typeof sharkBayApi;
