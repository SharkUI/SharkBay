import type { AgentDisplayState, AgentStatusEvidence } from "./agent-status.js";
import type { CaffeinateMode } from "./caffeinate.js";

export type AppearanceTheme = "day" | "night" | "morning";

export type AppConfig = {
  schemaVersion: 1;
  configuredRoots: string[];
  configuredProjects: string[];
  projectAliases: Record<string, string>;
  disabledPluginIds: string[];
  protocolAutoInstallDisabled?: string[];
  disabledSessionHooks?: string[];
  appearanceTheme: AppearanceTheme;
  statusChangeNotificationsEnabled: boolean;
  agentStatusCompletionSoundEnabled: boolean;
  agentStatusApprovalSoundEnabled: boolean;
  islandEnabled: boolean;
  caffeinateMode: CaffeinateMode;
  terminalColorScheme?: string;
  terminalFontFamily?: string;
  terminalFontSize?: number;
  terminalLineHeight?: number;
  telegram?: TelegramConfig;
  updatedAt: string;
};

export type RuntimePaths = Readonly<{
  userDataPath: string;
  configPath?: string;
}>;

export type IpcRuntimeLike = RuntimePaths;

export type RootConfigInput = {
  path?: string;
  rootPath?: string;
};

export type RemoveRootInput = RootConfigInput;

export type ProjectConfigInput = {
  path?: string;
  uri?: string;
};

export type CloneProjectInput = {
  url?: string;
  parentPath?: string;
};

export type CloneProjectResult =
  | { cancelled: true }
  | { cancelled: false; path: string };

export type RemoveProjectInput = {
  path?: string;
  uri?: string;
};

export type RenameProjectInput = {
  uri: string;
  name: string;
};

export type CreateWorktreeInput = {
  sourceProjectPath: string;
  branchName: string;
  existingBranch?: boolean;
  trackOrigin?: boolean;
};

export type GitWorktree = {
  path: string;
  branch: string | null;
  head: string;
  primary: boolean;
  locked: boolean;
  prunable: boolean;
};

export type GitWorkspace = { worktrees: GitWorktree[]; branches: string[]; remoteBranches: string[] };

export type CreateWorktreeResult = {
  targetPath: string;
  branchName: string;
};

export type AppearanceThemeInput = {
  theme: AppearanceTheme;
};

export type StatusChangeNotificationsInput = {
  enabled?: boolean;
  completionEnabled?: boolean;
  approvalEnabled?: boolean;
};

export type CaffeinateModeInput = {
  mode: CaffeinateMode;
};

export type TerminalAppearanceInput = {
  colorScheme?: string | null;
  fontFamily?: string | null;
  fontSize?: number | null;
  lineHeight?: number | null;
};

export type ExecutionTargetKind = "local" | "container" | "wsl";

export type ExecutionTargetStatus = "available" | "unavailable" | "auth-required" | "unknown";

export type ExecutionTarget = {
  id: string;
  kind: ExecutionTargetKind;
  label: string;
  status: ExecutionTargetStatus;
  uri: string;
  displayPath: string;
  machineId?: string;
  createdAt: string;
  updatedAt: string;
};

export type ProfileReadOptions = {
  refresh?: boolean;
  depth?: ProfileDepth;
};

export type ProfileDepth = "quick" | "standard" | "deep";

export type ProfileWarning = {
  code: string;
  message: string;
  source?: string;
};

export type ToolProfile = {
  id: string;
  command: string;
  available: boolean;
  path: string | null;
  version: string | null;
  sourcePluginId?: string;
};

export type MachineOsProfile = {
  platform: "darwin" | "linux" | "windows" | "unknown";
  name: string | null;
  version: string | null;
  arch: string | null;
  kernel: string | null;
};

export type MachineProfile = {
  targetId: string;
  targetKind: ExecutionTargetKind;
  detectedAt: string;
  expiresAt?: string;
  hostname: string | null;
  os: MachineOsProfile;
  shell: {
    path: string | null;
    name: string | null;
  };
  tools: ToolProfile[];
  languages: ToolProfile[];
  packageManagers: ToolProfile[];
  agents: ToolProfile[];
  warnings: ProfileWarning[];
};

export type DetectedProfileItem = {
  id: string;
  confidence: number;
  evidence: string[];
  sourcePluginId?: string;
};

export type DetectedPackageManager = DetectedProfileItem & {
  id: "npm" | "pnpm" | "yarn" | "bun" | "pip" | "uv" | "poetry" | "conda" | "go" | "maven" | "gradle" | "cargo" | string;
  manifest?: string;
  lockfile?: string;
};

export type ProjectServiceProfile = {
  id: string;
  label: string;
  command: string;
  cwdUri: string;
  script?: string;
  likelyPorts: number[];
  sourcePluginId?: string;
};

export type ProjectWorkspaceProfile = {
  name: string;
  path: string;
  packageManager?: string;
};

export type ProjectProfile = {
  projectUri: string;
  targetId: string;
  targetKind: ExecutionTargetKind;
  detectedAt: string;
  expiresAt?: string;
  name: string;
  displayPath: string;
  vcs: {
    type: "git" | "none" | "unknown";
    root: string | null;
    branch: string | null;
    remoteOrigin: string | null;
    dirty: boolean | null;
  };
  languages: DetectedProfileItem[];
  frameworks: DetectedProfileItem[];
  packageManagers: DetectedPackageManager[];
  commands: {
    install?: string;
    dev?: string;
    build?: string;
    test?: string;
    lint?: string;
    format?: string;
  };
  services: ProjectServiceProfile[];
  env: {
    files: string[];
    exampleFiles: string[];
    requiredKeys?: string[];
  };
  structure: {
    monorepo: boolean;
    workspaces: ProjectWorkspaceProfile[];
    importantFiles: string[];
  };
  warnings: ProfileWarning[];
};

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

export type PluginTrustState = "bundled" | "verified" | "trusted" | "untrusted" | "disabled";

export type PluginCapabilityRequest =
  | { kind: "profile:machine" }
  | { kind: "profile:project" }
  | { kind: "agent:detect" }
  | { kind: "install:software"; requiresConfirmation: true }
  | { kind: "command:run"; scope: "local" | "target" }
  | { kind: "file:read"; patterns?: string[] };

export type SharkBayPluginManifest = {
  id: string;
  name: string;
  version: string;
  publisher: string;
  engines: {
    sharkbay: string;
  };
  main?: string;
  trust?: PluginTrustState;
  capabilities?: PluginCapabilityRequest[];
  contributes?: PluginContributions;
};

export type PluginContributions = {
  machineDetectors?: DetectorContribution[];
  projectDetectors?: DetectorContribution[];
  agents?: AgentContribution[];
  installers?: InstallerContribution[];
  commands?: CommandContribution[];
  profileCards?: ProfileCardContribution[];
};

export type DetectorContribution = {
  id: string;
  label: string;
  description?: string;
};

export type AgentContribution = {
  id: string;
  label: string;
  shortLabel: string;
  commands: string[];
  detect: {
    commandNames: string[];
    versionArgs?: string[];
  };
  launch: {
    command: string;
    args?: string[];
    supportsProjectScope: boolean;
  };
  installRecipes?: string[];
};

export type InstallerContribution = {
  id: string;
  label: string;
  recipeIds?: string[];
};

export type CommandContribution = {
  id: string;
  label: string;
  category?: string;
};

export type ProfileCardContribution = {
  id: string;
  location: "machine.profile" | "project.profile";
  title: string;
  dataSelector: string;
  display: "tool-list" | "command-list" | "key-value" | "warnings";
};

export type InstallRecipe = {
  id: string;
  toolId: string;
  label: string;
  targetKinds: ExecutionTargetKind[];
  platforms: MachineOsProfile["platform"][];
  preconditions: InstallPrecondition[];
  steps: InstallStep[];
  verification: ToolVerification;
};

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

export type InstallPrecondition = {
  tool: string;
  available: boolean;
};

export type InstallStep =
  | { kind: "command"; command: string; requiresSudo?: boolean; description: string }
  | { kind: "openUrl"; url: string; description: string }
  | { kind: "manual"; markdown: string };

export type ToolVerification = {
  command: string;
  args?: string[];
};

export type ProjectFingerprint = {
  manifestMtimes: Record<string, number | null>;
  gitHead: string | null;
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

export type PathExistsInput = {
  targetId: string;
  path: string;
};

export type PathExistsResult =
  | { ok: true; kind: "file" | "directory" }
  | { ok: false; reason: "not-found" | "unreachable" | "error"; message: string };

export type SharkBayJobKind = "machine-profile" | "project-profile" | "scan" | "agent-detect" | "install" | "log-parse";

export type SharkBayJob = {
  id: string;
  kind: SharkBayJobKind;
  targetId: string;
  projectUri?: string;
  priority: "interactive" | "background" | "idle";
  timeoutMs: number;
  createdAt: string;
};

export type ProjectScanInput = {
  configuredRoots?: string[];
  maxDepth?: number;
};

export type RootScanResult = {
  inputPath: string;
  path: string | null;
  available: boolean;
  error: string | null;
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

export type ProjectFileTreeItem = {
  name: string;
  path: string;
  kind: "directory" | "file";
  editable: boolean;
  children?: ProjectFileTreeItem[];
};

export type ProjectFilesInput = {
  projectUri: string;
  configuredRoots?: string[];
  configuredProjects?: string[];
  directoryPath?: string;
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

export type ProjectCandidate = {
  id: string;
  uri: string;
  name: string;
  providerId: string;
  providerKind: "local" | "container" | "wsl";
  displayPath: string;
  rootUri: string;
  iconSources: ProjectIconSource[];
  services: ProjectDevService[];
  dirtyWorktree: boolean | null;
  gitRepository?: { commonDir: string; primary: boolean };
};

export type GitMetadata = {
  isGitRepository: boolean;
  gitRoot: string | null;
  currentBranch: string | null;
  defaultBranch: string | null;
  remoteOrigin: string | null;
  githubUrl: string | null;
  dirtyWorktree: boolean | null;
};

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
  iconSources: ProjectIconSource[];
  repoUrl: string | null;
  currentBranch: string | null;
  dirtyWorktree: boolean | null;
};

export type ProjectDetail = ProjectSummary & {
  gitHistory: GitEvent[];
  gitDirtyFiles: GitDirtyFile[];
};

export type ScanProjectsResult = {
  roots: RootScanResult[];
  candidates: ProjectCandidate[];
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
  review?: { taskId: string; status: string; sourcePath?: string; agentLabel?: string; reviewPath?: string; runId?: string; completionToken?: string };
  artifact?: { taskId: string; status: string; sourcePath?: string; agentLabel?: string; artifactPath?: string; runId?: string; completionToken?: string };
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
  statusHooksDisabled?: boolean;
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

/** Emitted when a Share session's agent requests its generated artifact be opened. */
export type ArtifactReadyEvent = {
  /** Absolute path of the generated artifact HTML file. */
  path: string;
  /** Absolute path of the project root the artifact belongs to. */
  repo: string;
};

export type ArtifactRunStatus = "running" | "completed" | "failed";

export type ArtifactRun = {
  id: string;
  repoPath: string;
  taskId: string;
  agentId: string;
  parentTerminalSessionId: string;
  artifactTerminalSessionId: string;
  artifactPath: string;
  status: ArtifactRunStatus;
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

export type FindPopoverResult = { current: number; total: number };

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

export type TaskSummary = Pick<TaskViewModel,
  "taskId" | "taskTag" | "title" | "status" | "sync" | "owner" | "agent" | "sessionId" | "machine" | "createdAt" | "sourcePath"
> & { revision: string };

export type ProjectSetupStatus = {
  github: { state: "missing" | "signed-out" | "ready"; command: string | null };
  harness: { installed: boolean; updateRequired: boolean };
  hooks: Record<string, boolean>;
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

export type GitHubIdentity = {
  login: string;
  id: number;
  avatarUrl: string;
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

export type TasksGetInput = {
  repoPath: string;
};

export type TasksChangedEvent = {
  repoPath: string;
  tasks: TaskViewModel[];
};

export type UsageSummary = {
  totalInputTokens: number;
  totalOutputTokens: number;
  totalCostUsd: number | null;
  periodLabel: string;
};

export type UsageReportFilter = {
  projectPath?: string;
  agentId?: string;
  startDate?: string;
  endDate?: string;
};

export type UsageGroupRow = {
  key: string;
  inputTokens: number;
  outputTokens: number;
  cacheCreationTokens: number;
  cacheReadTokens: number;
  totalInputTokens: number;
  costUsd: number | null;
};

export type UsageReportResult = {
  byProject: UsageGroupRow[];
  byAgent: UsageGroupRow[];
  byDay: UsageGroupRow[];
  totals: {
    inputTokens: number;
    outputTokens: number;
    cacheCreationTokens: number;
    cacheReadTokens: number;
    totalInputTokens: number;
    costUsd: number | null;
  };
};

// --- Telegram remote control -------------------------------------------------

export type TelegramPairedUser = {
  telegramUserId: number;
  displayName: string;
  githubUserId?: string;
  pairedAt: string;
};

/** Persisted Telegram config (token is NOT here — it lives in the secret store). */
export type TelegramConfig = {
  enabled: boolean;
  botUsername: string | null;
  idleTimeoutMs: number;
  pairedUsers: TelegramPairedUser[];
};

export type TelegramConnectionStatus =
  | "disabled"
  | "unconfigured"
  | "checking"
  | "connected"
  | "error";

/** Renderer-facing view of the Telegram config (never includes the raw token). */
export type TelegramConfigView = {
  enabled: boolean;
  hasToken: boolean;
  botUsername: string | null;
  status: TelegramConnectionStatus;
  statusMessage?: string;
  idleTimeoutMs: number;
  pairedUsers: TelegramPairedUser[];
};

export type TelegramSetTokenInput = { token: string };
export type TelegramSetTokenResult = { ok: boolean; botUsername?: string; message?: string };
export type TelegramSetEnabledInput = { enabled: boolean };
export type TelegramRevokeUserInput = { telegramUserId: number };
export type TelegramPairCodeResult = { code: string; expiresAt: number };

export type PluginSummary = {
  id: string; name: string; version: string; publisher: string;
  source: "bundled" | "installed"; trustState: PluginTrustState; enabled: boolean;
  contributes: { machineDetectors: number; projectDetectors: number; installRecipes: number };
};
