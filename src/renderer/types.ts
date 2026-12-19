import type { AgentDisplayState, AgentStatusEvidence } from "../shared/agent-status.js";
import type { CaffeinateMode, CaffeinateStatus } from "../shared/caffeinate.js";

export type AppearanceTheme = "day" | "night" | "morning";

export type RootRecord = {
  path: string;
  inputPath?: string;
  available?: boolean;
  unavailable?: boolean;
  error?: string | null;
};

export type AppConfig = {
  schemaVersion?: number;
  configuredRoots: string[];
  configuredProjects?: string[];
  projectAliases?: Record<string, string>;
  disabledSessionHooks?: string[];
  appearanceTheme?: AppearanceTheme;
  statusChangeNotificationsEnabled?: boolean;
  agentStatusCompletionSoundEnabled?: boolean;
  agentStatusApprovalSoundEnabled?: boolean;
  islandEnabled?: boolean;
  caffeinateMode?: CaffeinateMode;
  terminalColorScheme?: string;
  terminalFontFamily?: string;
  terminalFontSize?: number;
  terminalLineHeight?: number;
  updatedAt?: string;
};

export type CloneProjectInput = {
  url?: string;
  parentPath?: string;
};

export type CloneProjectResult =
  | { cancelled: true }
  | { cancelled: false; path: string };

export type InstallToolInput = {
  targetId: string;
  recipeId: string;
};

export type ListInstallRecipesInput = {
  targetId: string;
  toolId?: string;
};

export type InstallToolResult = {
  ok: boolean;
  recipeId: string;
  targetId: string;
  logs: string[];
  verified: boolean;
  error?: string;
};

export type InstallLogStream = "command" | "stdout" | "stderr" | "info";

export type InstallLogEvent = {
  installId: string;
  recipeId: string;
  targetId: string;
  toolId: string;
  stream: InstallLogStream;
  line: string;
};

export type InstallRecipe = {
  id: string;
  toolId: string;
  label: string;
  targetKinds: Array<"local" | "container" | "wsl">;
  platforms: Array<"darwin" | "linux" | "windows" | "unknown">;
  preconditions: Array<{ tool: string; available: boolean }>;
  steps: Array<
    | { kind: "command"; command: string; requiresSudo?: boolean; description: string }
    | { kind: "openUrl"; url: string; description: string }
    | { kind: "manual"; markdown: string }
  >;
  verification: { command: string; args?: string[] };
};

export type DiagnosticsJobRecord = {
  id: string;
  kind: string;
  targetId: string;
  projectUri?: string;
  status: "completed" | "failed" | "cancelled" | "timeout";
  durationMs: number;
  createdAt: string;
  finishedAt: string;
  error?: string;
};

export type DiagnosticsDetectorAggregate = {
  detectorKey: string;
  runs: number;
  totalDurationMs: number;
  avgDurationMs: number;
  lastRunAt: string;
  failureCount: number;
};

export type DiagnosticsCounter = {
  total: number;
  sinceIso: string;
};

export type DiagnosticsSnapshot = {
  collectedAt: string;
  processStartedAt: string;
  recentJobs: DiagnosticsJobRecord[];
  detectorAggregates: DiagnosticsDetectorAggregate[];
  cache: {
    machine: { hits: number; misses: number };
    project: { hits: number; misses: number };
  };
  terminalData: DiagnosticsCounter;
};

export type PluginTrustState = "bundled" | "verified" | "trusted" | "untrusted" | "disabled";

export type PluginSummary = {
  id: string;
  name: string;
  version: string;
  publisher: string;
  source: "bundled" | "installed";
  trustState: PluginTrustState;
  enabled: boolean;
  contributes: {
    machineDetectors: number;
    projectDetectors: number;
    installRecipes: number;
  };
};

export type PathExistsInput = {
  targetId: string;
  path: string;
};

export type PathExistsResult =
  | { ok: true; kind: "file" | "directory" }
  | { ok: false; reason: "not-found" | "unreachable" | "error"; message: string };

export type CodeGraphProjectStatus = {
  projectUri: string;
  state: "disabled" | "unsupported" | "not-installed" | "uninitialized" | "stale" | "indexed" | "error";
  summary: string;
  updatedAt: string;
  stats?: {
    files: number;
    nodes: number;
    edges: number;
    pendingChanges?: number;
    dbSizeBytes?: number;
    backend?: string;
    journalMode?: string;
  };
};

export type ProjectIconSource = {
  kind: "local" | "favicon";
  url: string;
  label: string;
};

export type ProjectDevService = {
  id: string;
  label: string;
  command: string;
  script: string;
  cwdUri: string;
};

export type ProjectCandidate = {
  id: string;
  uri: string;
  name: string;
  providerId: string;
  providerKind: "local" | "container" | "wsl";
  displayPath: string;
  rootUri: string;
  iconSources?: ProjectIconSource[];
  services?: ProjectDevService[];
  dirtyWorktree?: boolean | null;
  gitRepository?: { commonDir: string; primary: boolean };
};

export type ProjectFilesInput = {
  projectUri: string;
  configuredRoots?: string[];
  directoryPath?: string;
};

export type ProjectFileTreeItem = {
  name: string;
  path: string;
  kind: "directory" | "file";
  editable: boolean;
  children?: ProjectFileTreeItem[];
};

export type ProjectFilesResult =
  | { ok: true; projectUri: string; files: ProjectFileTreeItem[] }
  | { ok: false; reason: "unsafe-path" | "io-error"; message: string };

export type ReadFileInput = {
  projectUri: string;
  relativePath: string;
};

export type ReadFileFailureReason = "not-found" | "permission" | "unsafe-path" | "too-large" | "binary" | "io-error";

export type ReadFileResult =
  | { ok: true; content: string; size: number; relativePath: string }
  | { ok: false; reason: ReadFileFailureReason; message: string };

export type WriteFileInput = {
  projectUri: string;
  relativePath: string;
  content: string;
  create?: "file" | "directory";
};

export type WriteFileFailureReason = "not-found" | "permission" | "unsafe-path" | "too-large" | "already-exists" | "io-error";

export type WriteFileResult =
  | { ok: true; size: number; relativePath: string }
  | { ok: false; reason: WriteFileFailureReason; message: string };

export type DeleteFileInput = {
  projectUri: string;
  relativePath: string;
};

export type DeleteFileResult =
  | { ok: true; relativePath: string }
  | { ok: false; reason: "not-found" | "permission" | "unsafe-path" | "io-error"; message: string };

export type RenameFileInput = {
  projectUri: string;
  relativePath: string;
  newName: string;
};

export type RenameFileResult =
  | { ok: true; relativePath: string; newRelativePath: string }
  | { ok: false; reason: "not-found" | "permission" | "unsafe-path" | "already-exists" | "io-error"; message: string };

export type GitEvent = {
  hash: string;
  selector: string;
  action: string;
  date: string;
};

export type GitDirtyFile = {
  path: string;
  status: string;
  staged: string;
  unstaged: string;
};

export type GitHubIssue = {
  number: number;
  title: string;
  author: string;
  createdAt: string;
  url: string;
  labels: string[];
};

export type GitHubPullRequest = {
  number: number;
  title: string;
  author: string;
  createdAt: string;
  url: string;
  headRefName: string;
  isDraft: boolean;
  reviewDecision: string | null;
  labels: string[];
};

export type GitHubRelease = {
  tagName: string;
  name: string;
  publishedAt: string;
  isLatest: boolean;
  isPrerelease: boolean;
};

export type GitHubInfo = {
  available: boolean;
  issues: GitHubIssue[];
  issueCount: number;
  pullRequests: GitHubPullRequest[];
  pullRequestCount: number;
  latestRelease: GitHubRelease | null;
};

export type ProjectSummary = {
  id: string;
  uri: string;
  name: string;
  providerId: string;
  providerKind: "local" | "container" | "wsl";
  displayPath: string;
  iconSources?: ProjectIconSource[];
  repoUrl: string | null;
  currentBranch: string | null;
  dirtyWorktree: boolean | null;
};

export type ProjectDetail = ProjectSummary & {
  gitHistory?: GitEvent[];
  gitDirtyFiles?: GitDirtyFile[];
};

export type ScanResult = {
  candidates: ProjectCandidate[];
  roots?: RootRecord[];
  errors?: string[];
};

export type TerminalSessionStatus = "running" | "exited";

export type TerminalCreateInput = {
  cwdUri: string;
  title?: string;
  initialCommand?: string;
  initialCommandTitle?: string;
  agentId?: string;
  service?: { id: string; label: string; command: string };
  protocolBootstrap?: { codeGraphEnabled?: boolean };
  review?: { taskId: string; status: string; sourcePath?: string; agentLabel?: string; reviewPath?: string; runId?: string };
  artifact?: { taskId: string; status: string; sourcePath?: string; agentLabel?: string };
  cols?: number;
  rows?: number;
};

export type TerminalSession = {
  cols?: number;
  rows?: number;
  id: string;
  cwdUri: string;
  currentCwdUri?: string;
  title: string;
  shell: string;
  pid: number | null;
  status: TerminalSessionStatus;
  createdAt: string;
  agentId?: string;
  launchWarning?: string;
  service?: { id: string; label: string; command: string };
};

export type TerminalInput = {
  sessionId: string;
  data: string;
};

export type TerminalResizeInput = {
  sessionId: string;
  cols: number;
  rows: number;
};

export type TerminalCloseInput = {
  sessionId: string;
};

export type TerminalControlState = {
  session: TerminalSession;
  projectRoot: string;
  hasPendingInput: boolean;
};

export type TerminalNotificationInput = {
  sessionId: string;
  text: string;
  submitDelayMs?: number;
};

export type TerminalNotificationResult = {
  state: "submitted" | "draft-pending" | "exited";
  session: TerminalSession;
};

export type TerminalDataEvent = {
  sequence?: number;
  reset?: boolean;
  cols?: number;
  rows?: number;
  sessionId: string;
  data: string;
  stream: "stdout" | "stderr";
};

export type TerminalExitEvent = {
  sessionId: string;
  exitCode: number | null;
  signal: string | null;
};

export type ArtifactReadyEvent = {
  path: string;
  repo: string;
};

export type ArtifactRun = {
  id: string;
  repoPath: string;
  taskId: string;
  agentId: string;
  parentTerminalSessionId: string;
  artifactTerminalSessionId: string;
  artifactPath: string;
  status: "running" | "completed" | "failed";
  createdAt: string;
  completedAt?: string;
  notifiedAt?: string;
  error?: string;
};

export type ArtifactRunStartedEvent = {
  run: ArtifactRun;
  session: TerminalSession;
};

export type TerminalUpdateEvent = {
  reason?: "created" | "closed";
  session: TerminalSession;
};

export type ReviewRunStatus = "running" | "completed" | "failed" | "cancelled";

export type ReviewRun = {
  id: string;
  repoPath: string;
  taskId: string;
  agentId: string;
  origin: "ui" | "agent";
  parentTerminalSessionId?: string;
  reviewerTerminalSessionId: string;
  reportPath: string;
  status: ReviewRunStatus;
  createdAt: string;
  completedAt?: string;
  notifiedAt?: string;
  error?: string;
};

export type ReviewStartInput = {
  repoPath: string;
  taskId: string;
  agentId?: string;
  origin: "ui" | "agent";
  parentTerminalSessionId?: string;
  initialCommand?: string;
  initialCommandTitle?: string;
};

export type ReviewRunStartedEvent = {
  run: ReviewRun;
  session: TerminalSession;
};

export type ReviewRunUpdatedEvent = {
  run: ReviewRun;
};

export type AgentCli = {
  id: string;
  label: string;
  command: string;
  executablePath: string;
  shortLabel: string;
};

export type AgentProjectStatusEvent = {
  agentId: string;
  projectPath: string;
  sessionId: string | null;
  text: string;
  timestamp: string;
  hookState?: AgentDisplayState;
  evidence?: AgentStatusEvidence;
  pid?: number;
  terminalSessionId?: string;
  lastPrompt?: string;
};

export type HookSessionViewModel = {
  sessionId: string;
  agentId: string;
  model: string | null;
  title: string | null;
  startedAt: string;
  lastEventAt: string;
  promptCount: number;
  turnCount: number;
  toolCount: number;
};

export type BrowserBounds = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type BrowserCreateInput = {
  initialUrl: string;
  bounds: BrowserBounds;
};

export type BrowserNavigateInput = {
  browserId: string;
  url: string;
};

export type BrowserResizeInput = {
  browserId: string;
  bounds: BrowserBounds;
  active?: boolean;
};

export type BrowserCloseInput = {
  browserId: string;
};

export type BrowserActionInput = {
  browserId: string;
};

export type BrowserSession = {
  id: string;
  title: string;
  url: string;
  faviconUrl: string | null;
  canGoBack: boolean;
  canGoForward: boolean;
  loading: boolean;
};

export type BrowserUpdateEvent = {
  browser: BrowserSession;
  reason?: "created";
};

export type BrowserFindInput = {
  browserId: string;
  text: string;
  forward?: boolean;
  findNext?: boolean;
  matchCase?: boolean;
};

export type BrowserStopFindInput = {
  browserId: string;
};

export type BrowserFoundInPageEvent = {
  browserId: string;
  requestId: number;
  activeMatchOrdinal: number;
  matches: number;
  finalUpdate: boolean;
};

export type FindPopoverAnchor = { x: number; y: number; width: number; height: number };

export type FindPopoverOpenInput = {
  browserId: string;
  anchor: FindPopoverAnchor;
  theme?: string;
};

export type TaskViewModel = {
  taskId: string;
  taskTag: string;
  title: string;
  mode: "quick" | "task";
  status: "active" | "paused" | "completed" | "blocked" | "abandoned";
  sync: "local" | "pending" | "synced" | "failed";
  owner: { githubLogin: string; githubUserId?: number; avatarUrl?: string };
  agent?: string;
  sessionId?: string;
  machine?: string;
  createdAt?: string;
  updatedAt?: string;
  completedAt?: string;
  commit?: string;
  commits?: string[];
  files?: string[];
  summary?: string;
  verification?: string;
  work?: string;
  notes?: string;
  artifacts?: string;
  reviews?: string;
  sourcePath: string;
  frontmatter: Record<string, string>;
  bodyMarkdown: string;
  rawMarkdown: string;
  sourceKind: "local-md" | "team-md";
  readOnly: boolean;
};

export type GitHubIdentity = {
  login: string;
  id: number;
  avatarUrl: string;
};

export type ProtocolStatus = {
  installed: boolean;
  autoInstallDisabled?: boolean;
  harnessInstalled: boolean;
  harnessUpdate: HarnessUpdateStatus;
  syncEnabled: boolean;
  lastSyncAt: string | null;
  pendingCount: number;
  lastError: string | null;
  repo?: string;
  branch?: string;
  githubLogin?: string;
  githubUserId?: number;
  machineId?: string;
  permission?: string;
};

export type HarnessFileIssue = {
  path: string;
  reason: "missing" | "outdated" | "changed";
};

export type HarnessUpdateStatus = {
  required: boolean;
  files: HarnessFileIssue[];
};

export type ProtocolInstallInput = {
  repoPath: string;
  githubLogin?: string;
  githubUserId?: number;
  machineId?: string;
  agent?: string;
};

export type ProtocolUninstallInput = {
  repoPath: string;
  cleanTeamContext?: boolean;
};

export type ProtocolUninstallResult = {
  removedPaths: string[];
  skippedPaths: string[];
  excludeRemovedLines: string[];
  contextBranchDeleted: boolean;
};

export type TaskListItem = TaskViewModel | import("../shared/types.js").TaskSummary;

export type TasksChangedEvent = {
  repoPath: string;
  tasks: TaskListItem[];
};

export type SharkBayBridge = {
  runtime?: import("./bridge/web-bridge.js").WebRuntimeBridge;
  artifacts?: { start: (input: { repoPath: string; taskId: string; agentId: string }) => Promise<TerminalSession> };
  updates?: import("../shared/app-updates.js").AppUpdatesBridge;
  app?: {
    onOpenSettings?: (callback: () => void) => () => void;
    onNewTerminalTab?: (callback: () => void) => () => void;
    onFocusTerminalSession?: (callback: (id: string) => void) => () => void;
    onRestoreAgentSession?: (callback: (payload: { cwdUri: string; projectName: string; agentId: string; hookSessionId: string }) => void) => () => void;
    onLaunchAgentSession?: (callback: (payload: { cwdUri: string; projectName: string; agentId: string }) => void) => () => void;
    onOpenFind?: (callback: () => void) => () => void;
    onFindClosed?: (callback: () => void) => () => void;
  };
  config?: {
    get?: () => Promise<AppConfig>;
    listRoots?: () => Promise<AppConfig | RootRecord[] | string[]>;
    addProject?: (input: { path?: string; uri?: string }) => Promise<AppConfig | void>;
    cloneProject?: (input: CloneProjectInput) => Promise<CloneProjectResult>;
    removeProject?: (input: { path?: string; uri?: string }) => Promise<AppConfig | void>;
    renameProject?: (input: { uri: string; name: string }) => Promise<AppConfig | void>;
    pickProjectFolder?: () => Promise<{ cancelled: boolean; paths: string[] }>;
    createWorktree?: (input: import("../shared/types.js").CreateWorktreeInput) => Promise<{ targetPath: string; branchName: string }>;
    openWorktree?: (input: { repoPath: string; worktreePath: string }) => Promise<AppConfig>;
    removeWorktree?: (input: { repoPath: string; worktreePath: string }) => Promise<AppConfig>;
    deleteLocalBranch?: (input: { repoPath: string; branch: string }) => Promise<AppConfig>;
    setAppearanceTheme?: (input: { theme: AppearanceTheme }) => Promise<AppConfig>;
    setStatusChangeNotifications?: (input: { enabled?: boolean; completionEnabled?: boolean; approvalEnabled?: boolean }) => Promise<AppConfig>;
    setIslandEnabled?: (input: { enabled: boolean }) => Promise<AppConfig>;
    getCaffeinateStatus?: () => Promise<CaffeinateStatus>;
    onCaffeinateChanged?: (callback: (status: CaffeinateStatus) => void) => () => void;
    setCaffeinateMode?: (input: { mode: CaffeinateMode }) => Promise<AppConfig>;
    setTerminalAppearance?: (input: { colorScheme?: string | null; fontFamily?: string | null; fontSize?: number | null; lineHeight?: number | null }) => Promise<AppConfig>;
  };
  projects?: {
    listHostDirectories?: (input: { path?: string }) => Promise<import("../shared/application-api.js").HostDirectoryListing>;
    getSetupStatus?: (input: { repoPath: string }) => Promise<import("../shared/types.js").ProjectSetupStatus>;
    scan?: () => Promise<ScanResult | ProjectCandidate[]>;
    getDetail?: (input: { projectUri: string }) => Promise<ProjectDetail>;
    getGitWorkspace?: (input: { repoPath: string }) => Promise<import("../shared/types.js").GitWorkspace>;
    fetchGitBranches?: (input: { repoPath: string }) => Promise<void>;
    getGitHub?: (input: { projectUri: string }) => Promise<GitHubInfo>;
    listFiles?: (input: ProjectFilesInput) => Promise<ProjectFilesResult>;
    readFile?: (input: ReadFileInput) => Promise<ReadFileResult>;
    writeFile?: (input: WriteFileInput) => Promise<WriteFileResult>;
    deleteFile?: (input: DeleteFileInput) => Promise<DeleteFileResult>;
    renameFile?: (input: RenameFileInput) => Promise<RenameFileResult>;
  };
  codeGraph?: {
    getStatus?: (input: { projectUri: string }) => Promise<CodeGraphProjectStatus>;
    ensureStatus?: (input: { projectUri: string }) => Promise<CodeGraphProjectStatus>;
  };
  terminal?: {
    create?: (input: TerminalCreateInput) => Promise<TerminalSession>;
    input?: (input: TerminalInput) => Promise<TerminalSession>;
    inputFire?: (input: TerminalInput) => void;
    recordPrompt?: (input: { terminalSessionId: string; text: string }) => void;
    recordPromptHistoryEntry?: (input: { key: string; text: string }) => void;
    loadPromptHistory?: (input: { sessionId: string }) => Promise<string[]>;
    resize?: (input: TerminalResizeInput) => Promise<TerminalSession>;
    close?: (input: TerminalCloseInput) => Promise<TerminalSession>;
    onData?: (callback: (event: TerminalDataEvent) => void) => () => void;
    onExit?: (callback: (event: TerminalExitEvent) => void) => () => void;
    onUpdate?: (callback: (event: TerminalUpdateEvent) => void) => () => void;
    onArtifactReady?: (callback: (event: ArtifactReadyEvent) => void) => () => void;
    onArtifactStarted?: (callback: (event: ArtifactRunStartedEvent) => void) => () => void;
  };
  reviews?: {
    start?: (input: ReviewStartInput) => Promise<ReviewRunStartedEvent>;
    cancel?: (input: { runId: string }) => Promise<ReviewRun>;
    onStarted?: (callback: (event: ReviewRunStartedEvent) => void) => () => void;
    onUpdated?: (callback: (event: ReviewRunUpdatedEvent) => void) => () => void;
  };
  browser?: {
    create?: (input: BrowserCreateInput) => Promise<BrowserSession>;
    navigate?: (input: BrowserNavigateInput) => Promise<BrowserSession>;
    resize?: (input: BrowserResizeInput) => Promise<BrowserSession>;
    close?: (input: BrowserCloseInput) => Promise<BrowserSession>;
    goBack?: (input: BrowserActionInput) => Promise<BrowserSession>;
    goForward?: (input: BrowserActionInput) => Promise<BrowserSession>;
    reload?: (input: BrowserActionInput) => Promise<BrowserSession>;
    find?: (input: BrowserFindInput) => Promise<void>;
    stopFind?: (input: BrowserStopFindInput) => Promise<void>;
    openFindPopover?: (input: FindPopoverOpenInput) => Promise<void>;
    closeFindPopover?: () => Promise<void>;
    onUpdate?: (callback: (event: BrowserUpdateEvent) => void) => () => void;
    onFoundInPage?: (callback: (event: BrowserFoundInPageEvent) => void) => () => void;
  };
  agents?: {
    listClis?: (input?: { cwdUri?: string }) => Promise<AgentCli[]>;
    listInstallRecipes?: (input: ListInstallRecipesInput) => Promise<InstallRecipe[]>;
    installTool?: (input: InstallToolInput) => Promise<InstallToolResult>;
    setHooksEnabled?: (input: { agentId: string; enabled: boolean }) => Promise<void>;
    onStatus?: (callback: (event: AgentProjectStatusEvent) => void) => () => void;
    onInstallLog?: (callback: (event: InstallLogEvent) => void) => () => void;
  };
  targets?: {
    pathExists?: (input: PathExistsInput) => Promise<PathExistsResult>;
  };
  plugins?: {
    list?: () => Promise<PluginSummary[]>;
    setEnabled?: (input: { pluginId: string; enabled: boolean }) => Promise<PluginSummary[]>;
  };
  diagnostics?: {
    read?: () => Promise<DiagnosticsSnapshot>;
  };
  protocol?: {
    getTasks?: (input: { repoPath: string }) => Promise<TaskListItem[]>;
    cachedTasks?: (repoPath: string) => TaskListItem[] | undefined;
    getTask?: (input: { repoPath: string; taskId: string }) => Promise<TaskViewModel | null>;
    getStatus?: (input: { repoPath: string }) => Promise<ProtocolStatus>;
    install?: (input: ProtocolInstallInput) => Promise<ProtocolStatus>;
    enable?: (input: { repoPath: string }) => Promise<ProtocolStatus>;
    uninstall?: (input: ProtocolUninstallInput) => Promise<ProtocolUninstallResult>;
    resolveIdentity?: () => Promise<GitHubIdentity>;
    syncNow?: (input: { repoPath: string }) => Promise<void>;
    updateHarness?: (input: { repoPath: string }) => Promise<ProtocolStatus>;
    onTasksChanged?: (callback: (event: TasksChangedEvent) => void) => () => void;
  };
  hooks?: {
    getSessions?: (input: { repoPath: string }) => Promise<HookSessionViewModel[]>;
  };
  telegram?: {
    getConfig?: () => Promise<TelegramConfigView>;
    setToken?: (input: { token: string }) => Promise<TelegramSetTokenResult>;
    setEnabled?: (input: { enabled: boolean }) => Promise<TelegramConfigView>;
    generatePairCode?: () => Promise<TelegramPairCodeResult>;
    revokeUser?: (input: { telegramUserId: number }) => Promise<TelegramConfigView>;
    onStatusChanged?: (callback: (view: TelegramConfigView) => void) => () => void;
  };
  usage?: {
    getSummary?: (input?: { periodDays?: number }) => Promise<UsageSummaryView>;
    getReport?: (input: UsageReportFilterView) => Promise<UsageReportResultView>;
  };
  dock?: {
    updateBadge?: (count: number) => void;
    contentReady?: () => void;
    syncIslandTabs?: (tabs: Array<{ sessionId: string; title: string; projectName: string; agentId?: string; state: string; lastPrompt?: string; hookSessionId?: string }>) => void;
    notifyIslandKeyboardActivity?: () => void;
  };
  shell?: {
    openExternal?: (input: { url: string }) => Promise<void>;
  };
  share?: {
    create?: (input: { fileUrl: string }) => Promise<{ url: string }>;
    popover?: (input: {
      anchor: { x: number; y: number; width: number; height: number };
      state: { status: "loading" } | { status: "done"; url: string } | { status: "error"; message: string };
      theme?: string;
    }) => Promise<void>;
    onOpenUrl?: (callback: (url: string) => void) => () => void;
  };
};

export type TelegramConnectionStatus =
  | "disabled"
  | "unconfigured"
  | "checking"
  | "connected"
  | "error";

export type TelegramPairedUserView = {
  telegramUserId: number;
  displayName: string;
  githubUserId?: string;
  pairedAt: string;
};

export type TelegramConfigView = {
  enabled: boolean;
  hasToken: boolean;
  botUsername: string | null;
  status: TelegramConnectionStatus;
  statusMessage?: string;
  idleTimeoutMs: number;
  pairedUsers: TelegramPairedUserView[];
};

export type TelegramSetTokenResult = { ok: boolean; botUsername?: string; message?: string };
export type TelegramPairCodeResult = { code: string; expiresAt: number };

export type UsageSummaryView = {
  totalInputTokens: number;
  totalOutputTokens: number;
  totalCostUsd: number | null;
  periodLabel: string;
};

export type UsageReportFilterView = {
  projectPath?: string;
  agentId?: string;
  startDate?: string;
  endDate?: string;
};

export type UsageGroupRowView = {
  key: string;
  inputTokens: number;
  outputTokens: number;
  cacheCreationTokens: number;
  cacheReadTokens: number;
  totalInputTokens: number;
  costUsd: number | null;
};

export type UsageReportResultView = {
  byProject: UsageGroupRowView[];
  byAgent: UsageGroupRowView[];
  byDay: UsageGroupRowView[];
  totals: {
    inputTokens: number;
    outputTokens: number;
    cacheCreationTokens: number;
    cacheReadTokens: number;
    totalInputTokens: number;
    costUsd: number | null;
  };
};
