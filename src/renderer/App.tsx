import { isOlderHookSnapshot, projectHookSnapshots, type HookSessionStateEntry, type HookSnapshotByTerminalId } from "./hook-snapshots";
import { AGENT_STATUS_TONE, AGENT_STATUS_LABELS, AGENT_STATUS_RANK, isAgentAttention, isAgentFinished, type AgentStatusEvidence } from "../shared/agent-status";
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import type { CSSProperties, FormEvent, KeyboardEvent, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from "react";
import { FitAddon } from "@xterm/addon-fit";
import { SearchAddon } from "@xterm/addon-search";
import { WebLinksAddon } from "@xterm/addon-web-links";
import { Terminal as XTerm } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import defaultProjectIconUrl from "./assets/shark-fin.png";
import { CodeEditor } from "./code-editor";
import { CodeGraphPanel } from "./codegraph-panel";
import { UpdateHint } from "./update-hint";
import { ProjectStart } from "./project-start";
import { ProjectWorktrees, type ProjectTreeRowActions } from "./project-worktrees";
import { RuntimeStatus } from "./bridge/runtime-status";
import { HostFolderPicker } from "./host-folder-picker";
import { useCompactWebLayout, useWebViewport } from "./mobile-layout";
import { copyText } from "./clipboard";
import { bindTerminalObserver } from "./terminal-observer";
import { TerminalCreateMenu } from "./terminal-create-menu";
import { colorSchemes, getColorScheme } from "./color-schemes";
import { promptSearchKeys } from "./prompt-search";
import type { CaffeinateMode, CaffeinateStatus } from "../shared/caffeinate";
import { codexActivityWithHook, readCodexScreenActivity } from "../shared/codex-input-state";
import { isWebImageOnlyAgent, maxPromptAttachments, promptAttachmentImageType, promptAttachmentSizeError } from "../shared/application-api";
import { buildAgentSessionRestoreCommand, inferAgentSessionRestoreAgent, type AgentSessionRestoreCommand } from "../shared/agent-session-restore";
import { hasSessionHooks } from "../shared/session-hooks";
import type {
  AgentCli,
  AgentProjectStatusEvent,
  AppConfig,
  AppearanceTheme,
  BrowserBounds,
  BrowserSession,
  BrowserUpdateEvent,
  DiagnosticsSnapshot,
  GitHubInfo,
  GitHubRelease,
  InstallLogEvent,
  InstallRecipe,
  InstallToolResult,
  PluginSummary,
  ProjectCandidate,
  ProjectDetail,
  ProjectFileTreeItem,
  ProjectSummary,
  ReviewRun,
  ReviewRunStartedEvent,
  ReviewRunUpdatedEvent,
  ScanResult,
  SharkBayBridge,
  TaskListItem,
  TaskViewModel,
  ProtocolStatus,
  TerminalDataEvent,
  TerminalExitEvent,
  ArtifactReadyEvent,
  ArtifactRunStartedEvent,
  TerminalCreateInput,
  TerminalSession,
  TerminalUpdateEvent,
  HookSessionViewModel,
  TelegramConfigView,
  UsageGroupRowView,
  UsageReportResultView,
} from "./types";
import {
  firstHttpUrl,
  formatSessionModelName,
  resolveSelectedCandidate,
  shouldKeepCurrentServiceUrl,
  projectActivityForCandidate,
  validTerminalResizeDimensions,
  webUiTitle,
} from "./workflow";
import type { WorkflowProjectActivityState } from "./workflow";
import {
  formatTaskTabTitle,
  shouldOpenTaskFileDiff,
  stripTaskBullet,
  taskDetailCommits,
  taskDetailLines,
  taskFileActionPath,
  taskTitlesBySessionId,
  extractArtifactPath,
  extractReviewPath,
} from "../shared/task-detail-helpers";

type View = "dashboard" | "settings";
type DetailTab = "sessions" | "tasks" | "git" | "files";
type SettingsSection = "general" | "agent-clis" | "appearance" | "extensions" | "telegram" | "diagnostics";

type Toast = {
  tone: "info" | "error" | "success";
  message: string;
};

type RefreshOptions = {
  showToast?: boolean;
  setBusy?: boolean;
};

type Disposable = {
  dispose: () => void;
};

type ProjectActivityState = WorkflowProjectActivityState;

type TerminalShellTab = {
  kind: "terminal";
  session: TerminalSession;
  hookSessionId?: string;
  terminal: XTerm;
  fitAddon: FitAddon;
  searchAddon: SearchAddon;
  hoveredLink: { current: string | null };
  disposables: Disposable[];
  reviewRun?: ReviewRun;
};

type BrowserTab = {
  kind: "browser";
  browser: BrowserSession;
  addressValue: string;
};

type EditorTab = {
  kind: "editor";
  id: string;
  projectUri: string;
  relativePath: string;
  name: string;
  content: string;
  savedContent: string;
  loading: boolean;
  saving: boolean;
  error: string | null;
  readOnly: boolean;
};

type TerminalTab = TerminalShellTab | BrowserTab | EditorTab;
type ActiveTerminalTabKind = TerminalTab["kind"] | null;

type TerminalSpace = {
  projectId: string;
  projectName: string;
  uri: string;
  displayPath: string;
  tabs: TerminalTab[];
  activeId: string | null;
  serviceUrl: string | null;
};

type PersistedTerminalTab =
  | {
      kind: "terminal";
      key: string;
      cwdUri: string;
      output?: string;
      title?: string;
      agentId?: string;
      hookSessionId?: string;
      service?: { id: string; label: string; command: string };
    }
  | { kind: "browser"; key: string; url: string }
  | { kind: "editor"; key: string; relativePath: string };

type PersistedTerminalSpace = {
  projectId: string;
  projectName: string;
  uri: string;
  displayPath: string;
  activeKey: string | null;
  serviceUrl: string | null;
  tabs: PersistedTerminalTab[];
};

type PersistedTerminalSpaces = {
  version: 1;
  spaces: PersistedTerminalSpace[];
};

type TerminalPaneHandle = {
  hasUnsavedEditors: (worktreePath: string) => boolean;
  openFileInEditor: (projectUri: string, projectName: string, relativePath: string) => Promise<void>;
  openGitDiff: (projectUri: string, projectName: string, relativePath: string, commits?: string[]) => Promise<void>;
  openBrowserTab: (projectUri: string, projectName: string, initialUrl: string) => Promise<void>;
  openAgentSession: (projectUri: string, projectName: string, command: string, title: string, agentId?: string, hookSessionId?: string) => Promise<void>;
  openReviewSession: (projectUri: string, projectName: string, agent: AgentCli, review: NonNullable<TerminalCreateInput["review"]>) => Promise<void>;
  openArtifactSession: (projectUri: string, projectName: string, agent: AgentCli, artifact: NonNullable<TerminalCreateInput["artifact"]>) => Promise<void>;
  focusTerminalSession: (terminalSessionId: string) => string | null;
};

const minProjectColumnWidth = 216;
const minDetailColumnWidth = 340;
const minTerminalColumnWidth = 420;
const maxPendingTerminalOutputChars = 1024 * 1024;
const diagnosticsRefreshIntervalMs = 15_000;
const foregroundRefreshDebounceMs = 250;
const sessionDetailRefreshIntervalMs = 15_000;
const taskDetailRefreshIntervalMs = 15_000;
const defaultProjectColumnWidth = minProjectColumnWidth;
const defaultDetailColumnWidth = minDetailColumnWidth;
const resizerColumnWidth = 12;
const columnResizeStep = 40;
const detailColumnStorageKey = "sharkbay.detailColumnWidth.v2";
const projectColumnStorageKey = "sharkbay.projectColumnWidth.v2";
const selectedProjectStorageKey = "sharkbay:selected-project:v1";
const minBrowserColumnWidth = 360;
const terminalSpacesStorageKey = "sharkbay:terminal-spaces:v1";
const terminalColumnMinWidthFor = (detailHidden: boolean) => detailHidden ? minBrowserColumnWidth : minTerminalColumnWidth;
const detailTabs: Array<{ id: DetailTab; label: string; localOnly?: boolean }> = [
  { id: "sessions", label: "Sessions", localOnly: true },
  { id: "tasks", label: "Tasks", localOnly: true },
  { id: "git", label: "Git" },
  { id: "files", label: "Files" },
];
const appearanceThemes: Array<{ id: AppearanceTheme; label: string }> = [
  { id: "morning", label: "Morning" },
  { id: "day", label: "Day" },
  { id: "night", label: "Night" },
];

function startVisibleRefreshInterval(refresh: () => void, intervalMs: number): () => void {
  let interval: number | null = null;
  let foregroundTimer: number | null = null;
  let lastForegroundRefreshAt = 0;

  const stopInterval = () => {
    if (interval === null) return;
    window.clearInterval(interval);
    interval = null;
  };
  const startInterval = () => {
    if (document.hidden || interval !== null) return;
    interval = window.setInterval(refresh, intervalMs);
  };
  const scheduleForegroundRefresh = () => {
    if (document.hidden) {
      stopInterval();
      return;
    }
    startInterval();
    if (foregroundTimer !== null || Date.now() - lastForegroundRefreshAt < foregroundRefreshDebounceMs) return;
    foregroundTimer = window.setTimeout(() => {
      foregroundTimer = null;
      if (document.hidden) {
        stopInterval();
        return;
      }
      lastForegroundRefreshAt = Date.now();
      refresh();
    }, 0);
  };
  const handleVisibilityChange = () => {
    if (document.hidden) stopInterval();
    else scheduleForegroundRefresh();
  };

  startInterval();
  window.addEventListener("focus", scheduleForegroundRefresh);
  document.addEventListener("visibilitychange", handleVisibilityChange);
  return () => {
    stopInterval();
    if (foregroundTimer !== null) window.clearTimeout(foregroundTimer);
    window.removeEventListener("focus", scheduleForegroundRefresh);
    document.removeEventListener("visibilitychange", handleVisibilityChange);
  };
}

const terminalThemes: Record<AppearanceTheme, NonNullable<ConstructorParameters<typeof XTerm>[0]>["theme"]> = {
  day: {
    background: "#f7f1e4",
    foreground: "#263235",
    cursor: "#2d5860",
    selectionBackground: "#d8cab1",
    black: "#1f2528",
    blue: "#2d6474",
    cyan: "#367f86",
    green: "#4c845d",
    magenta: "#7a677f",
    red: "#b85f51",
    white: "#fffdfa",
    yellow: "#9a6b16",
  },
  night: {
    background: "#101719",
    foreground: "#d9e5df",
    cursor: "#93d7a4",
    selectionBackground: "#38575d",
    black: "#0d1213",
    blue: "#82b7c4",
    cyan: "#8eced2",
    green: "#93d7a4",
    magenta: "#c6a7d8",
    red: "#e58b7e",
    white: "#edf2ef",
    yellow: "#d7bd78",
  },
  morning: {
    background: "#101719",
    foreground: "#d9e5df",
    cursor: "#93d7a4",
    selectionBackground: "#38575d",
    black: "#000000",
    red: "#cd3131",
    green: "#0dbc79",
    yellow: "#e5e510",
    blue: "#2472c8",
    magenta: "#bc3fbc",
    cyan: "#11a8cd",
    white: "#e5e5e5",
    brightBlack: "#666666",
    brightRed: "#f14c4c",
    brightGreen: "#23d18b",
    brightYellow: "#f5f543",
    brightBlue: "#3b8eea",
    brightMagenta: "#d670d6",
    brightCyan: "#29b8db",
    brightWhite: "#e5e5e5",
  },
};

function getBridge(): SharkBayBridge {
  if (typeof window === "undefined" || !window.sharkBay) {
    throw new Error("The SharkBay preload API is not available.");
  }
  return window.sharkBay;
}

function asMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function readStoredSelectedProjectId(): string | null {
  try {
    const value = window.localStorage.getItem(selectedProjectStorageKey)?.trim();
    return value || null;
  } catch {
    return null;
  }
}

function writeStoredSelectedProjectId(projectId: string): void {
  try {
    window.localStorage.setItem(selectedProjectStorageKey, projectId);
  } catch {
    // Best-effort UI state persistence.
  }
}

function readPersistedTerminalSpaces(): PersistedTerminalSpaces | null {
  try {
    const raw = window.localStorage.getItem(terminalSpacesStorageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedTerminalSpaces> | null;
    if (parsed?.version !== 1 || !Array.isArray(parsed.spaces)) return null;
    return parsed as PersistedTerminalSpaces;
  } catch {
    return null;
  }
}

function writePersistedTerminalSpaces(spaces: Record<string, TerminalSpace>, hookSnapshotByTerminalId: HookSnapshotByTerminalId = {}): void {
  const payload: PersistedTerminalSpaces = {
    version: 1,
    spaces: Object.values(spaces)
      .map((space) => ({
        projectId: space.projectId,
        projectName: space.projectName,
        uri: space.uri,
        displayPath: space.displayPath,
        activeKey: space.activeId,
        serviceUrl: space.serviceUrl,
        tabs: space.tabs.map((tab): PersistedTerminalTab | null => {
          const key = tabIdForTab(tab);
          if (tab.kind === "terminal") {
            if (tab.reviewRun) return null;
            const hookSessionId = tab.hookSessionId ?? hookSnapshotByTerminalId[tab.session.id]?.sessionId;
            return {
              kind: "terminal",
              key,
              cwdUri: tab.session.currentCwdUri ?? tab.session.cwdUri,
              output: undefined,
              title: tab.session.agentId ? tab.session.title : undefined,
              agentId: tab.session.agentId,
              hookSessionId,
              service: tab.session.service,
            };
          }
          if (tab.kind === "browser") {
            return { kind: "browser", key, url: tab.browser.url };
          }
          return { kind: "editor", key, relativePath: tab.relativePath };
        }).filter((tab): tab is PersistedTerminalTab => Boolean(tab)),
      }))
      .filter((space) => space.tabs.length > 0),
  };
  try {
    window.localStorage.setItem(terminalSpacesStorageKey, JSON.stringify(payload));
  } catch {
    // Best-effort UI state persistence; never block terminal output or tab actions.
  }
}

type AudioContextConstructor = new (contextOptions?: AudioContextOptions) => AudioContext;

let statusSoundPreviewAudioContext: AudioContext | null = null;

function getAgentStatusSoundPreviewAudioContext(): AudioContext {
  const AudioContextCtor = window.AudioContext ?? (window as Window & { webkitAudioContext?: AudioContextConstructor }).webkitAudioContext;
  if (!AudioContextCtor) throw new Error("Audio playback is not available in this browser.");
  if (!statusSoundPreviewAudioContext || statusSoundPreviewAudioContext.state === "closed") {
    statusSoundPreviewAudioContext = new AudioContextCtor();
  }
  return statusSoundPreviewAudioContext;
}

function playStatusPreviewTone(ctx: AudioContext, { frequency, duration, type = "sine", gain = 0.04, startAt = 0, endFrequency = frequency }: {
  frequency: number;
  duration: number;
  type?: OscillatorType;
  gain?: number;
  startAt?: number;
  endFrequency?: number;
}): void {
  const oscillator = ctx.createOscillator();
  const envelope = ctx.createGain();
  const start = ctx.currentTime + startAt;
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, start);
  oscillator.frequency.exponentialRampToValueAtTime(endFrequency, start + duration);
  envelope.gain.setValueAtTime(0.0001, start);
  envelope.gain.exponentialRampToValueAtTime(gain, start + 0.012);
  envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  oscillator.connect(envelope);
  envelope.connect(ctx.destination);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.02);
}

function playStatusPreviewCrisp(ctx: AudioContext, startAt = 0): void {
  playStatusPreviewTone(ctx, { frequency: 880, duration: 0.16, type: "triangle", gain: 0.04, startAt });
  playStatusPreviewTone(ctx, { frequency: 1318.5, duration: 0.2, type: "triangle", gain: 0.035, startAt: startAt + 0.13 });
}

function playStatusPreviewBuzz(ctx: AudioContext, startAt = 0): void {
  playStatusPreviewTone(ctx, { frequency: 150, endFrequency: 90, duration: 0.18, type: "sine", gain: 0.065, startAt });
  playStatusPreviewTone(ctx, { frequency: 220, endFrequency: 135, duration: 0.2, type: "sine", gain: 0.052, startAt: startAt + 0.18 });
  playStatusPreviewTone(ctx, { frequency: 880, endFrequency: 740, duration: 0.12, type: "triangle", gain: 0.032, startAt: startAt + 0.04 });
  playStatusPreviewTone(ctx, { frequency: 988, endFrequency: 784, duration: 0.14, type: "triangle", gain: 0.034, startAt: startAt + 0.22 });
  playStatusPreviewTone(ctx, { frequency: 120, endFrequency: 80, duration: 0.16, type: "sine", gain: 0.05, startAt: startAt + 0.38 });
}

type AgentStatusSoundKind = "completion" | "approval";

async function playAgentStatusSoundPreview(kind: AgentStatusSoundKind): Promise<void> {
  const ctx = getAgentStatusSoundPreviewAudioContext();
  if (ctx.state === "suspended") await ctx.resume();
  if (kind === "approval") playStatusPreviewBuzz(ctx);
  else playStatusPreviewCrisp(ctx);
}

function isAppConfig(value: unknown): value is AppConfig {
  return Boolean(value && typeof value === "object" && "configuredRoots" in value);
}

function normalizeAppearanceTheme(value: unknown): AppearanceTheme {
  if (value === "morning" || value === "classic") return "morning";
  return value === "night" ? "night" : "day";
}

function normalizeScan(raw: ScanResult | ProjectCandidate[]): ScanResult {
  if (Array.isArray(raw)) return { candidates: raw };
  return { ...raw, candidates: raw.candidates ?? [] };
}

async function updateAppearanceTheme(theme: AppearanceTheme): Promise<AppConfig> {
  const handler = getBridge().config?.setAppearanceTheme;
  if (!handler) throw new Error("Appearance theme settings are not exposed by the preload API.");
  return handler({ theme });
}

async function removeProject(pathOrUri: string): Promise<void> {
  const handler = getBridge().config?.removeProject;
  if (!handler) throw new Error("Project remove is not exposed by the preload API.");
  await handler({ path: pathOrUri });
}

async function renameProjectAlias(uri: string, name: string): Promise<void> {
  const handler = getBridge().config?.renameProject;
  if (!handler) throw new Error("Project rename is not exposed by the preload API.");
  await handler({ uri, name });
}

async function pickAndAddProject(selectedPath?: string): Promise<string | null> {
  let projectPath = selectedPath;
  if (!projectPath) {
    const picker = getBridge().config?.pickProjectFolder;
    if (!picker) throw new Error("Folder picker is not exposed by the preload API.");
    const result = await picker();
    if (result.cancelled) return null;
    projectPath = result.paths[0];
  }
  if (!projectPath) return null;
  const addHandler = getBridge().config?.addProject;
  if (!addHandler) throw new Error("Project add is not exposed by the preload API.");
  await addHandler({ path: projectPath });
  return projectPath;
}

async function cloneRemoteProject(url: string, parentPath?: string): Promise<string | null> {
  const handler = getBridge().config?.cloneProject;
  if (!handler) throw new Error("Remote project cloning is not exposed by the preload API.");
  const result = await handler({ url, parentPath });
  return result.cancelled ? null : result.path;
}

async function uninstallProtocol(repoPath: string, cleanTeamContext = false): Promise<void> {
  const handler = getBridge().protocol?.uninstall;
  if (!handler) throw new Error("Protocol uninstall is not exposed by the preload API.");
  await handler({ repoPath, cleanTeamContext });
}

async function scanProjects(): Promise<ScanResult> {
  const handler = getBridge().projects?.scan;
  if (!handler) throw new Error("Project scanning is not exposed by the preload API.");
  return normalizeScan(await handler());
}

async function getProjectDetail(candidate: ProjectCandidate): Promise<ProjectDetail> {
  const handler = getBridge().projects?.getDetail;
  if (!handler) throw new Error("Project detail is not exposed by the preload API.");
  return handler({ projectUri: candidate.uri });
}

async function listProjectFiles(project: ProjectCandidate | ProjectDetail, directoryPath?: string) {
  const handler = getBridge().projects?.listFiles;
  if (!handler) throw new Error("Project files are not exposed by the preload API.");
  return handler({ projectUri: project.uri, directoryPath });
}

async function readProjectGitHub(projectUri: string): Promise<GitHubInfo> {
  const handler = getBridge().projects?.getGitHub;
  if (!handler) throw new Error("GitHub info is not exposed by the preload API.");
  return handler({ projectUri });
}

async function createTerminal(
  cwdUri: string,
  title?: string,
  options: Pick<TerminalCreateInput, "agentId" | "initialCommand" | "initialCommandTitle" | "service" | "review" | "artifact"> = {},
): Promise<TerminalSession> {
  const handler = getBridge().terminal?.create;
  if (!handler) throw new Error("Terminal sessions are not exposed by the preload API.");
  return handler({ cwdUri, title, ...options });
}

async function sendTerminalInput(sessionId: string, data: string): Promise<void> {
  const handler = getBridge().terminal?.input;
  if (!handler) throw new Error("Terminal input is not exposed by the preload API.");
  await handler({ sessionId, data });
}

async function closeTerminal(sessionId: string): Promise<void> {
  const handler = getBridge().terminal?.close;
  if (!handler) throw new Error("Terminal close is not exposed by the preload API.");
  await handler({ sessionId });
}

async function createBrowser(initialUrl: string): Promise<BrowserSession> {
  const handler = getBridge().browser?.create;
  if (!handler) throw new Error("Browser sessions are not exposed by the preload API.");
  return handler({ initialUrl, bounds: hiddenBrowserBounds() });
}

async function navigateBrowser(browserId: string, url: string): Promise<BrowserSession> {
  const handler = getBridge().browser?.navigate;
  if (!handler) throw new Error("Browser navigation is not exposed by the preload API.");
  return handler({ browserId, url });
}

async function resizeBrowser(browserId: string, bounds: BrowserBounds, active = false): Promise<void> {
  const handler = getBridge().browser?.resize;
  if (!handler) throw new Error("Browser resize is not exposed by the preload API.");
  await handler({ browserId, bounds, active });
}

async function closeBrowser(browserId: string): Promise<void> {
  const handler = getBridge().browser?.close;
  if (!handler) throw new Error("Browser close is not exposed by the preload API.");
  await handler({ browserId });
}

async function browserAction(action: "goBack" | "goForward" | "reload", browserId: string): Promise<void> {
  const handler = getBridge().browser?.[action];
  if (!handler) throw new Error("Browser controls are not exposed by the preload API.");
  await handler({ browserId });
}

function editorCommandFor(relativePath: string): string {
  const quotedPath = shellQuote(relativePath);
  return `if command -v vim >/dev/null 2>&1; then vim -- ${quotedPath}; else nano -- ${quotedPath}; fi`;
}

function gitDiffCommandFor(relativePath: string, commits: string[] = []): string {
  const quotedPath = shellQuote(relativePath);
  const quotedCommits = commits.map((commit) => shellQuote(commit));
  if (quotedCommits.length) return `git --no-pager show --stat --patch ${quotedCommits.join(" ")} -- ${quotedPath}`;
  return `git --no-pager diff -- ${quotedPath}`;
}

function explainEarlyTerminalExit(tab: TerminalShellTab, event: TerminalExitEvent): string | null {
  const exitCode = event.exitCode;
  if (exitCode === null || exitCode === 0) return null;
  const createdAt = Date.parse(tab.session.createdAt);
  if (Number.isFinite(createdAt) && Date.now() - createdAt > 5000) return null;
  if (exitCode === 2) return "Shell exited immediately (exit 2). Check the project directory exists and is readable.";
  if (exitCode === 127) return "Command not found. Check the shell or the initial command.";
  if (exitCode === 126) return "Command not executable. Check file permissions.";
  if (exitCode === 1) return "Shell exited with an error right after starting. See the terminal output for details.";
  return null;
}

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`;
}

function buildAgentLaunchCommand(agent: AgentCli): string {
  const baseCommand = agent.executablePath || agent.command;
  const flags = getAgentLaunchFlags(agent.id);
  const base = agent.id === "kiro" ? `${shellQuote(baseCommand)} chat` : shellQuote(baseCommand);
  return flags.length ? `${base} ${flags.join(" ")}` : base;
}

function cx(...names: Array<string | false | null | undefined>): string {
  return names.filter(Boolean).join(" ");
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

function priorityOf(state: ProjectActivityState): number {
  return AGENT_STATUS_RANK[state];
}

// Single source of truth for an agent tab's light state. The project pill is
// aggregated from these per-tab states so the pill color always matches the tab
// lights. Read acknowledgement does not change execution state.
function agentTabLightState(
  tab: TerminalTab,
  _isActiveTab: boolean,
  hookStateByTerminalId: Record<string, ProjectActivityState>,
): ProjectActivityState | null {
  if (tab.kind !== "terminal" || !tab.session.agentId) return null;
  const state = hookStateByTerminalId[tab.session.id];
  return state ?? "unknown";
}

function sameActivityMap(
  left: Record<string, ProjectActivityState>,
  right: Record<string, ProjectActivityState>,
): boolean {
  const leftKeys = Object.keys(left);
  if (leftKeys.length !== Object.keys(right).length) return false;
  for (const key of leftKeys) { if (left[key] !== right[key]) return false; }
  return true;
}

function storedColumnWidth(key: string, fallback: number, min: number): number {
  if (typeof window === "undefined") return fallback;
  const saved = Number(window.localStorage.getItem(key));
  return Number.isFinite(saved) && saved >= min ? saved : fallback;
}

function formatScanTime(value: string | null): string {
  if (!value) return "never";
  return new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(new Date(value));
}

function formatHistoryTime(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  const hasClock = /T|\d{1,2}:\d{2}/.test(value);
  return new Intl.DateTimeFormat("en", {
    year: "numeric", month: "2-digit", day: "2-digit",
    ...(hasClock ? { hour: "2-digit" as const, minute: "2-digit" as const } : {}),
  }).format(parsed);
}

function formatRelativeTime(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return formatHistoryTime(value);

  const diffSeconds = Math.round((parsed.getTime() - Date.now()) / 1000);
  const absSeconds = Math.abs(diffSeconds);
  const units: Array<[Intl.RelativeTimeFormatUnit, number]> = [
    ["year", 60 * 60 * 24 * 365],
    ["month", 60 * 60 * 24 * 30],
    ["week", 60 * 60 * 24 * 7],
    ["day", 60 * 60 * 24],
    ["hour", 60 * 60],
    ["minute", 60],
  ];
  const [unit, secondsPerUnit] = units.find(([, seconds]) => absSeconds >= seconds) ?? ["second", 1];
  return new Intl.RelativeTimeFormat("en", { numeric: "auto" }).format(Math.round(diffSeconds / secondsPerUnit), unit);
}

function localPathFromProjectUri(projectUri: string): string | null {
  if (!projectUri.startsWith("local:")) return null;
  try {
    return decodeURI(projectUri.slice("local:".length));
  } catch {
    return null;
  }
}

function localPathFromCandidate(candidate: ProjectCandidate): string | null {
  return candidate.providerKind === "local" ? localPathFromProjectUri(candidate.uri) : null;
}

function githubOwnerFromRemote(remoteOrigin: string | null | undefined): string | null {
  return remoteOrigin?.match(/github\.com[:/]([^/\s]+)\/[^/\s]+?(?:\.git)?$/)?.[1] ?? null;
}

export function App() {
  useWebViewport();
  const [view, setView] = useState<View>("dashboard");
  const [settingsSection, setSettingsSection] = useState<SettingsSection>("general");
  const [configuredProjects, setConfiguredProjects] = useState<string[]>([]);
  const [projectAliases, setProjectAliases] = useState<Record<string, string>>({});
  const [candidates, setCandidates] = useState<ProjectCandidate[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(() => readStoredSelectedProjectId());
  const [detail, setDetail] = useState<ProjectDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const [scanErrors, setScanErrors] = useState<string[]>([]);
  const [appearanceTheme, setAppearanceTheme] = useState<AppearanceTheme>("day");
  const [terminalColorScheme, setTerminalColorScheme] = useState<string | null>(null);
  const [terminalFontFamily, setTerminalFontFamily] = useState<string | null>(null);
  const [terminalFontSize, setTerminalFontSize] = useState<number | null>(null);
  const [terminalLineHeight, setTerminalLineHeight] = useState<number | null>(null);
  const [agentStatusCompletionSoundEnabled, setAgentStatusCompletionSoundEnabled] = useState(true);
  const [agentStatusApprovalSoundEnabled, setAgentStatusApprovalSoundEnabled] = useState(true);
  const [islandEnabled, setIslandEnabled] = useState(true);
  const refreshInFlight = useRef(false);
  const projectRefreshVersion = useRef(0);

  const bridgeAvailable = typeof window !== "undefined" && Boolean(window.sharkBay);

  const selectedCandidate = useMemo(() => resolveSelectedCandidate(candidates, selectedId), [candidates, selectedId]);
  useEffect(() => {
    if (selectedCandidate) writeStoredSelectedProjectId(selectedCandidate.id);
  }, [selectedCandidate?.id]);

  async function refreshProjects(options: RefreshOptions & { selectPath?: string } = {}): Promise<{ candidates: ProjectCandidate[] }> {
    const version = ++projectRefreshVersion.current;
    const setBusy = options.setBusy ?? true;
    if (setBusy) setLoading(true);
    setScanErrors([]);

    try {
      const bridge = getBridge();
      const configHandler = bridge.config?.listRoots;
      if (!configHandler) throw new Error("Root listing is not exposed by the preload API.");
      const [rootConfig, scan] = await Promise.all([configHandler(), scanProjects()]);
      const nextCandidates = scan.candidates ?? [];
      if (version !== projectRefreshVersion.current) return { candidates: nextCandidates };
      if (isAppConfig(rootConfig)) {
        setAppearanceTheme(normalizeAppearanceTheme(rootConfig.appearanceTheme));
        setTerminalColorScheme(rootConfig.terminalColorScheme ?? null);
        setTerminalFontFamily(rootConfig.terminalFontFamily ?? null);
        setTerminalFontSize(rootConfig.terminalFontSize ?? null);
        setTerminalLineHeight(rootConfig.terminalLineHeight ?? null);
        const legacyStatusSoundsEnabled = rootConfig.statusChangeNotificationsEnabled !== false;
        setAgentStatusCompletionSoundEnabled(rootConfig.agentStatusCompletionSoundEnabled ?? legacyStatusSoundsEnabled);
        setAgentStatusApprovalSoundEnabled(rootConfig.agentStatusApprovalSoundEnabled ?? legacyStatusSoundsEnabled);
        setIslandEnabled(rootConfig.islandEnabled !== false);
        setConfiguredProjects(rootConfig.configuredProjects ?? []);
        setProjectAliases(rootConfig.projectAliases ?? {});
      }
      setCandidates(nextCandidates);
      setScanErrors(scan.errors ?? []);
      setSelectedId((current) => resolveSelectedCandidate(nextCandidates, current, options.selectPath)?.id ?? null);
      return { candidates: nextCandidates };
    } catch (error) {
      if (version === projectRefreshVersion.current) setToast({ tone: "error", message: asMessage(error) });
      return { candidates };
    } finally {
      if (version === projectRefreshVersion.current) setLoading(false);
    }
  }

  async function refreshDetail(candidate = selectedCandidate, options: RefreshOptions = {}) {
    if (!candidate) { setDetail(null); return; }
    try {
      const nextDetail = await getProjectDetail(candidate);
      setDetail(nextDetail);
    } catch (error) {
      setToast({ tone: "error", message: asMessage(error) });
      setDetail(null);
    }
  }

  async function refreshWorkspace(options: RefreshOptions = { showToast: true }) {
    if (refreshInFlight.current) return;
    refreshInFlight.current = true;
    try {
      await refreshProjects(options);
      if (selectedCandidate) await refreshDetail(selectedCandidate, options);
    } finally {
      refreshInFlight.current = false;
    }
  }

  useEffect(() => {
    if (!bridgeAvailable) return;
    void refreshProjects().then(() => getBridge().dock?.contentReady?.());
  }, [bridgeAvailable]);

  useEffect(() => {
    if (!bridgeAvailable) return;
    const unsubscribe = getBridge().app?.onOpenSettings?.(() => setView((current) => (current === "settings" ? "dashboard" : "settings")));
    return () => unsubscribe?.();
  }, [bridgeAvailable]);

  useEffect(() => {
    if (!bridgeAvailable || view !== "dashboard") return;
    return startVisibleRefreshInterval(() => {
      if (selectedCandidate) void refreshDetail(selectedCandidate, { showToast: false, setBusy: false });
    }, 5000);
  }, [bridgeAvailable, selectedCandidate?.id, view]);

  useEffect(() => {
    setDetail(null);
    if (selectedCandidate) void refreshDetail(selectedCandidate);
  }, [selectedCandidate?.id]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  return (
    <div className="app-shell" data-theme={appearanceTheme} data-host={getBridge().runtime?.host ?? "electron"}>
      <main className="workspace">
        <div className="workspace-body">
          <div aria-hidden={view !== "dashboard"} className={cx("view-surface", view !== "dashboard" && "is-hidden")}>
            <DashboardView
              appearanceTheme={appearanceTheme}
              bridgeAvailable={bridgeAvailable}
              detail={detail}
              filteredCandidates={candidates}
              isVisible={view === "dashboard"}
              loading={loading}
              terminalColorScheme={terminalColorScheme}
              terminalFontFamily={terminalFontFamily}
              terminalFontSize={terminalFontSize}
              terminalLineHeight={terminalLineHeight}
              
              scanErrors={scanErrors}
              selectedCandidate={selectedCandidate}
              setSelectedId={setSelectedId}
              setToast={setToast}
              onRefresh={refreshWorkspace}
              onOpenSettings={() => setView("settings")}
              onPickProject={async (selectedPath) => {
                const projectPath = await pickAndAddProject(selectedPath);
                if (projectPath) {
                  setToast({ tone: "success", message: "Project added." });
                  await refreshProjects({ selectPath: projectPath });
                }
                return Boolean(projectPath);
              }}
              onCloneProject={async (url, parentPath) => {
                const projectPath = await cloneRemoteProject(url, parentPath);
                if (projectPath) {
                  setToast({ tone: "success", message: "Project cloned." });
                  await refreshProjects({ selectPath: projectPath });
                }
                return projectPath;
              }}
              onRemoveProject={async (uri) => { await removeProject(uri); await refreshProjects({ showToast: true }); }}
              onOpenWorktree={async (repoPath, worktreePath) => {
                const existing = candidates.find((entry) => entry.displayPath === worktreePath);
                if (existing) { setSelectedId(existing.id); return; }
                await getBridge().config!.openWorktree!({ repoPath, worktreePath });
                const { candidates: next } = await refreshProjects();
                const opened = next.find((entry) => entry.displayPath === worktreePath);
                if (!opened) throw new Error("The worktree could not be opened");
                setSelectedId(opened.id);
              }}
              onRenameProject={async (uri, name) => { await renameProjectAlias(uri, name); await refreshProjects({ showToast: false }); }}
              onUninstallProtocol={async (repoPath, cleanTeamContext) => { await uninstallProtocol(repoPath, cleanTeamContext); await refreshProjects({ showToast: false }); }}
              projectAliases={projectAliases}
            />
          </div>
          {view === "settings" ? (
            <div className="view-surface settings-surface">
              <SettingsView
                appearanceTheme={appearanceTheme}
                configuredProjects={configuredProjects}
                
                
                bridgeAvailable={bridgeAvailable}
                candidates={candidates}
                scanErrors={scanErrors}
                initialSection={settingsSection}
                setToast={setToast}
                onBack={() => setView("dashboard")}
                onRemoveProject={async (path) => { await removeProject(path); await refreshProjects({ showToast: true }); }}
                agentStatusCompletionSoundEnabled={agentStatusCompletionSoundEnabled}
                agentStatusApprovalSoundEnabled={agentStatusApprovalSoundEnabled}
                islandEnabled={islandEnabled}
                onIslandEnabledChange={getBridge().config?.setIslandEnabled ? async (enabled) => {
                  const config = await getBridge().config!.setIslandEnabled!({ enabled });
                  setIslandEnabled(config.islandEnabled !== false);
                } : undefined}
                onStatusChangeNotificationsChange={async (input) => {
                  const previousCompletion = agentStatusCompletionSoundEnabled;
                  const previousApproval = agentStatusApprovalSoundEnabled;
                  if (typeof input.completionEnabled === "boolean") setAgentStatusCompletionSoundEnabled(input.completionEnabled);
                  if (typeof input.approvalEnabled === "boolean") setAgentStatusApprovalSoundEnabled(input.approvalEnabled);
                  const handler = getBridge().config?.setStatusChangeNotifications;
                  try {
                    if (!handler) throw new Error("Status notification settings are not exposed by the preload API.");
                    const config = await handler(input);
                    const legacyStatusSoundsEnabled = config.statusChangeNotificationsEnabled !== false;
                    setAgentStatusCompletionSoundEnabled(config.agentStatusCompletionSoundEnabled ?? legacyStatusSoundsEnabled);
                    setAgentStatusApprovalSoundEnabled(config.agentStatusApprovalSoundEnabled ?? legacyStatusSoundsEnabled);
                  } catch (error) {
                    setAgentStatusCompletionSoundEnabled(previousCompletion);
                    setAgentStatusApprovalSoundEnabled(previousApproval);
                    throw error;
                  }
                }}
                onThemeChange={async (theme) => {
                  const config = await updateAppearanceTheme(theme);
                  setAppearanceTheme(normalizeAppearanceTheme(config.appearanceTheme));
                }}
                terminalColorScheme={terminalColorScheme}
                terminalFontFamily={terminalFontFamily}
                terminalFontSize={terminalFontSize}
                terminalLineHeight={terminalLineHeight}
                onTerminalAppearanceChange={async (opts) => {
                  if (opts.colorScheme !== undefined) setTerminalColorScheme(opts.colorScheme);
                  if (opts.fontFamily !== undefined) setTerminalFontFamily(opts.fontFamily);
                  if (opts.fontSize !== undefined) setTerminalFontSize(opts.fontSize);
                  if (opts.lineHeight !== undefined) setTerminalLineHeight(opts.lineHeight);
                  const handler = getBridge().config?.setTerminalAppearance;
                  if (handler) await handler(opts);
                }}
              />
            </div>
          ) : null}
        </div>
      </main>
      {toast ? <ToastBanner toast={toast} onClose={() => setToast(null)} /> : null}
      <UpdateHint updates={window.sharkBay?.updates} />
    </div>
  );
}

function ToastBanner({ toast, onClose }: { toast: Toast; onClose: () => void }) {
  return (
    <div className={cx("toast-banner", `is-${toast.tone}`)} role="status" aria-live="polite">
      <span>{toast.message}</span>
      <button aria-label="Dismiss notification" type="button" onClick={onClose}><CloseGlyph /></button>
    </div>
  );
}

function SidebarStatusBar({ setToast }: { setToast: (toast: Toast) => void }) {
  const [status, setStatus] = useState<CaffeinateStatus | null>(null);
  const [saving, setSaving] = useState(false);
  const label = status?.active ? "Keep awake: active" : "Keep awake: inactive";

  useEffect(() => {
    const { config, runtime } = getBridge();
    if (!config?.getCaffeinateStatus || !runtime) return;
    let version = 0;
    const unsubscribe = config.onCaffeinateChanged?.((next) => { version++; setStatus(next); });
    const disconnect = runtime.onConnection((state) => {
      const request = ++version;
      if (state !== "connected") { setStatus(null); return; }
      void config.getCaffeinateStatus!().then((next) => {
        if (request === version) setStatus(next);
      }).catch(() => {});
    });
    return () => { version++; unsubscribe?.(); disconnect(); };
  }, []);

  async function changeMode(mode: CaffeinateMode) {
    setSaving(true);
    try {
      await getBridge().config!.setCaffeinateMode!({ mode });
    } catch (error) {
      setToast({ tone: "error", message: asMessage(error) });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="sidebar-status-bar">
      {getBridge().runtime ? <RuntimeStatus runtime={getBridge().runtime!} /> : null}
      {status?.supported ? <span className="sidebar-status-control" title={label}>
        <span className="sidebar-status-button" data-active={status.active} aria-hidden="true">
          <svg width="16.8" height="16.8" viewBox="0 0 24 24" fill="none">
            <path d="M5 9h12v7a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4V9ZM17 10h1a3 3 0 1 1 0 6h-1M4 22h15M8 3v3M12 2v4M16 3v3" />
          </svg>
        </span>
        <select
          className="sidebar-status-select"
          aria-label="Keep awake mode"
          value={status.mode}
          disabled={saving}
          onChange={(event) => void changeMode(event.target.value as CaffeinateMode)}
        >
          <option value="off">Off</option>
          <option value="on">On</option>
          <option value="auto">Auto</option>
        </select>
      </span> : null}
    </div>
  );
}

function DashboardView({
  appearanceTheme,
  bridgeAvailable,
  detail,
  filteredCandidates,
  isVisible,
  loading,
  projectAliases,
  scanErrors,
  selectedCandidate,
  setSelectedId,
  setToast,
  onRefresh,
  onOpenSettings,
  onPickProject,
  onCloneProject,
  onRemoveProject,
  onOpenWorktree,
  onRenameProject,
  onUninstallProtocol,
  terminalColorScheme,
  terminalFontFamily,
  terminalFontSize,
  terminalLineHeight,
}: {
  appearanceTheme: AppearanceTheme;
  bridgeAvailable: boolean;
  detail: ProjectDetail | null;
  filteredCandidates: ProjectCandidate[];
  isVisible: boolean;
  loading: boolean;
  
  projectAliases: Record<string, string>;
  scanErrors: string[];
  selectedCandidate: ProjectCandidate | null;
  setSelectedId: (value: string) => void;
  setToast: (toast: Toast) => void;
  onRefresh: () => Promise<void>;
  onOpenSettings: () => void;
  onPickProject: (selectedPath?: string) => Promise<boolean>;
  onCloneProject: (url: string, parentPath?: string) => Promise<string | null>;
  onRemoveProject: (uri: string) => Promise<void>;
  onOpenWorktree: (repoPath: string, worktreePath: string) => Promise<void>;
  onRenameProject: (uri: string, name: string) => Promise<void>;
  onUninstallProtocol: (repoPath: string, cleanTeamContext?: boolean) => Promise<void>;
  terminalColorScheme: string | null;
  terminalFontFamily: string | null;
  terminalFontSize: number | null;
  terminalLineHeight: number | null;
}) {
  const gridRef = useRef<HTMLDivElement | null>(null);
  const terminalPaneRef = useRef<TerminalPaneHandle | null>(null);
  const compact = useCompactWebLayout();
  const mobile = useCompactWebLayout(767);
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const projectPanelRef = useRef<HTMLElement | null>(null);
  const projectToggleRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!compact || !projectsOpen) return;
    const panel = projectPanelRef.current;
    panel?.querySelector<HTMLButtonElement>("button")?.focus();
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.defaultPrevented || document.querySelector(".modal-panel") || panel?.querySelector(".project-context-menu")) return;
      if (event.key === "Escape") setProjectsOpen(false);
      if (event.key !== "Tab") return;
      const buttons = Array.from(panel?.querySelectorAll<HTMLElement>("button:not(:disabled), input, select, [tabindex='0']") ?? []).filter((element) => element.getClientRects().length);
      const first = buttons[0], last = buttons[buttons.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      projectToggleRef.current?.focus({ preventScroll: true });
    };
  }, [compact, projectsOpen]);

  function returnToWorkspace<T>(open: () => Promise<T>) {
    const result = open();
    void result.then(() => setDetailsOpen(false)).catch(() => {});
    return result;
  }

  useEffect(() => {
    if (!bridgeAvailable) return;
    const unsubscribe = getBridge().app?.onFocusTerminalSession?.((terminalSessionId: string) => {
      const projectId = terminalPaneRef.current?.focusTerminalSession(terminalSessionId);
      if (projectId) setSelectedId(projectId);
    });
    return () => unsubscribe?.();
  }, [bridgeAvailable]);

  // A Telegram /resume selection restores a not-open session via the same path
  // as the project sessions panel — see the effect after agentClisRef below.

  const [runningServiceProjectIds, setRunningServiceProjectIds] = useState<Set<string>>(() => new Set());
  const [hookActivityByProjectId, setHookActivityByProjectId] = useState<Record<string, ProjectActivityState>>({});
  const [hookStateBySessionId, setHookStateBySessionId] = useState<Record<string, HookSessionStateEntry>>({});
  const [agentClis, setAgentClis] = useState<AgentCli[]>([]);
  const [agentListVersion, setAgentListVersion] = useState(0);
  const [activeTerminalTabKind, setActiveTerminalTabKind] = useState<ActiveTerminalTabKind>(null);
  const [addProjectModalOpen, setAddProjectModalOpen] = useState(false);
  const [remoteProjectUrl, setRemoteProjectUrl] = useState("");
  const [addingProject, setAddingProject] = useState<"local" | "remote" | null>(null);
  const [folderPickerPurpose, setFolderPickerPurpose] = useState<"local" | "remote" | null>(null);
  const [addProjectError, setAddProjectError] = useState("");
  const agentClisByTargetRef = useRef<Record<string, AgentCli[]>>({});
  const agentClisForRestoreRef = useRef<AgentCli[]>(agentClis);
  useEffect(() => { agentClisForRestoreRef.current = agentClis; }, [agentClis]);

  // Telegram /resume → restore a not-open session through the SAME path as the
  // project sessions panel, honoring the Settings CLI config (executable + flags).
  useEffect(() => {
    if (!bridgeAvailable) return;
    const unsubscribe = getBridge().app?.onRestoreAgentSession?.((payload) => {
      const restore = buildAgentSessionRestoreCommand({
        agentName: payload.agentId,
        sessionId: payload.hookSessionId,
        availableAgents: agentClisForRestoreRef.current,
        launchFlags: getAgentLaunchFlags(payload.agentId),
      });
      if (!restore) return;
      void terminalPaneRef.current?.openAgentSession(payload.cwdUri, payload.projectName, restore.command, restore.title, restore.agentId, restore.hookSessionId);
    });
    return () => unsubscribe?.();
  }, [bridgeAvailable]);

  // Telegram /new → launch a brand-new agent session in the chosen project.
  useEffect(() => {
    if (!bridgeAvailable) return;
    const unsubscribe = getBridge().app?.onLaunchAgentSession?.((payload) => {
      const agent = agentClisForRestoreRef.current.find((a) => a.id === payload.agentId);
      if (!agent) return;
      const command = buildAgentLaunchCommand(agent);
      void terminalPaneRef.current?.openAgentSession(payload.cwdUri, payload.projectName, command, agent.label, agent.id);
    });
    return () => unsubscribe?.();
  }, [bridgeAvailable]);
  const [projectColumnWidth, setProjectColumnWidth] = useState(() =>
    storedColumnWidth(projectColumnStorageKey, defaultProjectColumnWidth, minProjectColumnWidth),
  );
  const [detailColumnWidth, setDetailColumnWidth] = useState(() =>
    storedColumnWidth(detailColumnStorageKey, defaultDetailColumnWidth, minDetailColumnWidth),
  );
  const detailPanelHidden = activeTerminalTabKind === "browser";
  const terminalColumnMinWidth = terminalColumnMinWidthFor(detailPanelHidden);

  function normalizeColumnWidths(projectWidth: number, detailWidth: number, gridWidth: number, detailHidden = detailPanelHidden) {
    const minimumTerminalWidth = terminalColumnMinWidthFor(detailHidden);
    const availableWidth = gridWidth - resizerColumnWidth * (detailHidden ? 1 : 2);
    const minimumWidth = minProjectColumnWidth + minimumTerminalWidth + (detailHidden ? 0 : minDetailColumnWidth);
    if (availableWidth <= minimumWidth) {
      return { projectWidth: minProjectColumnWidth, detailWidth: detailHidden ? detailWidth : minDetailColumnWidth };
    }
    const nextProjectWidth = clamp(projectWidth, minProjectColumnWidth, availableWidth - minimumTerminalWidth - (detailHidden ? 0 : minDetailColumnWidth));
    const nextDetailWidth = detailHidden ? detailWidth : clamp(detailWidth, minDetailColumnWidth, availableWidth - nextProjectWidth - minimumTerminalWidth);
    return { projectWidth: Math.round(nextProjectWidth), detailWidth: Math.round(nextDetailWidth) };
  }

  function persistColumnWidths(projectWidth: number, detailWidth: number, gridWidth = gridRef.current?.getBoundingClientRect().width) {
    if (compact) return;
    const next = gridWidth
      ? normalizeColumnWidths(projectWidth, detailWidth, gridWidth)
      : { projectWidth: Math.max(minProjectColumnWidth, Math.round(projectWidth)), detailWidth: Math.max(minDetailColumnWidth, Math.round(detailWidth)) };
    setProjectColumnWidth(next.projectWidth);
    setDetailColumnWidth(next.detailWidth);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(projectColumnStorageKey, String(next.projectWidth));
      window.localStorage.setItem(detailColumnStorageKey, String(next.detailWidth));
    }
  }

  function startColumnResize(target: "project" | "detail", event: ReactPointerEvent<HTMLDivElement>) {
    event.preventDefault();
    const grid = event.currentTarget.parentElement;
    if (!grid) return;
    const onPointerMove = (moveEvent: PointerEvent) => {
      const rect = grid.getBoundingClientRect();
      if (target === "project") persistColumnWidths(moveEvent.clientX - rect.left, detailColumnWidth, rect.width);
      else persistColumnWidths(projectColumnWidth, rect.right - moveEvent.clientX, rect.width);
    };
    const onPointerUp = () => {
      document.body.classList.remove("is-resizing-columns");
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };
    document.body.classList.add("is-resizing-columns");
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp, { once: true });
  }

  function resizeWithKeyboard(target: "project" | "detail", event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const delta = event.key === "ArrowRight" ? columnResizeStep : -columnResizeStep;
    if (target === "project") persistColumnWidths(projectColumnWidth + delta, detailColumnWidth);
    else persistColumnWidths(projectColumnWidth, detailColumnWidth + (event.key === "ArrowLeft" ? columnResizeStep : -columnResizeStep));
  }

  function openAddProjectModal() {
    setRemoteProjectUrl("");
    setFolderPickerPurpose(null);
    setAddProjectError("");
    setAddProjectModalOpen(true);
  }

  function closeAddProjectModal() {
    if (addingProject) return;
    setAddProjectModalOpen(false);
    setRemoteProjectUrl("");
  }

  function closeProjectPanels() {
    setProjectsOpen(false);
    setDetailsOpen(false);
  }

  async function addLocalProjectFromModal(selectedPath?: string) {
    if (!selectedPath && getBridge().projects?.listHostDirectories) { setFolderPickerPurpose("local"); return; }
    setAddProjectError("");
    setAddingProject("local");
    try {
      if (await onPickProject(selectedPath)) {
        setAddProjectModalOpen(false);
        setRemoteProjectUrl("");
        closeProjectPanels();
      }
    } catch (error) {
      setAddProjectError(asMessage(error));
    } finally {
      setAddingProject(null);
    }
  }

  async function cloneRemoteProjectFromModal(parentPath?: string) {
    const url = remoteProjectUrl.trim();
    if (!url) return;
    if (!parentPath && getBridge().projects?.listHostDirectories) { setFolderPickerPurpose("remote"); return; }
    setAddProjectError("");
    setAddingProject("remote");
    try {
      const projectPath = await onCloneProject(url, parentPath);
      if (projectPath) {
        setAddProjectModalOpen(false);
        setRemoteProjectUrl("");
        closeProjectPanels();
      }
    } catch (error) {
      setAddProjectError(asMessage(error));
    } finally {
      setAddingProject(null);
    }
  }

  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width;
      if (width) persistColumnWidths(projectColumnWidth, detailColumnWidth, width);
    });
    observer.observe(grid);
    return () => observer.disconnect();
  }, [compact, detailColumnWidth, detailPanelHidden, projectColumnWidth]);

  useEffect(() => {
    if (!bridgeAvailable) return;
    let cancelled = false;
    const listClis = getBridge().agents?.listClis;
    if (!listClis) {
      return;
    }
    const targetId = selectedCandidate?.providerId ?? "local";
    const cached = agentClisByTargetRef.current[targetId];
    if (cached) {
      setAgentClis(cached);
    }
    void listClis({ cwdUri: selectedCandidate?.uri })
      .then((clis) => {
        if (cancelled) return;
        agentClisByTargetRef.current[targetId] = clis;
        setAgentClis(clis);
      })
      .catch((error) => {
        if (cancelled) return;
        setToast({ tone: "error", message: asMessage(error) });
      });
    return () => { cancelled = true; };
  }, [bridgeAvailable, selectedCandidate?.providerId, selectedCandidate?.uri, setToast, agentListVersion]);

  useEffect(() => {
    if (!bridgeAvailable) return;
    const unsubscribe = getBridge().agents?.onStatus?.((event: AgentProjectStatusEvent) => {
      if (event.hookState) {
        const matchedProjectId = filteredCandidates.find((c) => c.displayPath === event.projectPath)?.id;
        if (event.sessionId && matchedProjectId) {
          const statusKey = event.terminalSessionId ? `${event.terminalSessionId}\0${event.sessionId}` : event.sessionId;
          setHookStateBySessionId((current) => {
            const existing = current[statusKey];
            if (existing && isOlderHookSnapshot(event, existing)) return current;
            if (existing && existing.state === event.hookState && existing.projectId === matchedProjectId && existing.agentId === event.agentId && existing.timestamp === event.timestamp && existing.evidence?.revision === event.evidence?.revision && existing.terminalSessionId === event.terminalSessionId && (!event.lastPrompt || existing.lastPrompt === event.lastPrompt)) return current;
            return { ...current, [statusKey]: { sessionId: event.sessionId!, state: event.hookState!, projectId: matchedProjectId, agentId: event.agentId, timestamp: event.timestamp, terminalSessionId: event.terminalSessionId, evidence: event.evidence, lastPrompt: event.lastPrompt || existing?.lastPrompt } };
          });
        }
      }
    });
    return () => unsubscribe?.();
  }, [bridgeAvailable, filteredCandidates]);

  function clearAgentSession(agentSessionId: string) {
    setHookStateBySessionId((current) => {
      if (!(agentSessionId in current)) return current;
      const next = { ...current };
      delete next[agentSessionId];
      return next;
    });
  }

  const prevBadgeCountRef = useRef(0);
  void prevBadgeCountRef;

  const gridStyle = {
    gridTemplateColumns: detailPanelHidden
      ? `${projectColumnWidth}px ${resizerColumnWidth}px minmax(${terminalColumnMinWidth}px, 1fr) 0px 0px`
      : `${projectColumnWidth}px ${resizerColumnWidth}px minmax(${terminalColumnMinWidth}px, 1fr) ${resizerColumnWidth}px ${detailColumnWidth}px`,
  } satisfies CSSProperties;
  const browserLayoutKey = `${projectColumnWidth}:${detailPanelHidden ? "browser" : "panel"}`;

  return (
    <div className={cx("dashboard-grid", detailPanelHidden && "is-detail-hidden", getBridge().runtime?.host === "web" && "is-web", projectsOpen && "is-projects-open", detailsOpen && "is-details-open")} ref={gridRef} style={compact ? undefined : gridStyle}>
      <header className="mobile-workspace-header" ref={(element) => { if (element) element.inert = projectsOpen; }}>
        {mobile && detailsOpen ? <button aria-label="Back to terminal" className="mobile-navigation-button" type="button" onClick={() => setDetailsOpen(false)}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 5-7 7 7 7" /></svg></button> : <button ref={projectToggleRef} aria-label="Switch project" aria-expanded={projectsOpen} aria-controls="workspace-projects" className="mobile-navigation-button" type="button" onClick={() => setProjectsOpen(true)}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" /></svg></button>}
        <div className="mobile-project-heading">
          <strong className="truncate">{selectedCandidate ? projectAliases[selectedCandidate.uri] || selectedCandidate.name : "Projects"}</strong>
          {selectedCandidate ? <small className="truncate" title={selectedCandidate.displayPath}>{selectedCandidate.displayPath}</small> : null}
        </div>
        {mobile && detailsOpen ? <span /> : <button aria-label={detailsOpen ? "Hide project details" : "Show project details"} aria-expanded={detailsOpen} aria-controls="workspace-details" className="mobile-navigation-button" disabled={!selectedCandidate || detailPanelHidden} type="button" onClick={() => setDetailsOpen((open) => !open)}><WorkspacePanelIcon /></button>}
      </header>
      <section id="workspace-projects" className="project-panel" ref={(element) => { projectPanelRef.current = element; if (element) element.inert = compact && !projectsOpen; }} role={compact && projectsOpen ? "dialog" : undefined} aria-modal={compact && projectsOpen ? true : undefined} aria-label="Projects" aria-hidden={compact && !projectsOpen}>
        <div className="project-window-drag-strip" aria-hidden="true" />
        <div className="project-panel-header">
          <button aria-label="Back to workspace" className="mobile-navigation-button mobile-only" type="button" onClick={() => setProjectsOpen(false)}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 5-7 7 7 7" /></svg></button>
          <span className="project-panel-title">Projects</span>
          <button aria-label="Add project" className="icon-button" title="Add project" type="button" onClick={openAddProjectModal}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg>
          </button>
          <button aria-label="Settings" className="icon-button" title="Settings" type="button" onClick={() => { setProjectsOpen(false); onOpenSettings(); }}><SettingsGearIcon /></button>
        </div>
        {scanErrors.length ? (
          <div className="inline-errors">
            {scanErrors.map((error) => (<div key={error}>{error}</div>))}
          </div>
        ) : null}
        <div className="project-sections">
          {filteredCandidates.length ? (
            <ProjectList
              candidates={filteredCandidates}
              projectAliases={projectAliases}
              runningServiceProjectIds={runningServiceProjectIds}
              projectActivityByProjectId={hookActivityByProjectId}
              selectedId={selectedCandidate?.id ?? null}
              onSelect={(id) => { setSelectedId(id); closeProjectPanels(); }}
              onRemoveProject={onRemoveProject}
              onOpenWorktree={async (repoPath, worktreePath) => {
                await onOpenWorktree(repoPath, worktreePath);
                closeProjectPanels();
              }}
              hasUnsavedEditors={(worktreePath) => terminalPaneRef.current?.hasUnsavedEditors(worktreePath) ?? false}
              onRenameProject={onRenameProject}
              onUninstallProtocol={onUninstallProtocol}
              onRefresh={onRefresh}
            />
          ) : (
            <div className="empty-state compact-title-row" style={{ padding: "24px 16px" }}>
              <strong>No projects</strong>
              <span>Add a project directory to get started.</span>
              <button className="button" type="button" style={{ marginTop: "12px" }} onClick={openAddProjectModal}>Add Project</button>
            </div>
          )}
        </div>
        <SidebarStatusBar setToast={setToast} />
      </section>

      <div aria-label="Resize project column" aria-orientation="vertical" className="column-resizer" role="separator" tabIndex={0}
        onKeyDown={(event) => resizeWithKeyboard("project", event)}
        onPointerDown={(event) => startColumnResize("project", event)}
      />

      <section className="panel terminal-panel" aria-hidden={mobile && detailsOpen} ref={(element) => { if (element) element.inert = (compact && projectsOpen) || (mobile && detailsOpen); }}>
        <TerminalPane
          ref={terminalPaneRef}
          appearanceTheme={appearanceTheme}
          agentClis={agentClis}
          browserLayoutKey={browserLayoutKey}
          candidate={selectedCandidate}
          hookStateBySessionId={hookStateBySessionId}
          projectAliases={projectAliases}
          bridgeAvailable={bridgeAvailable}
          isVisible={isVisible && !(compact && projectsOpen) && !(mobile && detailsOpen)}
          terminalColorScheme={terminalColorScheme}
          terminalFontFamily={terminalFontFamily}
          terminalFontSize={terminalFontSize}
          terminalLineHeight={terminalLineHeight}
          setToast={setToast}
          onActiveTabKindChange={setActiveTerminalTabKind}
          onAgentListRefreshRequested={() => setAgentListVersion((current) => current + 1)}
          onRunningServiceProjectIdsChange={(nextIds) =>
            setRunningServiceProjectIds((currentIds) => sameStringSet(currentIds, nextIds) ? currentIds : nextIds)
          }
          onProjectActivityChange={(nextActivity) =>
            setHookActivityByProjectId((current) => sameActivityMap(current, nextActivity) ? current : nextActivity)
          }
          onAgentSessionClear={clearAgentSession}
        />
      </section>

      <div aria-label="Resize terminal and detail columns" aria-orientation="vertical" className="column-resizer detail-column-resizer" role="separator" tabIndex={detailPanelHidden ? -1 : 0}
        aria-hidden={detailPanelHidden}
        onKeyDown={(event) => resizeWithKeyboard("detail", event)}
        onPointerDown={(event) => startColumnResize("detail", event)}
      />

      <section id="workspace-details" className="detail-panel" aria-hidden={detailPanelHidden || (compact && !detailsOpen)} ref={(element) => { if (element) element.inert = compact && (!detailsOpen || projectsOpen); }}>
        {selectedCandidate ? (
          <ProjectDetailPane
            agentClis={agentClis}
            detail={detail}
            candidate={selectedCandidate}
            setToast={setToast}
            onRefresh={onRefresh}
            onOpenFileInEditor={(relativePath) =>
              returnToWorkspace(() => terminalPaneRef.current?.openFileInEditor(selectedCandidate.uri, projectAliases[selectedCandidate.uri] || selectedCandidate.name, relativePath) ?? Promise.resolve())
            }
            onOpenGitDiff={(relativePath, commits) =>
              returnToWorkspace(() => terminalPaneRef.current?.openGitDiff(selectedCandidate.uri, projectAliases[selectedCandidate.uri] || selectedCandidate.name, relativePath, commits) ?? Promise.resolve())
            }
            onOpenBrowserTab={(url) =>
              returnToWorkspace(() => terminalPaneRef.current?.openBrowserTab(selectedCandidate.uri, projectAliases[selectedCandidate.uri] || selectedCandidate.name, url) ?? Promise.resolve())
            }
            onOpenTerminal={(options) =>
              returnToWorkspace(() => terminalPaneRef.current?.openAgentSession(selectedCandidate.uri, projectAliases[selectedCandidate.uri] || selectedCandidate.name, options.initialCommand ?? "", options.title ?? "Shell") ?? Promise.resolve())
            }
            onRestoreAgentSession={(restore) =>
              returnToWorkspace(() => terminalPaneRef.current?.openAgentSession(selectedCandidate.uri, projectAliases[selectedCandidate.uri] || selectedCandidate.name, restore.command, restore.title, restore.agentId, restore.hookSessionId) ?? Promise.resolve())
            }
            onReviewTask={(agent, review) =>
              returnToWorkspace(() => terminalPaneRef.current?.openReviewSession(selectedCandidate.uri, projectAliases[selectedCandidate.uri] || selectedCandidate.name, agent, review) ?? Promise.resolve())
            }
            onArtifactTask={(agent, artifact) =>
              returnToWorkspace(() => terminalPaneRef.current?.openArtifactSession(selectedCandidate.uri, projectAliases[selectedCandidate.uri] || selectedCandidate.name, agent, artifact) ?? Promise.resolve())
            }
          />
        ) : (
          <EmptyState title="No project selected" body="Select a project to get started." />
        )}
      </section>
      {addProjectModalOpen ? (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeAddProjectModal(); }}>
          <section aria-modal="true" className={cx("modal-panel add-project-dialog", folderPickerPurpose && "has-folder-picker")} role="dialog" aria-labelledby="add-project-title" onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              if (addingProject) return;
              if (folderPickerPurpose) { setFolderPickerPurpose(null); setAddProjectError(""); } else closeAddProjectModal();
            }
            if (event.key === "Tab") {
              const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled)"));
              const first = controls[0], last = controls[controls.length - 1];
              if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
              else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
            }
          }}>
            <div className="modal-header">
              <div>
                <h3 id="add-project-title">{folderPickerPurpose === "local" ? "Choose Project Folder" : folderPickerPurpose === "remote" ? "Choose Clone Destination" : "Add Project"}</h3>
              </div>
              <button aria-label="Close" className="icon-button" disabled={Boolean(addingProject)} type="button" onClick={() => {
                if (folderPickerPurpose) { setFolderPickerPurpose(null); setAddProjectError(""); } else closeAddProjectModal();
              }}><svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg></button>
            </div>
            {addProjectError && !folderPickerPurpose ? <p className="host-folder-error" role="alert">{addProjectError}</p> : null}
            {folderPickerPurpose && getBridge().projects?.listHostDirectories ? <div className="add-project-body">
              <HostFolderPicker load={getBridge().projects!.listHostDirectories!} purpose={folderPickerPurpose} busy={Boolean(addingProject)} operationError={addProjectError} onCancel={() => { setFolderPickerPurpose(null); setAddProjectError(""); }} onSelect={(selectedPath) => {
                if (folderPickerPurpose === "local") void addLocalProjectFromModal(selectedPath);
                else void cloneRemoteProjectFromModal(selectedPath);
              }} />
            </div> : <div className="add-project-body">
              <section className="add-project-section">
                <div className="add-project-copy">
                  <h4>Local Directory</h4>
                  <p>{getBridge().runtime?.host === "web" ? "Select an existing folder on the SharkBay host." : "Select an existing folder on this computer."}</p>
                </div>
                <button className="button secondary" disabled={Boolean(addingProject)} type="button" onClick={() => void addLocalProjectFromModal()}>
                  {addingProject === "local" ? "Opening..." : "Choose Folder"}
                </button>
              </section>
              <form className="add-project-section add-project-remote" onSubmit={(event: FormEvent<HTMLFormElement>) => { event.preventDefault(); void cloneRemoteProjectFromModal(); }}>
                <div className="add-project-copy">
                  <h4>Remote Repo</h4>
                </div>
                <div className="add-project-remote-row">
                  <label className="sr-only" htmlFor="remote-project-url">Remote repository URL</label>
                  <input
                    id="remote-project-url"
                    className="text-input"
                    type="text"
                    placeholder="https://github.com/user/repo.git"
                    value={remoteProjectUrl}
                    autoFocus
                    disabled={Boolean(addingProject)}
                    onChange={(event) => setRemoteProjectUrl(event.target.value)}
                  />
                  <button className="button primary" disabled={Boolean(addingProject) || !remoteProjectUrl.trim()} type="submit">
                    {addingProject === "remote" ? "Cloning..." : "Clone"}
                  </button>
                </div>
                <p className="add-project-note">Clone into a parent folder you choose, then add the cloned project.</p>
              </form>
            </div>}
          </section>
        </div>
      ) : null}
    </div>
  );
}

const TerminalPane = forwardRef<TerminalPaneHandle, {
  appearanceTheme: AppearanceTheme;
  agentClis: AgentCli[];
  bridgeAvailable: boolean;
  candidate: ProjectCandidate | null;
  hookStateBySessionId: Record<string, HookSessionStateEntry>;
  projectAliases: Record<string, string>;
  isVisible: boolean;
  browserLayoutKey: string;
  terminalColorScheme: string | null;
  terminalFontFamily: string | null;
  terminalFontSize: number | null;
  terminalLineHeight: number | null;
  setToast: (toast: Toast) => void;
  onActiveTabKindChange: (kind: ActiveTerminalTabKind) => void;
  onAgentListRefreshRequested: () => void;
  onAgentSessionClear: (agentSessionId: string) => void;
  onRunningServiceProjectIdsChange: (projectIds: Set<string>) => void;
  onProjectActivityChange: (activityByProjectId: Record<string, ProjectActivityState>) => void;
}>(function TerminalPane({ appearanceTheme, agentClis, bridgeAvailable, browserLayoutKey, candidate, hookStateBySessionId, projectAliases, isVisible, terminalColorScheme, terminalFontFamily, terminalFontSize, terminalLineHeight, setToast, onActiveTabKindChange, onAgentListRefreshRequested, onAgentSessionClear, onRunningServiceProjectIdsChange, onProjectActivityChange }, ref) {
  const compact = useCompactWebLayout();
  const [spaces, setSpaces] = useState<Record<string, TerminalSpace>>({});
  const [codexActivityByTerminalId, setCodexActivityByTerminalId] = useState<Record<string, ProjectActivityState>>({});
  const [acknowledgedTerminalTurns, setAcknowledgedTerminalTurns] = useState<Record<string, string>>({});
  const [taskTitlesByProjectPath, setTaskTitlesByProjectPath] = useState<Record<string, Record<string, string>>>({});
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [terminalSpacesRestored, setTerminalSpacesRestored] = useState(false);
  const [, refreshRuntimeControl] = useState(0);
  const spacesRef = useRef<Record<string, TerminalSpace>>({});
  const closingTerminalIds = useRef(new Set<string>());
  const dismissedTerminalIds = useRef(new Set<string>());
  const terminalAppearanceRef = useRef({ appearanceTheme, colorScheme: terminalColorScheme, fontFamily: terminalFontFamily, fontSize: terminalFontSize, lineHeight: terminalLineHeight });
  useEffect(() => {
    terminalAppearanceRef.current = { appearanceTheme, colorScheme: terminalColorScheme, fontFamily: terminalFontFamily, fontSize: terminalFontSize, lineHeight: terminalLineHeight };
  }, [appearanceTheme, terminalColorScheme, terminalFontFamily, terminalFontSize, terminalLineHeight]);
  const taskProjectPathsRef = useRef(new Set<string>());
  const pendingTerminalOutput = useRef(new Map<string, string>());
  const persistTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const restoredSpaces = useRef(false);
  const followBottomUntil = useRef(new Map<string, number>());
  const focusRequestNonce = useRef(0);
  const [tabFocusRequest, setTabFocusRequest] = useState<{ projectId: string; nonce: number } | null>(null);
  const hookPromptFocusNonce = useRef(0);
  const [hookPromptFocus, setHookPromptFocus] = useState(0);
  const [draggingTabId, setDraggingTabId] = useState<string | null>(null);
  const tabDragRef = useRef<{ projectId: string; tabId: string; pointerId: number } | null>(null);
  const agentSessionToTerminalRef = useRef<Record<string, string>>({});
  useEffect(() => {
    const tabs = Object.values(spaces).flatMap((space) => space.tabs)
      .filter((tab): tab is TerminalShellTab => tab.kind === "terminal" && tab.session.agentId === "codex" && tab.session.status === "running");
    const update = () => {
      const activity: Record<string, ProjectActivityState> = {};
      for (const tab of tabs) {
        const state = readCodexScreenActivity(tab.terminal);
        if (state) activity[tab.session.id] = state;
      }
      setCodexActivityByTerminalId((current) => sameActivityMap(current, activity) ? current : activity);
    };
    const subscriptions = tabs.map((tab) => tab.terminal.onWriteParsed(update));
    update();
    return () => { subscriptions.forEach((subscription) => subscription.dispose()); };
  }, [spaces]);
  const cacheTaskTitles = useCallback((repoPath: string, tasks: TaskListItem[]) => {
    setTaskTitlesByProjectPath((current) => ({
      ...current,
      [repoPath]: taskTitlesBySessionId(tasks),
    }));
  }, []);
  const hookSnapshotByTerminalId = useMemo(() => {
    const terminals = Object.values(spaces).flatMap(space => space.tabs.flatMap(tab => tab.kind === "terminal" && tab.session.agentId
      ? [{ terminalId: tab.session.id, projectId: space.projectId, agentId: tab.session.agentId, hookSessionId: tab.hookSessionId }] : []));
    const projection = projectHookSnapshots(hookStateBySessionId, terminals);
    agentSessionToTerminalRef.current = projection.sessionToTerminal;
    return projection.snapshots;
  }, [hookStateBySessionId, spaces]);
  const terminalActivityByTerminalId = useMemo(() => {
    const result: Record<string, ProjectActivityState> = {};
    for (const [terminalId, snapshot] of Object.entries(hookSnapshotByTerminalId)) {
      result[terminalId] = snapshot.state;
    }
    for (const [terminalId, state] of Object.entries(codexActivityByTerminalId)) {
      result[terminalId] = codexActivityWithHook(state, result[terminalId]);
    }
    for (const space of Object.values(spaces)) {
      for (const tab of space.tabs) {
        if (tab.kind !== "terminal" || !tab.reviewRun) continue;
        if (tab.reviewRun.status === "running") result[tab.session.id] = "working";
        else if (tab.reviewRun.status === "completed") result[tab.session.id] = "done";
        else if (tab.reviewRun.status === "cancelled") result[tab.session.id] = "interrupted";
        else if (tab.reviewRun.status === "failed") result[tab.session.id] = "failed";
      }
    }
    return result;
  }, [hookSnapshotByTerminalId, codexActivityByTerminalId, spaces]);
  const terminalActivityByTerminalIdRef = useRef(terminalActivityByTerminalId);
  useEffect(() => { terminalActivityByTerminalIdRef.current = terminalActivityByTerminalId; }, [terminalActivityByTerminalId]);
  const hookStateByTerminalId = terminalActivityByTerminalId;
  const terminalTurnKey = (terminalId: string) => {
    const snapshot = hookSnapshotByTerminalId[terminalId];
    return `${terminalActivityByTerminalId[terminalId]}:${snapshot?.evidence?.turnRevision ?? snapshot?.evidence?.turnStartedAt ?? 0}:${snapshot?.evidence?.stateStartedAt ?? 0}`;
  };
  const hookSnapshotByTerminalIdRef = useRef(hookSnapshotByTerminalId);
  useEffect(() => { hookSnapshotByTerminalIdRef.current = hookSnapshotByTerminalId; }, [hookSnapshotByTerminalId]);
  useEffect(() => {
    if (!bridgeAvailable) return;
    const subscribe = getBridge().protocol?.onTasksChanged;
    if (!subscribe) return;
    return subscribe((event) => {
      if (taskProjectPathsRef.current.has(event.repoPath)) cacheTaskTitles(event.repoPath, event.tasks);
    });
  }, [bridgeAvailable, cacheTaskTitles]);
  useEffect(() => {
    if (!bridgeAvailable) return;
    const getTasks = getBridge().protocol?.getTasks;
    if (!getTasks) return;
    for (const space of Object.values(spaces)) {
      if (!space.tabs.some((tab) => tab.kind === "terminal" && Boolean(tab.session.agentId))) continue;
      const repoPath = localPathFromProjectUri(space.uri);
      if (!repoPath || taskProjectPathsRef.current.has(repoPath)) continue;
      taskProjectPathsRef.current.add(repoPath);
      void getTasks({ repoPath })
        .then((tasks) => cacheTaskTitles(repoPath, tasks))
        .catch(() => { taskProjectPathsRef.current.delete(repoPath); });
    }
  }, [bridgeAvailable, cacheTaskTitles, spaces]);
  // Let the async tab-restore loop read the latest agentClis/candidate without listing them
  // as effect deps; otherwise a benign re-render (e.g. the startup agent-CLI re-scan once the
  // selected project loads) would re-run the restore effect and abort an in-flight restore.
  const agentClisRef = useRef(agentClis);
  useEffect(() => { agentClisRef.current = agentClis; }, [agentClis]);

  const candidateRef = useRef(candidate);
  useEffect(() => { candidateRef.current = candidate; }, [candidate]);
  // True for the component's lifetime; set false only on a real unmount so restore aborts on
  // unmount but survives benign re-renders.
  const restoreMountedRef = useRef(true);
  useEffect(() => { restoreMountedRef.current = true; return () => { restoreMountedRef.current = false; }; }, []);
  const clearAgentSessionsForTerminal = useCallback((terminalId: string) => {
    const sessionIds = new Set<string>();
    for (const [sid, tid] of Object.entries(agentSessionToTerminalRef.current)) {
      if (tid === terminalId) sessionIds.add(sid);
    }
    const selectedSessionId = hookSnapshotByTerminalIdRef.current[terminalId]?.sessionId;
    if (selectedSessionId) sessionIds.add(selectedSessionId);
    for (const sid of sessionIds) {
      delete agentSessionToTerminalRef.current[sid];
      onAgentSessionClear(sid);
    }
  }, [onAgentSessionClear]);
  const flushTerminalSpacesSnapshot = useCallback(() => {
    if (persistTimer.current) {
      clearTimeout(persistTimer.current);
      persistTimer.current = null;
    }
    writePersistedTerminalSpaces(spacesRef.current, hookSnapshotByTerminalIdRef.current);
  }, []);
  const scheduleTerminalSpacesSnapshot = useCallback(() => {
    if (persistTimer.current) clearTimeout(persistTimer.current);
    persistTimer.current = setTimeout(flushTerminalSpacesSnapshot, 500);
  }, [flushTerminalSpacesSnapshot]);

  // Waiting requests focus the terminal; other state changes focus the prompt input bar.
  const prevHookFocusState = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!activeProjectId) return;
    const space = spaces[activeProjectId];
    const activeTabId = space?.activeId;
    if (!activeTabId) return;
    const state = hookStateByTerminalId[activeTabId];
    if (state === prevHookFocusState.current) return;
    prevHookFocusState.current = state;
    if (!state) return;
    if (isAgentAttention(state)) {
      const tab = space.tabs.find((t): t is TerminalShellTab => t.kind === "terminal" && t.session.id === activeTabId);
      if (tab) tab.terminal.focus();
    } else {
      hookPromptFocusNonce.current += 1;
      setHookPromptFocus(hookPromptFocusNonce.current);
    }
  }, [hookStateByTerminalId, activeProjectId, spaces]);

  const clearStoppedTerminalSession = useCallback((terminalId: string): boolean => {
    const state = terminalActivityByTerminalIdRef.current[terminalId];
    if (!state || !isAgentFinished(state)) return false;
    const snapshot = hookSnapshotByTerminalIdRef.current[terminalId];
    const key = `${state}:${snapshot?.evidence?.turnRevision ?? snapshot?.evidence?.turnStartedAt ?? 0}:${snapshot?.evidence?.stateStartedAt ?? 0}`;
    setAcknowledgedTerminalTurns((current) => current[terminalId] === key ? current : { ...current, [terminalId]: key });
    return true;
  }, []);
  const clearStoppedTerminalSessionRef = useRef(clearStoppedTerminalSession);
  useEffect(() => { clearStoppedTerminalSessionRef.current = clearStoppedTerminalSession; }, [clearStoppedTerminalSession]);
  const focusedTabId = isVisible && activeProjectId ? spaces[activeProjectId]?.activeId : null;
  useEffect(() => {
    const acknowledge = () => { if (focusedTabId && document.hasFocus()) clearStoppedTerminalSessionRef.current(focusedTabId); };
    acknowledge();
    window.addEventListener("focus", acknowledge);
    return () => window.removeEventListener("focus", acknowledge);
  }, [focusedTabId]);
  // Viewing a request acknowledges its notification, never answers or dismisses it.
  const clearAttentionTerminalSession = clearStoppedTerminalSession;
  const immediatelyClearActiveTab = useCallback(() => {
    if (focusedTabId) clearStoppedTerminalSession(focusedTabId);
  }, [focusedTabId, clearStoppedTerminalSession]);
  const acknowledgeActiveStoppedSession = immediatelyClearActiveTab;

  // Project pill = highest-priority light state across the project's own SharkBay
  // agent tabs using the shared attention rank. Tab lights are the single
  // source of truth; sessions not running inside a SharkBay tab never count.
  useEffect(() => {
    const compute = () => {
      const byProject: Record<string, ProjectActivityState> = {};
      for (const space of Object.values(spaces)) {
        for (const tab of space.tabs) {
          const isActiveTab = tabIdForTab(tab) === space.activeId;
          const state = agentTabLightState(tab, isActiveTab, hookStateByTerminalId);
          if (!state) continue;
          const current = byProject[space.projectId];
          if (!current || priorityOf(state) > priorityOf(current)) {
            byProject[space.projectId] = state;
          }
        }
      }
      onProjectActivityChange(byProject);
    };
    compute();
    window.addEventListener("focus", compute);
    window.addEventListener("blur", compute);
    return () => { window.removeEventListener("focus", compute); window.removeEventListener("blur", compute); };
  }, [spaces, hookStateByTerminalId, onProjectActivityChange]);

  const selectedSpace = candidate?.id ? spaces[candidate.id] ?? null : null;
  const canCreate = bridgeAvailable && Boolean(candidate?.uri) && (candidate?.providerKind === "local") && (!getBridge().runtime || getBridge().runtime!.connection() === "connected");
  const services = candidate?.services ?? [];

  useEffect(() => {
    spacesRef.current = spaces;
    if (restoredSpaces.current) scheduleTerminalSpacesSnapshot();
  }, [scheduleTerminalSpacesSnapshot, spaces]);
  useEffect(() => {
    if (restoredSpaces.current) scheduleTerminalSpacesSnapshot();
  }, [hookSnapshotByTerminalId, scheduleTerminalSpacesSnapshot]);
  useEffect(() => {
    const flush = () => { if (restoredSpaces.current) writePersistedTerminalSpaces(spacesRef.current, hookSnapshotByTerminalIdRef.current); };
    window.addEventListener("beforeunload", flush);
    return () => {
      window.removeEventListener("beforeunload", flush);
      if (persistTimer.current) {
        clearTimeout(persistTimer.current);
        persistTimer.current = null;
      }
      flush();
    };
  }, []);
  // An artifact session's agent ran open-artifact.sh — open the generated HTML in
  // the built-in browser, in the tab space of the project it belongs to.
  useEffect(() => {
    const subscribe = getBridge().terminal?.onArtifactReady;
    if (!subscribe) return;
    return subscribe((event: ArtifactReadyEvent) => {
      const target = Object.values(spacesRef.current).find(
        (space) => space.uri.startsWith("local:") && decodeURI(space.uri.slice("local:".length)) === event.repo,
      );
      if (!target) return;
      void openBrowserTab(target.projectId, target.uri, target.projectName, target.displayPath, `file://${event.path}`);
    });
  }, []);
  const selectedSpaceRef = useRef(selectedSpace);
  useEffect(() => { selectedSpaceRef.current = selectedSpace; }, [selectedSpace]);
  // "Open" in the share popover opens the shareable URL in the built-in browser.
  useEffect(() => {
    const subscribe = getBridge().share?.onOpenUrl;
    if (!subscribe) return;
    return subscribe((url: string) => {
      const target = selectedSpaceRef.current ?? Object.values(spacesRef.current)[0];
      if (!target) return;
      void openBrowserTab(target.projectId, target.uri, target.projectName, target.displayPath, url);
    });
  }, []);
  const runtime = getBridge().runtime;
  const terminalConnected = !runtime || runtime.connection() === "connected";
  useEffect(() => {
    const tabs: Array<{ sessionId: string; title: string; projectName: string; agentId?: string; state: ProjectActivityState; unread: boolean; lastPrompt?: string; hookSessionId?: string }> = [];
    for (const space of Object.values(spaces)) {
      for (const tab of space.tabs) {
        if (tab.kind === "terminal" && tab.session.agentId) {
          const hookState = hookStateByTerminalId[tab.session.id];
          const lastPrompt = hookSnapshotByTerminalId[tab.session.id]?.lastPrompt;
          const hookSessionId = tab.hookSessionId ?? hookSnapshotByTerminalId[tab.session.id]?.sessionId;
          tabs.push({ sessionId: tab.session.id, title: tab.session.title, projectName: space.projectName ?? space.projectId, agentId: tab.session.agentId, state: hookState || "unknown", unread: !!hookState && (isAgentAttention(hookState) || isAgentFinished(hookState) && acknowledgedTerminalTurns[tab.session.id] !== terminalTurnKey(tab.session.id)), lastPrompt, hookSessionId });
        }
      }
    }
    if (runtime?.host === "web") {
      const title = webUiTitle(terminalConnected ? tabs.map(tab => tab.state) : []);
      if (document.title !== title) document.title = title;
    }
    getBridge().dock?.syncIslandTabs?.(tabs);
  }, [spaces, hookStateByTerminalId, hookSnapshotByTerminalId, acknowledgedTerminalTurns, runtime, terminalConnected]);
  // Forward main-window keyboard activity so the island can auto-collapse an
  // auto-expanded panel while the user is typing (throttled to ~2/sec).
  useEffect(() => {
    let lastSent = 0;
    const onKeyDown = () => {
      const now = Date.now();
      if (now - lastSent < 500) return;
      lastSent = now;
      getBridge().dock?.notifyIslandKeyboardActivity?.();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, []);
  useEffect(() => {
    const pending = pendingTerminalOutput.current;
    for (const [sessionId, data] of [...pending]) {
      const tab = findTerminalTab(spaces, sessionId);
      if (!tab) continue;
      pending.delete(sessionId);
      writeTerminalOutputToTab(sessionId, tab, data);
    }
  }, [spaces]);
  useEffect(() => () => { pendingTerminalOutput.current.clear(); }, []);

  useEffect(() => {
    const hasDirtyEditor = Object.values(spaces).some((space) =>
      space.tabs.some((tab) => tab.kind === "editor" && tab.content !== tab.savedContent),
    );
    if (!hasDirtyEditor) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [spaces]);

  useEffect(() => {
    const runningProjectIds = new Set(
      Object.values(spaces).filter((space) => space.tabs.some((tab) => isRunningServiceTab(tab))).map((space) => space.projectId),
    );
    onRunningServiceProjectIdsChange(runningProjectIds);
  }, [onRunningServiceProjectIdsChange, spaces]);

  useEffect(() => { onActiveTabKindChange(activeTabKindForProject(spaces, activeProjectId)); }, [activeProjectId, onActiveTabKindChange, spaces]);

  useEffect(() => {
    const resolved = terminalColorScheme ? getColorScheme(terminalColorScheme)?.theme : undefined;
    const theme = resolved ?? terminalThemes[appearanceTheme];
    for (const space of Object.values(spacesRef.current)) {
      for (const tab of space.tabs) {
        if (tab.kind === "terminal") tab.terminal.options.theme = theme;
      }
    }
  }, [appearanceTheme, terminalColorScheme]);

  useEffect(() => {
    for (const space of Object.values(spacesRef.current)) {
      for (const tab of space.tabs) {
        if (tab.kind === "terminal") {
          if (terminalFontFamily) tab.terminal.options.fontFamily = terminalFontFamily;
          if (terminalFontSize) tab.terminal.options.fontSize = terminalFontSize;
          if (terminalLineHeight) tab.terminal.options.lineHeight = terminalLineHeight;
        }
      }
    }
  }, [terminalFontFamily, terminalFontSize, terminalLineHeight]);

  useEffect(() => {
    if (!bridgeAvailable) return;
    const terminal = getBridge().terminal;
    if (!terminal?.onData || !terminal.onExit) return;
    const offData = terminal.onData((event) => appendTerminalOutput(event));
    const offExit = terminal.onExit((event) => markTerminalExit(event));
    const offUpdate = terminal.onUpdate ? terminal.onUpdate((event) => updateTerminalSession(event)) : () => undefined;
    const offArtifactStarted = terminal.onArtifactStarted?.((event) => attachAutomatedArtifactRun(event)) ?? (() => undefined);
    const offReviewStarted = getBridge().reviews?.onStarted?.((event) => attachAutomatedReviewRun(event)) ?? (() => undefined);
    const offReviewUpdated = getBridge().reviews?.onUpdated?.((event) => updateReviewRun(event)) ?? (() => undefined);
    return () => { offData(); offExit(); offUpdate(); offArtifactStarted(); offReviewStarted(); offReviewUpdated(); };
  }, [bridgeAvailable]);

  useEffect(() => {
    if (!bridgeAvailable) return;
    const unsubscribe = getBridge().browser?.onUpdate?.((event: BrowserUpdateEvent) => handleBrowserUpdate(event));
    return () => unsubscribe?.();
  }, [bridgeAvailable]);

  useEffect(() => {
    const runtime = getBridge().runtime;
    if (!bridgeAvailable || !runtime) return;
    let active = true;
    const sync = (terminals: import("../shared/application-api").RuntimeTerminal[]) => {
      if (!active) return;
      const ids = new Set(terminals.map((entry) => entry.session.id));
      for (const space of Object.values(spacesRef.current)) for (const tab of space.tabs) {
        if (tab.kind === "terminal" && !ids.has(tab.session.id) && !dismissedTerminalIds.current.has(tab.session.id)) {
          removeTab(tab.session.id, findTabWithSpace(spacesRef.current, tab.session.id));
        }
      }
      for (const entry of terminals) {
        if (dismissedTerminalIds.current.has(entry.session.id) || closingTerminalIds.current.has(entry.session.id)) continue;
        const exists = findTerminalTab(spacesRef.current, entry.session.id);
        if (!exists) attachTerminalSession(entry.projectUri, entry.projectUri, entry.projectName, entry.displayPath, entry.session, { activate: false });
        if (!exists) runtime.attachTerminal(entry.session.id);
      }
      restoredSpaces.current = true; setTerminalSpacesRestored(true);
    };
    const offTerminals = runtime.onTerminalsChanged(sync);
    const offControl = runtime.onControl(() => refreshRuntimeControl((value) => value + 1));
    const offConnection = runtime.onConnection((state) => {
      refreshRuntimeControl((value) => value + 1);
      if (state !== "connected") return;
      void runtime.listTerminals().then((terminals) => {
        if (!active) return;
        sync(terminals);
        for (const entry of terminals) {
          if (!dismissedTerminalIds.current.has(entry.session.id)) runtime.attachTerminal(entry.session.id);
        }
      }).catch(() => {});
    });
    const offNotice = runtime.onNotice((message) => setToast({ tone: "error", message }));
    void runtime.listTerminals().then(sync).catch((error) => setToast({ tone: "error", message: asMessage(error) }));
    return () => { active = false; offTerminals(); offControl(); offConnection(); offNotice(); };
  }, [bridgeAvailable]);

  useEffect(() => {
    if (!bridgeAvailable || restoredSpaces.current) return;
    const persisted = readPersistedTerminalSpaces();
    restoredSpaces.current = true;
    void (async () => {
      for (const space of persisted?.spaces ?? []) for (const tab of space.tabs) {
        if (!restoreMountedRef.current) return;
        if (tab.kind === "editor") await openEditorTab(space.uri, space.projectName, space.displayPath, tab.relativePath, false);
        if (tab.kind === "browser" && getBridge().browser) await openBrowserTab(space.projectId, space.uri, space.projectName, space.displayPath, tab.url, false);
      }
    })();
  }, [bridgeAvailable]);

  useEffect(() => {
    if (!candidate?.uri || !bridgeAvailable) { if (!candidate) setActiveProjectId(null); return; }
    setActiveProjectId(candidate.id);
    setSpaces((current) => {
      if (current[candidate.id]) return current;
      return { ...current, [candidate.id]: { projectId: candidate.id, projectName: displayProjectName ?? candidate.name, uri: candidate.uri, displayPath: candidate.displayPath, tabs: [], activeId: null, serviceUrl: null } };
    });
    if (isVisible) requestProjectTabFocus(candidate.id);
  }, [bridgeAvailable, candidate?.id, candidate?.uri, isVisible, terminalSpacesRestored]);

  async function openCurrentProjectTab() {
    if (!candidate?.uri) return;
    await openProjectTab(candidate.id, candidate.uri, displayProjectName ?? candidate.name, candidate.displayPath);
  }

  useEffect(() => {
    const unsubscribe = getBridge().app?.onNewTerminalTab?.(() => {
      if (!isVisible || !canCreate) return;
      void openCurrentProjectTab();
    });
    return () => unsubscribe?.();
  }, [canCreate, candidate?.displayPath, candidate?.id, candidate?.name, candidate?.uri, isVisible, projectAliases]);

  const [searchOpen, setSearchOpen] = useState(false);
  useEffect(() => {
    const unsubscribe = getBridge().app?.onOpenFind?.(() => setSearchOpen((open) => !open));
    return () => unsubscribe?.();
  }, []);

  useEffect(() => {
    const unsubscribe = getBridge().app?.onFindClosed?.(() => setSearchOpen(false));
    return () => unsubscribe?.();
  }, []);

  // Find belongs to the tab that opened it: close it when the active tab (or
  // project) changes so it doesn't follow the user to another tab.
  useEffect(() => {
    setSearchOpen(false);
  }, [selectedSpace?.activeId, activeProjectId]);

  const activeBrowserFindId = useMemo(() => {
    const space = selectedSpace;
    if (!space || !isVisible || space.projectId !== activeProjectId) return null;
    const activeTab = space.tabs.find((tab) => tabIdForTab(tab) === space.activeId);
    return activeTab && activeTab.kind === "browser" ? activeTab.browser.id : null;
  }, [selectedSpace, isVisible, activeProjectId]);

  useEffect(() => {
    if (searchOpen && activeBrowserFindId) {
      const host = document.querySelector<HTMLElement>(".terminal-space.is-active .browser-view-host");
      const rect = host?.getBoundingClientRect();
      const anchor = rect
        ? { x: Math.round(window.screenX + rect.left), y: Math.round(window.screenY + rect.top), width: Math.round(rect.width), height: Math.round(rect.height) }
        : { x: window.screenX, y: window.screenY, width: 360, height: 0 };
      void getBridge().browser?.openFindPopover?.({ browserId: activeBrowserFindId, anchor, theme: appearanceTheme });
    } else {
      void getBridge().browser?.closeFindPopover?.();
    }
  }, [searchOpen, activeBrowserFindId, appearanceTheme]);

  useEffect(() => () => { void getBridge().browser?.closeFindPopover?.(); }, []);

  async function openAgentProjectTab(agent: AgentCli) {
    if (!candidate?.uri) return;
    const launchCommand = buildAgentLaunchCommand(agent);
    await openProjectTab(candidate.id, candidate.uri, displayProjectName ?? candidate.name, candidate.displayPath, false, { agentId: agent.id, initialCommand: launchCommand, initialCommandTitle: agent.label });
  }

  async function openBrowserProjectTab() {
    if (!candidate?.uri) return;
    const initialUrl = selectedSpace?.tabs.some((tab) => isRunningServiceTab(tab)) ? selectedSpace.serviceUrl ?? "about:blank" : "about:blank";
    await openBrowserTab(candidate.id, candidate.uri, displayProjectName ?? candidate.name, candidate.displayPath, initialUrl);
  }

  useImperativeHandle(ref, () => ({
    hasUnsavedEditors: (worktreePath) => Object.values(spaces).some((space) => space.displayPath === worktreePath
      && space.tabs.some((tab) => tab.kind === "editor" && tab.content !== tab.savedContent)),
    openFileInEditor: async (projectUri, projectName, relativePath) => {
      await openEditorTab(projectUri, projectName, selectedSpace?.displayPath ?? projectUri, relativePath);
    },
    openGitDiff: async (projectUri, projectName, relativePath, commits) => {
      await openProjectTab(projectUri, projectUri, projectName, selectedSpace?.displayPath ?? projectUri, false, { initialCommand: gitDiffCommandFor(relativePath, commits) });
    },
    openBrowserTab: async (projectUri, projectName, initialUrl) => {
      await openBrowserTab(projectUri, projectUri, projectName, selectedSpace?.displayPath ?? projectUri, initialUrl);
    },
    openAgentSession: async (projectUri, projectName, command, title, agentId, hookSessionId) => {
      await openProjectTab(projectUri, projectUri, projectName, selectedSpace?.displayPath ?? projectUri, false, { agentId, initialCommand: command, initialCommandTitle: title, hookSessionId });
    },
    openReviewSession: async (projectUri, projectName, agent, review) => {
      const launchCommand = buildAgentLaunchCommand(agent);
      const start = getBridge().reviews?.start;
      if (!start) throw new Error("Review orchestration is not exposed by the preload API.");
      const event = await start({
        repoPath: projectUri,
        taskId: review.taskId,
        agentId: agent.id,
        origin: "ui",
        initialCommand: launchCommand,
        initialCommandTitle: `Review ${review.taskId}`,
      });
      attachTerminalSession(projectUri, projectUri, projectName, selectedSpace?.displayPath ?? projectUri, event.session, {
        activate: true,
        reviewRun: event.run,
      });
    },
    openArtifactSession: async (projectUri, projectName, agent, artifact) => {
      const launchCommand = buildAgentLaunchCommand(agent);
      await openProjectTab(projectUri, projectUri, projectName, selectedSpace?.displayPath ?? projectUri, false, {
        agentId: agent.id,
        initialCommand: launchCommand,
        initialCommandTitle: `Artifact ${artifact.taskId}`,
        artifact,
      });
    },
    focusTerminalSession: (terminalSessionId) => {
      const match = findTerminalTabWithSpace(spacesRef.current, terminalSessionId);
      if (match) {
        setActiveTab(match.space.projectId, match.tab.session.id);
        clearAttentionTerminalSession(match.tab.session.id);
        return match.space.projectId;
      }
      return null;
    },
  }));

  async function openEditorTab(projectUri: string, projectName: string, displayPath: string, relativePath: string, activate = true) {
    const editorTabId = `editor:${projectUri}:${relativePath}`;
    const existingSpace = spacesRef.current[projectUri];
    const existingTab = existingSpace?.tabs.find((tab): tab is EditorTab => tab.kind === "editor" && tab.id === editorTabId);
    if (existingTab) {
      if (activate) {
        setActiveTab(projectUri, editorTabId);
        setActiveProjectId(projectUri);
        onActiveTabKindChange("editor");
      }
      return;
    }
    const baseName = relativePath.split("/").pop() ?? relativePath;
    const tab: EditorTab = {
      kind: "editor",
      id: editorTabId,
      projectUri,
      relativePath,
      name: baseName,
      content: "",
      savedContent: "",
      loading: true,
      saving: false,
      error: null,
      readOnly: false,
    };
    if (activate) onActiveTabKindChange("editor");
    setSpaces((current) => {
      const existing = current[projectUri] ?? { projectId: projectUri, projectName, uri: projectUri, displayPath, tabs: [], activeId: null, serviceUrl: null };
      return { ...current, [projectUri]: { ...existing, projectName, uri: projectUri, displayPath, tabs: [...existing.tabs, tab], activeId: activate ? editorTabId : existing.activeId } };
    });
    if (activate) setActiveProjectId(projectUri);

    const reader = getBridge().projects?.readFile;
    if (!reader) {
      updateEditorTab(projectUri, editorTabId, { loading: false, error: "File reading is not available", readOnly: true });
      return;
    }
    try {
      const result = await reader({ projectUri, relativePath });
      if (result.ok) {
        updateEditorTab(projectUri, editorTabId, { loading: false, content: result.content, savedContent: result.content, error: null });
      } else {
        const readOnly = result.reason === "binary" || result.reason === "too-large";
        updateEditorTab(projectUri, editorTabId, { loading: false, error: result.message, readOnly });
      }
    } catch (error) {
      updateEditorTab(projectUri, editorTabId, { loading: false, error: asMessage(error), readOnly: true });
    }
  }

  function updateEditorTab(projectUri: string, tabId: string, patch: Partial<EditorTab>) {
    setSpaces((current) => {
      const space = current[projectUri];
      if (!space) return current;
      const nextTabs = space.tabs.map((tab) => (tab.kind === "editor" && tab.id === tabId ? { ...tab, ...patch } : tab));
      return { ...current, [projectUri]: { ...space, tabs: nextTabs } };
    });
  }

  function updateEditorContent(projectUri: string, tabId: string, content: string) {
    updateEditorTab(projectUri, tabId, { content });
  }

  async function saveEditorTab(projectUri: string, tabId: string) {
    const space = spacesRef.current[projectUri];
    const tab = space?.tabs.find((item): item is EditorTab => item.kind === "editor" && item.id === tabId);
    if (!tab || tab.saving || tab.readOnly) return;
    const writer = getBridge().projects?.writeFile;
    if (!writer) {
      setToast({ tone: "error", message: "File writing is not available" });
      return;
    }
    updateEditorTab(projectUri, tabId, { saving: true });
    try {
      const result = await writer({ projectUri, relativePath: tab.relativePath, content: tab.content });
      if (result.ok) {
        updateEditorTab(projectUri, tabId, { saving: false, savedContent: tab.content, error: null });
        setToast({ tone: "success", message: `Saved ${tab.relativePath}` });
      } else {
        updateEditorTab(projectUri, tabId, { saving: false, error: result.message });
        setToast({ tone: "error", message: result.message });
      }
    } catch (error) {
      updateEditorTab(projectUri, tabId, { saving: false, error: asMessage(error) });
      setToast({ tone: "error", message: asMessage(error) });
    }
  }

  async function openProjectTab(projectId: string, cwdUri: string, projectName: string, displayPath: string, quiet = false, options: Pick<TerminalCreateInput, "agentId" | "initialCommand" | "initialCommandTitle" | "service" | "review" | "artifact"> & { hookSessionId?: string; activate?: boolean } = {}): Promise<string | null> {
    try {
      const { hookSessionId, activate = true, ...createOptions } = options;
      const session = await createTerminal(cwdUri, projectName, createOptions);
      if (session.launchWarning) setToast({ tone: "info", message: session.launchWarning });
      return attachTerminalSession(projectId, cwdUri, projectName, displayPath, session, { activate, hookSessionId });
    } catch (error) {
      if (!quiet) setToast({ tone: "error", message: asMessage(error) });
      return null;
    }
  }

  function attachTerminalSession(
    projectId: string,
    cwdUri: string,
    projectName: string,
    displayPath: string,
    session: TerminalSession,
    options: { activate: boolean; hookSessionId?: string; reviewRun?: ReviewRun },
  ): string {
    if (dismissedTerminalIds.current.has(session.id)) return session.id;
    if (findTerminalTab(spacesRef.current, session.id)) return session.id;
    // Runtime subscriptions keep their original callback, so read the latest appearance here.
    const appearance = terminalAppearanceRef.current;
    const terminal = createXTerm(session.id, appearance.appearanceTheme, setToast, (url) => void openBrowserTab(projectId, cwdUri, projectName, displayPath, url), () => clearStoppedTerminalSession(session.id), appearance);
    const tab: TerminalTab = {
      kind: "terminal",
      session,
      hookSessionId: options.hookSessionId,
      terminal: terminal.instance,
      fitAddon: terminal.fitAddon,
      searchAddon: terminal.searchAddon,
      hoveredLink: terminal.hoveredLink,
      disposables: terminal.disposables,
      reviewRun: options.reviewRun,
    };
    if (options.activate) onActiveTabKindChange("terminal");
    setSpaces((current) => {
      const existing = current[projectId] ?? { projectId, projectName, uri: cwdUri, displayPath, tabs: [], activeId: null, serviceUrl: null };
      if (existing.tabs.some((item) => item.kind === "terminal" && item.session.id === session.id)) return current;
      return { ...current, [projectId]: { ...existing, projectName, uri: cwdUri, displayPath, tabs: [...existing.tabs, tab], activeId: options.activate ? session.id : existing.activeId ?? session.id } };
    });
    if (options.activate) setActiveProjectId(projectId);
    if (getBridge().runtime) setTimeout(() => getBridge().runtime?.attachTerminal(session.id), 0);
    return session.id;
  }

  function attachAutomatedReviewRun(event: ReviewRunStartedEvent): void {
    const parentId = event.run.parentTerminalSessionId;
    const parent = parentId ? findTerminalTabWithSpace(spacesRef.current, parentId) : null;
    const projectSpace = Object.values(spacesRef.current).find((space) => space.uri === event.session.cwdUri);
    const targetSpace = parent?.space ?? projectSpace;
    if (!targetSpace) return;
    attachTerminalSession(targetSpace.projectId, targetSpace.uri, targetSpace.projectName, targetSpace.displayPath, event.session, {
      activate: false,
      reviewRun: event.run,
    });
  }

  function attachAutomatedArtifactRun(event: ArtifactRunStartedEvent): void {
    const parent = findTerminalTabWithSpace(spacesRef.current, event.run.parentTerminalSessionId);
    const projectSpace = Object.values(spacesRef.current).find((space) => space.uri === event.session.cwdUri);
    const targetSpace = parent?.space ?? projectSpace;
    if (!targetSpace) return;
    attachTerminalSession(targetSpace.projectId, targetSpace.uri, targetSpace.projectName, targetSpace.displayPath, event.session, {
      activate: false,
    });
  }

  function updateReviewRun(event: ReviewRunUpdatedEvent): void {
    setSpaces((current) => mapTerminalTab(current, event.run.reviewerTerminalSessionId, (tab) => ({ ...tab, reviewRun: event.run })));
  }

  async function openBrowserTab(projectId: string, uri: string, projectName: string, displayPath: string, initialUrl: string, activate = true): Promise<string | null> {
    if (!getBridge().browser) {
      if (initialUrl && initialUrl !== "about:blank") {
        const url = initialUrl.startsWith("file:") ? getBridge().runtime?.previewUrl(initialUrl) ?? initialUrl : initialUrl;
        window.open(url, "_blank", "noopener,noreferrer");
      }
      return null;
    }
    try {
      const browser = await createBrowser(initialUrl);
      const tab: TerminalTab = { kind: "browser", browser, addressValue: browser.url === "about:blank" ? "" : browser.url };
      if (activate) onActiveTabKindChange("browser");
      setSpaces((current) => {
        const existing = current[projectId] ?? { projectId, projectName, uri, displayPath, tabs: [], activeId: null, serviceUrl: null };
        return { ...current, [projectId]: { ...existing, projectName, uri, displayPath, tabs: [...existing.tabs, tab], activeId: activate ? browser.id : existing.activeId } };
      });
      if (activate) setActiveProjectId(projectId);
      return browser.id;
    } catch (error) {
      setToast({ tone: "error", message: asMessage(error) });
      return null;
    }
  }

  async function toggleService(service: NonNullable<ProjectCandidate["services"]>[number]) {
    if (!candidate?.uri) return;
    const existing = selectedSpace?.tabs.find((tab): tab is TerminalShellTab => tab.kind === "terminal" && tab.session.service?.id === service.id && tab.session.status === "running");
    if (existing) { await closeTab(existing.session.id); return; }
    await openProjectTab(candidate.id, service.cwdUri, displayProjectName ?? candidate.name, candidate.displayPath, false, { initialCommand: service.command, service: { id: service.id, label: service.label, command: service.command } });
  }

  function appendTerminalOutput(event: TerminalDataEvent) {
    if (dismissedTerminalIds.current.has(event.sessionId)) return;
    const tab = findTerminalTab(spacesRef.current, event.sessionId);
    if (!tab) {
      bufferPendingTerminalOutput(event);
      return;
    }
    if (event.reset) {
      if (event.cols && event.rows) tab.terminal.resize(event.cols, event.rows);
    }
    writeTerminalOutputToTab(event.sessionId, tab, event.data);
  }

  function writeTerminalOutputToTab(sessionId: string, tab: TerminalShellTab, data: string) {
    const until = followBottomUntil.current.get(sessionId);
    if (until !== undefined && Date.now() <= until) {
      tab.terminal.write(data, () => tab.terminal.scrollToBottom());
    } else {
      if (until !== undefined) followBottomUntil.current.delete(sessionId);
      tab.terminal.write(data);
    }
    if (isRunningServiceTab(tab)) recordServiceUrl(sessionId, data);
  }

  function pinTerminalToBottom(sessionId: string) {
    followBottomUntil.current.set(sessionId, Date.now() + 1000);
    findTerminalTab(spacesRef.current, sessionId)?.terminal.scrollToBottom();
  }

  function bufferPendingTerminalOutput(event: TerminalDataEvent) {
    const existing = pendingTerminalOutput.current.get(event.sessionId) ?? "";
    const combined = `${existing}${event.data}`;
    pendingTerminalOutput.current.set(
      event.sessionId,
      combined.length > maxPendingTerminalOutputChars ? combined.slice(-maxPendingTerminalOutputChars) : combined,
    );
  }

  function markTerminalExit(event: TerminalExitEvent) {
    const message = `\r\n[process exited${event.exitCode === null ? "" : ` with code ${event.exitCode}`}${event.signal ? `, signal ${event.signal}` : ""}]\r\n`;
    const match = findTerminalTabWithSpace(spacesRef.current, event.sessionId);
    const pending = pendingTerminalOutput.current.get(event.sessionId);
    if (pending && match?.tab) {
      pendingTerminalOutput.current.delete(event.sessionId);
      match.tab.terminal.write(pending);
    } else if (!match?.tab) {
      pendingTerminalOutput.current.delete(event.sessionId);
    }
    match?.tab.terminal.write(message);
    if (match?.tab) {
      const hint = explainEarlyTerminalExit(match.tab, event);
      if (hint) setToast({ tone: "error", message: hint });
    }
    setSpaces((current) => mapTerminalTab(current, event.sessionId, (currentTab) => ({ ...currentTab, session: { ...currentTab.session, status: "exited" } })));
  }

  function updateTerminalSession(event: TerminalUpdateEvent) {
    if (event.reason === "closed") {
      dismissTerminalTab(event.session.id);
      return;
    }
    setSpaces((current) => mapTerminalTab(current, event.session.id, (currentTab) => ({ ...currentTab, session: event.session })));
  }

  function updateBrowserSession(browser: BrowserSession) {
    setSpaces((current) => mapBrowserTab(current, browser.id, (currentTab) => ({
      ...currentTab,
      browser,
      addressValue: browser.url === "about:blank" ? "" : browser.url,
    })));
  }

  function handleBrowserUpdate(event: BrowserUpdateEvent) {
    if (event.reason !== "created") {
      updateBrowserSession(event.browser);
      return;
    }
    const target = selectedSpaceRef.current ?? Object.values(spacesRef.current)[0];
    if (!target) return;
    onActiveTabKindChange("browser");
    setActiveProjectId(target.projectId);
    setSpaces((current) => {
      if (findTabWithSpace(current, event.browser.id)) return mapBrowserTab(current, event.browser.id, (currentTab) => ({
        ...currentTab,
        browser: event.browser,
        addressValue: event.browser.url === "about:blank" ? "" : event.browser.url,
      }));
      const space = current[target.projectId];
      if (!space) return current;
      const tab: BrowserTab = { kind: "browser", browser: event.browser, addressValue: event.browser.url === "about:blank" ? "" : event.browser.url };
      return { ...current, [space.projectId]: { ...space, tabs: [...space.tabs, tab], activeId: event.browser.id } };
    });
  }

  function updateBrowserAddress(browserId: string, value: string) {
    setSpaces((current) => mapBrowserTab(current, browserId, (currentTab) => ({ ...currentTab, addressValue: value })));
  }

  function recordServiceUrl(sessionId: string, data: string) {
    const url = firstHttpUrl(data);
    if (!url) return;
    const match = findTerminalTabWithSpace(spacesRef.current, sessionId);
    if (!match?.tab.session.service) return;
    setSpaces((current) => {
      const space = current[match.space.projectId];
      if (!space || space.serviceUrl === url || shouldKeepCurrentServiceUrl(space.serviceUrl, url)) return current;
      return { ...current, [space.projectId]: { ...space, serviceUrl: url } };
    });
  }

  async function resizeTerminal(sessionId: string, cols: number, rows: number): Promise<void> {
    const isClosed = () => closingTerminalIds.current.has(sessionId) || dismissedTerminalIds.current.has(sessionId) || !findTerminalTab(spacesRef.current, sessionId);
    if (isClosed()) return;
    if (getBridge().runtime && !getBridge().runtime!.canControl(sessionId)) return;
    if (!validTerminalResizeDimensions(cols, rows)) return;
    const handler = getBridge().terminal?.resize;
    if (!handler) throw new Error("Terminal resize is not exposed by the preload API.");
    try {
      await handler({ sessionId, cols: Math.floor(cols), rows: Math.floor(rows) });
    } catch (error) {
      // A resize already in flight can lose its owner when the terminal closes.
      if (!isClosed()) throw error;
    }
  }

  async function closeTab(tabId: string) {
    const match = findTabWithSpace(spacesRef.current, tabId);
    const cancelReview = getBridge().reviews?.cancel;
    if (match?.tab.kind === "editor") {
      const tab = match.tab;
      if (tab.content !== tab.savedContent) {
        const confirmed = window.confirm(`${tab.name} has unsaved changes. Close without saving?`);
        if (!confirmed) return;
      }
      removeTab(tabId, match);
      return;
    }
    if (match?.tab.kind === "terminal") {
      if (closingTerminalIds.current.has(tabId) || dismissedTerminalIds.current.has(tabId)) return;
      const runtime = getBridge().runtime;
      if (runtime && runtime.connection() !== "connected") return;
      if (runtime && !runtime.canControl(tabId)) {
        dismissTerminalTab(tabId, true);
        return;
      }
      closingTerminalIds.current.add(tabId);
    }
    try {
      if (match?.tab.kind === "browser") {
        await closeBrowser(tabId);
        removeTab(tabId, match);
      } else if (match?.tab.kind === "terminal" && match.tab.reviewRun?.status === "running" && cancelReview) {
        await cancelReview({ runId: match.tab.reviewRun.id });
      } else {
        await closeTerminal(tabId);
        dismissTerminalTab(tabId);
      }
    } catch (error) {
      setToast({ tone: "error", message: asMessage(error) });
      if (match?.tab.kind === "browser") removeTab(tabId, match);
    } finally {
      closingTerminalIds.current.delete(tabId);
    }
  }

  function dismissTerminalTab(sessionId: string, localOnly = false) {
    // Terminal ids are unique. A stale list or a live remote PTY must not reopen a dismissed tab.
    if (dismissedTerminalIds.current.has(sessionId)) return;
    dismissedTerminalIds.current.add(sessionId);
    pendingTerminalOutput.current.delete(sessionId);
    getBridge().runtime?.detachTerminal?.(sessionId);
    removeTab(sessionId, findTabWithSpace(spacesRef.current, sessionId), localOnly);
  }

  function removeTab(tabId: string, match: ReturnType<typeof findTabWithSpace>, localOnly = false) {
    if (match?.tab.kind === "terminal") {
      const termTab = match.tab as TerminalShellTab;
      termTab.disposables.forEach((d) => d.dispose());
      termTab.terminal.dispose();
      if (termTab.session.agentId && !localOnly) {
        clearAgentSessionsForTerminal(termTab.session.id);
      }
    }
    setSpaces((current) => {
      if (!match) return current;
      const space = current[match.space.projectId];
      if (!space) return current;
      const nextTabs = space.tabs.filter((tab) => tabIdForTab(tab) !== tabId);
      const closingActive = space.activeId === tabId;
      const fallback = nextTabs[match.index] ?? nextTabs[match.index - 1] ?? null;
      return { ...current, [space.projectId]: { ...space, tabs: nextTabs, activeId: closingActive ? fallback ? tabIdForTab(fallback) : null : space.activeId } };
    });
  }

  function setActiveTab(projectId: string, tabId: string) {
    const nextKind = tabKindForId(spacesRef.current[projectId], tabId);
    onActiveTabKindChange(nextKind);
    requestProjectTabFocus(projectId);
    if (isVisible && document.hasFocus()) clearStoppedTerminalSession(tabId);
    setSpaces((current) => {
      const space = current[projectId];
      if (!space) return current;
      return { ...current, [projectId]: { ...space, activeId: tabId } };
    });
  }

  function reorderTab(projectId: string, tabId: string, targetIndex: number) {
    setSpaces((current) => {
      const space = current[projectId];
      if (!space) return current;
      const fromIndex = space.tabs.findIndex((tab) => tabIdForTab(tab) === tabId);
      if (fromIndex < 0 || fromIndex === targetIndex) return current;
      const nextTabs = [...space.tabs];
      const [tab] = nextTabs.splice(fromIndex, 1);
      if (!tab) return current;
      nextTabs.splice(Math.min(targetIndex, nextTabs.length), 0, tab);
      return { ...current, [projectId]: { ...space, tabs: nextTabs } };
    });
  }

  function handleTabPointerDown(event: ReactPointerEvent<HTMLDivElement>, projectId: string, tabId: string) {
    if (event.button !== 0 || event.pointerType === "touch") return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    tabDragRef.current = { projectId, tabId, pointerId: event.pointerId };
    setDraggingTabId(tabId);
    setActiveTab(projectId, tabId);
  }

  function handleTabPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = tabDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const tabList = event.currentTarget.parentElement;
    if (!tabList) return;
    const targetIndex = tabIndexForPointer(tabList, event.clientX);
    reorderTab(drag.projectId, drag.tabId, targetIndex);
  }

  function stopTabDrag(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = tabDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    tabDragRef.current = null;
    setDraggingTabId(null);
  }

  function requestProjectTabFocus(projectId: string) {
    focusRequestNonce.current += 1;
    setTabFocusRequest({ projectId, nonce: focusRequestNonce.current });
  }

  const displayProjectName = candidate ? (projectAliases[candidate.uri] || candidate.name) : null;
  const terminalHeading = displayProjectName ?? "Terminal";
  const selectedActiveTerminal = selectedSpace?.tabs.find(
    (tab): tab is TerminalShellTab => tab.kind === "terminal" && tab.session.id === selectedSpace.activeId && tab.session.status === "running",
  ) ?? null;
  const terminalReadOnly = Boolean(selectedActiveTerminal && runtime && !runtime.canControl(selectedActiveTerminal.session.id));
  const canTakeControl = selectedActiveTerminal && runtime && terminalConnected && terminalReadOnly
    && (runtime.canTakeControl?.(selectedActiveTerminal.session.id) ?? true);
  const promptFocusRequest = Math.max(selectedSpace && tabFocusRequest?.projectId === selectedSpace.projectId ? tabFocusRequest.nonce : 0, hookPromptFocus);
  const agentHookSessionId = selectedActiveTerminal
    ? hookSnapshotByTerminalId[selectedActiveTerminal.session.id]?.sessionId ?? selectedActiveTerminal.hookSessionId ?? null
    : null;

  return (
    <div className="terminal-layout">
      <div className="terminal-header">
        <div>
          <h3>{terminalHeading}</h3>
          <div className="path-line">{selectedSpace?.displayPath ?? candidate?.displayPath ?? "Select a project"}</div>
        </div>
        {services.length ? (
          <div className="service-actions" aria-label="Project services">
            {services.map((service) => {
              const running = Boolean(selectedSpace?.tabs.some((tab) => tab.kind === "terminal" && tab.session.service?.id === service.id && tab.session.status === "running"));
              return (
                <button aria-label={`${running ? "Stop" : "Start"} ${service.label}`} className={cx("service-pill", running && "is-running")} disabled={!canCreate} key={service.id} title={`${running ? "Stop" : "Start"} ${service.command}`} type="button" onClick={() => void toggleService(service)}>
                  <span className="service-dot" aria-hidden="true" />
                  <span className="service-pill-label">{service.label}</span>
                </button>
              );
            })}
          </div>
        ) : null}
      </div>
      <div className="terminal-space-stack">
        {Object.values(spaces).map((space) => (
          <div className={cx("terminal-space", space.projectId === activeProjectId && "is-active")} key={space.projectId}>
            {space.tabs.length ? <div className="terminal-tabs">
                <div className="terminal-tab-list" role="tablist">
                  {space.tabs.map((tab) => {
                    const tabId = tabIdForTab(tab);
                    const isActiveTab = tabId === space.activeId;
                    const nativeTabTitle = titleForTab(tab);
                    const hookSessionId = tab.kind === "terminal"
                      ? tab.hookSessionId ?? hookSnapshotByTerminalId[tab.session.id]?.sessionId
                      : undefined;
                    const repoPath = localPathFromProjectUri(space.uri);
                    const taskTitle = tab.kind === "terminal" && tab.session.agentId && hookSessionId && repoPath
                      ? taskTitlesByProjectPath[repoPath]?.[hookSessionId]
                      : undefined;
                    const tabTitle = taskTitle ? formatTaskTabTitle(taskTitle) : nativeTabTitle;
                    const fullTabTitle = taskTitle ?? nativeTabTitle;
                    const closeLabel = tab.kind === "terminal" && terminalConnected && runtime && !runtime.canControl(tabId)
                      ? "Hide " + fullTabTitle + " on this device" : "Close " + fullTabTitle;
                    const lightState = agentTabLightState(tab, isActiveTab, hookStateByTerminalId);
                    return (
                      <div
                        className={cx("terminal-tab", isActiveTab && "is-active", draggingTabId === tabId && "is-dragging")}
                        key={tabId}
                        role="tab"
                        aria-selected={isActiveTab}
                        onPointerCancel={stopTabDrag}
                        onPointerDown={(event) => handleTabPointerDown(event, space.projectId, tabId)}
                        onPointerMove={handleTabPointerMove}
                        onPointerUp={stopTabDrag}
                      >
                        <button className="terminal-tab-main" type="button" onClick={() => { setActiveTab(space.projectId, tabId); }}>
                          {tab.kind === "terminal" ? (
                            <span data-status-tone={lightState ? AGENT_STATUS_TONE[lightState] : undefined} title={lightState ? AGENT_STATUS_LABELS[lightState] : undefined} aria-label={lightState ? AGENT_STATUS_LABELS[lightState] : undefined} className={cx("terminal-state", lightState && isAgentFinished(lightState) && acknowledgedTerminalTurns[tabId] !== terminalTurnKey(tabId) && "is-unread", tab.session.service && tab.session.status === "running" && "is-service-running", lightState && `is-${lightState}`, tab.session.status === "exited" && "is-exited")}>{lightState === "done" ? "✓" : lightState === "failed" ? "×" : lightState === "waiting" ? "?" : lightState === "blocked" ? "!" : lightState === "interrupted" ? "−" : ""}</span>
                          ) : tab.kind === "browser" ? (
                            <BrowserTabIcon browser={tab.browser} />
                          ) : (
                            <EditorTabIcon dirty={tab.content !== tab.savedContent} />
                          )}
                          <span className="truncate" title={taskTitle}>{tabTitle}{tab.kind === "editor" && tab.content !== tab.savedContent ? " •" : ""}</span>
                        </button>
                        <button aria-label={closeLabel} title={closeLabel} className="terminal-tab-close" type="button" disabled={tab.kind === "terminal" && !terminalConnected} onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.stopPropagation(); void closeTab(tabId); }}><CloseGlyph /></button>
                      </div>
                    );
                  })}
                </div>
              {compact ? <TerminalCreateMenu agents={agentClis} disabled={!canCreate} renderIcon={(agent) => agent ? <AgentCliIcon agent={agent} /> : <TerminalIcon />} onLaunch={(agent) => agent ? openAgentProjectTab(agent) : openCurrentProjectTab()} onBrowser={getBridge().browser ? openBrowserProjectTab : undefined} /> : null}
              <button aria-label="New terminal tab" className="icon-button terminal-tab-add" disabled={!canCreate} title="New terminal tab" type="button" onClick={() => void openCurrentProjectTab()}><PlusIcon /></button>
              {getBridge().browser ? <button aria-label="Open browser" className="icon-button terminal-tab-add terminal-browser-button" disabled={!canCreate} title="Browser" type="button" onClick={() => void openBrowserProjectTab()}><GlobeIcon /></button> : null}
              {agentClis.map((agent) => (
                <button aria-label={agent.label} className="icon-button terminal-tab-add terminal-agent-button" disabled={!canCreate} key={agent.id} title={agent.label} type="button" onClick={() => void openAgentProjectTab(agent)}>
                  <AgentCliIcon agent={agent} />
                </button>
              ))}
            </div> : null}
            <div className="xterm-surface-stack" onPointerDown={acknowledgeActiveStoppedSession}>
              {!space.tabs.length && space.projectId === candidate?.id && canCreate && terminalSpacesRestored && isVisible ? (
                <ProjectStart
                  key={space.uri}
                  repoPath={localPathFromProjectUri(space.uri)!}
                  agents={agentClis}
                  bridge={getBridge()}
                  renderLaunchIcon={(agent) => agent ? <AgentCliIcon agent={agent} /> : <TerminalIcon />}
                  onLaunch={(agent) => agent ? openAgentProjectTab(agent) : openCurrentProjectTab()}
                  onCommand={(command) => openProjectTab(space.projectId, space.uri, space.projectName, space.displayPath, false, { initialCommand: command, initialCommandTitle: "GitHub setup" })}
                  onError={(message) => setToast({ tone: "error", message })}
                />
              ) : null}
              {space.tabs.map((tab) => {
                const active = isVisible && space.projectId === activeProjectId && tabIdForTab(tab) === space.activeId;
                const focusRequest = active && tabFocusRequest?.projectId === space.projectId ? tabFocusRequest.nonce : 0;
                if (tab.kind === "terminal") {
                  return <XTermSurface active={active} focusRequest={focusRequest} key={tab.session.id} showSearch={active && searchOpen} tab={tab} onCloseSearch={() => setSearchOpen(false)} onError={(message) => setToast({ tone: "error", message })} onResize={(cols, rows) => void resizeTerminal(tab.session.id, cols, rows).catch((error) => setToast({ tone: "error", message: asMessage(error) }))} />;
                }
                if (tab.kind === "browser") {
                  return <BrowserSurface active={active} focusRequest={focusRequest} key={tab.browser.id} layoutKey={browserLayoutKey} setToast={setToast} tab={tab} onAddressChange={(value) => updateBrowserAddress(tab.browser.id, value)} onBrowserUpdate={(browser) => updateBrowserSession(browser)} />;
                }
                return (
                  <EditorSurface
                    active={active}
                    appearanceTheme={appearanceTheme}
                    key={tab.id}
                    tab={tab}
                    onChange={(content) => updateEditorContent(tab.projectUri, tab.id, content)}
                    onSave={() => void saveEditorTab(tab.projectUri, tab.id)}
                  />
                );
              })}
            </div>
          </div>
        ))}
        {!Object.values(spaces).length ? (
          <div className="terminal-space is-active terminal-empty-space">
            <div className="terminal-tabs">
              {compact ? <TerminalCreateMenu agents={agentClis} disabled={!canCreate} renderIcon={(agent) => agent ? <AgentCliIcon agent={agent} /> : <TerminalIcon />} onLaunch={(agent) => agent ? openAgentProjectTab(agent) : openCurrentProjectTab()} onBrowser={getBridge().browser ? openBrowserProjectTab : undefined} /> : null}
              <button aria-label="New terminal tab" className="icon-button terminal-tab-add" disabled={!canCreate} title="New terminal tab" type="button" onClick={() => void openCurrentProjectTab()}><PlusIcon /></button>
              {getBridge().browser ? <button aria-label="Open browser" className="icon-button terminal-tab-add terminal-browser-button" disabled={!canCreate} title="Browser" type="button" onClick={() => void openBrowserProjectTab()}><GlobeIcon /></button> : null}
              {agentClis.map((agent) => (
                <button aria-label={agent.label} className="icon-button terminal-tab-add terminal-agent-button" disabled={!canCreate} key={agent.id} title={agent.label} type="button" onClick={() => void openAgentProjectTab(agent)}>
                  <AgentCliIcon agent={agent} />
                </button>
              ))}
            </div>
            <div className="xterm-surface-stack"></div>
          </div>
        ) : null}
      </div>
      <div className="prompt-input-dock" hidden={!selectedSpace?.tabs.some((tab) => tab.kind === "terminal" && tab.session.id === selectedSpace.activeId)}><PromptInputBar
        projectId={selectedSpace?.projectId ?? null}
        sessionId={selectedActiveTerminal?.session.id ?? null}
        agentHookSessionId={agentHookSessionId}
        canSend={Boolean(selectedActiveTerminal && !terminalReadOnly && terminalConnected)}
        unavailableReason={!selectedActiveTerminal ? "No active terminal" : runtime?.connection() === "unauthorized" ? "Connection expired. Reopen the host link" : !terminalConnected ? "Reconnecting… Draft preserved" : canTakeControl ? "Take control to send…" : "Connecting to terminal… Draft preserved"}
        onTakeControl={canTakeControl ? () => runtime.takeControl(selectedActiveTerminal.session.id).catch((error) => setToast({ tone: "error", message: asMessage(error) })) : undefined}
        focusRequest={promptFocusRequest}
        agentId={selectedActiveTerminal?.session.agentId}
        codexTerminal={selectedActiveTerminal?.session.agentId === "codex" ? selectedActiveTerminal.terminal : undefined}
        onTerminalFocusRequest={() => selectedActiveTerminal?.terminal.focus()}
        onInteraction={acknowledgeActiveStoppedSession}
        onInput={immediatelyClearActiveTab}
        onSubmit={pinTerminalToBottom}
        onRecallHistory={(text, direction) => {
          const term = selectedActiveTerminal?.terminal;
          if (!term) return;
          const id = selectedActiveTerminal?.session.id;
          if (id) followBottomUntil.current.delete(id);
          if (text === null) {
            term.clearSelection();
            term.scrollToBottom();
            return;
          }
          const search = selectedActiveTerminal?.searchAddon;
          if (!search) return;
          const keys = promptSearchKeys(text, term.cols);
          for (const key of keys) {
            const found = direction === "previous" ? search.findPrevious(key) : search.findNext(key);
            if (found) break;
          }
        }}
      /></div>
    </div>
  );
});

function WorkspacePanelIcon() {
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3" /><path d="M15 4v16" /></svg>;
}

function CloseGlyph() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M6 18 18 6" /></svg>;
}

function ShareIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M6.1 7 9.9 4.6M6.1 9 9.9 11.4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
      <circle cx="11.5" cy="3.6" r="2.1" fill="currentColor"/>
      <circle cx="11.5" cy="12.4" r="2.1" fill="currentColor"/>
      <circle cx="4.3" cy="8" r="2.1" fill="currentColor"/>
    </svg>
  );
}

function isShareableLocalHtml(url: string): boolean {
  if (!url.startsWith("file://")) return false;
  try {
    return /\.html?$/i.test(decodeURIComponent(new URL(url).pathname));
  } catch {
    return false;
  }
}

function BrowserSurface({
  active,
  focusRequest,
  layoutKey,
  onAddressChange,
  onBrowserUpdate,
  setToast,
  tab,
}: {
  active: boolean;
  focusRequest: number;
  layoutKey: string;
  onAddressChange: (value: string) => void;
  onBrowserUpdate: (browser: BrowserSession) => void;
  setToast: (toast: Toast) => void;
  tab: BrowserTab;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const shareButtonRef = useRef<HTMLButtonElement | null>(null);
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    let frame = 0;
    let secondFrame = 0;
    const resize = () => {
      const bounds = active && hostRef.current ? browserBoundsForElement(hostRef.current) : hiddenBrowserBounds();
      if (active && (!bounds.width || !bounds.height)) return;
      void resizeBrowser(tab.browser.id, bounds, active).catch((error) => setToast({ tone: "error", message: asMessage(error) }));
    };
    const scheduleResize = () => {
      window.cancelAnimationFrame(frame);
      window.cancelAnimationFrame(secondFrame);
      frame = window.requestAnimationFrame(() => {
        secondFrame = window.requestAnimationFrame(resize);
      });
    };
    scheduleResize();
    const observer = new ResizeObserver(() => scheduleResize());
    if (hostRef.current) observer.observe(hostRef.current);
    window.addEventListener("resize", scheduleResize);
    return () => {
      window.cancelAnimationFrame(frame);
      window.cancelAnimationFrame(secondFrame);
      observer.disconnect();
      window.removeEventListener("resize", scheduleResize);
      void resizeBrowser(tab.browser.id, hiddenBrowserBounds(), false).catch(() => undefined);
    };
  }, [active, layoutKey, setToast, tab.browser.id]);

  useEffect(() => {
    if (!active || !focusRequest) return;
    let frame = 0;
    let secondFrame = 0;
    frame = window.requestAnimationFrame(() => {
      secondFrame = window.requestAnimationFrame(() => {
        const bounds = hostRef.current ? browserBoundsForElement(hostRef.current) : hiddenBrowserBounds();
        if (!bounds.width || !bounds.height) return;
        void resizeBrowser(tab.browser.id, bounds, true).catch((error) => setToast({ tone: "error", message: asMessage(error) }));
      });
    });
    return () => {
      window.cancelAnimationFrame(frame);
      window.cancelAnimationFrame(secondFrame);
    };
  }, [active, focusRequest, setToast, tab.browser.id]);

  const shareableUrl = isShareableLocalHtml(tab.browser.url) ? tab.browser.url : null;

  function shareAnchorRect() {
    const el = shareButtonRef.current;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    // Convert to screen coordinates so the native popover window can anchor to it.
    return {
      x: Math.round(window.screenX + r.left),
      y: Math.round(window.screenY + r.top),
      width: Math.round(r.width),
      height: Math.round(r.height),
    };
  }

  async function runShare() {
    const create = getBridge().share?.create;
    const popover = getBridge().share?.popover;
    if (!create || !shareableUrl) return;
    const anchor = shareAnchorRect();
    const theme = document.querySelector(".app-shell")?.getAttribute("data-theme") ?? "day";
    setSharing(true);
    if (anchor && popover) void popover({ anchor, theme, state: { status: "loading" } });
    try {
      const { url } = await create({ fileUrl: shareableUrl });
      if (anchor && popover) void popover({ anchor, theme, state: { status: "done", url } });
      else setToast({ tone: "success", message: "Share link created." });
    } catch (error) {
      const message = asMessage(error);
      if (anchor && popover) void popover({ anchor, theme, state: { status: "error", message } });
      else setToast({ tone: "error", message });
    } finally {
      setSharing(false);
    }
  }

  async function submitAddress(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const browser = await navigateBrowser(tab.browser.id, tab.addressValue);
      onBrowserUpdate(browser);
    } catch (error) {
      setToast({ tone: "error", message: asMessage(error) });
    }
  }

  return (
    <div aria-hidden={!active} className={cx("browser-surface", active && "is-active")}>
      <div className="browser-toolbar">
        <button aria-label="Back" className="icon-button browser-tool-button" disabled={!tab.browser.canGoBack} title="Back" type="button" onClick={() => void browserAction("goBack", tab.browser.id).catch((error) => setToast({ tone: "error", message: asMessage(error) }))}><ArrowLeftIcon /></button>
        <button aria-label="Forward" className="icon-button browser-tool-button" disabled={!tab.browser.canGoForward} title="Forward" type="button" onClick={() => void browserAction("goForward", tab.browser.id).catch((error) => setToast({ tone: "error", message: asMessage(error) }))}><ArrowRightIcon /></button>
        <button aria-label="Reload" className="icon-button browser-tool-button" title="Reload" type="button" onClick={() => void browserAction("reload", tab.browser.id).catch((error) => setToast({ tone: "error", message: asMessage(error) }))}><RefreshIcon /></button>
        <form className="browser-address-form" onSubmit={(event) => void submitAddress(event)}>
          <input aria-label="Browser address" className="browser-address-input" placeholder="about:blank" value={tab.addressValue} onChange={(event) => onAddressChange(event.target.value)} />
        </form>
        {shareableUrl ? (
          <div className="browser-share">
            <button
              ref={shareButtonRef}
              aria-label="Get share link"
              className="browser-share-button"
              disabled={sharing}
              title="Get share link"
              type="button"
              onClick={() => void runShare()}
            >
              <ShareIcon />
              <span>Share</span>
            </button>
          </div>
        ) : null}
      </div>
      <div className="browser-view-host" ref={hostRef} />
    </div>
  );
}

function XTermSurface({ active, focusRequest, onResize, onCloseSearch, onError, showSearch, tab }: { active: boolean; focusRequest: number; onResize: (cols: number, rows: number) => void; onCloseSearch: () => void; onError: (message: string) => void; showSearch: boolean; tab: TerminalShellTab }) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const runtime = getBridge().runtime;
  const { terminal, session: { id: sessionId } } = tab;
  const attachImage = tab.session.agentId === "codex" || isWebImageOnlyAgent(tab.session.agentId) ? runtime?.attachClipboardImage : undefined;
  const localCodexMouse = runtime?.host === "web" && tab.session.agentId === "codex"
    && /^(Linux|Mac)/.test(navigator.platform) && !window.matchMedia("(pointer: coarse)").matches;
  const selecting = useRef(false);
  const [pendingCopy, setPendingCopy] = useState("");
  useEffect(() => {
    if (!localCodexMouse || !active) { selecting.current = false; setPendingCopy(""); return; }
    // Finish drags outside the terminal too. Search highlights must not overwrite the clipboard.
    const copySelection = (event: MouseEvent) => {
      if (event.button !== 0 || !selecting.current) return;
      selecting.current = false;
      const text = terminal.getSelection();
      // On LAN HTTP a long drag can outlast the browser's clipboard activation.
      if (text) void copyText(text).catch(() => {
        if (terminal.getSelection() === text) setPendingCopy(text);
      });
    };
    const selection = terminal.onSelectionChange(() => setPendingCopy(""));
    window.addEventListener("mouseup", copySelection);
    return () => { selection.dispose(); window.removeEventListener("mouseup", copySelection); };
  }, [active, localCodexMouse, terminal]);
  useEffect(() => {
    if (!localCodexMouse && !attachImage) return;
    const term = tab.terminal;
    term.attachCustomKeyEventHandler((event) => {
      if (event.type !== "keydown" || !event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return true;
      const key = event.key.toLowerCase();
      // Let the browser dispatch copy to xterm, but keep Ctrl+C as interrupt without a selection.
      if (localCodexMouse && key === "c" && term.hasSelection()) return false;
      if (key !== "v") return true;
      // Where Ctrl+V is the browser's paste shortcut, let it deliver the clipboard event.
      if (!navigator.platform.startsWith("Mac")) return false;
      // On macOS, Ctrl+V is Codex's shortcut. Prefer the browser's clipboard on secure origins.
      if (!attachImage || term.options.disableStdin) return false;
      event.preventDefault();
      const fallback = () => {
        if (tab.session.agentId === "codex" && ["127.0.0.1", "localhost", "[::1]"].includes(location.hostname)) term.input("\x16", true);
        else onError("Use Command+V to paste an image on this connection.");
      };
      if (!navigator.clipboard?.read) {
        fallback();
        return false;
      }
      void navigator.clipboard.read().then(async (items) => {
        for (const item of items) {
          const type = item.types.find((entry) => entry === "image/png" || entry === "image/jpeg");
          if (type) {
            await attachImage(tab.session.id, await item.getType(type));
            return;
          }
        }
      }, fallback).catch((error) => onError(asMessage(error)));
      return false;
    });
    return () => term.attachCustomKeyEventHandler(() => true);
  }, [attachImage, localCodexMouse, onError, tab]);
  const openedRef = useRef(false);
  const onResizeRef = useRef(onResize);
  const [linkMenu, setLinkMenu] = useState<{ url: string; x: number; y: number } | null>(null);
  const linkMenuRef = useRef<HTMLDivElement>(null);
  const [showScrollToBottom, setShowScrollToBottom] = useState(false);
  useEffect(() => { onResizeRef.current = onResize; }, [onResize]);
  useEffect(() => {
    const term = tab.terminal;
    const update = () => {
      const buffer = term.buffer.active;
      const distance = buffer.baseY - buffer.viewportY;
      setShowScrollToBottom(distance > term.rows * 2);
    };
    const scrollSub = term.onScroll(update);
    const writeSub = term.onWriteParsed(update);
    update();
    return () => { scrollSub.dispose(); writeSub.dispose(); };
  }, [tab]);
  useEffect(() => { if (!hostRef.current || openedRef.current) return; tab.terminal.open(hostRef.current); openedRef.current = true; }, [tab]);
  useEffect(() => {
    if (!runtime || !hostRef.current) return;
    const observer = bindTerminalObserver(terminal, hostRef.current, localCodexMouse);
    const update = () => observer.setReadOnly(!runtime.canControl(sessionId));
    update();
    const offControl = runtime.onControl(update), offConnection = runtime.onConnection(update);
    return () => { offControl(); offConnection(); observer.dispose(); };
  }, [runtime, terminal, sessionId, localCodexMouse]);
  useEffect(() => {
    if (!active || !openedRef.current) return;
    const fitAndResize = () => {
      if (runtime && !runtime.canControl(tab.session.id)) return;
      const dimensions = tab.fitAddon.proposeDimensions();
      if (!dimensions || !validTerminalResizeDimensions(dimensions.cols, dimensions.rows)) return;
      tab.fitAddon.fit();
      onResizeRef.current(Math.floor(dimensions.cols), Math.floor(dimensions.rows));
    };
    const frame = window.requestAnimationFrame(() => {
      fitAndResize();
      if (!isUserEditingElsewhere() && !window.matchMedia("(pointer: coarse)").matches) tab.terminal.focus();
    });
    const observer = new ResizeObserver(() => fitAndResize());
    if (hostRef.current) observer.observe(hostRef.current);
    const offControl = runtime?.onControl(fitAndResize);
    const offConnection = runtime?.onConnection(fitAndResize);
    return () => { window.cancelAnimationFrame(frame); observer.disconnect(); offControl?.(); offConnection?.(); };
  }, [active, focusRequest, runtime, tab]);
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const handler = (event: MouseEvent) => {
      const url = tab.hoveredLink.current;
      if (!url) return;
      event.preventDefault();
      setLinkMenu({ url, x: event.clientX, y: event.clientY });
    };
    host.addEventListener("contextmenu", handler);
    return () => host.removeEventListener("contextmenu", handler);
  }, [tab]);
  useEffect(() => {
    if (!linkMenu) return;
    const dismiss = (event: MouseEvent) => { if (linkMenuRef.current && !linkMenuRef.current.contains(event.target as Node)) setLinkMenu(null); };
    const escape = (event: globalThis.KeyboardEvent) => { if (event.key === "Escape") setLinkMenu(null); };
    document.addEventListener("mousedown", dismiss);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("mousedown", dismiss); document.removeEventListener("keydown", escape); };
  }, [linkMenu]);
  return (
    <div aria-hidden={!active} className={cx("xterm-surface", active && "is-active")} onPasteCapture={attachImage ? (event) => {
      if (!active || event.target !== tab.terminal.textarea) return;
      const file = Array.from(event.clipboardData.files).find((entry) => entry.type.startsWith("image/"));
      if (!file) return;
      event.preventDefault();
      event.stopPropagation();
      void attachImage(tab.session.id, file).catch((error) => onError(asMessage(error)));
    } : undefined}>
      <div className="xterm-viewport-host" ref={hostRef} onMouseDown={localCodexMouse ? (event) => { selecting.current = event.button === 0; } : undefined} onCopy={pendingCopy ? () => setPendingCopy("") : undefined} />
      {pendingCopy ? (
        <button className="button compact terminal-copy-selection" type="button"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => void copyText(pendingCopy).then(() => setPendingCopy(""), (error) => onError(asMessage(error)))}>
          Copy selection
        </button>
      ) : null}
      {linkMenu ? (
        <div ref={linkMenuRef} className="terminal-link-context-menu" style={{ top: linkMenu.y, left: linkMenu.x }}>
          <button className="terminal-link-context-menu-item" type="button" onClick={() => { void getBridge().shell?.openExternal?.({ url: linkMenu.url }); setLinkMenu(null); }}>Open in Default Browser</button>
          <button className="terminal-link-context-menu-item" type="button" onClick={() => { void copyText(linkMenu.url).catch((error) => onError(asMessage(error))); setLinkMenu(null); }}>Copy URL</button>
        </div>
      ) : null}
      {showSearch ? (
        <SearchOverlay searchAddon={tab.searchAddon} tabId={tab.session.id} onClose={onCloseSearch} />
      ) : null}
      {showScrollToBottom ? (
        <button
          aria-label="Scroll to bottom"
          className="terminal-scroll-bottom"
          title="Scroll to bottom"
          type="button"
          onClick={() => { tab.terminal.scrollToBottom(); if (hostRef.current) hostRef.current.scrollTop = hostRef.current.scrollHeight; if (!isUserEditingElsewhere()) tab.terminal.focus(); }}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>
        </button>
      ) : null}
    </div>
  );
}

const terminalSearchDecorations = {
  matchBackground: "#5c4a00",
  matchOverviewRuler: "#d2a106",
  activeMatchBackground: "#b07e00",
  activeMatchColorOverviewRuler: "#ffcc00",
};

function SearchOverlay({ searchAddon, tabId, onClose }: { searchAddon: SearchAddon; tabId: string; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [count, setCount] = useState<{ current: number; total: number }>({ current: 0, total: 0 });
  const inputRef = useRef<HTMLInputElement | null>(null);
  const composingRef = useRef(false);
  const debounceRef = useRef<number | null>(null);
  useEffect(() => () => { if (debounceRef.current !== null) window.clearTimeout(debounceRef.current); }, []);

  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.focus();
    input.select();
  }, [tabId]);

  useEffect(() => {
    const subscription = searchAddon.onDidChangeResults(({ resultIndex, resultCount }) => {
      setCount({ current: resultCount === 0 ? 0 : resultIndex + 1, total: resultCount });
    });
    return () => {
      subscription.dispose();
      searchAddon.clearDecorations();
    };
  }, [tabId]);

  const searchOptions = { decorations: terminalSearchDecorations, incremental: true };

  function clearPending() {
    if (debounceRef.current !== null) { window.clearTimeout(debounceRef.current); debounceRef.current = null; }
  }

  function scheduleSearch(nextQuery: string) {
    clearPending();
    if (!nextQuery) { runSearch(""); return; }
    debounceRef.current = window.setTimeout(() => { debounceRef.current = null; runSearch(nextQuery); }, 1000);
  }

  function runSearch(nextQuery: string) {
    if (!nextQuery) { searchAddon.clearDecorations(); setCount({ current: 0, total: 0 }); return; }
    searchAddon.findNext(nextQuery, searchOptions);
  }

  function findNext() {
    clearPending();
    if (query) searchAddon.findNext(query, searchOptions);
  }

  function findPrevious() {
    clearPending();
    if (query) searchAddon.findPrevious(query, searchOptions);
  }

  function handleChange(nextQuery: string) {
    setQuery(nextQuery);
    if (composingRef.current) return;
    scheduleSearch(nextQuery);
  }

  function handleCompositionEnd(value: string) {
    composingRef.current = false;
    setQuery(value);
    scheduleSearch(value);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    const nativeEvent = event.nativeEvent as { isComposing?: boolean; keyCode?: number };
    if (composingRef.current || nativeEvent.isComposing || event.keyCode === 229 || nativeEvent.keyCode === 229) return;
    if (event.key === "Escape") { event.preventDefault(); onClose(); return; }
    if (event.key === "Enter") {
      event.preventDefault();
      if (event.shiftKey) findPrevious();
      else findNext();
    }
  }

  const countLabel = count.total ? `${count.current}/${count.total}` : query ? "0/0" : "";

  return (
    <div className="search-overlay">
      <input
        ref={inputRef}
        className="search-overlay-input"
        placeholder="Find"
        spellCheck={false}
        value={query}
        onChange={(event) => handleChange(event.target.value)}
        onCompositionStart={() => { composingRef.current = true; }}
        onCompositionEnd={(event) => handleCompositionEnd(event.currentTarget.value)}
        onKeyDown={handleKeyDown}
      />
      <span className="search-overlay-count">{countLabel}</span>
      <button aria-label="Previous match" className="search-overlay-button" disabled={!query} title="Previous (Shift+Enter)" type="button" onClick={findPrevious}>
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M4 10l4-4 4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
      </button>
      <button aria-label="Next match" className="search-overlay-button" disabled={!query} title="Next (Enter)" type="button" onClick={findNext}>
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
      </button>
      <button aria-label="Close search" className="search-overlay-button" title="Close (Esc)" type="button" onClick={onClose}>
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg>
      </button>
    </div>
  );
}

function isUserEditingElsewhere(): boolean {
  const node = document.activeElement as HTMLElement | null;
  if (!node) return false;
  if (node.tagName === "INPUT" || node.tagName === "TEXTAREA" || node.tagName === "SELECT") return true;
  return node.isContentEditable === true;
}

function createXTerm(sessionId: string, appearanceTheme: AppearanceTheme, setToast: (toast: Toast) => void, onLinkClick?: (url: string) => void, onUserInput?: () => void, termOpts?: { colorScheme?: string | null; fontFamily?: string | null; fontSize?: number | null; lineHeight?: number | null }) {
  const schemeTheme = termOpts?.colorScheme ? getColorScheme(termOpts.colorScheme)?.theme : undefined;
  const theme = schemeTheme ?? terminalThemes[appearanceTheme];
  const fontFamily = termOpts?.fontFamily || 'ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace';
  const fontSize = termOpts?.fontSize || 12;
  const lineHeight = termOpts?.lineHeight || 1.2;
  const hoveredLink: { current: string | null } = { current: null };
  const instance = new XTerm({ allowProposedApi: true, allowTransparency: false, cursorBlink: true, fontFamily, fontSize, lineHeight, scrollback: 5000, theme, linkHandler: { activate: (event, text) => { if (event.button === 0) onLinkClick?.(text); }, hover: (_event, text) => { hoveredLink.current = text; }, leave: () => { hoveredLink.current = null; } } });
  const fitAddon = new FitAddon();
  instance.loadAddon(fitAddon);
  const searchAddon = new SearchAddon();
  instance.loadAddon(searchAddon);
  instance.loadAddon(new WebLinksAddon((event, uri) => { if (event.button === 0) onLinkClick?.(uri); }, { hover: (_event, text) => { hoveredLink.current = text; }, leave: () => { hoveredLink.current = null; } }));
  const inputDisposable = instance.onData((data) => { onUserInput?.(); const fire = getBridge().terminal?.inputFire; if (fire) { fire({ sessionId, data }); } else { void sendTerminalInput(sessionId, data).catch((error) => setToast({ tone: "error", message: asMessage(error) })); } });
  return { instance, fitAddon, searchAddon, hoveredLink, disposables: [inputDisposable] };
}

function findTerminalTab(spaces: Record<string, TerminalSpace>, sessionId: string): TerminalShellTab | null {
  return findTerminalTabWithSpace(spaces, sessionId)?.tab ?? null;
}

function findTerminalTabWithSpace(spaces: Record<string, TerminalSpace>, sessionId: string): { space: TerminalSpace; tab: TerminalShellTab; index: number } | null {
  for (const space of Object.values(spaces)) {
    const index = space.tabs.findIndex((tab) => tab.kind === "terminal" && tab.session.id === sessionId);
    if (index >= 0) {
      const tab = space.tabs[index];
      if (tab?.kind === "terminal") return { space, tab, index };
    }
  }
  return null;
}

function findTabWithSpace(spaces: Record<string, TerminalSpace>, tabId: string): { space: TerminalSpace; tab: TerminalTab; index: number } | null {
  for (const space of Object.values(spaces)) {
    const index = space.tabs.findIndex((tab) => tabIdForTab(tab) === tabId);
    if (index >= 0) { const tab = space.tabs[index]; if (tab) return { space, tab, index }; }
  }
  return null;
}

function mapTerminalTab(spaces: Record<string, TerminalSpace>, sessionId: string, mapTab: (tab: TerminalShellTab) => TerminalShellTab): Record<string, TerminalSpace> {
  return mapTabById(spaces, sessionId, (tab) => tab.kind === "terminal" ? mapTab(tab) : tab);
}

function mapBrowserTab(spaces: Record<string, TerminalSpace>, browserId: string, mapTab: (tab: BrowserTab) => BrowserTab): Record<string, TerminalSpace> {
  return mapTabById(spaces, browserId, (tab) => tab.kind === "browser" ? mapTab(tab) : tab);
}

function mapTabById(spaces: Record<string, TerminalSpace>, tabId: string, mapTab: (tab: TerminalTab) => TerminalTab): Record<string, TerminalSpace> {
  let changed = false;
  const nextSpaces = Object.fromEntries(Object.entries(spaces).map(([projectId, space]) => {
    let spaceChanged = false;
    const nextTabs = space.tabs.map((tab) => {
      if (tabIdForTab(tab) !== tabId) return tab;
      const nextTab = mapTab(tab);
      if (nextTab === tab) return tab;
      spaceChanged = true;
      changed = true;
      return nextTab;
    });
    return [projectId, spaceChanged ? { ...space, tabs: nextTabs } : space];
  }));
  return changed ? nextSpaces : spaces;
}

function isRunningServiceTab(tab: TerminalTab): boolean {
  return tab.kind === "terminal" && Boolean(tab.session.service) && tab.session.status === "running";
}

function tabIdForTab(tab: TerminalTab): string {
  if (tab.kind === "terminal") return tab.session.id;
  if (tab.kind === "browser") return tab.browser.id;
  return tab.id;
}

function tabIndexForPointer(tabList: HTMLElement, clientX: number): number {
  const tabs = Array.from(tabList.querySelectorAll<HTMLElement>(".terminal-tab"));
  const targetIndex = tabs.findIndex((tab) => {
    const rect = tab.getBoundingClientRect();
    return clientX < rect.left + rect.width / 2;
  });
  return targetIndex >= 0 ? targetIndex : Math.max(0, tabs.length - 1);
}

function titleForTab(tab: TerminalTab): string {
  if (tab.kind === "terminal") return tab.session.title;
  if (tab.kind === "browser") return tab.browser.title || "Browser";
  return tab.name;
}

function activeTabKindForProject(spaces: Record<string, TerminalSpace>, activeProjectId: string | null): ActiveTerminalTabKind {
  if (!activeProjectId) return null;
  const space = spaces[activeProjectId];
  return tabKindForId(space, space?.activeId ?? null);
}

function tabKindForId(space: TerminalSpace | null | undefined, tabId: string | null): ActiveTerminalTabKind {
  if (!space || !tabId) return null;
  return space.tabs.find((tab) => tabIdForTab(tab) === tabId)?.kind ?? null;
}

function hiddenBrowserBounds(): BrowserBounds {
  return { x: -10000, y: -10000, width: 1, height: 1 };
}

function browserBoundsForElement(element: HTMLElement): BrowserBounds {
  const rect = element.getBoundingClientRect();
  return {
    x: Math.max(0, Math.round(rect.left)),
    y: Math.max(0, Math.round(rect.top)),
    width: Math.max(0, Math.round(rect.width)),
    height: Math.max(0, Math.round(rect.height)),
  };
}

function sameStringSet(left: Set<string>, right: Set<string>): boolean {
  if (left.size !== right.size) return false;
  for (const value of left) { if (!right.has(value)) return false; }
  return true;
}

type ConfirmUninstallState = {
  repoPath: string;
  name: string;
  canCleanTeamContext: boolean;
  cleanTeamContext: boolean;
  ownerCheckError: string | null;
  checkingOwner: boolean;
};

type ProjectMenuState = {
  x: number;
  y: number;
  anchor?: HTMLButtonElement;
} & (
  | { id: string; canUninstallProtocol: boolean; row?: never }
  | { id?: never; row: ProjectTreeRowActions & { protocolInstalled?: boolean } }
);

function ProjectList({ candidates, projectAliases, runningServiceProjectIds, projectActivityByProjectId, selectedId, onSelect, onRemoveProject, onOpenWorktree, hasUnsavedEditors, onRenameProject, onUninstallProtocol, onRefresh }: {
  candidates: ProjectCandidate[];
  projectAliases: Record<string, string>;
  runningServiceProjectIds: Set<string>;
  projectActivityByProjectId: Record<string, ProjectActivityState>;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onRemoveProject: (uri: string) => Promise<void>;
  onOpenWorktree: (repoPath: string, worktreePath: string) => Promise<void>;
  hasUnsavedEditors: (worktreePath: string) => boolean;
  onRenameProject: (uri: string, name: string) => Promise<void>;
  onUninstallProtocol: (repoPath: string, cleanTeamContext?: boolean) => Promise<void>;
  onRefresh: () => Promise<void>;
}) {
  const [menuOpen, setMenuOpen] = useState<ProjectMenuState | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [confirmRemove, setConfirmRemove] = useState<{ uri: string; name: string } | null>(null);
  const [confirmUninstall, setConfirmUninstall] = useState<ConfirmUninstallState | null>(null);
  const [worktreeModal, setWorktreeModal] = useState<{ sourceProjectPath: string; name: string } | null>(null);
  const [worktreeBranch, setWorktreeBranch] = useState("");
  const [worktreeCreating, setWorktreeCreating] = useState(false);
  const [worktreeRevision, setWorktreeRevision] = useState(0);
  const [removing, setRemoving] = useState(false);
  const [uninstalling, setUninstalling] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    if (menuOpen.anchor && !menuRef.current?.contains(document.activeElement)) {
      menuRef.current?.querySelector("button")?.focus({ preventScroll: true });
    }
    function handleClick(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node) && !menuOpen?.anchor?.contains(event.target as Node)) setMenuOpen(null);
    }
    function handleKey(event: globalThis.KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      menuOpen?.anchor?.focus({ preventScroll: true });
      setMenuOpen(null);
    }
    document.addEventListener("pointerdown", handleClick, true);
    document.addEventListener("keydown", handleKey, true);
    return () => {
      document.removeEventListener("pointerdown", handleClick, true);
      document.removeEventListener("keydown", handleKey, true);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (renamingId) renameInputRef.current?.focus();
  }, [renamingId]);

  function commitRename(candidate: ProjectCandidate) {
    const trimmed = renameValue.trim();
    setRenamingId(null);
    if (trimmed && trimmed !== candidate.name) {
      void onRenameProject(candidate.uri, trimmed);
    }
  }

  function openProjectMenu(candidate: ProjectCandidate, x: number, y: number, anchor?: HTMLButtonElement) {
    setMenuOpen({ id: candidate.id, x, y, anchor, canUninstallProtocol: false });
    if (candidate.gitRepository && getBridge().projects?.getGitWorkspace) return;
    const repoPath = localPathFromCandidate(candidate);
    const getStatus = getBridge().protocol?.getStatus;
    if (!repoPath || !getStatus) return;

    void getStatus({ repoPath })
      .then((status) => {
        setMenuOpen((current) => current?.id === candidate.id
          ? { ...current, canUninstallProtocol: status.harnessInstalled }
          : current
        );
      })
      .catch(() => undefined);
  }

  async function doCreateWorktree() {
    if (!worktreeModal || !worktreeBranch.trim()) return;
    setWorktreeCreating(true);
    try {
      const handler = getBridge().config?.createWorktree;
      if (!handler) throw new Error("createWorktree is not exposed by the preload API.");
      await handler({ sourceProjectPath: worktreeModal.sourceProjectPath, branchName: worktreeBranch.trim() });
      setWorktreeModal(null);
      await onRefresh();
      setWorktreeRevision((revision) => revision + 1);
    } catch (error) {
      alert(asMessage(error));
    } finally {
      setWorktreeCreating(false);
    }
  }

  async function openUninstallDialog(candidate: ProjectCandidate, repoPath: string, allowTeamContextCleanup = true) {
    const name = projectAliases[candidate.uri] || candidate.name;
    setConfirmUninstall({
      repoPath,
      name,
      canCleanTeamContext: false,
      cleanTeamContext: false,
      ownerCheckError: null,
      checkingOwner: allowTeamContextCleanup,
    });
    if (!allowTeamContextCleanup) return;

    let canCleanTeamContext = false;
    let ownerCheckError: string | null = null;
    try {
      const detail = await getProjectDetail(candidate);
      const owner = githubOwnerFromRemote(detail.repoUrl);
      if (owner) {
        const resolveIdentity = getBridge().protocol?.resolveIdentity;
        if (!resolveIdentity) throw new Error("GitHub identity lookup is not exposed by the preload API.");
        const identity = await resolveIdentity();
        canCleanTeamContext = owner.toLowerCase() === identity.login.toLowerCase();
      }
    } catch (error) {
      ownerCheckError = asMessage(error);
    } finally {
      setConfirmUninstall((current) => current?.repoPath === repoPath
        ? { ...current, canCleanTeamContext, ownerCheckError, checkingOwner: false }
        : current
      );
    }
  }

  const hasGitWorkspace = Boolean(getBridge().projects?.getGitWorkspace);
  const repositoryKey = (entry: ProjectCandidate) => entry.gitRepository?.commonDir ?? entry.id;
  const projects = new Map<string, ProjectCandidate>();
  for (const candidate of candidates) {
    const key = hasGitWorkspace ? repositoryKey(candidate) : candidate.id;
    if (!projects.has(key) || candidate.gitRepository?.primary) projects.set(key, candidate);
  }
  const activeWorktree = candidates.find((candidate) => candidate.id === selectedId);
  const menuProject = candidates.find((candidate) => candidate.id === menuOpen?.id);
  const menuSource = menuProject && activeWorktree && hasGitWorkspace && repositoryKey(menuProject) === repositoryKey(activeWorktree)
    ? activeWorktree : menuProject;

  function activityPill(candidate: ProjectCandidate) {
    const state = projectActivityForCandidate(candidate, projectActivityByProjectId);
    return state ? <span data-status-tone={AGENT_STATUS_TONE[state]} className={cx("terminal-activity-pill", `is-${state}`)}>{AGENT_STATUS_LABELS[state]}</span> : null;
  }

  function menuPosition(anchor: HTMLButtonElement, itemCount: number) {
    const rect = anchor.getBoundingClientRect();
    const height = itemCount * 32 + 12;
    return {
      anchor,
      x: Math.max(8, Math.min(rect.right - 178, window.innerWidth - 186)),
      y: rect.bottom + height + 12 <= window.innerHeight ? rect.bottom + 4 : Math.max(8, rect.top - height - 4),
    };
  }

  function openTreeRowMenu(anchor: HTMLButtonElement, actions: ProjectTreeRowActions) {
    if (menuOpen?.anchor === anchor) { setMenuOpen(null); return; }
    const menu = { ...menuPosition(anchor, 2), row: actions };
    setMenuOpen(menu);
    const { worktree } = actions;
    if (!worktree) return;
    void getBridge().protocol?.getStatus?.({ repoPath: worktree.displayPath }).then((status) => {
      setMenuOpen((current) => current === menu ? { ...menu, row: { ...menu.row, protocolInstalled: status.harnessInstalled } } : current);
    }).catch(() => undefined);
  }

  if (!candidates.length) return null;
  return (
    <section className="project-section">
      <div className="project-list" aria-label="Projects">
        {Array.from(projects, ([id, candidate]) => {
          const isActiveProject = activeWorktree && id === (hasGitWorkspace ? repositoryKey(activeWorktree) : activeWorktree.id);
          const showsWorktrees = hasGitWorkspace && Boolean(candidate.gitRepository);
          const hasRunningService = runningServiceProjectIds.has(candidate.id);
          const displayName = projectAliases[candidate.uri] || candidate.name;
          const isRenaming = renamingId === candidate.id;
          return (
            <div className="project-row-shell project-tree-row" key={id}>
            <button
              className="project-row"
              type="button"
              title={candidate.displayPath}
              aria-expanded={Boolean(isActiveProject)}
              onClick={() => onSelect(isActiveProject && activeWorktree ? activeWorktree.id : candidate.id)}
              onContextMenu={(event) => {
                event.preventDefault();
                openProjectMenu(candidate, event.clientX, event.clientY);
              }}
              onKeyDown={(event) => {
                if (event.key !== "ContextMenu" && !(event.shiftKey && event.key === "F10")) return;
                event.preventDefault();
                const { anchor, x, y } = menuPosition(event.currentTarget, 5);
                openProjectMenu(candidate, x, y, anchor);
              }}
            >
              <ProjectIcon name={displayName} sources={candidate.iconSources ?? []} />
              <span className="project-row-main">
                <span className="cell-title">
                  {hasRunningService ? <span className="project-service-dot" aria-label="Service running" /> : null}
                  {isRenaming ? (
                    <input
                      ref={renameInputRef}
                      className="project-rename-input"
                      value={renameValue}
                      onClick={(event) => event.stopPropagation()}
                      onChange={(event) => setRenameValue(event.target.value)}
                      onBlur={() => commitRename(candidate)}
                      onKeyDown={(event) => {
                        event.stopPropagation();
                        if (event.key === "Enter") commitRename(candidate);
                        if (event.key === "Escape") setRenamingId(null);
                      }}
                    />
                  ) : (
                    <span className="cell-title-text truncate">{displayName}</span>
                  )}
                </span>
              </span>
              <span className="project-row-status">
                {!isActiveProject && activityPill(candidate)}
              </span>
            </button>
            <button
              aria-label={`More actions for ${displayName}`}
              aria-expanded={menuOpen?.id === candidate.id}
              className="project-row-actions"
              type="button"
              onClick={(event) => {
                if (menuOpen?.id === candidate.id) { setMenuOpen(null); return; }
                const { anchor, x, y } = menuPosition(event.currentTarget, 5);
                openProjectMenu(candidate, x, y, anchor);
              }}
            >…</button>
            {isActiveProject && !showsWorktrees && (
              <div className="project-worktrees">
                <div className="project-worktree-item is-selected">
                  <button
                    className="project-worktree-open"
                    type="button"
                    aria-pressed="true"
                    title={candidate.displayPath}
                    onClick={() => onSelect(candidate.id)}
                  >
                    <span className="project-worktree-title project-folder-title">
                      <strong className="truncate">Project folder</strong>
                      {activityPill(candidate)}
                    </span>
                  </button>
                </div>
              </div>
            )}
            {showsWorktrees && isActiveProject && activeWorktree ? <ProjectWorktrees
              repoPath={candidate.displayPath}
              activePath={activeWorktree.displayPath}
              candidates={candidates}
              revision={worktreeRevision}
              activity={activityPill}
              onOpen={onOpenWorktree}
              hasUnsavedEditors={hasUnsavedEditors}
              onRefresh={onRefresh}
              openMenuAnchor={menuOpen?.anchor}
              onActionMenu={openTreeRowMenu}
            /> : null}
            </div>
          );
        })}
      </div>
      {confirmRemove ? (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !removing) setConfirmRemove(null); }}>
          <section aria-modal="true" className="modal-panel" role="dialog" aria-labelledby="confirm-remove-project-title" style={{ maxWidth: "440px" }}>
            <div className="modal-header">
              <div>
                <h3 id="confirm-remove-project-title">Remove project?</h3>
                <p>This removes <strong>{confirmRemove.name}</strong> from SharkBay. Files on disk are not deleted.</p>
              </div>
              <button aria-label="Close" className="icon-button" disabled={removing} type="button" onClick={() => setConfirmRemove(null)}><svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg></button>
            </div>
            <div className="modal-actions">
              <button className="button secondary" disabled={removing} type="button" onClick={() => setConfirmRemove(null)}>Cancel</button>
              <button className="button is-danger" disabled={removing} type="button" onClick={async () => {
                const target = confirmRemove;
                if (!target) return;
                setRemoving(true);
                try { await onRemoveProject(target.uri); setConfirmRemove(null); } finally { setRemoving(false); }
              }}>{removing ? "Removing" : "Remove"}</button>
            </div>
          </section>
        </div>
      ) : null}
      {confirmUninstall ? (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !uninstalling) setConfirmUninstall(null); }}>
          <section aria-modal="true" className="modal-panel" role="dialog" aria-labelledby="confirm-uninstall-protocol-title" style={{ maxWidth: "440px" }}>
            <div className="modal-header">
              <div>
                <h3 id="confirm-uninstall-protocol-title">Uninstall Protocol?</h3>
                <p>
                  {confirmUninstall.cleanTeamContext
                    ? <>This removes the local protocol harness from <strong>{confirmUninstall.name}</strong> and deletes the team context branch.</>
                    : <>This removes the local protocol harness from <strong>{confirmUninstall.name}</strong>. Source files are not deleted.</>}
                </p>
                <p>You can reinstall Task Protocol from Tasks.</p>
              </div>
              <button aria-label="Close" className="icon-button" disabled={uninstalling} type="button" onClick={() => setConfirmUninstall(null)}><svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg></button>
            </div>
            <div className="protocol-cleanup-options">
              {confirmUninstall.canCleanTeamContext ? (
                <label className="checkbox-row">
                  <input
                    checked={confirmUninstall.cleanTeamContext}
                    disabled={uninstalling}
                    type="checkbox"
                    onChange={(event) => setConfirmUninstall((current) => current ? { ...current, cleanTeamContext: event.currentTarget.checked } : current)}
                  />
                  <span>Also clean the team context branch</span>
                </label>
              ) : confirmUninstall.checkingOwner ? (
                <p className="form-note">Checking repository owner...</p>
              ) : confirmUninstall.ownerCheckError ? (
                <p className="form-note">Owner check unavailable.</p>
              ) : null}
            </div>
            <div className="modal-actions">
              <button className="button secondary" disabled={uninstalling} type="button" onClick={() => setConfirmUninstall(null)}>Cancel</button>
              <button className="button is-danger" disabled={uninstalling || confirmUninstall.checkingOwner} type="button" onClick={async () => {
                const target = confirmUninstall;
                if (!target) return;
                setUninstalling(true);
                try { await onUninstallProtocol(target.repoPath, target.cleanTeamContext); setConfirmUninstall(null); } finally { setUninstalling(false); }
              }}>{uninstalling ? "Uninstalling" : confirmUninstall.checkingOwner ? "Checking" : "Uninstall"}</button>
            </div>
          </section>
        </div>
      ) : null}
      {menuOpen ? (
        <div
          ref={menuRef}
          className="project-context-menu"
          style={{ top: menuOpen.y, left: menuOpen.x }}
          onBlur={(event) => {
            if (event.relatedTarget && event.relatedTarget !== menuOpen.anchor && !event.currentTarget.contains(event.relatedTarget)) setMenuOpen(null);
          }}
        >
          {menuOpen.row ? (
            <>
            {menuOpen.row.open ? (
              <button
                className="project-context-menu-item"
                type="button"
                onClick={() => {
                  menuOpen.anchor?.focus({ preventScroll: true });
                  setMenuOpen(null);
                  menuOpen.row?.open?.();
                }}
              >Open in New Worktree</button>
            ) : null}
            {menuOpen.row.worktree ? (
              <button
                className="project-context-menu-item"
                type="button"
                aria-disabled={!menuOpen.row.protocolInstalled}
                onClick={() => {
                  const worktree = menuOpen.row?.worktree;
                  if (!worktree || !menuOpen.row?.protocolInstalled) return;
                  setMenuOpen(null);
                  void openUninstallDialog(worktree, worktree.displayPath, false);
                }}
              >Uninstall Protocol</button>
            ) : null}
            {menuOpen.row.remove ? <button
              className="project-context-menu-item is-danger"
              type="button"
              aria-disabled={Boolean(menuOpen.row.remove.unavailable)}
              title={menuOpen.row.remove.unavailable}
              onClick={() => {
                const remove = menuOpen.row?.remove;
                if (!remove || remove.unavailable) return;
                menuOpen.anchor?.focus({ preventScroll: true });
                setMenuOpen(null);
                remove.run();
              }}
            >{menuOpen.row.remove.label}</button> : null}
            </>
          ) : <>
          {menuSource && menuSource.dirtyWorktree !== null ? (
            <button className="project-context-menu-item" type="button" onClick={() => {
              const repoPath = localPathFromCandidate(menuSource);
              if (!repoPath) return;
              setMenuOpen(null);
              setWorktreeBranch("");
              setWorktreeModal({ sourceProjectPath: repoPath, name: menuSource.name });
            }}>New Worktree</button>
          ) : null}
          {hasGitWorkspace && menuProject?.gitRepository ? (
            <button className="project-context-menu-item" type="button" onClick={async () => {
              menuOpen.anchor?.focus({ preventScroll: true });
              setMenuOpen(null);
              try {
                await getBridge().projects?.fetchGitBranches?.({ repoPath: menuProject.displayPath });
              } catch (error) {
                alert(asMessage(error));
              }
              try {
                await onRefresh();
              } catch (error) {
                alert(asMessage(error));
              } finally {
                setWorktreeRevision((revision) => revision + 1);
              }
            }}>Refresh Git</button>
          ) : null}
          <button
            className="project-context-menu-item"
            type="button"
            onClick={() => {
              const candidate = candidates.find((c) => c.id === menuOpen.id);
              setMenuOpen(null);
              if (candidate) {
                setRenameValue(projectAliases[candidate.uri] || candidate.name);
                setRenamingId(candidate.id);
              }
            }}
          >
            Rename
          </button>
          {(() => {
            const candidate = candidates.find((c) => c.id === menuOpen.id);
            const repoPath = candidate ? localPathFromCandidate(candidate) : null;
            if (!candidate || !repoPath || !menuOpen.canUninstallProtocol) return null;
            return (
              <button
                className="project-context-menu-item"
                type="button"
                onClick={() => {
                  setMenuOpen(null);
                  void openUninstallDialog(candidate, repoPath);
                }}
              >
                Uninstall Protocol
              </button>
            );
          })()}
          <button
            className="project-context-menu-item is-danger"
            type="button"
            onClick={() => {
              const candidate = candidates.find((c) => c.id === menuOpen.id);
              setMenuOpen(null);
              if (candidate) setConfirmRemove({ uri: candidate.uri, name: projectAliases[candidate.uri] || candidate.name });
            }}
          >
            Remove Project
          </button>
          </>}
        </div>
      ) : null}
      {worktreeModal ? (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !worktreeCreating) setWorktreeModal(null); }}>
          <section aria-modal="true" className="modal-panel" role="dialog" aria-labelledby="new-worktree-title" style={{ maxWidth: "440px" }}>
            <div className="modal-header">
              <div>
                <h3 id="new-worktree-title">New Worktree</h3>
                <p>Create a new Git worktree from <strong>{worktreeModal.name}</strong>.</p>
              </div>
              <button aria-label="Close" className="icon-button" disabled={worktreeCreating} type="button" onClick={() => setWorktreeModal(null)}><svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg></button>
            </div>
            <div className="modal-body" style={{ padding: "0 16px 16px" }}>
              <label className="form-label" htmlFor="worktree-branch-input">Branch name</label>
              <input
                id="worktree-branch-input"
                className="text-input"
                type="text"
                placeholder="feature/my-branch"
                value={worktreeBranch}
                autoFocus
                disabled={worktreeCreating}
                onChange={(e) => setWorktreeBranch(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && worktreeBranch.trim()) void doCreateWorktree(); }}
              />
            </div>
            <div className="modal-actions">
              <button className="button secondary" disabled={worktreeCreating} type="button" onClick={() => setWorktreeModal(null)}>Cancel</button>
              <button className="button primary" disabled={worktreeCreating || !worktreeBranch.trim()} type="button" onClick={() => void doCreateWorktree()}>{worktreeCreating ? "Creating…" : "Create"}</button>
            </div>
          </section>
        </div>
      ) : null}
    </section>
  );
}

function ProjectIcon({ name, sources }: { name: string; sources: NonNullable<ProjectCandidate["iconSources"]> }) {
  const signature = sources.map((s) => s.url).join("|");
  const [failedCount, setFailedCount] = useState(0);
  useEffect(() => { setFailedCount(0); }, [signature]);
  const source = sources[failedCount];
  const imageUrl = source?.url ?? defaultProjectIconUrl;
  const isSharkAppIcon = source?.kind === "local" && /^shark(?:-(?:morning|day|night))?\.png$/u.test(source.label);
  return (
    <span className={cx("project-icon", !source && "is-default", isSharkAppIcon && "is-shark-app")} aria-hidden="true" title={`${name} icon`}>
      <img
        alt=""
        draggable={false}
        src={imageUrl}
        onError={() => setFailedCount((current) => {
          if (current < sources.length) return current + 1;
          return sources.length;
        })}
      />
    </span>
  );
}

function BrowserTabIcon({ browser }: { browser: BrowserSession }) {
  const [failed, setFailed] = useState(false);
  const imageUrl = !failed && browser.faviconUrl ? browser.faviconUrl : defaultProjectIconUrl;
  useEffect(() => { setFailed(false); }, [browser.faviconUrl]);
  return (
    <span className={cx("browser-tab-icon", !browser.faviconUrl || failed ? "is-default" : "has-favicon")} aria-hidden="true">
      <img alt="" draggable={false} src={imageUrl} onError={() => setFailed(true)} />
    </span>
  );
}

function EditorTabIcon({ dirty }: { dirty: boolean }) {
  return (
    <span className={cx("editor-tab-icon", dirty && "is-dirty")} aria-hidden="true">
      <svg width="12" height="12" viewBox="0 0 16 16" fill="none">
        <path d="M3 2.5h6.5L13 6v7.5a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V3.5a1 1 0 0 1 1-1Z" stroke="currentColor" strokeWidth="1.2" />
        <path d="M9.5 2.5V6H13" stroke="currentColor" strokeWidth="1.2" />
      </svg>
    </span>
  );
}

function EditorSurface({ active, appearanceTheme, tab, onChange, onSave }: {
  active: boolean;
  appearanceTheme: AppearanceTheme;
  tab: EditorTab;
  onChange: (content: string) => void;
  onSave: () => void;
}) {
  const dirty = tab.content !== tab.savedContent;
  return (
    <div aria-hidden={!active} className={cx("editor-surface", active && "is-active")}>
      <div className="editor-toolbar">
        <span className="editor-path truncate" title={tab.relativePath}>{tab.relativePath}</span>
        <div className="editor-toolbar-spacer" />
        {tab.error ? <span className="editor-error truncate" title={tab.error}>{tab.error}</span> : null}
        {tab.readOnly ? <span className="editor-badge">Read-only</span> : null}
        <button className="button compact" disabled={!dirty || tab.saving || tab.readOnly || tab.loading} type="button" onClick={onSave}>
          {tab.saving ? "Saving" : dirty ? "Save" : "Saved"}
        </button>
      </div>
      <div className="editor-body">
        {tab.loading ? (
          <div className="editor-loading">Loading…</div>
        ) : (
          <CodeEditor
            appearanceTheme={appearanceTheme}
            initialContent={tab.content}
            relativePath={tab.relativePath}
            readOnly={tab.readOnly}
            onChange={onChange}
            onSave={onSave}
          />
        )}
      </div>
    </div>
  );
}

function ProjectDetailPane({ agentClis, detail, candidate, setToast, onRefresh, onOpenFileInEditor, onOpenGitDiff, onOpenBrowserTab, onOpenTerminal, onRestoreAgentSession, onReviewTask, onArtifactTask }: {
  agentClis: AgentCli[];
  detail: ProjectDetail | null;
  candidate: ProjectCandidate;
  setToast: (toast: Toast) => void;
  onRefresh: () => Promise<void>;
  onOpenFileInEditor: (relativePath: string) => Promise<void>;
  onOpenGitDiff: (relativePath: string, commits?: string[]) => Promise<void>;
  onOpenBrowserTab: (url: string) => Promise<void>;
  onOpenTerminal: (options: { title?: string; initialCommand?: string }) => Promise<void>;
  onRestoreAgentSession: (restore: AgentSessionRestoreCommand) => Promise<void>;
  onReviewTask: (agent: AgentCli, review: NonNullable<TerminalCreateInput["review"]>) => Promise<void>;
  onArtifactTask: (agent: AgentCli, artifact: NonNullable<TerminalCreateInput["artifact"]>) => Promise<void>;
}) {
  const isLocal = candidate.providerKind === "local";
  const availableTabs = detailTabs.filter((tab) => !tab.localOnly || isLocal);
  const [activeDetailTab, setActiveDetailTab] = useState<DetailTab>("git");
  const currentDetail = detail?.uri === candidate.uri ? detail : null;
  const visibleDetailTab = availableTabs.some((tab) => tab.id === activeDetailTab)
    ? activeDetailTab
    : availableTabs[0]?.id ?? "git";

  function handleDetailTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, tab: DetailTab) {
    const currentIndex = availableTabs.findIndex((item) => item.id === tab);
    const lastIndex = availableTabs.length - 1;
    let nextTab: DetailTab | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") nextTab = availableTabs[currentIndex === lastIndex ? 0 : currentIndex + 1]?.id ?? "git";
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp") nextTab = availableTabs[currentIndex <= 0 ? lastIndex : currentIndex - 1]?.id ?? "git";
    if (!nextTab) return;
    event.preventDefault();
    setActiveDetailTab(nextTab);
    window.requestAnimationFrame(() => document.getElementById(`project-detail-tab-${nextTab}`)?.focus());
  }

  return (
    <div className="detail-layout">
      <div className="detail-tab-cards" role="tablist" aria-label="Project detail sections">
        {availableTabs.map((tab) => (
          <button aria-controls={`project-detail-tabpanel-${tab.id}`} aria-selected={visibleDetailTab === tab.id} className={cx("detail-tab-card", visibleDetailTab === tab.id && "is-active")} id={`project-detail-tab-${tab.id}`} key={tab.id} role="tab" tabIndex={visibleDetailTab === tab.id ? 0 : -1} type="button" onKeyDown={(event) => handleDetailTabKeyDown(event, tab.id)} onClick={() => setActiveDetailTab(tab.id)}>
            {tab.label}
            {tab.id === "git" && (detail?.gitDirtyFiles?.length ?? 0) > 0 ? <span className="tab-badge">{detail!.gitDirtyFiles!.length}</span> : null}
          </button>
        ))}
      </div>
      <div aria-labelledby="project-detail-tab-git" className="detail-tab-panel" hidden={visibleDetailTab !== "git"} id="project-detail-tabpanel-git" role="tabpanel">
        <GitDetailTab detail={detail} candidate={candidate} setToast={setToast} onOpenFileInEditor={onOpenFileInEditor} onOpenGitDiff={onOpenGitDiff} onOpenTerminal={onOpenTerminal} onOpenBrowserTab={onOpenBrowserTab} />
      </div>
      {isLocal ? (
        <div aria-labelledby="project-detail-tab-sessions" className="detail-tab-panel" hidden={visibleDetailTab !== "sessions"} id="project-detail-tabpanel-sessions" role="tabpanel">
          <SessionsDetailTab
            active={visibleDetailTab === "sessions"}
            agentClis={agentClis}
            candidate={candidate}
            setToast={setToast}
            onRestoreAgentSession={onRestoreAgentSession}
          />
        </div>
      ) : null}
      {isLocal ? (
        <div aria-labelledby="project-detail-tab-tasks" className="detail-tab-panel" hidden={visibleDetailTab !== "tasks"} id="project-detail-tabpanel-tasks" role="tabpanel">
          <TasksDetailTab
            key={candidate.uri}
            active={visibleDetailTab === "tasks"}
            agentClis={agentClis}
            candidate={candidate}
            detail={currentDetail}
            setToast={setToast}
            onOpenFileInEditor={onOpenFileInEditor}
            onOpenBrowserTab={onOpenBrowserTab}
            onOpenGitDiff={onOpenGitDiff}
            onRefresh={onRefresh}
            onRestoreAgentSession={onRestoreAgentSession}
            onReviewTask={onReviewTask}
            onArtifactTask={onArtifactTask}
          />
        </div>
      ) : null}
      <div aria-labelledby="project-detail-tab-files" className="detail-tab-panel" hidden={visibleDetailTab !== "files"} id="project-detail-tabpanel-files" role="tabpanel">
        <FilesDetailTab active={visibleDetailTab === "files"} candidate={candidate} detail={detail} setToast={setToast} onOpenFileInEditor={onOpenFileInEditor} onOpenGitDiff={onOpenGitDiff} onOpenTerminal={onOpenTerminal} />
      </div>
    </div>
  );
}

function GitDetailTab({ detail, candidate, setToast, onOpenFileInEditor, onOpenGitDiff, onOpenTerminal, onOpenBrowserTab }: { detail: ProjectDetail | null; candidate: ProjectCandidate; setToast: (toast: Toast) => void; onOpenFileInEditor: (relativePath: string) => Promise<void>; onOpenGitDiff: (relativePath: string, commits?: string[]) => Promise<void>; onOpenTerminal: (options: { title?: string; initialCommand?: string }) => Promise<void>; onOpenBrowserTab: (url: string) => Promise<void> }) {
  const isGitManaged = detail ? detail.dirtyWorktree !== null : null;
  const [gitHub, setGitHub] = useState<GitHubInfo | null>(null);

  useEffect(() => {
    if (isGitManaged !== true) {
      setGitHub(null);
      return;
    }
    let cancelled = false;
    setGitHub(null);
    void readProjectGitHub(candidate.uri)
      .then((info) => { if (!cancelled) setGitHub(info); })
      .catch(() => { if (!cancelled) setGitHub(null); });
    return () => { cancelled = true; };
  }, [candidate.uri, isGitManaged]);

  if (isGitManaged === false) {
    return (
      <>
        <ProjectFactsCard detail={detail} candidate={candidate} />
        <section className="subpanel confirm-panel protocol-action-card">
          <div>
            <h4>Initialize Repository</h4>
            <p className="summary-text">This project is not under version control. Initialize a local Git repository.</p>
          </div>
          <div className="button-row">
            <button className="button compact" type="button" onClick={() => {
              void onOpenTerminal({ title: "git init", initialCommand: "git init" });
            }}>git init</button>
          </div>
        </section>
      </>
    );
  }

  return (
    <>
      <ProjectFactsCard detail={detail} candidate={candidate} latestRelease={gitHub?.latestRelease ?? null} />
      <DirtyFilesPanel detail={detail} setToast={setToast} onOpenFileInEditor={onOpenFileInEditor} onOpenGitDiff={onOpenGitDiff} />
      <GitHubCards info={gitHub} setToast={setToast} onOpenBrowserTab={onOpenBrowserTab} />
      {detail?.gitHistory?.length || detail?.currentBranch ? (
        <GitHistoryItems events={detail?.gitHistory ?? []} />
      ) : (
        <EmptyState title="No git history" body="Restart SharkBay once to load Git history." />
      )}
    </>
  );
}

function SessionsDetailTab({ active, agentClis, candidate, setToast, onRestoreAgentSession }: {
  active: boolean;
  agentClis: AgentCli[];
  candidate: ProjectCandidate;
  setToast: (toast: Toast) => void;
  onRestoreAgentSession: (restore: AgentSessionRestoreCommand) => Promise<void>;
}) {
  const repoPath = localPathFromCandidate(candidate);
  const [sessions, setSessions] = useState<HookSessionViewModel[]>([]);

  useEffect(() => {
    if (!active || !repoPath) return;
    let cancelled = false;
    const getSessions = getBridge().hooks?.getSessions;
    if (!getSessions) return;

    async function refresh() {
      try {
        const result = await getSessions!({ repoPath: repoPath! });
        if (!cancelled) setSessions(result);
      } catch {
        // silent
      }
    }

    void refresh();
    const cleanupRefresh = startVisibleRefreshInterval(() => void refresh(), sessionDetailRefreshIntervalMs);
    return () => {
      cancelled = true;
      cleanupRefresh();
    };
  }, [active, repoPath]);

  if (!repoPath) return <EmptyState title="Sessions unavailable" body="Sessions are available for local projects with hooks installed." />;

  if (!sessions.length) return <EmptyState title="No sessions" body="Agent sessions will appear here once hooks capture activity." />;

  return (
    <div className="queue-list task-list-direct">
      {sessions.map((session) => {
        const restoreAgentId = inferAgentSessionRestoreAgent(session.agentId);
        const restoreFlags = restoreAgentId ? getAgentLaunchFlags(restoreAgentId) : [];
        const restore = buildAgentSessionRestoreCommand({ agentName: session.agentId, sessionId: session.sessionId, availableAgents: agentClis, launchFlags: restoreFlags });
        const modelShort = session.model ? formatSessionModelName(session.model) : null;
        const subtitle = [modelShort, session.lastEventAt ? formatRelativeTime(session.lastEventAt) : null].filter(Boolean).join(" · ");
        return (
          <button
            className="queue-item"
            key={session.sessionId}
            type="button"
            onClick={() => {
              if (restore) void onRestoreAgentSession(restore);
            }}
            disabled={!restore}
          >
            <span className="task-avatar task-agent-avatar">
              <SessionAgentIcon agentId={session.agentId} />
            </span>
            <span className="task-row-main">
              <span className="task-title">{session.title || restore?.label || session.agentId}</span>
              {subtitle ? <small>{subtitle}</small> : null}
            </span>
            <span className="phase-pill phase-done">{session.promptCount} prompts</span>
          </button>
        );
      })}
    </div>
  );
}

function SessionAgentIcon({ agentId }: { agentId: string }) {
  return <AgentLogoIcon agentId={agentId} size={20} />;
}

function taskPill(task: TaskListItem): { label: string; cls: string } {
  if (task.status === "completed" && task.sync === "failed") return { label: "Sync failed", cls: "phase-blocked" };
  if (task.status === "completed") return { label: "Done", cls: "phase-done" };
  if (task.status === "active") return { label: "Active", cls: "phase-active" };
  if (task.status === "paused") return { label: "Paused", cls: "phase-blocked" };
  if (task.status === "blocked") return { label: "Blocked", cls: "phase-blocked" };
  if (task.status === "abandoned") return { label: "Dropped", cls: "phase-blocked" };
  return { label: task.status, cls: "phase-waiting" };
}

function TasksDetailTab({ active, agentClis, candidate, detail, setToast, onOpenFileInEditor, onOpenBrowserTab, onOpenGitDiff, onRefresh, onRestoreAgentSession, onReviewTask, onArtifactTask }: {
  active: boolean;
  agentClis: AgentCli[];
  candidate: ProjectCandidate;
  detail: ProjectDetail | null;
  setToast: (toast: Toast) => void;
  onOpenFileInEditor: (relativePath: string) => Promise<void>;
  onOpenBrowserTab: (url: string) => Promise<void>;
  onOpenGitDiff: (relativePath: string, commits?: string[]) => Promise<void>;
  onRefresh: () => Promise<void>;
  onRestoreAgentSession: (restore: AgentSessionRestoreCommand) => Promise<void>;
  onReviewTask: (agent: AgentCli, review: NonNullable<TerminalCreateInput["review"]>) => Promise<void>;
  onArtifactTask: (agent: AgentCli, artifact: NonNullable<TerminalCreateInput["artifact"]>) => Promise<void>;
}) {
  const repoPath = localPathFromCandidate(candidate);
  const [tasks, setTasks] = useState<TaskListItem[]>([]);
  const [status, setStatus] = useState<ProtocolStatus | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [reviewMenu, setReviewMenu] = useState<{ taskId: string; x: number; y: number; withOpen: boolean } | null>(null);
  const reviewMenuRef = useRef<HTMLDivElement | null>(null);
  const [busyAction, setBusyAction] = useState<"install" | "harness" | null>(null);
  const customizedHarnessFiles = status?.harnessUpdate.files.filter((file) => file.reason === "changed") ?? [];
  const selectedRow = useMemo(
    () => selectedTaskId ? tasks.find((task) => task.taskId === selectedTaskId) ?? null : null,
    [selectedTaskId, tasks],
  );
  const [loaded, setLoaded] = useState<{ revision: string; task: TaskViewModel } | null>(null);
  const revision = selectedRow && "revision" in selectedRow ? selectedRow.revision : undefined;
  const selected = selectedRow && "rawMarkdown" in selectedRow ? selectedRow
    : loaded && loaded.task.taskId === selectedTaskId && loaded.revision === revision ? loaded.task : null;

  useEffect(() => {
    if (!active || !repoPath || !selectedTaskId || !revision || selected) return;
    const getTask = getBridge().protocol?.getTask;
    if (!getTask) return;
    let cancelled = false;
    void getTask({ repoPath, taskId: selectedTaskId }).then((task) => {
      if (cancelled) return;
      if (task) setLoaded({ revision, task });
      else setSelectedTaskId(null);
    }).catch((error) => {
      if (cancelled) return;
      setSelectedTaskId(null);
      setToast({ tone: "error", message: asMessage(error) });
    });
    return () => { cancelled = true; };
  }, [active, repoPath, selectedTaskId, revision, selected, setToast]);

  useEffect(() => {
    if (!active || !repoPath) return;
    let cancelled = false;
    const activeRepoPath = repoPath;
    const protocol = getBridge().protocol;
    const getTasks = protocol?.getTasks;
    const getStatus = protocol?.getStatus;
    if (!getTasks || !getStatus) {
      return;
    }
    const getTasksHandler: NonNullable<NonNullable<SharkBayBridge["protocol"]>["getTasks"]> = getTasks;
    const getStatusHandler: NonNullable<NonNullable<SharkBayBridge["protocol"]>["getStatus"]> = getStatus;

    async function refresh(showToast: boolean) {
      let firstError: unknown = null;
      const loadTasks = getTasksHandler({ repoPath: activeRepoPath })
        .then((nextTasks) => {
          if (cancelled) return;
          setTasks(nextTasks);
          setSelectedTaskId((current) => current && nextTasks.some((task) => task.taskId === current) ? current : null);
        })
        .catch((error: unknown) => { firstError ??= error; });
      const loadStatus = getStatusHandler({ repoPath: activeRepoPath })
        .then((nextStatus) => {
          if (!cancelled) setStatus(nextStatus);
        })
        .catch((error: unknown) => { firstError ??= error; });

      await Promise.all([loadTasks, loadStatus]);
      if (firstError) {
        if (cancelled) return;
        if (showToast) setToast({ tone: "error", message: asMessage(firstError) });
      }
    }

    const cached = protocol?.cachedTasks?.(activeRepoPath);
    if (cached) setTasks(cached);
    void refresh(true);
    const cleanupRefresh = startVisibleRefreshInterval(() => void refresh(false), taskDetailRefreshIntervalMs);
    const unsubscribe = protocol?.onTasksChanged?.((event) => {
      if (event.repoPath === activeRepoPath) {
        setTasks(event.tasks);
        setSelectedTaskId((current) => current && event.tasks.some((task) => task.taskId === current) ? current : null);
        void getStatusHandler({ repoPath: activeRepoPath }).then((nextStatus) => {
          if (!cancelled) setStatus(nextStatus);
        }).catch(() => {});
      }
    });
    return () => {
      cancelled = true;
      cleanupRefresh();
      unsubscribe?.();
    };
  }, [active, repoPath, setToast]);

  async function installProtocolHarness() {
    if (!repoPath) return;
    setBusyAction("install");
    try {
      const install = getBridge().protocol?.install;
      if (!install) throw new Error("Protocol install API is not available.");
      const nextStatus = await install({ repoPath });
      setStatus(nextStatus);
      setToast({ tone: "success", message: "Protocol installed." });
      await onRefresh();
    } catch (error) {
      setToast({ tone: "error", message: asMessage(error) });
    } finally {
      setBusyAction(null);
    }
  }

  async function updateProtocolHarness() {
    if (!repoPath) return;
    setBusyAction("harness");
    try {
      const updateHarness = getBridge().protocol?.updateHarness;
      if (!updateHarness) throw new Error("Protocol harness update API is not available.");
      const nextStatus = await updateHarness({ repoPath });
      setStatus(nextStatus);
      setToast({ tone: "success", message: "Protocol harness updated." });
    } catch (error) {
      setToast({ tone: "error", message: asMessage(error) });
    } finally {
      setBusyAction(null);
    }
  }

  async function restoreTaskSession(restore: AgentSessionRestoreCommand) {
    try {
      await onRestoreAgentSession(restore);
    } catch (error) {
      setToast({ tone: "error", message: asMessage(error) });
    }
  }

  useEffect(() => {
    if (!reviewMenu) return;
    const dismiss = (event: MouseEvent) => { if (reviewMenuRef.current && !reviewMenuRef.current.contains(event.target as Node)) setReviewMenu(null); };
    const escape = (event: globalThis.KeyboardEvent) => { if (event.key === "Escape") { event.preventDefault(); setReviewMenu(null); } };
    document.addEventListener("mousedown", dismiss);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("mousedown", dismiss); document.removeEventListener("keydown", escape); };
  }, [reviewMenu]);

  async function launchReview(task: TaskListItem, agent: AgentCli) {
    setReviewMenu(null);
    const review = { taskId: task.taskId, status: task.status, sourcePath: task.sourcePath, agentLabel: task.agent };
    try {
      await onReviewTask(agent, review);
    } catch (error) {
      setToast({ tone: "error", message: asMessage(error) });
    }
  }

  async function launchArtifact(task: TaskListItem, agent: AgentCli) {
    setReviewMenu(null);
    const artifact = { taskId: task.taskId, status: task.status, sourcePath: task.sourcePath, agentLabel: task.agent };
    try {
      await onArtifactTask(agent, artifact);
    } catch (error) {
      setToast({ tone: "error", message: asMessage(error) });
    }
  }

  if (!repoPath) return <EmptyState title="Task Protocol unavailable" body="Task Protocol is available for local projects." />;

  if (selectedRow) {
    const pill = taskPill(selectedRow);
    const commits = selected ? taskDetailCommits(selected) : [];
    const inferredAgentId = inferAgentSessionRestoreAgent(selectedRow.agent);
    const detailDefaultAgent = inferredAgentId ? agentClis.find((agent) => agent.id === inferredAgentId) : undefined;
    return (
      <div className="mock-task-detail task-detail-page">
        <div className="task-detail-hero">
          <button className="icon-button" type="button" onClick={() => setSelectedTaskId(null)} aria-label="Back to task list">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M10 12L6 8l4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
          </button>
          <span className="task-avatar task-detail-avatar">
            {selectedRow.owner.avatarUrl ? <CachedAvatar url={selectedRow.owner.avatarUrl} /> : selectedRow.owner.githubLogin.slice(0, 2).toUpperCase()}
          </span>
          <div className="task-detail-title">
            <h3>{selectedRow.title}</h3>
          </div>
        </div>
        {!selected ? <p role="status" className="summary-text">Loading task…</p> : <div className="task-detail-scroll">
          <TaskDetailSummarySection
            summary={selected.summary}
            showActions={Boolean(status?.installed) && agentClis.length > 0}
            agents={agentClis}
            defaultAgent={detailDefaultAgent}
            onReview={(agent) => void launchReview(selected, agent)}
            onCreateArtifact={() => { if (detailDefaultAgent) void launchArtifact(selected, detailDefaultAgent); }}
          />

          <div className="task-detail-meta-grid">
            <TaskDetailFact label="Task ID" value={selected.taskId} />
            <TaskDetailFact label="Status" value={pill.label} />
            <TaskDetailFact label="Source" value={selected.sourceKind === "team-md" ? "Team context" : "Local task"} />
            <TaskDetailFact label="Mode" value={selected.mode} />
            <TaskDetailFact label="Owner" value={selected.owner.githubLogin} />
            <TaskDetailFact label="Agent" value={selected.agent} />
            <TaskDetailFact label="Created" value={formatTaskDetailTime(selected.createdAt)} />
            <TaskDetailFact label="Updated" value={formatTaskDetailTime(selected.updatedAt)} />
            <TaskDetailFact label="Completed" value={formatTaskDetailTime(selected.completedAt)} />
            <TaskDetailFact label="Branch" value={selected.frontmatter.branch} />
            <TaskDetailFact label="Machine" value={selected.machine} />
            <TaskDetailFact label="Sync" value={selected.sync} />
          </div>

          <TaskDetailFilesSection files={selected.files} commits={commits} dirtyFiles={detail?.gitDirtyFiles} setToast={setToast} onOpenFileInEditor={onOpenFileInEditor} onOpenGitDiff={onOpenGitDiff} />
          <TaskDetailWorkSection value={selected.work} />
          <TaskDetailListSection title="Verification" value={selected.verification} empty="No verification recorded." />
          <TaskDetailArtifactsSection value={selected.artifacts} onOpenArtifact={(rel) => void onOpenBrowserTab(`file://${rel.startsWith("/") ? rel : `${repoPath}/${rel}`}`).catch((error) => setToast({ tone: "error", message: asMessage(error) }))} />
          <TaskDetailReviewsSection value={selected.reviews} onOpenReview={(rel) => void onOpenFileInEditor(rel).catch((error) => setToast({ tone: "error", message: asMessage(error) }))} />
          <TaskDetailListSection title={commits.length === 1 ? "Commit" : "Commits"} value={commits.join("\n")} empty="No commit recorded." monospace />
          <TaskDetailListSection title="Notes" value={selected.notes} empty="No notes recorded." />

          <section className="task-detail-section">
            <h4>Record</h4>
            <div className="task-detail-record-grid">
              <TaskDetailFact label="Source" value={selected.readOnly ? "Read-only team context" : "Local task file"} />
              <TaskDetailFact label="Path" value={selected.sourcePath} />
            </div>
            <details className="task-raw-record">
              <summary>Raw task record</summary>
              <pre className="task-detail-pre">{selected.rawMarkdown}</pre>
            </details>
          </section>
        </div>}
      </div>
    );
  }

  return (
    <>
      {status?.autoInstallDisabled && !status.installed ? (
        <section className="subpanel confirm-panel protocol-action-card">
          <div>
            <h4>Task Protocol Disabled</h4>
            <p className="summary-text">Reinstall the local harness to use Task Protocol in this project.</p>
          </div>
          <div className="button-row">
            <button className="button compact" disabled={busyAction !== null} type="button" onClick={() => void installProtocolHarness()}>
              {busyAction === "install" ? "Installing" : "Install Protocol"}
            </button>
          </div>
        </section>
      ) : null}

      {status?.installed && status.lastError ? (
        <section className="subpanel protocol-action-card" role="status">
          <div>
            <h4>Team sync paused</h4>
            <p className="summary-text">{status.lastError}</p>
          </div>
        </section>
      ) : null}

      {status?.installed && customizedHarnessFiles.length > 0 ? (
        <section className="subpanel confirm-panel protocol-action-card protocol-harness-card">
          <div>
            <h4>Local Harness Changes</h4>
            <p className="summary-text">Local changes were preserved. Replacing these files discards those edits.</p>
            <p className="summary-text protocol-harness-files">
              {customizedHarnessFiles.map((file) => file.path).join(", ")}
            </p>
          </div>
          <div className="button-row">
            <button className="button compact" disabled={busyAction !== null} type="button" onClick={() => void updateProtocolHarness()}>
              {busyAction === "harness" ? "Replacing" : "Replace with Defaults"}
            </button>
          </div>
        </section>
      ) : null}

      <div className="queue-list task-list-direct">
        {tasks.map((task) => {
          const pill = taskPill(task);
          const createdTime = task.createdAt ? formatRelativeTime(task.createdAt) : null;
          const restore = taskRestoreCommand(task, status, agentClis);
          return (
            <div className={cx("task-card-stack", restore && "has-restore-session")} key={task.taskId}>
              <button
                className="queue-item"
                type="button"
                onClick={() => setSelectedTaskId(task.taskId)}
                onContextMenu={(event) => {
                  if (!status?.installed) return;
                  event.preventDefault();
                  setReviewMenu({ taskId: task.taskId, x: event.clientX, y: event.clientY, withOpen: false });
                }}
              >
                <span className="task-avatar">
                  {task.owner.avatarUrl ? <CachedAvatar url={task.owner.avatarUrl} /> : task.owner.githubLogin.slice(0, 2).toUpperCase()}
                </span>
                <span className="task-row-main">
                  <span className="task-title">{task.title}</span>
                  <small>{task.taskTag} · {task.owner.githubLogin}{createdTime ? ` · ${createdTime}` : ""}</small>
                </span>
                <span className={cx("phase-pill", pill.cls)}>{pill.label}</span>
              </button>
              {status?.installed ? <button aria-label={`More actions for ${task.title}`} className="icon-button touch-menu" type="button" onClick={(event) => { const rect = event.currentTarget.getBoundingClientRect(); setReviewMenu({ taskId: task.taskId, x: rect.left, y: rect.bottom, withOpen: false }); }}>…</button> : null}
              {restore ? <TaskSessionRestoreCard agentName={task.agent ?? restore.label} restore={restore} onRestore={() => void restoreTaskSession(restore)} /> : null}
            </div>
          );
        })}
      </div>
      {reviewMenu ? (() => {
        const task = tasks.find((item) => item.taskId === reviewMenu.taskId);
        if (!task) return null;
        const inferredId = inferAgentSessionRestoreAgent(task.agent);
        const defaultAgent = inferredId ? agentClis.find((agent) => agent.id === inferredId) : undefined;
        // Menu and submenu are each 178px wide (see app.css). Clamp the menu's left so it
        // never overflows the right edge, and flip the right-side flyout left when the
        // submenu would still not fit beside the (clamped) menu.
        const menuLeft = Math.max(8, Math.min(reviewMenu.x, window.innerWidth - 178 - 8));
        const flipSubmenuLeft = menuLeft + 178 * 2 > window.innerWidth;
        return (
          <div ref={reviewMenuRef} className="project-context-menu" style={{ top: reviewMenu.y, left: menuLeft }}>
            <button
              className="project-context-menu-item"
              type="button"
              disabled={!defaultAgent}
              title={defaultAgent ? undefined : "The agent this task used is not installed on this machine. Use \u201CReview with\u2026\u201D instead."}
              onClick={() => { if (defaultAgent) void launchArtifact(task, defaultAgent); }}
            >
              Create artifact
            </button>
            <button
              className="project-context-menu-item"
              type="button"
              disabled={!defaultAgent}
              title={defaultAgent ? undefined : "The agent this task used is not installed on this machine. Use \u201CReview with\u2026\u201D instead."}
              onClick={() => { if (defaultAgent) void launchReview(task, defaultAgent); }}
            >
              Review
            </button>
            <div
              className="project-context-submenu-anchor"
              onMouseEnter={() => setReviewMenu((current) => current ? { ...current, withOpen: true } : current)}
              onMouseLeave={() => setReviewMenu((current) => current ? { ...current, withOpen: false } : current)}
            >
              <button
                className="project-context-menu-item project-context-menu-item--submenu"
                type="button"
                disabled={agentClis.length === 0}
                aria-haspopup="menu"
                aria-expanded={reviewMenu.withOpen}
                onClick={() => setReviewMenu((current) => current ? { ...current, withOpen: !current.withOpen } : current)}
              >
                <span>Review with{"\u2026"}</span>
                <span className="project-context-submenu-caret">{"\u25B8"}</span>
              </button>
              {reviewMenu.withOpen && agentClis.length ? (
                <div className={cx("project-context-submenu", flipSubmenuLeft && "project-context-submenu--left")} role="menu">
                  {agentClis.map((agent) => (
                    <button
                      key={agent.id}
                      className="project-context-menu-item"
                      type="button"
                      onClick={() => void launchReview(task, agent)}
                    >
                      {agent.label}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          </div>
        );
      })() : null}
    </>
  );
}

function formatTaskDetailTime(value?: string): string | undefined {
  return value ? formatHistoryTime(value) : undefined;
}

function TaskDetailFact({ label, value }: { label: string; value?: string }) {
  return (
    <div className="task-detail-fact">
      <span>{label}</span>
      <strong>{value || "Not recorded"}</strong>
    </div>
  );
}

function TaskDetailFilesSection({ files, commits, dirtyFiles, setToast, onOpenFileInEditor, onOpenGitDiff }: { files?: string[]; commits: string[]; dirtyFiles?: ProjectDetail["gitDirtyFiles"]; setToast: (toast: Toast) => void; onOpenFileInEditor: (relativePath: string) => Promise<void>; onOpenGitDiff: (relativePath: string, commits?: string[]) => Promise<void> }) {
  const dirtyByPath = new Map((dirtyFiles ?? []).map((file) => [file.path, file]));
  const shouldOpenDiff = (file: string, actionPath: string) => {
    const dirty = dirtyByPath.get(actionPath);
    return shouldOpenTaskFileDiff(file, actionPath, commits, dirty?.status);
  };
  const openFile = (file: string) => {
    const actionPath = taskFileActionPath(file);
    const action = shouldOpenDiff(file, actionPath) ? onOpenGitDiff(actionPath, commits) : onOpenFileInEditor(actionPath);
    void action.catch((error) => setToast({ tone: "error", message: asMessage(error) }));
  };
  return (
    <section className="task-detail-section">
      <div className="task-detail-section-heading">
        <h4>Files</h4>
      </div>
      {files?.length ? (
        <div className="task-detail-file-list">
          {files.map((file) => {
            const actionPath = taskFileActionPath(file);
            const opensDiff = shouldOpenDiff(file, actionPath);
            return (
              <button
                className="task-detail-file-row"
                key={file}
                title={opensDiff ? `Double-click to open diff for ${actionPath}` : `Double-click to edit ${actionPath}`}
                type="button"
                onDoubleClick={() => openFile(file)}
              >
                <code>{file}</code>
              </button>
            );
          })}
        </div>
      ) : (
        <p className="task-detail-empty">No files recorded.</p>
      )}
    </section>
  );
}

function TaskDetailSummarySection({ summary, showActions, agents, defaultAgent, onReview, onCreateArtifact }: {
  summary?: string;
  showActions: boolean;
  agents: AgentCli[];
  defaultAgent?: AgentCli;
  onReview: (agent: AgentCli) => void;
  onCreateArtifact: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!menuOpen) return;
    const dismiss = (event: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenuOpen(false); };
    const escape = (event: globalThis.KeyboardEvent) => { if (event.key === "Escape") setMenuOpen(false); };
    document.addEventListener("mousedown", dismiss);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("mousedown", dismiss); document.removeEventListener("keydown", escape); };
  }, [menuOpen]);

  const missingAgentTitle = "The agent this task used is not installed on this machine.";
  return (
    <section className="task-detail-section task-detail-summary-section">
      <h4>Summary</h4>
      <p>{summary || "No summary recorded."}</p>
      {showActions ? (
        <div className="task-detail-summary-actions">
          <button
            className="button compact secondary"
            type="button"
            disabled={!defaultAgent}
            title={defaultAgent ? undefined : missingAgentTitle}
            onClick={onCreateArtifact}
          >
            Create artifact
          </button>
          <div className="split-pill" ref={menuRef}>
            <button
              className="split-pill-main"
              type="button"
              disabled={!defaultAgent}
              title={defaultAgent ? undefined : `${missingAgentTitle} Use the dropdown to review with another agent.`}
              onClick={() => { if (defaultAgent) onReview(defaultAgent); }}
            >
              Review
            </button>
            <button
              className="split-pill-caret"
              type="button"
              disabled={agents.length === 0}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-label="Review with another agent"
              onClick={() => setMenuOpen((open) => !open)}
            >
              <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 4l3 3 3-3" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round"/></svg>
            </button>
            {menuOpen && agents.length ? (
              <div className="split-pill-menu" role="menu">
                {agents.map((agent) => (
                  <button
                    key={agent.id}
                    className="project-context-menu-item"
                    type="button"
                    role="menuitem"
                    onClick={() => { setMenuOpen(false); onReview(agent); }}
                  >
                    {agent.label}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
    </section>
  );
}

function TaskDetailWorkSection({ value }: { value?: string }) {
  const lines = taskDetailLines(value);
  return (
    <section className="task-detail-section task-detail-work-section">
      <h4>Work</h4>
      {lines.length ? (
        <ol className="task-detail-timeline">
          {lines.map((line, index) => (
            <li key={`work-${index}`}>
              <span className="task-detail-step">{String(index + 1).padStart(2, "0")}</span>
              <p>{stripTaskBullet(line)}</p>
            </li>
          ))}
        </ol>
      ) : (
        <p className="task-detail-empty">No work log recorded.</p>
      )}
    </section>
  );
}

function TaskDetailListSection({ title, value, empty, monospace = false }: { title: string; value?: string; empty: string; monospace?: boolean }) {
  const lines = taskDetailLines(value);
  return (
    <section className="task-detail-section">
      <div className="task-detail-section-heading">
        <h4>{title}</h4>
      </div>
      {lines.length ? (
        <ul className={cx("task-detail-list", monospace && "is-monospace")}>
          {lines.map((line, index) => <li key={`${title}-${index}`}>{stripTaskBullet(line)}</li>)}
        </ul>
      ) : (
        <p className="task-detail-empty">{empty}</p>
      )}
    </section>
  );
}

function TaskDetailArtifactsSection({ value, onOpenArtifact }: { value?: string; onOpenArtifact: (relativePath: string) => void }) {
  const lines = taskDetailLines(value);
  if (!lines.length) return null;
  return (
    <section className="task-detail-section">
      <div className="task-detail-section-heading">
        <h4>Artifacts</h4>
      </div>
      <div className="task-detail-file-list">
        {lines.map((line, index) => {
          const text = stripTaskBullet(line);
          const path = extractArtifactPath(line);
          return (
            <button
              className="task-detail-file-row"
              key={`artifact-${index}`}
              type="button"
              disabled={!path}
              title={path ? `Open ${path} in the built-in browser` : undefined}
              onClick={() => { if (path) onOpenArtifact(path); }}
            >
              <code>{text}</code>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function TaskDetailReviewsSection({ value, onOpenReview }: { value?: string; onOpenReview: (relativePath: string) => void }) {
  const lines = taskDetailLines(value);
  if (!lines.length) return null;
  return (
    <section className="task-detail-section">
      <div className="task-detail-section-heading">
        <h4>Reviews</h4>
      </div>
      <div className="task-detail-file-list">
        {lines.map((line, index) => {
          const text = stripTaskBullet(line);
          const path = extractReviewPath(line);
          return (
            <button
              className="task-detail-file-row"
              key={`review-${index}`}
              type="button"
              disabled={!path}
              title={path ? `Open ${path} in the editor` : undefined}
              onClick={() => { if (path) onOpenReview(path); }}
            >
              <code>{text}</code>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function taskRestoreCommand(task: TaskListItem, status: ProtocolStatus | null, agentClis: AgentCli[]): AgentSessionRestoreCommand | null {
  if (!status?.githubUserId || !status.machineId) return null;
  if (task.owner.githubUserId !== status.githubUserId) return null;
  if (task.machine !== status.machineId) return null;
  const agentId = inferAgentSessionRestoreAgent(task.agent);
  return buildAgentSessionRestoreCommand({
    agentName: task.agent,
    sessionId: task.sessionId,
    availableAgents: agentClis,
    launchFlags: agentId ? getAgentLaunchFlags(agentId) : [],
  });
}

function TaskSessionRestoreCard({ agentName, restore, onRestore }: {
  agentName: string;
  restore: AgentSessionRestoreCommand;
  onRestore: () => void;
}) {
  const iconAgent: AgentCli = {
    id: restore.agentId,
    label: restore.label,
    command: "",
    executablePath: "",
    shortLabel: restore.shortLabel,
  };
  return (
    <div className="task-session-restore-card">
      <span className="task-session-agent-icon"><AgentCliIcon agent={iconAgent} /></span>
      <span className="task-session-agent-name">{agentName}</span>
      <button className="task-session-restore-link" type="button" onClick={onRestore}>restore session</button>
    </div>
  );
}

function ProjectFactsCard({ detail, candidate, latestRelease = null }: { detail: ProjectDetail | null; candidate: ProjectCandidate; latestRelease?: GitHubRelease | null }) {
  const worktree = detail?.dirtyWorktree === null ? null : detail?.dirtyWorktree ? "Dirty" : "Clean";
  const releaseLabel = latestRelease ? `${latestRelease.tagName}${latestRelease.isPrerelease ? " (pre-release)" : ""}` : null;
  const facts = [
    { label: "Path", value: detail?.displayPath ?? candidate.displayPath },
    { label: "URI", value: detail?.uri ?? candidate.uri },
    { label: "Repo URL", value: detail?.repoUrl },
    { label: "Branch", value: detail?.currentBranch },
    { label: "Latest Release", value: releaseLabel },
    { label: "Worktree", value: worktree, tone: detail?.dirtyWorktree ? "warn" as const : undefined },
  ].filter((fact): fact is { label: string; value: string; tone?: "warn" } => Boolean(fact.value));

  return (
    <section className="subpanel project-facts-card">
      <div className="panel-title-row compact-title-row">
        <h4>Repository</h4>
      </div>
      <div className="project-facts-list">
        {facts.map((fact) => (
          <div className={cx("repository-fact", fact.tone === "warn" && "is-warn")} key={fact.label}>
            <span>{fact.label}</span>
            <strong>{fact.value}</strong>
          </div>
        ))}
      </div>
    </section>
  );
}

function DirtyFilesPanel({ detail, setToast, onOpenFileInEditor, onOpenGitDiff }: { detail: ProjectDetail | null; setToast: (toast: Toast) => void; onOpenFileInEditor: (relativePath: string) => Promise<void>; onOpenGitDiff: (relativePath: string, commits?: string[]) => Promise<void> }) {
  const files = detail?.gitDirtyFiles ?? [];
  if (!files.length) return null;
  return (
    <section className="subpanel dirty-files-card">
      <div className="panel-title-row compact-title-row">
        <h4>Dirty Files</h4>
        <span className="form-note">{files.length} changed</span>
      </div>
      <div className="dirty-file-list">
        {files.map((file) => (
          <button
            className="dirty-file-row"
            key={`${file.status}-${file.path}`}
            title={`${file.status} ${file.path}`}
            type="button"
            onDoubleClick={() => void (file.status === "??" ? onOpenFileInEditor(file.path) : onOpenGitDiff(file.path)).catch((error) => setToast({ tone: "error", message: asMessage(error) }))}
          >
            <span className="dirty-file-status">{file.status}</span>
            <span className="dirty-file-path">{file.path}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

function GitHubCards({ info, setToast, onOpenBrowserTab }: { info: GitHubInfo | null; setToast: (toast: Toast) => void; onOpenBrowserTab: (url: string) => Promise<void> }) {
  if (!info || !info.available) return null;
  const { issues, pullRequests } = info;
  if (!issues.length && !pullRequests.length) return null;

  const open = (url: string) => {
    void onOpenBrowserTab(url).catch((error) => setToast({ tone: "error", message: asMessage(error) }));
  };

  return (
    <>
      {pullRequests.length ? (
        <section className="subpanel github-card">
          <div className="panel-title-row compact-title-row">
            <h4>Open Pull Requests</h4>
            <span className="form-note">{info.pullRequestCount}</span>
          </div>
          <div className="github-row-list">
            {pullRequests.map((pr) => (
              <button className="github-row github-pr-row" key={pr.number} type="button" title={pr.title} onClick={() => open(pr.url)}>
                <span className="github-row-number">#{pr.number}</span>
                <span className="github-row-title">{pr.title}</span>
                <span className="github-row-meta">
                  {pr.isDraft ? <span className="github-badge is-draft">draft</span> : null}
                  {reviewBadge(pr.reviewDecision)}
                  <span className="github-branch">{pr.headRefName}</span>
                </span>
              </button>
            ))}
          </div>
        </section>
      ) : null}
      {issues.length ? (
        <section className="subpanel github-card">
          <div className="panel-title-row compact-title-row">
            <h4>Open Issues</h4>
            <span className="form-note">{info.issueCount}</span>
          </div>
          <div className="github-row-list">
            {issues.map((issue) => (
              <button className="github-row" key={issue.number} type="button" title={issue.title} onClick={() => open(issue.url)}>
                <span className="github-row-number">#{issue.number}</span>
                <span className="github-row-title">{issue.title}</span>
                {issue.labels.length ? (
                  <span className="github-row-meta">
                    {issue.labels.slice(0, 3).map((label) => (
                      <span className="github-label" key={label}>{label}</span>
                    ))}
                  </span>
                ) : null}
              </button>
            ))}
          </div>
        </section>
      ) : null}
    </>
  );
}

function reviewBadge(decision: string | null) {
  if (!decision) return null;
  const map: Record<string, { label: string; tone: string }> = {
    APPROVED: { label: "approved", tone: "is-approved" },
    CHANGES_REQUESTED: { label: "changes", tone: "is-changes" },
    REVIEW_REQUIRED: { label: "review", tone: "is-review" },
  };
  const entry = map[decision];
  if (!entry) return null;
  return <span className={cx("github-badge", entry.tone)}>{entry.label}</span>;
}

function GitHistoryItems({ events }: { events: NonNullable<ProjectDetail["gitHistory"]> }) {
  const visible = events ?? [];
  return (
    <div className="decision-list">
      {visible.map((event, index) => {
        const actionMatch = /^([^:]+:)(?:\s*(.*))?$/u.exec(event.action);
        return (
          <div className="decision-item" key={`${event.selector}-${event.hash}-${event.date}-${index}`}>
            <div className="decision-action">
              {actionMatch ? (
                <>
                  <strong>{actionMatch[1]}</strong>
                  {actionMatch[2] ? ` ${actionMatch[2]}` : null}
                </>
              ) : event.action}
            </div>
            <div className="decision-side-meta">
              <span className="decision-meta">{event.hash.slice(0, 7)}</span>
              <span className="history-time">{formatRelativeTime(event.date)}</span>
            </div>
          </div>
        );
      })}
      {!visible.length ? <div className="muted-row">Restart SharkBay once to load Git history.</div> : null}
    </div>
  );
}


function FilesDetailTab({ active, candidate, detail, setToast, onOpenFileInEditor, onOpenGitDiff, onOpenTerminal }: {
  active: boolean;
  candidate: ProjectCandidate;
  detail: ProjectDetail | null;
  setToast: (toast: Toast) => void;
  onOpenFileInEditor: (relativePath: string) => Promise<void>;
  onOpenGitDiff: (relativePath: string, commits?: string[]) => Promise<void>;
  onOpenTerminal: (options: { title?: string; initialCommand?: string }) => Promise<void>;
}) {
  const [state, setState] = useState<{ loading: boolean; error: string | null; files: ProjectFileTreeItem[] }>({ loading: false, error: null, files: [] });
  const [expandedDirectories, setExpandedDirectories] = useState<Set<string>>(() => new Set());
  const [loadingDirectories, setLoadingDirectories] = useState<Set<string>>(() => new Set());
  const [fileMenu, setFileMenu] = useState<{ item: ProjectFileTreeItem; x: number; y: number } | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [creating, setCreating] = useState<{ parentPath: string; kind: "file" | "directory" } | null>(null);
  const fileMenuRef = useRef<HTMLDivElement>(null);
  const activeFilesProjectUri = useRef(candidate.uri);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    activeFilesProjectUri.current = candidate.uri;
    setExpandedDirectories(new Set());
    setLoadingDirectories(new Set());
    setState({ loading: true, error: null, files: [] });
    void listProjectFiles(candidate).then((result) => {
      if (cancelled) return;
      if (!result.ok) { setState({ loading: false, error: result.message, files: [] }); return; }
      setState({ loading: false, error: null, files: result.files });
    }).catch((error) => { if (!cancelled) setState({ loading: false, error: asMessage(error), files: [] }); });
    return () => { cancelled = true; };
  }, [active, candidate.id, candidate.uri]);

  async function openFile(item: ProjectFileTreeItem) {
    if (item.kind !== "file") return;
    try { await onOpenFileInEditor(item.path); } catch (error) { setToast({ tone: "error", message: asMessage(error) }); }
  }

  async function toggleDirectory(item: ProjectFileTreeItem) {
    if (loadingDirectories.has(item.path)) return;
    if (expandedDirectories.has(item.path)) {
      setExpandedDirectories((current) => { const next = new Set(current); next.delete(item.path); return next; });
      return;
    }

    if (item.children === undefined) {
      setLoadingDirectories((current) => new Set(current).add(item.path));
      try {
        const result = await listProjectFiles(candidate, item.path);
        if (activeFilesProjectUri.current !== candidate.uri) return;
        if (!result.ok) throw new Error(result.message);
        setState((current) => ({ ...current, files: updateProjectFileChildren(current.files, item.path, result.files) }));
      } catch (error) {
        setToast({ tone: "error", message: asMessage(error) });
        return;
      } finally {
        if (activeFilesProjectUri.current === candidate.uri) {
          setLoadingDirectories((current) => { const next = new Set(current); next.delete(item.path); return next; });
        }
      }
    }

    setExpandedDirectories((current) => new Set(current).add(item.path));
  }

  useEffect(() => {
    if (!fileMenu) return;
    const onMouseDown = (event: MouseEvent) => { if (fileMenuRef.current && !fileMenuRef.current.contains(event.target as Node)) setFileMenu(null); };
    const onKeyDown = (event: globalThis.KeyboardEvent) => { if (event.key === "Escape") { event.preventDefault(); setFileMenu(null); } };
    document.addEventListener("pointerdown", onMouseDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => { document.removeEventListener("pointerdown", onMouseDown, true); document.removeEventListener("keydown", onKeyDown, true); };
  }, [fileMenu]);

  function refreshFiles() {
    setExpandedDirectories(new Set());
    setLoadingDirectories(new Set());
    setState({ loading: true, error: null, files: [] });
    void listProjectFiles(candidate).then((result) => {
      if (activeFilesProjectUri.current !== candidate.uri) return;
      if (!result.ok) { setState({ loading: false, error: result.message, files: [] }); return; }
      setState({ loading: false, error: null, files: result.files });
    }).catch((error) => setState({ loading: false, error: asMessage(error), files: [] }));
  }

  async function refreshDirectory(directoryPath: string) {
    if (!directoryPath) {
      refreshFiles();
      return;
    }
    setLoadingDirectories((current) => new Set(current).add(directoryPath));
    try {
      const result = await listProjectFiles(candidate, directoryPath);
      if (activeFilesProjectUri.current !== candidate.uri) return;
      if (!result.ok) { setToast({ tone: "error", message: result.message }); return; }
      setState((current) => ({
        ...current,
        loading: false,
        error: null,
        files: updateProjectFileChildren(current.files, directoryPath, result.files),
      }));
    } catch (error) {
      if (activeFilesProjectUri.current === candidate.uri) setToast({ tone: "error", message: asMessage(error) });
    } finally {
      if (activeFilesProjectUri.current === candidate.uri) {
        setLoadingDirectories((current) => { const next = new Set(current); next.delete(directoryPath); return next; });
      }
    }
  }

  async function handleDelete(item: ProjectFileTreeItem) {
    const handler = getBridge().projects?.deleteFile;
    if (!handler) { setToast({ tone: "error", message: "Delete is not available." }); return; }
    const result = await handler({ projectUri: candidate.uri, relativePath: item.path });
    if (!result.ok) { setToast({ tone: "error", message: result.message }); return; }
    if (item.kind === "directory") setExpandedDirectories((current) => removeExpandedProjectDirectory(current, item.path));
    void refreshDirectory(parentProjectDirectoryPath(item.path));
  }

  async function handleRename(item: ProjectFileTreeItem, newName: string) {
    if (!newName || newName === item.name) { setRenaming(null); return; }
    const handler = getBridge().projects?.renameFile;
    if (!handler) { setToast({ tone: "error", message: "Rename is not available." }); return; }
    const result = await handler({ projectUri: candidate.uri, relativePath: item.path, newName });
    setRenaming(null);
    if (!result.ok) { setToast({ tone: "error", message: result.message }); return; }
    if (item.kind === "directory") setExpandedDirectories((current) => removeExpandedProjectDirectory(current, item.path));
    void refreshDirectory(parentProjectDirectoryPath(item.path));
  }

  async function handleCreate(parentPath: string, kind: "file" | "directory", name: string) {
    setCreating(null);
    if (!name) return;
    const relativePath = parentPath ? `${parentPath}/${name}` : name;
    const handler = getBridge().projects?.writeFile;
    if (!handler) { setToast({ tone: "error", message: "Create is not available." }); return; }
    const result = await handler({ projectUri: candidate.uri, relativePath, content: "", create: kind });
    if (!result.ok) { setToast({ tone: "error", message: result.message }); return; }
    void refreshDirectory(parentPath);
  }

  function openFileMenu(item: ProjectFileTreeItem, x: number, y: number) {
    setFileMenu({ item, x, y });
  }

  const fileContent = (() => {
    if (state.loading && !state.files.length) return <EmptyState title="Loading files" body="Reading project files." />;
    if (state.error) return <EmptyState title="Files unavailable" body={state.error} />;
    if (!state.files.length) return <EmptyState title="No files" body="This project has no visible files." />;
    const rootItem: ProjectFileTreeItem = { name: candidate.name, path: "", kind: "directory", editable: false, children: state.files };
    return (
      <section className="subpanel files-card">
        <div className="project-file-tree" role="tree" aria-label="Project files">
          <ProjectFileTreeItemRow key="__root__" item={rootItem} level={0} expandedDirectories={expandedDirectories} loadingDirectories={loadingDirectories} onToggleDirectory={toggleDirectory} onOpenFile={openFile} onContextMenu={openFileMenu} renaming={renaming} onRename={handleRename} creating={creating} onCreateCommit={handleCreate} defaultExpanded />
        </div>
        {fileMenu ? (
          <div ref={fileMenuRef} className="project-context-menu" style={{ top: fileMenu.y, left: fileMenu.x }}>
            {fileMenu.item.kind === "directory" ? <button className="project-context-menu-item" type="button" onClick={() => { setFileMenu(null); setCreating({ parentPath: fileMenu.item.path, kind: "file" }); }}>New File</button> : null}
            {fileMenu.item.kind === "directory" ? <button className="project-context-menu-item" type="button" onClick={() => { setFileMenu(null); setCreating({ parentPath: fileMenu.item.path, kind: "directory" }); }}>New Folder</button> : null}
            {fileMenu.item.kind === "file" ? <button className="project-context-menu-item" type="button" onClick={() => { const p = fileMenu.item.path; setFileMenu(null); void onOpenFileInEditor(p); }}>Edit</button> : null}
            {fileMenu.item.path ? <button className="project-context-menu-item" type="button" onClick={() => { const p = fileMenu.item.path; setFileMenu(null); setRenaming(p); }}>Rename</button> : null}
            <button className="project-context-menu-item" type="button" onClick={() => { const localPath = localPathFromCandidate(candidate); const abs = localPath ? (fileMenu.item.path ? `${localPath}/${fileMenu.item.path}` : localPath) : fileMenu.item.path; void copyText(abs).then(() => setToast({ tone: "info", message: "Path copied." }), (error) => setToast({ tone: "error", message: asMessage(error) })); setFileMenu(null); }}>Copy Path</button>
            {fileMenu.item.kind === "file" ? <button className="project-context-menu-item" type="button" onClick={() => { const p = fileMenu.item.path; setFileMenu(null); void onOpenGitDiff(p); }}>Diff</button> : null}
            {fileMenu.item.path ? <button className="project-context-menu-item is-danger" type="button" onClick={() => { const item = fileMenu.item; setFileMenu(null); void handleDelete(item); }}>Delete</button> : null}
          </div>
        ) : null}
      </section>
    );
  })();

  return (
    <>
      <CodeGraphPanel projectUri={candidate.uri} api={getBridge().codeGraph} onOpenTerminal={onOpenTerminal} />
      {fileContent}
    </>
  );
}

function ProjectFileTreeItemRow({ item, level, expandedDirectories, loadingDirectories, onToggleDirectory, onOpenFile, onContextMenu, renaming, onRename, creating, onCreateCommit, defaultExpanded }: {
  item: ProjectFileTreeItem; level: number; expandedDirectories: Set<string>; loadingDirectories: Set<string>;
  onToggleDirectory: (item: ProjectFileTreeItem) => Promise<void>; onOpenFile: (item: ProjectFileTreeItem) => Promise<void>;
  onContextMenu: (item: ProjectFileTreeItem, x: number, y: number) => void;
  renaming: string | null; onRename: (item: ProjectFileTreeItem, newName: string) => void;
  creating: { parentPath: string; kind: "file" | "directory" } | null; onCreateCommit: (parentPath: string, kind: "file" | "directory", name: string) => void;
  defaultExpanded?: boolean;
}) {
  const expandable = item.kind === "directory" && (item.children === undefined || item.children.length > 0);
  const expanded = expandable && (defaultExpanded || expandedDirectories.has(item.path));
  const loading = loadingDirectories.has(item.path);
  const disabled = false;
  const isRenaming = renaming === item.path;
  const showCreateInput = creating && creating.parentPath === item.path && item.kind === "directory";

  return (
    <>
      <div
        aria-disabled={disabled || undefined}
        aria-expanded={item.kind === "directory" ? expanded : undefined}
        className={cx("project-file-row", item.kind === "directory" && "is-directory", disabled && "is-disabled")}
        role="treeitem"
        style={{ "--file-tree-level": level } as CSSProperties}
        title={item.path}
        onContextMenu={(event) => { event.preventDefault(); onContextMenu(item, event.clientX, event.clientY); }}
      >
        {item.kind === "directory" ? (
          <button
            aria-label={`${expanded ? "Collapse" : "Expand"} ${item.name}`}
            className="project-file-toggle"
            disabled={!expandable}
            type="button"
            onClick={() => void onToggleDirectory(item)}
          >
            {loading ? "." : expandable ? (expanded ? "-" : "+") : ""}
          </button>
        ) : (
          <span className="project-file-toggle" aria-hidden="true" />
        )}
        {isRenaming ? (
          <input
            autoFocus
            className="project-file-rename-input"
            defaultValue={item.name}
            onBlur={(event) => onRename(item, event.currentTarget.value)}
            onKeyDown={(event) => { if (event.key === "Enter") onRename(item, event.currentTarget.value); if (event.key === "Escape") onRename(item, item.name); }}
          />
        ) : (
          <button
            className="project-file-action"
            disabled={disabled}
            type="button"
            onDoubleClick={() => void onOpenFile(item)}
            onClick={() => { if (window.matchMedia("(pointer: coarse)").matches) { if (item.kind === "directory") void onToggleDirectory(item); else void onOpenFile(item); } }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                if (item.kind === "directory" && expandable) {
                  void onToggleDirectory(item);
                  return;
                }
                void onOpenFile(item);
              }
            }}
          >
            <ProjectFileIcon item={item} expanded={expanded} />
            <span className="project-file-name">{item.name}</span>
          </button>
        )}
        <button aria-label={`More actions for ${item.name}`} className="icon-button touch-menu" type="button" onClick={(event) => { const rect = event.currentTarget.getBoundingClientRect(); onContextMenu(item, rect.left, rect.bottom); }}>…</button>
      </div>
      {showCreateInput ? (
        <div className="project-file-row" style={{ "--file-tree-level": level + 1 } as CSSProperties}>
          <span className="project-file-toggle" aria-hidden="true" />
          <input
            autoFocus
            className="project-file-rename-input"
            placeholder={creating!.kind === "file" ? "filename" : "folder name"}
            onBlur={(event) => onCreateCommit(creating!.parentPath, creating!.kind, event.currentTarget.value)}
            onKeyDown={(event) => { if (event.key === "Enter") onCreateCommit(creating!.parentPath, creating!.kind, event.currentTarget.value); if (event.key === "Escape") onCreateCommit(creating!.parentPath, creating!.kind, ""); }}
          />
        </div>
      ) : null}
      {expanded ? item.children?.map((child) => (
        <ProjectFileTreeItemRow key={child.path} item={child} level={level + 1} expandedDirectories={expandedDirectories} loadingDirectories={loadingDirectories} onToggleDirectory={onToggleDirectory} onOpenFile={onOpenFile} onContextMenu={onContextMenu} renaming={renaming} onRename={onRename} creating={creating} onCreateCommit={onCreateCommit} />
      )) : null}
    </>
  );
}

function ProjectFileIcon({ item, expanded }: { item: ProjectFileTreeItem; expanded: boolean }) {
  if (item.kind === "directory") {
    return (
      <span className={cx("project-file-icon", "is-folder", expanded && "is-open")} aria-hidden="true">
        <svg viewBox="0 0 16 16" focusable="false">
          <path d={expanded ? "M2 5.2h12.1v1.7H2z" : "M2 4.4h4.7l1.2 1.2H14v1.7H2z"} />
          <path d={expanded ? "M2.4 6.4h11.2l-1 5.2H3.4z" : "M2.6 6.4h10.8v5.2H2.6z"} />
        </svg>
      </span>
    );
  }
  return (
    <span className={cx("project-file-icon", fileIconClassName(item.name))} aria-hidden="true">
      <svg viewBox="0 0 16 16" focusable="false">
        <path d="M4 2.2h5.5L12 4.7v9.1H4z" />
        <path d="M9.3 2.4v2.7h2.5" />
      </svg>
    </span>
  );
}

function fileIconClassName(fileName: string): string {
  const lower = fileName.toLowerCase();
  if (/\.(tsx?|jsx?|mjs|cjs)$/u.test(lower)) return "is-code";
  if (/\.(css|scss|sass|less|html)$/u.test(lower)) return "is-style";
  if (/\.(json|ya?ml|toml|ini|env(?:\..*)?)$/u.test(lower) || lower.startsWith(".env")) return "is-config";
  if (/\.(md|mdx|txt|rst)$/u.test(lower)) return "is-doc";
  if (/\.(png|jpe?g|gif|webp|svg|ico)$/u.test(lower)) return "is-image";
  return "is-file";
}

function updateProjectFileChildren(items: ProjectFileTreeItem[], targetPath: string, children: ProjectFileTreeItem[]): ProjectFileTreeItem[] {
  return items.map((item) => {
    if (item.path === targetPath) return { ...item, children };
    if (item.children) return { ...item, children: updateProjectFileChildren(item.children, targetPath, children) };
    return item;
  });
}

function parentProjectDirectoryPath(relativePath: string): string {
  const separator = relativePath.lastIndexOf("/");
  return separator === -1 ? "" : relativePath.slice(0, separator);
}

function removeExpandedProjectDirectory(paths: Set<string>, directoryPath: string): Set<string> {
  const next = new Set(paths);
  for (const path of paths) {
    if (path === directoryPath || path.startsWith(`${directoryPath}/`)) next.delete(path);
  }
  return next;
}

function SettingsView({ appearanceTheme, configuredProjects, bridgeAvailable, candidates, scanErrors, initialSection, setToast, onBack, onRemoveProject, islandEnabled, onIslandEnabledChange, agentStatusCompletionSoundEnabled, agentStatusApprovalSoundEnabled, onStatusChangeNotificationsChange, onThemeChange, terminalColorScheme, terminalFontFamily, terminalFontSize, terminalLineHeight, onTerminalAppearanceChange }: {
  appearanceTheme: AppearanceTheme; configuredProjects: string[];  bridgeAvailable: boolean; candidates: ProjectCandidate[]; scanErrors: string[]; initialSection?: SettingsSection; setToast: (toast: Toast) => void;
  onBack: () => void; onRemoveProject: (path: string) => Promise<void>;
  islandEnabled: boolean;
  onIslandEnabledChange?: (enabled: boolean) => Promise<void>;
  agentStatusCompletionSoundEnabled: boolean;
  agentStatusApprovalSoundEnabled: boolean;
  onStatusChangeNotificationsChange: (input: { completionEnabled?: boolean; approvalEnabled?: boolean }) => Promise<void>;
  onThemeChange: (theme: AppearanceTheme) => Promise<void>;
  terminalColorScheme: string | null; terminalFontFamily: string | null; terminalFontSize: number | null; terminalLineHeight: number | null;
  onTerminalAppearanceChange: (opts: { colorScheme?: string | null; fontFamily?: string | null; fontSize?: number | null; lineHeight?: number | null }) => Promise<void>;
}) {
  const [activeSection, setActiveSection] = useState<SettingsSection>(initialSection ?? "general");
  useEffect(() => { if (initialSection) setActiveSection(initialSection); }, [initialSection]);

  return (
    <div className="settings-layout">
      <div className="settings-shell">
        <aside className="settings-nav" aria-label="Settings sections">
          <button className="settings-back-button" type="button" onClick={onBack}><ArrowLeftIcon /><span>Back</span></button>
          <div className="settings-nav-group">
            <button aria-current={activeSection === "general" ? "page" : undefined} className={cx("settings-nav-item", activeSection === "general" && "is-selected")} type="button" onClick={() => setActiveSection("general")}>
              <SettingsGearIcon /><span>General</span>
            </button>
            <button aria-current={activeSection === "appearance" ? "page" : undefined} className={cx("settings-nav-item", activeSection === "appearance" && "is-selected")} type="button" onClick={() => setActiveSection("appearance")}>
              <SunIcon /><span>Appearance</span>
            </button>
            <button aria-current={activeSection === "agent-clis" ? "page" : undefined} className={cx("settings-nav-item", activeSection === "agent-clis" && "is-selected")} type="button" onClick={() => setActiveSection("agent-clis")}>
              <TerminalIcon /><span>Agent CLIs</span>
            </button>
            <button aria-current={activeSection === "extensions" ? "page" : undefined} className={cx("settings-nav-item", activeSection === "extensions" && "is-selected")} type="button" onClick={() => setActiveSection("extensions")}>
              <PuzzleIcon /><span>Extensions</span>
            </button>
            <button aria-current={activeSection === "telegram" ? "page" : undefined} className={cx("settings-nav-item", activeSection === "telegram" && "is-selected")} type="button" onClick={() => setActiveSection("telegram")}>
              <TelegramIcon /><span>Telegram</span>
            </button>
            <button aria-current={activeSection === "diagnostics" ? "page" : undefined} className={cx("settings-nav-item", activeSection === "diagnostics" && "is-selected")} type="button" onClick={() => setActiveSection("diagnostics")}>
              <ActivityIcon /><span>Diagnostics</span>
            </button>
          </div>
        </aside>
        <section className="settings-content" aria-label="Settings content">
          <div className="settings-section-panel" hidden={activeSection !== "general"}>
            <div className="settings-section-heading"><h4>General</h4><span>Application behavior</span></div>
            <GeneralSettingsPanel
              islandEnabled={islandEnabled}
              onIslandEnabledChange={onIslandEnabledChange}
              agentStatusCompletionSoundEnabled={agentStatusCompletionSoundEnabled}
              agentStatusApprovalSoundEnabled={agentStatusApprovalSoundEnabled}
              setToast={setToast}
              onStatusChangeNotificationsChange={onStatusChangeNotificationsChange}
            />
          </div>
          <div className="settings-section-panel" hidden={activeSection !== "agent-clis"}>
            <div className="settings-section-heading"><h4>Agent CLIs</h4><span>Installed coding agents</span></div>
            <AgentClisSettingsPanel active={activeSection === "agent-clis"} bridgeAvailable={bridgeAvailable} setToast={setToast} />
          </div>
          <div className="settings-section-panel" hidden={activeSection !== "extensions"}>
            <div className="settings-section-heading"><h4>Extensions</h4><span>Manage installed plugins</span></div>
            <ExtensionsSettingsPanel active={activeSection === "extensions"} setToast={setToast} />
          </div>
          <div className="settings-section-panel" hidden={activeSection !== "telegram"}>
            <div className="settings-section-heading"><h4>Telegram</h4><span>Remote control via your own bot</span></div>
            <TelegramSettingsPanel active={activeSection === "telegram"} setToast={setToast} />
          </div>
          <div className="settings-section-panel" hidden={activeSection !== "diagnostics"}>
            <div className="settings-section-heading"><h4>Diagnostics</h4><span>Inspect job queue and cache hits</span></div>
            <DiagnosticsSettingsPanel active={activeSection === "diagnostics"} setToast={setToast} />
          </div>
          <div className="settings-section-panel" hidden={activeSection !== "appearance"}>
            <div className="settings-section-heading"><h4>Appearance</h4></div>
            <AppearanceSettingsPanel appearanceTheme={appearanceTheme} setToast={setToast} onThemeChange={onThemeChange} terminalColorScheme={terminalColorScheme} terminalFontFamily={terminalFontFamily} terminalFontSize={terminalFontSize} terminalLineHeight={terminalLineHeight} onTerminalAppearanceChange={onTerminalAppearanceChange} />
          </div>
        </section>
      </div>
    </div>
  );
}

function GeneralSettingsPanel({ islandEnabled, onIslandEnabledChange, agentStatusCompletionSoundEnabled, agentStatusApprovalSoundEnabled, setToast, onStatusChangeNotificationsChange }: {
  islandEnabled: boolean;
  onIslandEnabledChange?: (enabled: boolean) => Promise<void>;
  agentStatusCompletionSoundEnabled: boolean;
  agentStatusApprovalSoundEnabled: boolean;
  setToast: (toast: Toast) => void;
  onStatusChangeNotificationsChange: (input: { completionEnabled?: boolean; approvalEnabled?: boolean }) => Promise<void>;
}) {
  const [savingIsland, setSavingIsland] = useState(false);

  async function toggleIsland() {
    if (savingIsland || !onIslandEnabledChange) return;
    setSavingIsland(true);
    try {
      await onIslandEnabledChange(!islandEnabled);
    } catch (error) {
      setToast({ tone: "error", message: asMessage(error) });
    } finally {
      setSavingIsland(false);
    }
  }

  const [savingSound, setSavingSound] = useState<AgentStatusSoundKind | null>(null);

  async function toggleSound(kind: AgentStatusSoundKind) {
    if (savingSound) return;
    const next = kind === "completion" ? !agentStatusCompletionSoundEnabled : !agentStatusApprovalSoundEnabled;
    setSavingSound(kind);
    try {
      await onStatusChangeNotificationsChange(kind === "completion" ? { completionEnabled: next } : { approvalEnabled: next });
    } catch (error) {
      setToast({ tone: "error", message: asMessage(error) });
    } finally {
      setSavingSound(null);
    }
  }

  async function previewStatusSound(kind: AgentStatusSoundKind) {
    try {
      await playAgentStatusSoundPreview(kind);
    } catch (error) {
      setToast({ tone: "error", message: asMessage(error) });
    }
  }

  return (
    <section className="workflow-panel">
      {onIslandEnabledChange ? <>
        <h5 className="settings-subsection-title">Island</h5>
        <div className="settings-toggle-row">
          <label className="checkbox-row">
            <input type="checkbox" checked={islandEnabled} disabled={savingIsland} onChange={() => void toggleIsland()} />
            <span>Enable Island notification area</span>
          </label>
        </div>
      </> : null}
      <h5 className="settings-subsection-title">Sounds</h5>
      <div className="settings-sound-controls">
        <div className="settings-toggle-row">
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={agentStatusCompletionSoundEnabled}
              disabled={savingSound !== null}
              onChange={() => void toggleSound("completion")}
            />
            <span>Play agent completion sounds</span>
          </label>
          <button aria-label="Preview agent completion sounds" className="button secondary compact settings-sound-preview-button" title="Preview agent completion sounds" type="button" onClick={() => void previewStatusSound("completion")}>
            <PlayIcon />
            <span>Preview</span>
          </button>
        </div>
        <div className="settings-toggle-row">
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={agentStatusApprovalSoundEnabled}
              disabled={savingSound !== null}
              onChange={() => void toggleSound("approval")}
            />
            <span>Play agent approval sounds</span>
          </label>
          <button aria-label="Preview agent approval sounds" className="button secondary compact settings-sound-preview-button" title="Preview agent approval sounds" type="button" onClick={() => void previewStatusSound("approval")}>
            <PlayIcon />
            <span>Preview</span>
          </button>
        </div>
      </div>
    </section>
  );
}

function TelegramSettingsPanel({ active, setToast }: { active: boolean; setToast: (toast: Toast) => void }) {
  const [view, setView] = useState<TelegramConfigView | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tokenInput, setTokenInput] = useState("");
  const [savingToken, setSavingToken] = useState(false);
  const [replacingToken, setReplacingToken] = useState(false);
  const [togglingEnabled, setTogglingEnabled] = useState(false);
  const [pairCode, setPairCode] = useState<{ code: string; expiresAt: number } | null>(null);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    const getConfig = getBridge().telegram?.getConfig;
    if (!getConfig) { setLoadError("Telegram API is not available."); return; }
    getConfig()
      .then((next) => { if (!cancelled) { setView(next); setLoadError(null); } })
      .catch((error) => { if (!cancelled) setLoadError(asMessage(error)); });
    const unsubscribe = getBridge().telegram?.onStatusChanged?.((next) => { if (!cancelled) setView(next); });
    return () => { cancelled = true; unsubscribe?.(); };
  }, [active]);

  useEffect(() => {
    if (view?.hasToken) return;
    setReplacingToken(false);
    setPairCode(null);
  }, [view?.hasToken]);

  async function toggleEnabled() {
    const setEnabled = getBridge().telegram?.setEnabled;
    if (!setEnabled || !view || togglingEnabled) return;
    setTogglingEnabled(true);
    try {
      setView(await setEnabled({ enabled: !view.enabled }));
    } catch (error) {
      setToast({ tone: "error", message: asMessage(error) });
    } finally {
      setTogglingEnabled(false);
    }
  }

  async function saveToken() {
    const setToken = getBridge().telegram?.setToken;
    if (!setToken || savingToken) return;
    setSavingToken(true);
    try {
      const result = await setToken({ token: tokenInput.trim() });
      if (result.ok) {
        setToast({ tone: "success", message: `已连接 @${result.botUsername ?? "bot"}` });
        setTokenInput("");
        setReplacingToken(false);
        setPairCode(null);
      } else {
        setToast({ tone: "error", message: result.message ?? "Token 校验失败" });
      }
      const refreshed = await getBridge().telegram?.getConfig?.();
      if (refreshed) setView(refreshed);
    } catch (error) {
      setToast({ tone: "error", message: asMessage(error) });
    } finally {
      setSavingToken(false);
    }
  }

  async function generatePairCode() {
    const generate = getBridge().telegram?.generatePairCode;
    if (!generate) return;
    try {
      setPairCode(await generate());
    } catch (error) {
      setToast({ tone: "error", message: asMessage(error) });
    }
  }

  async function revoke(telegramUserId: number) {
    const revokeUser = getBridge().telegram?.revokeUser;
    if (!revokeUser) return;
    try {
      setView(await revokeUser({ telegramUserId }));
    } catch (error) {
      setToast({ tone: "error", message: asMessage(error) });
    }
  }

  if (loadError) return <section className="workflow-panel"><div className="inline-connection-result is-error" role="status">{loadError}</div></section>;
  if (!view) return <section className="workflow-panel"><div className="form-note">Loading…</div></section>;

  const statusLabel = telegramStatusLabel(view);
  const showTokenInput = !view.hasToken || replacingToken;

  return (
    <>
      <section className="workflow-panel">
        <h5 className="settings-subsection-title">Connection</h5>
        {view.hasToken ? (
          <div className="settings-toggle-row">
            <label className="checkbox-row">
              <input type="checkbox" checked={view.enabled} disabled={togglingEnabled} onChange={() => void toggleEnabled()} />
              <span>Enable Telegram remote control</span>
            </label>
            <button className="button secondary compact" type="button" onClick={() => { setReplacingToken(true); setTokenInput(""); }}>
              Replace token
            </button>
          </div>
        ) : null}
        <div className="form-note">Status: {statusLabel}{view.botUsername ? ` · @${view.botUsername}` : ""}</div>
        {showTokenInput ? (
          <div className="settings-list-row" style={{ gap: 8, marginTop: 8 }}>
            <input
              className="text-input"
              type="password"
              placeholder={view.hasToken ? "Paste replacement BotFather token" : "Paste BotFather token"}
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              style={{ flex: 1 }}
            />
            <button className="button secondary compact" type="button" disabled={savingToken || !tokenInput.trim()} onClick={() => void saveToken()}>
              {savingToken ? "Saving…" : "Save token"}
            </button>
          </div>
        ) : null}
      </section>

      {view.hasToken ? (
        <section className="workflow-panel">
          <h5 className="settings-subsection-title">Pairing</h5>
          <div className="settings-toggle-row">
            <button className="button secondary compact" type="button" onClick={() => void generatePairCode()}>Generate pair code</button>
            {pairCode ? (
              <span className="form-note">Send to your bot: <strong>/pair {pairCode.code}</strong>（{Math.max(0, Math.round((pairCode.expiresAt - Date.now()) / 60000))} 分钟内有效）</span>
            ) : view.pairedUsers.length === 0 ? (
              <span className="form-note">No paired users yet.</span>
            ) : null}
          </div>
          {view.pairedUsers.length > 0 ? (
            <div className="settings-list">
              {view.pairedUsers.map((user) => (
                <div className="settings-list-row" key={user.telegramUserId}>
                  <span className="truncate"><strong>{user.displayName}</strong> · id {user.telegramUserId}</span>
                  <button className="button secondary compact" type="button" onClick={() => void revoke(user.telegramUserId)}>Remove</button>
                </div>
              ))}
            </div>
          ) : null}
        </section>
      ) : null}
    </>
  );
}

function telegramStatusLabel(view: TelegramConfigView): string {
  switch (view.status) {
    case "connected": return "已连接";
    case "checking": return "校验中…";
    case "error": return `错误：${view.statusMessage ?? "未知"}`;
    case "unconfigured": return "未配置 token";
    default: return "已停用";
  }
}

function DiagnosticsSettingsPanel({ active, setToast }: { active: boolean; setToast: (toast: Toast) => void }) {
  const [snapshot, setSnapshot] = useState<DiagnosticsSnapshot | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [fetchKey, setFetchKey] = useState(0);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    const read = getBridge().diagnostics?.read;
    if (!read) { setLoadError("Diagnostics API is not available."); return; }
    read()
      .then((next) => { if (!cancelled) { setSnapshot(next); setLoadError(null); } })
      .catch((error) => { if (!cancelled) setLoadError(asMessage(error)); });
    return () => { cancelled = true; };
  }, [active, fetchKey]);

  useEffect(() => {
    if (!active) return;
    return startVisibleRefreshInterval(() => {
      setFetchKey((current) => current + 1);
    }, diagnosticsRefreshIntervalMs);
  }, [active]);

  if (loadError) return <section className="workflow-panel"><div className="inline-connection-result is-error" role="status">{loadError}</div></section>;
  if (!snapshot) return <section className="workflow-panel"><div className="form-note">Loading diagnostics…</div></section>;

  const uptimeMs = Math.max(0, Date.parse(snapshot.collectedAt) - Date.parse(snapshot.processStartedAt));
  const terminalRate = uptimeMs > 0 ? (snapshot.terminalData.total / (uptimeMs / 1000)).toFixed(1) : "0";

  return (
    <>
      <section className="workflow-panel">
        <div className="panel-title-row compact-title-row">
          <h4>Core service</h4>
          <button aria-label="Refresh diagnostics" className="icon-button" type="button" onClick={() => { setFetchKey((current) => current + 1); setToast({ tone: "info", message: "Diagnostics refreshed" }); }}><RefreshIcon /></button>
        </div>
        <div className="settings-facts-grid">
          <Fact label="Process uptime" value={formatDurationLong(uptimeMs)} />
          <Fact label="Recent jobs" value={String(snapshot.recentJobs.length)} />
          <Fact label="Terminal events" value={`${snapshot.terminalData.total} (${terminalRate}/s)`} />
        </div>
      </section>
      <section className="workflow-panel">
        <div className="panel-title-row compact-title-row"><h4>Profile cache</h4></div>
        <div className="settings-facts-grid">
          <Fact label="Machine hits" value={String(snapshot.cache.machine.hits)} />
          <Fact label="Machine misses" value={String(snapshot.cache.machine.misses)} tone={snapshot.cache.machine.misses > snapshot.cache.machine.hits ? "warn" : undefined} />
          <Fact label="Project hits" value={String(snapshot.cache.project.hits)} />
          <Fact label="Project misses" value={String(snapshot.cache.project.misses)} tone={snapshot.cache.project.misses > snapshot.cache.project.hits ? "warn" : undefined} />
        </div>
      </section>
      <section className="workflow-panel">
        <div className="panel-title-row compact-title-row"><h4>Detector activity</h4></div>
        {snapshot.detectorAggregates.length === 0 ? (
          <div className="form-note">No detector runs recorded yet.</div>
        ) : (
          <div className="settings-list">
            {snapshot.detectorAggregates.map((aggregate) => (
              <div className="settings-list-row" key={aggregate.detectorKey}>
                <span className="truncate"><strong>{aggregate.detectorKey}</strong></span>
                <small className="truncate">{aggregate.runs} run{aggregate.runs === 1 ? "" : "s"} · avg {formatLatency(aggregate.avgDurationMs)}{aggregate.failureCount > 0 ? ` · ${aggregate.failureCount} failure${aggregate.failureCount === 1 ? "" : "s"}` : ""}</small>
              </div>
            ))}
          </div>
        )}
      </section>
      <section className="workflow-panel">
        <div className="panel-title-row compact-title-row"><h4>Recent jobs</h4></div>
        {snapshot.recentJobs.length === 0 ? (
          <div className="form-note">No jobs recorded yet.</div>
        ) : (
          <div className="settings-list">
            {snapshot.recentJobs.slice(0, 20).map((job) => (
              <div className={cx("settings-list-row", job.status !== "completed" && "is-warn")} key={job.id}>
                <span className="truncate"><strong>{job.kind}</strong> · {job.targetId} · {formatLatency(job.durationMs)} · {job.status}</span>
                <small className="truncate">{job.error ?? job.projectUri ?? job.finishedAt}</small>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}

function formatLatency(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return "-";
  if (ms < 1) return "<1 ms";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

function formatDurationLong(ms: number): string {
  if (ms < 1000) return "<1 s";
  const seconds = Math.floor(ms / 1000);
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  const remainSeconds = seconds % 60;
  if (minutes < 60) return `${minutes}m ${remainSeconds}s`;
  const hours = Math.floor(minutes / 60);
  const remainMinutes = minutes % 60;
  return `${hours}h ${remainMinutes}m`;
}

type AgentCliDefinition = { id: string; label: string; shortLabel: string };

const allAgentCliDefinitions: AgentCliDefinition[] = [
  { id: "claude", label: "Claude Code", shortLabel: "Cl" },
  { id: "codex", label: "Codex CLI", shortLabel: "Cx" },
  { id: "cursor", label: "Cursor CLI", shortLabel: "Cu" },
  { id: "gemini", label: "Gemini CLI", shortLabel: "G" },
  { id: "kiro", label: "Kiro CLI", shortLabel: "K" },
  { id: "reasonix", label: "Reasonix", shortLabel: "Rx" },
  { id: "qwen", label: "Qwen Code", shortLabel: "Q" },
  { id: "opencode", label: "OpenCode", shortLabel: "O" },
];


type AgentLaunchOption = { flag: string; label: string; description: string; type: "toggle" };

const agentLaunchOptions: Record<string, AgentLaunchOption[]> = {
  claude: [
    { flag: "--dangerously-skip-permissions", label: "Skip permissions", description: "Bypass all permission checks", type: "toggle" },
  ],
  codex: [
    { flag: "--yolo", label: "YOLO mode", description: "Bypass all approvals and the sandbox (use only in isolated environments)", type: "toggle" },
  ],
  cursor: [
    { flag: "--force", label: "Force allow", description: "Allow commands unless explicitly denied", type: "toggle" },
  ],
  gemini: [
    { flag: "--yolo", label: "YOLO mode", description: "Auto-approve all tool actions", type: "toggle" },
  ],
  kiro: [
    { flag: "--trust-all-tools", label: "Trust all tools", description: "Allows the model to use any tool to run commands without asking for confirmation", type: "toggle" },
  ],
  reasonix: [
    { flag: "--yolo", label: "YOLO mode", description: "Auto-approve all tool actions", type: "toggle" },
  ],
  qwen: [],
  opencode: [],
};

function AgentClisSettingsPanel({ active, bridgeAvailable, setToast }: { active: boolean; bridgeAvailable: boolean; setToast: (toast: Toast) => void }) {
  const [installedClis, setInstalledClis] = useState<AgentCli[] | null>(null);
  const [selectedId, setSelectedId] = useState<string>("claude");

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    const listClis = getBridge().agents?.listClis;
    if (!listClis) return;
    listClis()
      .then((items) => { if (!cancelled) setInstalledClis(items); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [active]);

  function refresh() {
    const listClis = getBridge().agents?.listClis;
    if (!listClis) return;
    listClis().then(setInstalledClis).catch(() => {});
  }

  const installedMap = useMemo(() => {
    const map = new Map<string, AgentCli>();
    if (installedClis) for (const cli of installedClis) map.set(cli.id, cli);
    return map;
  }, [installedClis]);

  const selectedDef = allAgentCliDefinitions.find((d) => d.id === selectedId) ?? allAgentCliDefinitions[0]!;
  const selectedInstalled = installedMap.get(selectedId) ?? null;

  return (
    <div className="agent-clis-layout">
      <div className="agent-clis-list">
        {allAgentCliDefinitions.map((def) => {
          const installed = installedMap.has(def.id);
          return (
            <button className={cx("agent-clis-list-item", selectedId === def.id && "is-selected")} key={def.id} type="button" onClick={() => setSelectedId(def.id)}>
              <AgentCliIcon agent={def as AgentCli} />
              <span>{def.label}</span>
              {installed ? <span className="agent-clis-badge is-installed">Installed</span> : <span className="agent-clis-badge is-not-installed">Not installed</span>}
            </button>
          );
        })}
      </div>
      <div className="agent-clis-detail">
        {selectedInstalled ? (
          <AgentCliDetailInstalled key={selectedInstalled.id} agent={selectedInstalled} options={agentLaunchOptions[selectedId] ?? []} />
        ) : (
          <AgentCliDetailNotInstalled def={selectedDef} bridgeAvailable={bridgeAvailable} onInstalled={refresh} setToast={setToast} />
        )}
      </div>
    </div>
  );
}

function getAgentLaunchFlags(agentId: string): string[] {
  try {
    const value = JSON.parse(localStorage.getItem(`sharkbay:agent-launch-flags:${agentId}`) ?? "[]");
    if (!Array.isArray(value)) return [];
    const validFlags = new Set((agentLaunchOptions[agentId] ?? []).map((opt) => opt.flag));
    return value.filter((flag): flag is string => typeof flag === "string" && flag.trim().length > 0 && validFlags.has(flag));
  } catch {
    return [];
  }
}

function setAgentLaunchFlags(agentId: string, flags: string[]) {
  localStorage.setItem(`sharkbay:agent-launch-flags:${agentId}`, JSON.stringify(flags));
}

async function setAgentHooksEnabled(agentId: string, enabled: boolean) {
  const set = getBridge().agents?.setHooksEnabled;
  if (!set) throw new Error("Hook settings are unavailable.");
  await set({ agentId, enabled });
}

function AgentCliDetailInstalled({ agent, options }: { agent: AgentCli; options: AgentLaunchOption[] }) {
  const [enabledFlags, setEnabledFlags] = useState<string[]>(() => getAgentLaunchFlags(agent.id));
  const sessionHooks = hasSessionHooks(agent.id);
  const [hooksEnabled, setHooksEnabled] = useState(sessionHooks);
  const [hooksBusy, setHooksBusy] = useState(sessionHooks);
  const [hooksError, setHooksError] = useState<string | null>(null);

  useEffect(() => {
    if (!sessionHooks) return;
    let cancelled = false;
    const get = getBridge().config?.get;
    if (!get) {
      setHooksBusy(false);
      return;
    }
    void get().then(config => {
      if (!cancelled) setHooksEnabled(!config.disabledSessionHooks?.includes(agent.id));
    }).catch(error => {
      if (!cancelled) setHooksError(asMessage(error));
    }).finally(() => {
      if (!cancelled) setHooksBusy(false);
    });
    return () => { cancelled = true; };
  }, [agent.id, sessionHooks]);

  function toggleFlag(flag: string) {
    setEnabledFlags((current) => {
      const next = current.includes(flag) ? current.filter((f) => f !== flag) : [...current, flag];
      setAgentLaunchFlags(agent.id, next);
      return next;
    });
  }

  async function toggleHooks() {
    const next = !hooksEnabled;
    setHooksBusy(true);
    setHooksError(null);
    try { await setAgentHooksEnabled(agent.id, next); setHooksEnabled(next); }
    catch (error) { setHooksError(asMessage(error)); }
    finally { setHooksBusy(false); }
  }

  return (
    <>
      <div className="agent-clis-detail-header">
        <AgentCliIcon agent={agent} />
        <div>
          <h4>{agent.label}</h4>
          <small>{agent.executablePath}</small>
        </div>
      </div>
      {options.length ? (
        <div className="agent-clis-options">
          <div className="agent-clis-options-title">Launch options</div>
          {options.map((opt) => (
            <label className="agent-clis-option-row" key={opt.flag}>
              <input type="checkbox" checked={enabledFlags.includes(opt.flag)} onChange={() => toggleFlag(opt.flag)} />
              <div className="agent-clis-option-info">
                <span className="agent-clis-option-label">{opt.label}</span>
                <small>{opt.description}</small>
              </div>
              <code className="agent-clis-option-flag">{opt.flag}</code>
            </label>
          ))}
        </div>
      ) : (
        <div className="form-note">No configurable launch options for this agent.</div>
      )}
      <div className="agent-clis-options">
        <div className="agent-clis-options-title">Status hooks</div>
        <label className="agent-clis-option-row">
          <input type="checkbox" checked={hooksEnabled} onChange={() => void toggleHooks()} disabled={hooksBusy || !sessionHooks} />
          <div className="agent-clis-option-info">
            <span className="agent-clis-option-label">Enable status hooks</span>
            <small>{sessionHooks
              ? agent.id === "codex"
                ? "Applies to SharkBay sessions. Review new hooks in Codex with /hooks."
                : "Automatically registered when launched from SharkBay."
              : "Not supported by this agent"}</small>
          </div>
        </label>
        {hooksError ? <div className="form-note" role="alert">{hooksError}</div> : null}
      </div>
      <AgentCliUsageSection agentId={agent.id} />
    </>
  );
}

type UsageRange = "7" | "30" | "all";

function AgentCliUsageSection({ agentId }: { agentId: string }) {
  const [range, setRange] = useState<UsageRange>("30");
  const [report, setReport] = useState<UsageReportResultView | null>(null);

  useEffect(() => {
    let cancelled = false;
    const filter: { agentId: string; startDate?: string } = { agentId };
    if (range !== "all") {
      filter.startDate = new Date(Date.now() - Number(range) * 86400000).toISOString();
    }
    window.sharkBay?.usage?.getReport?.(filter)?.then((r) => { if (!cancelled) setReport(r); });
    return () => { cancelled = true; };
  }, [agentId, range]);

  const isCredits = agentId === "kiro";
  const hasData = report && (usageTotalInput(report.totals) > 0 || report.totals.outputTokens > 0 || (report.totals.costUsd ?? 0) > 0);

  return (
    <div className="agent-clis-usage">
      <div className="agent-clis-usage-header">
        <span className="agent-clis-options-title">Usage</span>
        <div className="agent-clis-usage-range">
          {(["7", "30", "all"] as UsageRange[]).map((r) => (
            <button key={r} className={cx("agent-clis-usage-range-btn", r === range && "is-active")} type="button" onClick={() => setRange(r)}>
              {r === "all" ? "All" : `${r}d`}
            </button>
          ))}
        </div>
      </div>
      {!hasData ? (
        <div className="form-note">No usage data yet.</div>
      ) : (
        <>
          <div className="agent-clis-usage-summary">
            {isCredits ? (
              <span className="agent-clis-usage-stat"><small>Credits</small>{(report!.totals.costUsd ?? 0).toFixed(2)}</span>
            ) : (
              <>
                <span className="agent-clis-usage-stat"><small>Fresh input</small>{fmtTokens(report!.totals.inputTokens)}</span>
                <span className="agent-clis-usage-stat"><small>Output</small>{fmtTokens(report!.totals.outputTokens)}</span>
                {report!.totals.cacheCreationTokens > 0 && <span className="agent-clis-usage-stat"><small>Cache write</small>{fmtTokens(report!.totals.cacheCreationTokens)}</span>}
                {report!.totals.cacheReadTokens > 0 && <span className="agent-clis-usage-stat"><small>Cache read</small>{fmtTokens(report!.totals.cacheReadTokens)}</span>}
                <span className="agent-clis-usage-stat"><small>Total input</small>{fmtTokens(usageTotalInput(report!.totals))}</span>
              </>
            )}
          </div>
          <UsageBarChart byDay={report!.byDay} rangeDays={range === "all" ? null : Number(range)} isCredits={isCredits} />
          <UsageProjectBreakdown rows={report!.byProject} isCredits={isCredits} />
          <UsageDailyBreakdown rows={report!.byDay} isCredits={isCredits} />
        </>
      )}
    </div>
  );
}

type UsageTokenTotals = Pick<UsageGroupRowView, "inputTokens" | "outputTokens" | "cacheCreationTokens" | "cacheReadTokens" | "totalInputTokens">;

function emptyUsageGroupRow(key: string): UsageGroupRowView {
  return {
    key,
    inputTokens: 0,
    outputTokens: 0,
    cacheCreationTokens: 0,
    cacheReadTokens: 0,
    totalInputTokens: 0,
    costUsd: null,
  };
}

function usageTotalInput(row: UsageTokenTotals): number {
  return row.totalInputTokens ?? row.inputTokens + row.cacheCreationTokens + row.cacheReadTokens;
}

function usageTotalTokens(row: UsageTokenTotals): number {
  return usageTotalInput(row) + row.outputTokens;
}

function UsageBarChart({ byDay, rangeDays, isCredits }: { byDay: UsageGroupRowView[]; rangeDays: number | null; isCredits: boolean }) {
  const days = useMemo(() => {
    if (byDay.length === 0) return [];
    const earliest = new Date(byDay[byDay.length - 1]!.key).getTime();
    const now = new Date();
    const maxSpan = rangeDays != null ? rangeDays : Infinity;
    const spanStart = Math.max(earliest, now.getTime() - (maxSpan - 1) * 86400000);
    const count = Math.ceil((now.getTime() - spanStart) / 86400000) + 1;
    const map = new Map(byDay.map((d) => [d.key, d]));
    const result: UsageGroupRowView[] = [];
    for (let i = count - 1; i >= 0; i--) {
      const key = new Date(now.getTime() - i * 86400000).toISOString().slice(0, 10);
      result.push(map.get(key) ?? emptyUsageGroupRow(key));
    }
    return result;
  }, [byDay, rangeDays]);

  const maxVal = Math.max(...days.map((d) => isCredits ? (d.costUsd ?? 0) : usageTotalTokens(d)), 1);

  return (
    <div className="agent-clis-usage-chart">
      {days.map((day, i) => {
        const pct = isCredits
          ? ((day.costUsd ?? 0) / maxVal) * 100
          : (usageTotalTokens(day) / maxVal) * 100;
        const showLabel = days.length <= 10 || i === 0 || i === days.length - 1;
        return (
          <div key={day.key} className="agent-clis-usage-bar-col">
            <div className="agent-clis-usage-bar" style={{ height: `${Math.max(pct, 1)}%` }} title={`${day.key}: ${isCredits ? `${(day.costUsd ?? 0).toFixed(2)} credits` : `${usageTotalTokens(day).toLocaleString()} tokens`}`} />
            <span className="agent-clis-usage-bar-label">{showLabel ? day.key.slice(5) : "\u00A0"}</span>
          </div>
        );
      })}
    </div>
  );
}

function UsageProjectBreakdown({ rows, isCredits }: { rows: UsageGroupRowView[]; isCredits: boolean }) {
  if (rows.length === 0) return null;
  const showCacheCreation = rows.some((row) => row.cacheCreationTokens > 0);
  return (
    <div className="agent-clis-usage-breakdown">
      <small className="agent-clis-usage-breakdown-title">By project</small>
      <div className="agent-clis-usage-table-wrap">
        <table className="agent-clis-usage-table">
          <thead>
            <tr>
              <th>Project</th>
              {isCredits ? <th>Credits</th> : <><th>Fresh</th><th>Out</th>{showCacheCreation && <th>Write</th>}<th>Read</th><th>Total</th></>}
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 8).map((row) => (
              <tr key={row.key}>
                <td className="agent-clis-usage-table-label" title={row.key}>{row.key.split("/").pop()}</td>
                {isCredits ? (
                  <td className="agent-clis-usage-table-value">{(row.costUsd ?? 0).toFixed(2)}</td>
                ) : (
                  <>
                    <td className="agent-clis-usage-table-value">{fmtTokens(row.inputTokens)}</td>
                    <td className="agent-clis-usage-table-value">{fmtTokens(row.outputTokens)}</td>
                    {showCacheCreation && <td className={cx("agent-clis-usage-table-value", row.cacheCreationTokens === 0 && "is-dim")}>{row.cacheCreationTokens > 0 ? fmtTokens(row.cacheCreationTokens) : "—"}</td>}
                    <td className={cx("agent-clis-usage-table-value", row.cacheReadTokens === 0 && "is-dim")}>{row.cacheReadTokens > 0 ? fmtTokens(row.cacheReadTokens) : "—"}</td>
                    <td className="agent-clis-usage-table-value">{fmtTokens(usageTotalInput(row))}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function UsageDailyBreakdown({ rows, isCredits }: { rows: UsageGroupRowView[]; isCredits: boolean }) {
  if (rows.length === 0) return null;
  const showCacheCreation = rows.some((row) => row.cacheCreationTokens > 0);
  return (
    <div className="agent-clis-usage-breakdown">
      <small className="agent-clis-usage-breakdown-title">By day</small>
      <div className="agent-clis-usage-table-wrap">
        <table className="agent-clis-usage-table">
          <thead>
            <tr>
              <th>Date</th>
              {isCredits ? <th>Credits</th> : <><th>Fresh</th><th>Out</th>{showCacheCreation && <th>Write</th>}<th>Read</th><th>Total</th></>}
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 10).map((row) => (
              <tr key={row.key}>
                <td className="agent-clis-usage-table-label">{row.key}</td>
                {isCredits ? (
                  <td className="agent-clis-usage-table-value">{(row.costUsd ?? 0).toFixed(2)}</td>
                ) : (
                  <>
                    <td className="agent-clis-usage-table-value">{fmtTokens(row.inputTokens)}</td>
                    <td className="agent-clis-usage-table-value">{fmtTokens(row.outputTokens)}</td>
                    {showCacheCreation && <td className={cx("agent-clis-usage-table-value", row.cacheCreationTokens === 0 && "is-dim")}>{row.cacheCreationTokens > 0 ? fmtTokens(row.cacheCreationTokens) : "—"}</td>}
                    <td className={cx("agent-clis-usage-table-value", row.cacheReadTokens === 0 && "is-dim")}>{row.cacheReadTokens > 0 ? fmtTokens(row.cacheReadTokens) : "—"}</td>
                    <td className="agent-clis-usage-table-value">{fmtTokens(usageTotalInput(row))}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function fmtTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}K`;
  return String(n);
}

function AgentCliDetailNotInstalled({ def, bridgeAvailable, onInstalled, setToast }: { def: AgentCliDefinition; bridgeAvailable: boolean; onInstalled: () => void; setToast: (toast: Toast) => void }) {
  const [busy, setBusy] = useState(false);
  const [logLines, setLogLines] = useState<string[]>([]);
  const logsRef = useRef<HTMLPreElement | null>(null);

  useEffect(() => {
    if (!logsRef.current) return;
    logsRef.current.scrollTop = logsRef.current.scrollHeight;
  }, [logLines]);

  async function runInstall() {
    const listRecipes = getBridge().agents?.listInstallRecipes;
    const installTool = getBridge().agents?.installTool;
    const subscribe = getBridge().agents?.onInstallLog;
    if (!listRecipes || !installTool) { setToast({ tone: "error", message: "Install API not available." }); return; }
    setBusy(true);
    setLogLines([]);
    try {
      const recipes = await listRecipes({ targetId: "local" });
      const recipe = recipes.find((r) => r.toolId === def.id);
      if (!recipe) { setToast({ tone: "error", message: `No install recipe found for ${def.label}.` }); setBusy(false); return; }
      const unsub = subscribe?.((event) => { if (event.recipeId === recipe.id) setLogLines((c) => [...c, formatInstallLogLine(event)]); });
      const result = await installTool({ targetId: "local", recipeId: recipe.id });
      unsub?.();
      if (result.ok) { setToast({ tone: "success", message: `Installed ${def.label}` }); onInstalled(); }
      else { setToast({ tone: "error", message: `Install failed: ${result.logs.slice(-1)[0] ?? "unknown error"}` }); }
    } catch (error) { setToast({ tone: "error", message: asMessage(error) }); }
    finally { setBusy(false); }
  }

  return (
    <>
      <div className="agent-clis-detail-header">
        <AgentCliIcon agent={def as AgentCli} />
        <div>
          <h4>{def.label}</h4>
          <small>Not installed</small>
        </div>
      </div>
      <div className="agent-clis-install-prompt">
        <p>This agent CLI is not detected on your machine.</p>
        <button className="button compact" disabled={!bridgeAvailable || busy} type="button" onClick={runInstall}>{busy ? "Installing…" : `Install ${def.label}`}</button>
      </div>
      {logLines.length > 0 && <pre className="agent-clis-install-logs" ref={logsRef}>{logLines.join("\n")}</pre>}
    </>
  );
}

function ExtensionsSettingsPanel({ active, setToast }: { active: boolean; setToast: (toast: Toast) => void }) {
  const [plugins, setPlugins] = useState<PluginSummary[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    const list = getBridge().plugins?.list;
    if (!list) { setLoadError("Plugin API is not available."); return; }
    setLoadError(null);
    list()
      .then((items) => { if (!cancelled) setPlugins(items); })
      .catch((error) => { if (!cancelled) setLoadError(asMessage(error)); });
    return () => { cancelled = true; };
  }, [active]);

  async function toggle(plugin: PluginSummary) {
    const setEnabled = getBridge().plugins?.setEnabled;
    if (!setEnabled) { setToast({ tone: "error", message: "Plugin API is not available." }); return; }
    setBusyId(plugin.id);
    try {
      const next = await setEnabled({ pluginId: plugin.id, enabled: !plugin.enabled });
      setPlugins(next);
      setToast({ tone: "success", message: `${plugin.name} ${plugin.enabled ? "disabled" : "enabled"}` });
    } catch (error) {
      setToast({ tone: "error", message: asMessage(error) });
    } finally {
      setBusyId(null);
    }
  }

  if (loadError) return <section className="workflow-panel"><div className="inline-connection-result is-error" role="status">{loadError}</div></section>;
  if (!plugins) return <section className="workflow-panel"><div className="form-note">Loading plugins…</div></section>;
  if (!plugins.length) return (
    <section className="extensions-panel">
      <div className="extensions-toolbar">
        <div><h4>Extensions</h4><span>No bundled or installed plugins were found.</span></div>
        <button className="button compact" type="button" onClick={() => setToast({ tone: "info", message: "Install Extension coming soon." })}>Install Extension</button>
      </div>
      <div className="extensions-empty">No plugins found.</div>
    </section>
  );
  return (
    <section className="extensions-panel">
      <div className="extensions-toolbar">
        <div>
          <h4>Extensions</h4>
          <span>{plugins.length} plugin{plugins.length === 1 ? "" : "s"} · {plugins.filter((plugin) => plugin.enabled).length} enabled</span>
        </div>
        <button className="button compact" type="button" onClick={() => setToast({ tone: "info", message: "Install Extension coming soon." })}>Install Extension</button>
      </div>
      <div className="extensions-list">
        {plugins.map((plugin) => {
          const contributesParts = [
            plugin.contributes.machineDetectors ? `${plugin.contributes.machineDetectors} machine` : null,
            plugin.contributes.projectDetectors ? `${plugin.contributes.projectDetectors} project` : null,
            plugin.contributes.installRecipes ? `${plugin.contributes.installRecipes} install` : null,
          ].filter(Boolean);
          return (
            <div className={cx("extension-card", !plugin.enabled && "is-disabled")} key={plugin.id}>
              <div className="extension-card-main">
                <div className="extension-icon" aria-hidden="true">{plugin.name.slice(0, 1).toUpperCase()}</div>
                <div className="extension-copy">
                  <div className="extension-title-row">
                    <strong>{plugin.name}</strong>
                    <span className={cx("extension-state", plugin.enabled ? "is-enabled" : "is-disabled")}>{plugin.enabled ? "Enabled" : "Disabled"}</span>
                  </div>
                  <div className="extension-meta">
                    <span>{plugin.id}</span>
                    <span>v{plugin.version}</span>
                    <span>{plugin.publisher}</span>
                  </div>
                  <div className="extension-tags">
                    <span className="machine-tag">{plugin.source}</span>
                    {contributesParts.map((part) => <span className="extension-chip" key={part}>{part}</span>)}
                  </div>
                </div>
              </div>
              <button
                className={cx("button", "secondary", "compact")}
                disabled={busyId === plugin.id || plugin.source === "bundled" && plugin.id === "xyz.sharkbay.core"}
                title={plugin.source === "bundled" && plugin.id === "xyz.sharkbay.core" ? "Core plugin cannot be disabled" : undefined}
                type="button"
                onClick={() => void toggle(plugin)}
              >
                {busyId === plugin.id ? "Saving…" : plugin.enabled ? "Disable" : "Enable"}
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function AppearanceSettingsPanel({ appearanceTheme, setToast, onThemeChange, terminalColorScheme, terminalFontFamily, terminalFontSize, terminalLineHeight, onTerminalAppearanceChange }: {
  appearanceTheme: AppearanceTheme; setToast: (toast: Toast) => void; onThemeChange: (theme: AppearanceTheme) => Promise<void>;
  terminalColorScheme: string | null; terminalFontFamily: string | null; terminalFontSize: number | null; terminalLineHeight: number | null;
  onTerminalAppearanceChange: (opts: { colorScheme?: string | null; fontFamily?: string | null; fontSize?: number | null; lineHeight?: number | null }) => Promise<void>;
}) {
  const [subTab, setSubTab] = useState<"theme" | "color" | "font">("theme");
  const [savingTheme, setSavingTheme] = useState<AppearanceTheme | null>(null);
  const [localFont, setLocalFont] = useState(terminalFontFamily);
  const availableFonts = useMemo(() => {
    const candidates = ["SF Mono", "JetBrains Mono", "Fira Code", "Cascadia Code", "Source Code Pro", "IBM Plex Mono", "Menlo", "Consolas", "Monaco", "Ubuntu Mono", "Hack", "Inconsolata", "Courier New", "PingFang SC", "PingFang TC", "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Microsoft YaHei", "Noto Sans Mono CJK SC", "Noto Sans Mono CJK TC", "Source Han Mono", "Sarasa Mono SC", "Sarasa Mono TC", "LXGW WenKai Mono", "Maple Mono", "Maple Mono SC", "Maple Mono NF"];
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return candidates;
    const testStr = "mmmmmmmmlli1|W@#";
    const fallbacks = ["monospace", "serif", "sans-serif"];
    const fallbackWidths = fallbacks.map((fb) => { ctx.font = `72px ${fb}`; return ctx.measureText(testStr).width; });
    return candidates.filter((f) => {
      return fallbacks.some((fb, i) => { ctx.font = `72px "${f}", ${fb}`; return ctx.measureText(testStr).width !== fallbackWidths[i]; });
    });
  }, []);

  const themeDefaults: Record<AppearanceTheme, string> = { morning: "atom-one-dark", day: "nord", night: "catppuccin-mocha" };
  const activeSchemeId = terminalColorScheme ?? themeDefaults[appearanceTheme];

  async function chooseTheme(theme: AppearanceTheme) {
    if (theme === appearanceTheme || savingTheme) return;
    setSavingTheme(theme);
    try { await onThemeChange(theme); } catch (error) { setToast({ tone: "error", message: asMessage(error) }); } finally { setSavingTheme(null); }
  }

  return (
    <div className="appearance-panel">
      <div className="appearance-sub-tabs">
        <button className={cx("appearance-sub-tab", subTab === "theme" && "is-active")} type="button" onClick={() => setSubTab("theme")}>Theme</button>
        <button className={cx("appearance-sub-tab", subTab === "color" && "is-active")} type="button" onClick={() => setSubTab("color")}>Color</button>
        <button className={cx("appearance-sub-tab", subTab === "font" && "is-active")} type="button" onClick={() => setSubTab("font")}>Font</button>
      </div>

      {subTab === "theme" && (
        <div className="settings-theme-grid" role="radiogroup" aria-label="Appearance theme">
          {appearanceThemes.map((theme) => {
            const selected = theme.id === appearanceTheme;
            return (
              <button aria-checked={selected} className={cx("settings-theme-card", selected && "is-selected")} disabled={Boolean(savingTheme)} key={theme.id} role="radio" type="button" onClick={() => void chooseTheme(theme.id)}>
                <ThemePreviewSvg theme={theme.id} />
                <span className="settings-theme-label">{savingTheme === theme.id ? "Saving…" : theme.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {subTab === "color" && (
        <div className="appearance-color-layout">
          <div className="appearance-color-list">
            {terminalColorScheme && <button className="appearance-reset-btn" type="button" onClick={() => void onTerminalAppearanceChange({ colorScheme: null })}>Reset to default</button>}
            {colorSchemes.map((scheme) => {
              const isDefault = scheme.id === themeDefaults[appearanceTheme];
              const selected = scheme.id === activeSchemeId;
              return (
                <button className={cx("appearance-scheme-item", selected && "is-selected")} key={scheme.id} type="button" onClick={() => void onTerminalAppearanceChange({ colorScheme: scheme.id })}>
                  <div className="appearance-swatches">
                    <span style={{ background: scheme.theme.red }} />
                    <span style={{ background: scheme.theme.green }} />
                    <span style={{ background: scheme.theme.yellow }} />
                    <span style={{ background: scheme.theme.blue }} />
                    <span style={{ background: scheme.theme.magenta }} />
                    <span style={{ background: scheme.theme.cyan }} />
                  </div>
                  <span className="appearance-scheme-name">{scheme.name}</span>
                  {isDefault && <span className="appearance-default-badge">Default</span>}
                </button>
              );
            })}
          </div>
          <ColorSchemePreview schemeId={activeSchemeId} fontFamily={terminalFontFamily} fontSize={terminalFontSize} lineHeight={terminalLineHeight} />
        </div>
      )}

      {subTab === "font" && (
        <div className="appearance-color-layout">
          <div className="appearance-color-list">
            <div className="appearance-font-list" role="listbox" tabIndex={0} aria-activedescendant={localFont ? `font-${localFont}` : undefined} onKeyDown={(e) => {
              if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
              e.preventDefault();
              const items = ["", ...availableFonts];
              const idx = items.indexOf(localFont ?? "");
              const next = e.key === "ArrowDown" ? Math.min(idx + 1, items.length - 1) : Math.max(idx - 1, 0);
              const v = items[next] || null;
              setLocalFont(v);
              void onTerminalAppearanceChange({ fontFamily: v });
            }}>
              <button id="font-" className={cx("appearance-font-item", !localFont && "is-selected")} role="option" aria-selected={!localFont} type="button" onClick={() => { setLocalFont(null); void onTerminalAppearanceChange({ fontFamily: null }); }}>
                <span className="appearance-font-item-name">System Default</span>
              </button>
              {availableFonts.map((f) => (
                <button id={`font-${f}`} className={cx("appearance-font-item", localFont === f && "is-selected")} key={f} role="option" aria-selected={localFont === f} type="button" onClick={() => { setLocalFont(f); void onTerminalAppearanceChange({ fontFamily: f }); }}>
                  <span className="appearance-font-item-name" style={{ fontFamily: `"${f}", monospace` }}>{f}</span>
                </button>
              ))}
            </div>
          </div>
          <ColorSchemePreview schemeId={activeSchemeId} fontFamily={localFont} fontSize={null} lineHeight={null} />
        </div>
      )}
    </div>
  );
}

function ColorSchemePreview({ schemeId, fontFamily, fontSize, lineHeight }: { schemeId: string; fontFamily?: string | null; fontSize?: number | null; lineHeight?: number | null }) {
  const scheme = getColorScheme(schemeId);
  if (!scheme) return null;
  const t = scheme.theme;
  const font = fontFamily ? `"${fontFamily}", monospace` : 'ui-monospace, "SFMono-Regular", Menlo, monospace';
  const style: CSSProperties = {
    background: t.background,
    fontFamily: font,
    fontSize: `${fontSize ?? 12}px`,
    lineHeight: String(lineHeight ?? 1.2),
  };
  return (
    <div className="appearance-terminal-preview" data-font={fontFamily ?? "default"} style={style}>
      <div><span style={{ color: t.green }}>shark@bay</span><span style={{ color: t.foreground }}>:</span><span style={{ color: t.blue }}>~/projects</span><span style={{ color: t.foreground }}> $ git log --oneline -3</span></div>
      <div><span style={{ color: t.yellow }}>a1b2c3d</span><span style={{ color: t.foreground }}> feat: add appearance settings</span></div>
      <div><span style={{ color: t.yellow }}>e4f5g6h</span><span style={{ color: t.foreground }}> fix: terminal resize</span></div>
      <div><span style={{ color: t.yellow }}>i7j8k9l</span><span style={{ color: t.foreground }}> refactor: extract pty</span></div>
      <div><span style={{ color: t.foreground }}> </span></div>
      <div><span style={{ color: t.green }}>shark@bay</span><span style={{ color: t.foreground }}>:</span><span style={{ color: t.blue }}>~/projects</span><span style={{ color: t.foreground }}> $ echo </span><span style={{ color: t.red }}>&quot;error&quot;</span></div>
      <div><span style={{ color: t.magenta }}>error</span></div>
      <div><span style={{ color: t.green }}>shark@bay</span><span style={{ color: t.foreground }}>:</span><span style={{ color: t.blue }}>~/projects</span><span style={{ color: t.foreground }}> $ </span><span style={{ color: t.cyan, opacity: 0.6 }}>▌</span></div>
      <div style={{ color: t.foreground, opacity: 0.4, marginTop: 8, fontSize: "10px" }}>{font}</div>
    </div>
  );
}

function ThemePreviewSvg({ theme }: { theme: AppearanceTheme }) {
  const colors = {
    day: { bg: "#f4f1eb", panel: "#fffdfa", terminal: "#f7f1e4", border: "#dedad1", text: "#263235", textMuted: "#a09a90" },
    night: { bg: "#101719", panel: "#1a2628", terminal: "#101719", border: "#32474b", text: "#d9e5df", textMuted: "#4a5c5f" },
    morning: { bg: "#f4f1eb", panel: "#fffdfa", terminal: "#172022", border: "#dedad1", text: "#263235", textMuted: "#4a5c5f" },
  }[theme];
  return (
    <svg className="settings-theme-preview" viewBox="0 0 120 80" aria-hidden="true">
      <rect width="120" height="80" rx="4" fill={colors.bg} />
      <rect x="4" y="8" width="28" height="68" rx="3" fill={colors.panel} stroke={colors.border} strokeWidth="0.5" />
      <rect x="7" y="12" width="22" height="8" rx="1.5" fill={colors.border} />
      <rect x="7" y="23" width="22" height="8" rx="1.5" fill={colors.border} />
      <rect x="7" y="34" width="22" height="8" rx="1.5" fill={colors.border} />
      <rect x="35" y="8" width="50" height="68" rx="3" fill={colors.terminal} stroke={colors.border} strokeWidth="0.5" />
      <rect x="39" y="14" width="18" height="2" rx="1" fill={colors.textMuted} />
      <rect x="39" y="19" width="24" height="2" rx="1" fill={colors.textMuted} />
      <rect x="39" y="24" width="14" height="2" rx="1" fill={colors.textMuted} />
      <rect x="39" y="29" width="20" height="2" rx="1" fill={colors.textMuted} />
      <rect x="88" y="8" width="28" height="68" rx="3" fill={colors.panel} stroke={colors.border} strokeWidth="0.5" />
      <rect x="91" y="12" width="22" height="3" rx="1" fill={colors.border} />
      <rect x="91" y="18" width="16" height="2" rx="1" fill={colors.textMuted} />
      <rect x="91" y="23" width="19" height="2" rx="1" fill={colors.textMuted} />
      <rect x="91" y="28" width="12" height="2" rx="1" fill={colors.textMuted} />
      <rect x="91" y="33" width="17" height="2" rx="1" fill={colors.textMuted} />
      <rect x="91" y="38" width="14" height="2" rx="1" fill={colors.textMuted} />
    </svg>
  );
}

function ProjectWorkflowPanel({ configuredProjects, onRemoveProject, setToast }: {
  configuredProjects: string[]; 
  onRemoveProject: (path: string) => Promise<void>; setToast: (toast: Toast) => void;
}) {
  const [busyPath, setBusyPath] = useState<string | null>(null);
  const projectEntries = [
    ...configuredProjects.map((value) => ({ value, label: value, machine: "Local" })),
  ];

  async function remove(pathToRemove: string) {
    setBusyPath(pathToRemove);
    try { await onRemoveProject(pathToRemove); setToast({ tone: "success", message: "Project removed." }); } catch (error) { setToast({ tone: "error", message: asMessage(error) }); } finally { setBusyPath(null); }
  }

  return (
    <section className="workflow-panel">
      <div className="workflow-copy">
        <div className="eyebrow">Configured projects</div>
        <h3>Manage projects</h3>
        <p>Use the <strong>+</strong> button on the main screen to add local or remote projects.</p>
      </div>
      {projectEntries.length ? (
        <div className="root-list" aria-label="Configured projects">
          {projectEntries.map((project) => (
            <div className="root-row" key={project.value}>
              <span className="truncate" title={project.value}>{project.label}</span>
              <span className="machine-tag">{project.machine}</span>
              <button className="button secondary compact" disabled={busyPath === project.value} type="button" onClick={() => void remove(project.value)}>Remove</button>
            </div>
          ))}
        </div>
      ) : (
        <p style={{ padding: "0 16px 16px", opacity: 0.6, fontSize: "13px" }}>No projects configured yet.</p>
      )}
    </section>
  );
}



function SettingsStatusPanel({ candidates, scanErrors }: { candidates: ProjectCandidate[]; scanErrors: string[] }) {
  return (
    <section className="workflow-panel settings-status-panel">
      <div className="settings-facts-grid">
        <Fact label="Projects" value={String(candidates.length)} />
        <Fact label="Issues" value={String(scanErrors.length)} tone={scanErrors.length ? "warn" : undefined} />
      </div>
      {scanErrors.length ? (
        <section className="subpanel settings-list-panel"><h4>Scan issues</h4><div className="settings-list">{scanErrors.map((error) => (<div className="settings-list-row" key={error}><span className="truncate">{error}</span></div>))}</div></section>
      ) : null}
      {!scanErrors.length ? (<div className="empty-state compact-title-row"><strong>No issues</strong><span>Settings status is clear.</span></div>) : null}
    </section>
  );
}

function Fact({ label, value, tone }: { label: string; value: string; tone?: "warn" }) {
  return <div className={cx("fact", tone === "warn" && "is-warn")}><span>{label}</span><strong>{value}</strong></div>;
}

function ArrowLeftIcon() {
  return <svg aria-hidden="true" fill="none" height="16" viewBox="0 0 24 24" width="16"><path d="m15 18-6-6 6-6" /></svg>;
}

function ArrowRightIcon() {
  return <svg aria-hidden="true" fill="none" height="16" viewBox="0 0 24 24" width="16"><path d="m9 18 6-6-6-6" /></svg>;
}

function PlusIcon() {
  return <svg aria-hidden="true" fill="none" height="16" viewBox="0 0 24 24" width="16"><path d="M12 5v14" /><path d="M5 12h14" /></svg>;
}

function PlayIcon() {
  return <svg aria-hidden="true" fill="currentColor" height="16" viewBox="0 0 24 24" width="16"><path d="M8 5.14v13.72L18.8 12 8 5.14z" /></svg>;
}

function RefreshIcon() {
  return <svg aria-hidden="true" fill="none" height="16" viewBox="0 0 24 24" width="16"><path d="M21 12a9 9 0 1 1-2.64-6.36" /><path d="M21 3v6h-6" /></svg>;
}

function GlobeIcon() {
  return <svg aria-hidden="true" fill="none" height="16" viewBox="0 0 24 24" width="16"><circle cx="12" cy="12" r="10" /><path d="M2 12h20" /><path d="M12 2a15.3 15.3 0 0 1 0 20" /><path d="M12 2a15.3 15.3 0 0 0 0 20" /></svg>;
}

function SettingsGearIcon() {
  return <svg aria-hidden="true" fill="none" height="18" viewBox="0 0 24 24" width="18"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" /><circle cx="12" cy="12" r="3" /></svg>;
}

function SunIcon() {
  return <svg aria-hidden="true" fill="none" height="18" viewBox="0 0 24 24" width="18"><circle cx="12" cy="12" r="4" /><path d="M12 2v2" /><path d="M12 20v2" /><path d="m4.93 4.93 1.41 1.41" /><path d="m17.66 17.66 1.41 1.41" /><path d="M2 12h2" /><path d="M20 12h2" /><path d="m6.34 17.66-1.41 1.41" /><path d="m19.07 4.93-1.41 1.41" /></svg>;
}

function PuzzleIcon() {
  return <svg aria-hidden="true" fill="none" height="18" viewBox="0 0 24 24" width="18"><path d="M19.439 7.85c-.049.322.059.648.289.878l1.568 1.568c.47.47.706 1.087.706 1.704s-.235 1.233-.706 1.704l-1.611 1.611a.98.98 0 0 1-.837.276c-.47-.07-.802-.48-.968-.925a2.501 2.501 0 1 0-3.214 3.214c.446.166.855.497.925.968a.979.979 0 0 1-.276.837l-1.61 1.61a2.404 2.404 0 0 1-1.705.707 2.402 2.402 0 0 1-1.704-.706l-1.568-1.568a1.026 1.026 0 0 0-.877-.29c-.493.074-.84.504-1.02.968a2.5 2.5 0 1 1-3.237-3.237c.464-.18.894-.527.967-1.02a1.026 1.026 0 0 0-.289-.877l-1.568-1.568A2.402 2.402 0 0 1 1.998 12c0-.617.236-1.234.706-1.704L4.23 8.77c.24-.24.581-.353.917-.303.515.077.877.528 1.073 1.01a2.5 2.5 0 1 0 3.259-3.259c-.482-.196-.933-.558-1.01-1.073-.05-.336.062-.676.303-.917l1.525-1.525A2.402 2.402 0 0 1 12 2c.617 0 1.234.236 1.704.706l1.568 1.568c.23.23.556.338.877.29.493-.074.84-.504 1.02-.969a2.5 2.5 0 1 1 3.237 3.237c-.464.18-.894.527-.967 1.02Z" /></svg>;
}

function ActivityIcon() {
  return <svg aria-hidden="true" fill="none" height="18" viewBox="0 0 24 24" width="18"><path d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2" /></svg>;
}

function ServerIcon() {
  return <svg aria-hidden="true" fill="none" height="18" viewBox="0 0 24 24" width="18"><rect width="20" height="8" x="2" y="2" rx="2" ry="2" /><rect width="20" height="8" x="2" y="14" rx="2" ry="2" /><line x1="6" x2="6.01" y1="6" y2="6" /><line x1="6" x2="6.01" y1="18" y2="18" /></svg>;
}

function TerminalIcon() {
  return <svg aria-hidden="true" fill="none" height="18" viewBox="0 0 24 24" width="18"><polyline points="4 17 10 11 4 5" /><line x1="12" x2="20" y1="19" y2="19" /></svg>;
}

function TelegramIcon() {
  return <svg aria-hidden="true" fill="none" height="18" viewBox="0 0 24 24" width="18"><path d="M21.5 3.5 10.8 14.2" /><path d="m21.5 3.5-6.8 17-3.9-6.3-6.3-3.9 17-6.8Z" /></svg>;
}

function InstallAgentDialog({ targetId, targetLabel, installedAgentIds, onClose, onInstalled, setToast }: {
  targetId: string;
  targetLabel: string;
  installedAgentIds: string[];
  onClose: () => void;
  onInstalled: () => void;
  setToast: (toast: Toast) => void;
}) {
  const [recipes, setRecipes] = useState<InstallRecipe[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedRecipeId, setSelectedRecipeId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<InstallToolResult | null>(null);
  const [liveLogLines, setLiveLogLines] = useState<string[]>([]);
  const logsRef = useRef<HTMLPreElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    const list = getBridge().agents?.listInstallRecipes;
    if (!list) { setLoadError("Install recipes are not available."); return; }
    list({ targetId })
      .then((items) => { if (!cancelled) setRecipes(items); })
      .catch((error) => { if (!cancelled) setLoadError(asMessage(error)); });
    return () => { cancelled = true; };
  }, [targetId]);

  useEffect(() => {
    const subscribe = getBridge().agents?.onInstallLog;
    if (!subscribe || !selectedRecipeId) return;
    const unsubscribe = subscribe((event) => {
      if (event.targetId !== targetId || event.recipeId !== selectedRecipeId) return;
      setLiveLogLines((current) => [...current, formatInstallLogLine(event)]);
    });
    return unsubscribe;
  }, [targetId, selectedRecipeId]);

  useEffect(() => {
    if (!logsRef.current) return;
    logsRef.current.scrollTop = logsRef.current.scrollHeight;
  }, [liveLogLines]);

  const installedSet = useMemo(() => new Set(installedAgentIds), [installedAgentIds]);
  const visibleRecipes = recipes?.filter((recipe) => !installedSet.has(recipe.toolId)) ?? null;
  const selectedRecipe = recipes?.find((recipe) => recipe.id === selectedRecipeId) ?? null;
  const hasStreamedLogs = liveLogLines.length > 0;
  const displayLogs = hasStreamedLogs ? liveLogLines.join("\n") : result?.logs.join("\n") ?? "";

  async function runInstall(recipe: InstallRecipe) {
    const installTool = getBridge().agents?.installTool;
    if (!installTool) { setToast({ tone: "error", message: "Install tool API is not available." }); return; }
    setBusy(true);
    setResult(null);
    setLiveLogLines([]);
    try {
      const next = await installTool({ targetId, recipeId: recipe.id });
      setResult(next);
      if (next.ok) {
        setToast({ tone: "success", message: `Installed ${recipe.toolId}` });
        onInstalled();
      } else {
        setToast({ tone: "error", message: next.error ?? "Install failed" });
      }
    } catch (error) {
      setToast({ tone: "error", message: asMessage(error) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
      <section aria-modal="true" className="modal-panel install-agent-dialog" role="dialog" aria-labelledby="install-agent-dialog-title">
        <div className="modal-header install-agent-header">
          <div>
            <h3 id="install-agent-dialog-title">Install agent CLI</h3>
            <p>Target: {targetLabel}</p>
          </div>
          <button aria-label="Close" className="icon-button" disabled={busy} type="button" onClick={onClose}><svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg></button>
        </div>
        <div className="install-agent-body">
          <aside className="install-agent-sidebar">
            <div className="install-agent-section-title">
              <span>Available</span>
              <strong>{visibleRecipes?.length ?? 0}</strong>
            </div>
            {loadError ? (
              <div className="inline-connection-result is-error" role="status">{loadError}</div>
            ) : !recipes ? (
              <div className="install-agent-empty">Loading install recipes...</div>
            ) : !visibleRecipes?.length ? (
              <div className="install-agent-empty">All agents installed.</div>
            ) : (
              <div className="install-agent-recipe-list">
                {visibleRecipes.map((recipe) => (
                  <button className={cx("install-agent-recipe", selectedRecipeId === recipe.id && "is-selected")} key={recipe.id} type="button" onClick={() => setSelectedRecipeId(recipe.id)}>
                    <strong>{recipe.toolId}</strong>
                    <span>{recipe.label}</span>
                  </button>
                ))}
              </div>
            )}
          </aside>
          <div className="install-agent-detail">
            {!recipes ? (
              <div className="install-agent-empty">Preparing installer...</div>
            ) : !visibleRecipes?.length ? (
              <div className="install-agent-complete">
                <strong>All agents installed</strong>
                <span>No additional install recipes apply to this target.</span>
              </div>
            ) : !selectedRecipe ? (
              <div className="install-agent-empty">Select an agent recipe to review before installing.</div>
            ) : (
              <>
                <div className="install-agent-selected">
                  <div>
                    <span>Agent</span>
                    <strong>{selectedRecipe.toolId}</strong>
                  </div>
                  <div>
                    <span>Recipe</span>
                    <strong>{selectedRecipe.label}</strong>
                  </div>
                </div>
                <div className="install-agent-command">
                  <span>Command plan</span>
                  <pre>{describeRecipeSteps(selectedRecipe)}</pre>
                </div>
                {busy || result || hasStreamedLogs ? (
                  <div className={cx("install-agent-log", result && (result.ok ? "is-success" : "is-error"))}>
                    <span>Install log</span>
                    <pre ref={logsRef}>
                      {displayLogs || (busy ? "Starting..." : result?.ok ? "Installed." : result?.error ?? "Install failed.")}
                    </pre>
                  </div>
                ) : null}
              </>
            )}
          </div>
        </div>
        <div className="install-agent-actions">
          <button className="button secondary" disabled={busy} type="button" onClick={onClose}>{result?.ok ? "Close" : "Cancel"}</button>
          {selectedRecipe && !result?.ok ? (
            <button className="button" disabled={busy} type="button" onClick={() => void runInstall(selectedRecipe)}>{busy ? "Installing..." : "Install"}</button>
          ) : result?.ok ? (
            <button className="button" type="button" onClick={onClose}>Done</button>
          ) : null}
        </div>
      </section>
    </div>
  );
}

function formatInstallLogLine(event: InstallLogEvent): string {
  if (event.stream === "stderr") return `! ${event.line}`;
  return event.line;
}

function describeRecipeSteps(recipe: InstallRecipe): string {
  return recipe.steps.map((step) => {
    if (step.kind === "command") return `$ ${step.command}${step.requiresSudo ? "  # requires sudo" : ""}`;
    if (step.kind === "openUrl") return `open ${step.url}`;
    return step.markdown;
  }).join("\n");
}

function AgentCliIcon({ agent }: { agent: AgentCli }) {
  if (agent.id === "codex") return <CodexIcon />;
  if (agent.id === "claude") return <ClaudeCodeIcon />;
  if (agent.id === "gemini") return <GeminiCliIcon />;
  if (agent.id === "kiro") return <KiroIcon />;
  if (agent.id === "reasonix") return <ReasonixIcon />;
  if (agent.id === "qwen") return <QwenIcon />;
  if (agent.id === "opencode") return <OpenCodeIcon />;
  if (agent.id === "cursor") return <CursorIcon />;
  return <span aria-hidden="true" className="agent-cli-monogram">{agent.shortLabel}</span>;
}

// Agent logo paths use recognizable product marks; session cards use colored variants
// while toolbar and settings icons stay monochrome through AgentCliIcon.
function AgentLogoIcon({ agentId, fallback, size = 16 }: { agentId: string; fallback?: string; size?: number }) {
  const normalized = agentId.trim().toLowerCase();
  if (normalized === "codex") return <CodexLogoColorIcon size={size} />;
  if (normalized === "claude") return <ClaudeCodeLogoColorIcon size={size} />;
  if (normalized === "gemini") return <GeminiCliLogoColorIcon size={size} />;
  if (normalized === "kiro") return <KiroLogoColorIcon size={size} />;
  if (normalized === "reasonix") return <ReasonixLogoColorIcon size={size} />;
  if (normalized === "qwen") return <QwenLogoColorIcon size={size} />;
  if (normalized === "opencode") return <OpenCodeLogoColorIcon size={size} />;
  if (normalized === "cursor") return <CursorLogoColorIcon size={size} />;
  return (
    <span aria-hidden="true" className="agent-logo-monogram" style={{ width: size, height: size }}>
      {(fallback || agentId).slice(0, 2).toUpperCase()}
    </span>
  );
}

function CodexLogoColorIcon({ size }: { size: number }) {
  return (
    <svg aria-hidden="true" className="agent-logo-icon" fillRule="evenodd" height={size} viewBox="0 0 24 24" width={size}>
      <defs>
        <linearGradient id="codex-logo-gradient" x1="12" x2="12" y1="0" y2="24" gradientUnits="userSpaceOnUse">
          <stop stopColor="#B7A4FF" />
          <stop offset="0.54" stopColor="#6488FF" />
          <stop offset="1" stopColor="#3836F5" />
        </linearGradient>
      </defs>
      <path clipRule="evenodd" d="M8.086.457a6.105 6.105 0 013.046-.415c1.333.153 2.521.72 3.564 1.7a.117.117 0 00.107.029c1.408-.346 2.762-.224 4.061.366l.063.03.154.076c1.357.703 2.33 1.77 2.918 3.198.278.679.418 1.388.421 2.126a5.655 5.655 0 01-.18 1.631.167.167 0 00.04.155 5.982 5.982 0 011.578 2.891c.385 1.901-.01 3.615-1.183 5.14l-.182.22a6.063 6.063 0 01-2.934 1.851.162.162 0 00-.108.102c-.255.736-.511 1.364-.987 1.992-1.199 1.582-2.962 2.462-4.948 2.451-1.583-.008-2.986-.587-4.21-1.736a.145.145 0 00-.14-.032c-.518.167-1.04.191-1.604.185a5.924 5.924 0 01-2.595-.622 6.058 6.058 0 01-2.146-1.781c-.203-.269-.404-.522-.551-.821a7.74 7.74 0 01-.495-1.283 6.11 6.11 0 01-.017-3.064.166.166 0 00.008-.074.115.115 0 00-.037-.064 5.958 5.958 0 01-1.38-2.202 5.196 5.196 0 01-.333-1.589 6.915 6.915 0 01.188-2.132c.45-1.484 1.309-2.648 2.577-3.493.282-.188.55-.334.802-.438.286-.12.573-.22.861-.304a.129.129 0 00.087-.087A6.016 6.016 0 015.635 2.31C6.315 1.464 7.132.846 8.086.457zm-.804 7.85a.848.848 0 00-1.473.842l1.694 2.965-1.688 2.848a.849.849 0 001.46.864l1.94-3.272a.849.849 0 00.007-.854l-1.94-3.393zm5.446 6.24a.849.849 0 000 1.695h4.848a.849.849 0 000-1.696h-4.848z" fill="url(#codex-logo-gradient)" />
    </svg>
  );
}

function ClaudeCodeLogoColorIcon({ size }: { size: number }) {
  return (
    <svg aria-hidden="true" className="agent-logo-icon" fillRule="evenodd" height={size} viewBox="0 0 24 24" width={size}>
      <path clipRule="evenodd" d="M20.998 10.949H24v3.102h-3v3.028h-1.487V20H18v-2.921h-1.487V20H15v-2.921H9V20H7.488v-2.921H6V20H4.487v-2.921H3V14.05H0V10.95h3V5h17.998v5.949zM6 10.949h1.488V8.102H6v2.847zm10.51 0H18V8.102h-1.49v2.847z" fill="#D97745" />
    </svg>
  );
}

function GeminiCliLogoColorIcon({ size }: { size: number }) {
  return (
    <svg aria-hidden="true" className="agent-logo-icon" fillRule="evenodd" height={size} viewBox="0 0 24 24" width={size}>
      <path d="M16.793 10.358v3.867L7.236 18.82v-2.8l7.751-3.728-7.75-3.728V5.763l9.556 4.595z" fill="#4285F4" />
      <path clipRule="evenodd" d="M19.608 0A4.392 4.392 0 0124 4.392v15.216A4.392 4.392 0 0119.608 24H4.392A4.392 4.392 0 010 19.608V4.392A4.392 4.392 0 014.392 0h15.216zM4.26 1.444A2.816 2.816 0 001.444 4.26v15.48a2.816 2.816 0 002.816 2.816h15.48a2.816 2.816 0 002.816-2.816V4.26a2.816 2.816 0 00-2.816-2.816H4.26z" fill="#34A853" />
    </svg>
  );
}

function KiroLogoColorIcon({ size }: { size: number }) {
  return (
    <svg aria-hidden="true" className="agent-logo-icon" height={size} viewBox="230 150 740 900" width={size}>
      <path d="M398.554 818.914C316.315 1001.03 491.477 1046.74 620.672 940.156C658.687 1059.66 801.052 970.473 852.234 877.795C964.787 673.567 919.318 465.357 907.64 422.374C827.637 129.443 427.623 128.946 358.8 423.865C342.651 475.544 342.402 534.18 333.458 595.051C328.986 625.86 325.507 645.488 313.83 677.785C306.873 696.424 297.68 712.819 282.773 740.645C259.915 783.881 269.604 867.113 387.87 823.883L399.051 818.914H398.554Z" fill="#7C3AED" />
      <path d="M636.123 549.353C603.328 549.353 598.359 510.097 598.359 486.742C598.359 465.623 602.086 448.977 609.293 438.293C615.504 428.852 624.697 424.131 636.123 424.131C647.555 424.131 657.492 428.852 664.447 438.541C672.398 449.474 676.623 466.12 676.623 486.742C676.623 525.998 661.471 549.353 636.375 549.353H636.123Z" fill="#FFFFFF" />
      <path d="M771.24 549.353C738.445 549.353 733.477 510.097 733.477 486.742C733.477 465.623 737.203 448.977 744.41 438.293C750.621 428.852 759.814 424.131 771.24 424.131C782.672 424.131 792.609 428.852 799.564 438.541C807.516 449.474 811.74 466.12 811.74 486.742C811.74 525.998 796.588 549.353 771.492 549.353H771.24Z" fill="#FFFFFF" />
    </svg>
  );
}

function ReasonixLogoColorIcon({ size }: { size: number }) {
  return (
    <svg aria-hidden="true" className="agent-logo-icon" height={size} viewBox="245 70 235 245" width={size}>
      <ReasonixMark fill="#0153E5" />
    </svg>
  );
}

function QwenLogoColorIcon({ size }: { size: number }) {
  return (
    <svg aria-hidden="true" className="agent-logo-icon" fillRule="evenodd" height={size} viewBox="0 0 24 24" width={size}>
      <path d="M12.604 1.34c.393.69.784 1.382 1.174 2.075a.18.18 0 00.157.091h5.552c.174 0 .322.11.446.327l1.454 2.57c.19.337.24.478.024.837-.26.43-.513.864-.76 1.3l-.367.658c-.106.196-.223.28-.04.512l2.652 4.637c.172.301.111.494-.043.77-.437.785-.882 1.564-1.335 2.34-.159.272-.352.375-.68.37-.777-.016-1.552-.01-2.327.016a.099.099 0 00-.081.05 575.097 575.097 0 01-2.705 4.74c-.169.293-.38.363-.725.364-.997.003-2.002.004-3.017.002a.537.537 0 01-.465-.271l-1.335-2.323a.09.09 0 00-.083-.049H4.982c-.285.03-.553-.001-.805-.092l-1.603-2.77a.543.543 0 01-.002-.54l1.207-2.12a.198.198 0 000-.197 550.951 550.951 0 01-1.875-3.272l-.79-1.395c-.16-.31-.173-.496.095-.965.465-.813.927-1.625 1.387-2.436.132-.234.304-.334.584-.335a338.3 338.3 0 012.589-.001.124.124 0 00.107-.063l2.806-4.895a.488.488 0 01.422-.246c.524-.001 1.053 0 1.583-.006L11.704 1c.341-.003.724.032.9.34zm-3.432.403a.06.06 0 00-.052.03L6.254 6.788a.157.157 0 01-.135.078H3.253c-.056 0-.07.025-.041.074l5.81 10.156c.025.042.013.062-.034.063l-2.795.015a.218.218 0 00-.2.116l-1.32 2.31c-.044.078-.021.118.068.118l5.716.008c.046 0 .08.02.104.061l1.403 2.454c.046.081.092.082.139 0l5.006-8.76.783-1.382a.055.055 0 01.096 0l1.424 2.53a.122.122 0 00.107.062l2.763-.02a.04.04 0 00.035-.02.041.041 0 000-.04l-2.9-5.086a.108.108 0 010-.113l.293-.507 1.12-1.977c.024-.041.012-.062-.035-.062H9.2c-.059 0-.073-.026-.043-.077l1.434-2.505a.107.107 0 000-.114L9.225 1.774a.06.06 0 00-.053-.031zm6.29 8.02c.046 0 .058.02.034.06l-.832 1.465-2.613 4.585a.056.056 0 01-.05.029.058.058 0 01-.05-.029L8.498 9.841c-.02-.034-.01-.052.028-.054l.216-.012 6.722-.012z" fill="#615CED" />
    </svg>
  );
}

function OpenCodeLogoColorIcon({ size }: { size: number }) {
  return (
    <svg aria-hidden="true" className="agent-logo-icon" fillRule="evenodd" height={size} viewBox="0 0 24 24" width={size}>
      <path d="M16 6H8v12h8V6zm4 16H4V2h16v20z" fill="#111827" />
      <path d="M10 8h4v8h-4V8z" fill="#F59E0B" />
    </svg>
  );
}

function CursorLogoColorIcon({ size }: { size: number }) {
  return (
    <svg aria-hidden="true" className="agent-logo-icon" fillRule="evenodd" height={size} viewBox="0 0 24 24" width={size}>
      <path d="M22.106 5.68L12.5.135a.998.998 0 00-.998 0L1.893 5.68a.84.84 0 00-.419.726v11.186c0 .3.16.577.42.727l9.607 5.547a.999.999 0 00.998 0l9.608-5.547a.84.84 0 00.42-.727V6.407a.84.84 0 00-.42-.726zm-.603 1.176L12.228 22.92c-.063.108-.228.064-.228-.061V12.34a.59.59 0 00-.295-.51l-9.11-5.26c-.107-.062-.063-.228.062-.228h18.55c.264 0 .428.286.296.514z" fill="currentColor" />
    </svg>
  );
}

function CodexIcon() {
  return (
    <svg aria-hidden="true" fill="currentColor" fillRule="evenodd" height="16" viewBox="0 0 24 24" width="16">
      <path clipRule="evenodd" d="M8.086.457a6.105 6.105 0 013.046-.415c1.333.153 2.521.72 3.564 1.7a.117.117 0 00.107.029c1.408-.346 2.762-.224 4.061.366l.063.03.154.076c1.357.703 2.33 1.77 2.918 3.198.278.679.418 1.388.421 2.126a5.655 5.655 0 01-.18 1.631.167.167 0 00.04.155 5.982 5.982 0 011.578 2.891c.385 1.901-.01 3.615-1.183 5.14l-.182.22a6.063 6.063 0 01-2.934 1.851.162.162 0 00-.108.102c-.255.736-.511 1.364-.987 1.992-1.199 1.582-2.962 2.462-4.948 2.451-1.583-.008-2.986-.587-4.21-1.736a.145.145 0 00-.14-.032c-.518.167-1.04.191-1.604.185a5.924 5.924 0 01-2.595-.622 6.058 6.058 0 01-2.146-1.781c-.203-.269-.404-.522-.551-.821a7.74 7.74 0 01-.495-1.283 6.11 6.11 0 01-.017-3.064.166.166 0 00.008-.074.115.115 0 00-.037-.064 5.958 5.958 0 01-1.38-2.202 5.196 5.196 0 01-.333-1.589 6.915 6.915 0 01.188-2.132c.45-1.484 1.309-2.648 2.577-3.493.282-.188.55-.334.802-.438.286-.12.573-.22.861-.304a.129.129 0 00.087-.087A6.016 6.016 0 015.635 2.31C6.315 1.464 7.132.846 8.086.457zm-.804 7.85a.848.848 0 00-1.473.842l1.694 2.965-1.688 2.848a.849.849 0 001.46.864l1.94-3.272a.849.849 0 00.007-.854l-1.94-3.393zm5.446 6.24a.849.849 0 000 1.695h4.848a.849.849 0 000-1.696h-4.848z" />
    </svg>
  );
}

function ClaudeCodeIcon() {
  return (
    <svg aria-hidden="true" fill="currentColor" fillRule="evenodd" height="16" viewBox="0 0 24 24" width="16">
      <path clipRule="evenodd" d="M20.998 10.949H24v3.102h-3v3.028h-1.487V20H18v-2.921h-1.487V20H15v-2.921H9V20H7.488v-2.921H6V20H4.487v-2.921H3V14.05H0V10.95h3V5h17.998v5.949zM6 10.949h1.488V8.102H6v2.847zm10.51 0H18V8.102h-1.49v2.847z" />
    </svg>
  );
}

function GeminiCliIcon() {
  return (
    <svg aria-hidden="true" fill="currentColor" fillRule="evenodd" height="16" viewBox="0 0 24 24" width="16">
      <path d="M16.793 10.358v3.867L7.236 18.82v-2.8l7.751-3.728-7.75-3.728V5.763l9.556 4.595z" />
      <path clipRule="evenodd" d="M19.608 0A4.392 4.392 0 0124 4.392v15.216A4.392 4.392 0 0119.608 24H4.392A4.392 4.392 0 010 19.608V4.392A4.392 4.392 0 014.392 0h15.216zM4.26 1.444A2.816 2.816 0 001.444 4.26v15.48a2.816 2.816 0 002.816 2.816h15.48a2.816 2.816 0 002.816-2.816V4.26a2.816 2.816 0 00-2.816-2.816H4.26z" />
    </svg>
  );
}

function KiroIcon() {
  return (
    <svg aria-hidden="true" fill="currentColor" height="16" viewBox="230 150 740 900" width="16">
      <path d="M398.554 818.914C316.315 1001.03 491.477 1046.74 620.672 940.156C658.687 1059.66 801.052 970.473 852.234 877.795C964.787 673.567 919.318 465.357 907.64 422.374C827.637 129.443 427.623 128.946 358.8 423.865C342.651 475.544 342.402 534.18 333.458 595.051C328.986 625.86 325.507 645.488 313.83 677.785C306.873 696.424 297.68 712.819 282.773 740.645C259.915 783.881 269.604 867.113 387.87 823.883L399.051 818.914H398.554Z" />
      <path d="M636.123 549.353C603.328 549.353 598.359 510.097 598.359 486.742C598.359 465.623 602.086 448.977 609.293 438.293C615.504 428.852 624.697 424.131 636.123 424.131C647.555 424.131 657.492 428.852 664.447 438.541C672.398 449.474 676.623 466.12 676.623 486.742C676.623 525.998 661.471 549.353 636.375 549.353H636.123Z" />
      <path d="M771.24 549.353C738.445 549.353 733.477 510.097 733.477 486.742C733.477 465.623 737.203 448.977 744.41 438.293C750.621 428.852 759.814 424.131 771.24 424.131C782.672 424.131 792.609 428.852 799.564 438.541C807.516 449.474 811.74 466.12 811.74 486.742C811.74 525.998 796.588 549.353 771.492 549.353H771.24Z" />
    </svg>
  );
}

function ReasonixIcon() {
  return (
    <svg aria-hidden="true" height="16" viewBox="245 70 235 245" width="16">
      <ReasonixMark fill="currentColor" />
    </svg>
  );
}

function ReasonixMark({ fill }: { fill: string }) {
  return (
    <>
      <path d="M369.75,185.3c2.09,1.76,4.98,2.41,7.95,1.06,1.18-.54,1.96-1.91,1.47-3.25-3.92-10.71-14.97-18.54-19.38-12.48-.54.74-.52,1.7-.11,2.29.32.47.97.57,1.82.4,2.68-.56,6.02,1.31,5.7,4.3-.33,3.12.3,5.79,2.56,7.69Z" fill={fill} />
      <path d="M434.28,204.78c10.12-11.32,16.46-25.01,18.67-40.07,5.04-32.93-11.31-63.01-42.11-75.75-10.83-4.35-21.95-6.2-33.76-6.09l-114.5.03v219.42s56.29-.04,56.29-.04v-77.17c-1.86-.69-3.15-1.27-3.15-1.27-12.24-5.59-21.6-15.29-26.74-27.44-6.56-15.51-4.54-32.9,5.78-46.12,10.28-12.84,24.31-16.92,40.41-14.67,5.95.83,12.3-6.15,24.4-4.81.81.09,1.63.7,1.71,1.18.28,1.65-4.4,2.54-4.4,7.05,0,1.9.85,4.1,2.65,5.36,6.17,4.33,11.51,9.19,17.1,14.22,2.72,2.44,11.93,9.31,14.27,3.72,1.37-3.26,2.27-6.68,3.18-10.15.45-1.72-.5-2.74-1.89-3.56-9.5-5.63-13.08-17.35-9.37-27.74.36-1,1.29-1.49,2.08-1.52,3.19-.14,1.49,5.78,9.38,8.21,7.49,2.31,7.71,8.53,11.35,6.05,8.48-5.78,11.54-1.05,19.41-8.46.81-.76,2.2-.82,3.04-.23.52.36.97,1.29.93,2.38-.23,6.26-2.67,12.24-6.95,16.84-8.09,8.69-14.89,4.53-15.33,10.62-1.29,17.86-7.13,35.69-19.81,48.66-.41.42-.65,1.01-.58,1.41.07.42.57.83,1.12,1.01l10.68,3.63c1.51.51,2.6,1.87,2.41,3.31-.17,1.26-1.17,2.37-2.61,2.85-7.84,2.59-16.26,2.14-24.24-.27-10.56,8.89-23.54,13.48-37.68,12.93l20.53,28.34,33.49,45.73,66.85-.09-56.68-76.53c13.19-3.89,24.78-10.87,34.07-20.94Z" fill={fill} />
      <circle cx="362.14" cy="177.19" fill={fill} r="1.58" />
      <path d="M300.31,167.85c-3.53.43-5.65,2.96-5.31,6.74,2.39,26.35,26.7,47.92,53.94,42.72,5.8-1.11,11.08-3.41,15.36-7.74-9.27-7.98-13.79-16.12-21.41-24.13-10.91-11.47-26.43-19.54-42.58-17.59Z" fill={fill} />
    </>
  );
}

function QwenIcon() {
  return (
    <svg aria-hidden="true" fill="currentColor" fillRule="evenodd" height="16" viewBox="0 0 24 24" width="16">
      <path d="M12.604 1.34c.393.69.784 1.382 1.174 2.075a.18.18 0 00.157.091h5.552c.174 0 .322.11.446.327l1.454 2.57c.19.337.24.478.024.837-.26.43-.513.864-.76 1.3l-.367.658c-.106.196-.223.28-.04.512l2.652 4.637c.172.301.111.494-.043.77-.437.785-.882 1.564-1.335 2.34-.159.272-.352.375-.68.37-.777-.016-1.552-.01-2.327.016a.099.099 0 00-.081.05 575.097 575.097 0 01-2.705 4.74c-.169.293-.38.363-.725.364-.997.003-2.002.004-3.017.002a.537.537 0 01-.465-.271l-1.335-2.323a.09.09 0 00-.083-.049H4.982c-.285.03-.553-.001-.805-.092l-1.603-2.77a.543.543 0 01-.002-.54l1.207-2.12a.198.198 0 000-.197 550.951 550.951 0 01-1.875-3.272l-.79-1.395c-.16-.31-.173-.496.095-.965.465-.813.927-1.625 1.387-2.436.132-.234.304-.334.584-.335a338.3 338.3 0 012.589-.001.124.124 0 00.107-.063l2.806-4.895a.488.488 0 01.422-.246c.524-.001 1.053 0 1.583-.006L11.704 1c.341-.003.724.032.9.34zm-3.432.403a.06.06 0 00-.052.03L6.254 6.788a.157.157 0 01-.135.078H3.253c-.056 0-.07.025-.041.074l5.81 10.156c.025.042.013.062-.034.063l-2.795.015a.218.218 0 00-.2.116l-1.32 2.31c-.044.078-.021.118.068.118l5.716.008c.046 0 .08.02.104.061l1.403 2.454c.046.081.092.082.139 0l5.006-8.76.783-1.382a.055.055 0 01.096 0l1.424 2.53a.122.122 0 00.107.062l2.763-.02a.04.04 0 00.035-.02.041.041 0 000-.04l-2.9-5.086a.108.108 0 010-.113l.293-.507 1.12-1.977c.024-.041.012-.062-.035-.062H9.2c-.059 0-.073-.026-.043-.077l1.434-2.505a.107.107 0 000-.114L9.225 1.774a.06.06 0 00-.053-.031zm6.29 8.02c.046 0 .058.02.034.06l-.832 1.465-2.613 4.585a.056.056 0 01-.05.029.058.058 0 01-.05-.029L8.498 9.841c-.02-.034-.01-.052.028-.054l.216-.012 6.722-.012z" />
    </svg>
  );
}

function OpenCodeIcon() {
  return (
    <svg aria-hidden="true" fill="currentColor" fillRule="evenodd" height="16" viewBox="0 0 24 24" width="16">
      <path d="M16 6H8v12h8V6zm4 16H4V2h16v20z" />
    </svg>
  );
}

function CursorIcon() {
  return (
    <svg aria-hidden="true" fill="currentColor" fillRule="evenodd" height="16" viewBox="0 0 24 24" width="16">
      <path d="M22.106 5.68L12.5.135a.998.998 0 00-.998 0L1.893 5.68a.84.84 0 00-.419.726v11.186c0 .3.16.577.42.727l9.607 5.547a.999.999 0 00.998 0l9.608-5.547a.84.84 0 00.42-.727V6.407a.84.84 0 00-.42-.726zm-.603 1.176L12.228 22.92c-.063.108-.228.064-.228-.061V12.34a.59.59 0 00-.295-.51l-9.11-5.26c-.107-.062-.063-.228.062-.228h18.55c.264 0 .428.286.296.514z" />
    </svg>
  );
}

function CachedAvatar({ url }: { url: string }) {
  const cacheKey = `sharkbay:avatar:${url}`;
  const [src, setSrc] = useState(() => localStorage.getItem(cacheKey) || url);
  useEffect(() => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        canvas.getContext("2d")!.drawImage(img, 0, 0);
        const dataUrl = canvas.toDataURL("image/png");
        localStorage.setItem(cacheKey, dataUrl);
        setSrc(dataUrl);
      } catch { /* cross-origin or quota errors — ignore */ }
    };
    img.src = url;
  }, [url, cacheKey]);
  return <img alt="" src={src} />;
}

function PromptInputBar({
  projectId,
  sessionId,
  agentHookSessionId,
  canSend,
  unavailableReason,
  onTakeControl,
  focusRequest,
  agentId,
  codexTerminal,
  onTerminalFocusRequest,
  onInteraction: onInteractionCallback,
  onInput: onInputCallback,
  onSubmit: onSubmitCallback,
  onRecallHistory,
}: {
  projectId: string | null;
  sessionId: string | null;
  agentHookSessionId: string | null;
  canSend: boolean;
  unavailableReason: string;
  onTakeControl?: () => Promise<unknown>;
  focusRequest: number;
  agentId?: string;
  codexTerminal?: XTerm;
  onTerminalFocusRequest: () => void;
  onInteraction?: () => void;
  onInput?: () => void;
  onSubmit?: (sessionId: string) => void;
  onRecallHistory?: (text: string | null, direction: "previous" | "next") => void;
}) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const draftKey = sessionId ?? projectId ?? "";
  const value = drafts[draftKey] ?? "";
  const setValue = (next: string) => setDrafts((current) => ({ ...current, [draftKey]: next }));
  const isAgentSession = Boolean(agentId);
  const runtime = getBridge().runtime;
  const imagesOnly = isWebImageOnlyAgent(agentId) && runtime?.host === "web";
  const submitAttachmentPrompt = codexTerminal || imagesOnly ? runtime?.submitAttachmentPrompt : undefined;
  const [attachmentDrafts, setAttachmentDrafts] = useState<Record<string, { files: File[]; error?: string; sending?: boolean }>>({});
  const attachmentDraft = attachmentDrafts[draftKey];
  const attachedFiles = attachmentDraft?.files ?? [];
  const isSending = attachmentDraft?.sending === true;
  const attachmentInputRef = useRef<HTMLInputElement>(null);
  const attachmentRequests = useRef(new Map<string, { text: string; files: File[]; requestId: string; sending: boolean }>());
  const [isComposing, setIsComposing] = useState(false);
  const [takingControl, setTakingControl] = useState<ReadonlySet<string>>(() => new Set());
  const isTakingControl = sessionId !== null && takingControl.has(sessionId);
  const historyKey = isAgentSession ? (agentHookSessionId ?? sessionId) : (projectId ? `${projectId}:shell` : null);
  const [historyCursor, setHistoryCursor] = useState<{ historyKey: string; index: number; draft: string } | null>(null);
  const historyByKey = useRef<Record<string, string[]>>({});
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!getBridge().runtime?.submitAttachmentPrompt) return;
    return getBridge().terminal?.onUpdate?.(({ session, reason }) => {
      if (reason !== "closed") return;
      attachmentRequests.current.delete(session.id);
      setAttachmentDrafts((current) => {
        if (!current[session.id]) return current;
        const next = { ...current };
        delete next[session.id];
        return next;
      });
    });
  }, []);

  useEffect(() => {
    setIsComposing(false);
  }, [draftKey]);

  useEffect(() => {
    if (textareaRef.current) resizeTextarea(textareaRef.current);
  }, [draftKey, value]);

  useEffect(() => {
    setHistoryCursor(null);
    if (!historyKey) return;
    // If agent hook session id resolved and we had data under terminal session id, migrate it
    if (isAgentSession && agentHookSessionId && sessionId && agentHookSessionId !== sessionId) {
      const prev = historyByKey.current[sessionId];
      if (prev?.length) {
        historyByKey.current[agentHookSessionId] = [...(historyByKey.current[agentHookSessionId] ?? []), ...prev];
        delete historyByKey.current[sessionId];
      }
    }
    const load = getBridge().terminal?.loadPromptHistory;
    if (!load) return;
    let cancelled = false;
    load({ sessionId: historyKey }).then((history) => {
      if (cancelled || !history?.length) return;
      const existing = historyByKey.current[historyKey] ?? [];
      // Merge: persisted history first, then any in-memory entries not yet persisted
      if (!existing.length) {
        historyByKey.current[historyKey] = history;
      } else {
        // Append any local entries that go beyond persisted length
        historyByKey.current[historyKey] = existing.length > history.length ? existing : history;
      }
    });
    return () => { cancelled = true; };
  }, [historyKey]);

  useEffect(() => {
    if (!sessionId || window.matchMedia("(pointer: coarse)").matches) return;
    let firstFrame = 0;
    let secondFrame = 0;
    firstFrame = window.requestAnimationFrame(() => {
      secondFrame = window.requestAnimationFrame(() => {
        const textarea = textareaRef.current;
        if (!textarea || textarea.disabled || document.activeElement === textarea) return;
        textarea.focus({ preventScroll: true });
        const cursor = textarea.value.length;
        textarea.setSelectionRange(cursor, cursor);
      });
    });
    return () => {
      window.cancelAnimationFrame(firstFrame);
      window.cancelAnimationFrame(secondFrame);
    };
  }, [focusRequest, sessionId]);

  function takeControl() {
    if (!sessionId || !onTakeControl || isTakingControl) return;
    const textarea = textareaRef.current;
    if (document.activeElement !== textarea && !window.matchMedia("(pointer: coarse)").matches) textarea?.focus({ preventScroll: true });
    setTakingControl((current) => new Set(current).add(sessionId));
    void onTakeControl().finally(() => setTakingControl((current) => {
      const next = new Set(current);
      next.delete(sessionId);
      return next;
    }));
  }

  function send(data: string) {
    if (!canSend || !sessionId) return;
    const id = sessionId;
    const fire = getBridge().terminal?.inputFire;
    if (fire) fire({ sessionId: id, data });
    else void sendTerminalInput(id, data);
  }

  function resizeTextarea(textarea: HTMLTextAreaElement) {
    textarea.style.height = "";
    if (textarea.value) textarea.style.height = `${Math.min(textarea.scrollHeight, 120)}px`;
  }

  function setPromptValue(nextValue: string, textarea: HTMLTextAreaElement | null = textareaRef.current) {
    setValue(nextValue);
    if (!textarea) return;
    textarea.value = nextValue;
    resizeTextarea(textarea);
    textarea.setSelectionRange(nextValue.length, nextValue.length);
  }

  function recordHistory(text: string) {
    if (!historyKey) return;
    const history = historyByKey.current[historyKey] ?? [];
    historyByKey.current[historyKey] = [...history, text];
  }

  function finishSubmission(id: string, text: string) {
    if (text) {
      recordHistory(text);
      if (isAgentSession) getBridge().terminal?.recordPrompt?.({ terminalSessionId: id, text });
      else if (historyKey) getBridge().terminal?.recordPromptHistoryEntry?.({ key: historyKey, text });
    }
    onSubmitCallback?.(id);
    setValue("");
    setHistoryCursor((current) => current?.historyKey === historyKey ? null : current);
  }

  function addFiles(files: File[]) {
    if (!canSend || !submitAttachmentPrompt || !files.length || attachmentRequests.current.get(draftKey)?.sending) return;
    setAttachmentDrafts((current) => {
      const existing = current[draftKey]?.files ?? [];
      if (imagesOnly && files.some((file) => !promptAttachmentImageType(file.name, file.type))) {
        return { ...current, [draftKey]: { files: existing, error: "Paste a PNG or JPEG image." } };
      }
      const next = [...existing, ...files];
      const error = next.length > maxPromptAttachments
        ? `Attach up to ${maxPromptAttachments} files per prompt.`
        : promptAttachmentSizeError(next);
      return { ...current, [draftKey]: error ? { files: existing, error } : { files: next } };
    });
  }

  function submit() {
    const text = value;
    if (!sessionId || !canSend || isComposing || attachmentRequests.current.get(draftKey)?.sending) return;
    if (submitAttachmentPrompt && attachedFiles.length) {
      const previous = attachmentRequests.current.get(draftKey);
      const requestId = previous?.text === text && previous.files === attachedFiles
        ? previous.requestId
        : crypto.getRandomValues(new Uint32Array(4)).join("-");
      const request = { text, files: attachedFiles, requestId, sending: true };
      attachmentRequests.current.set(draftKey, request);
      setAttachmentDrafts((current) => ({ ...current, [draftKey]: { files: attachedFiles, sending: true } }));
      const upload = Promise.all(attachedFiles.map(async (file) => ({ name: file.name, type: file.type, data: await file.arrayBuffer() })))
        .then((files) => submitAttachmentPrompt({ sessionId, text, files, requestId }));
      void upload.then(() => {
        if (attachmentRequests.current.get(draftKey) !== request) return;
        attachmentRequests.current.delete(draftKey);
        setAttachmentDrafts((current) => {
          const drafts = { ...current };
          delete drafts[draftKey];
          return drafts;
        });
        finishSubmission(sessionId, text);
      }, (error) => {
        if (attachmentRequests.current.get(draftKey) !== request) return;
        request.sending = false;
        setAttachmentDrafts((current) => ({ ...current, [draftKey]: { files: attachedFiles, error: asMessage(error) } }));
      });
      return;
    }
    if (!text) return;
    if (codexTerminal?.modes.bracketedPasteMode) {
      const paste = text.replaceAll("\x1b[201~", "");
      send(`\x1b[200~${paste}\x1b[201~\r`);
    } else {
      send(text);
      setTimeout(() => send("\r"), codexTerminal ? 200 : 30);
    }
    finishSubmission(sessionId, text);
  }

  function canUseHistoryNavigation(event: KeyboardEvent<HTMLTextAreaElement>, direction: "previous" | "next") {
    if (historyCursor?.historyKey === historyKey) return true;
    const textarea = event.currentTarget;
    if (textarea.selectionStart !== textarea.selectionEnd) return false;
    const cursor = textarea.selectionStart;
    return direction === "previous"
      ? !textarea.value.slice(0, cursor).includes("\n")
      : !textarea.value.slice(cursor).includes("\n");
  }

  function navigateHistory(event: KeyboardEvent<HTMLTextAreaElement>, direction: "previous" | "next") {
    if (!historyKey || !canSend || !sessionId || !canUseHistoryNavigation(event, direction)) return false;
    const history = historyByKey.current[historyKey] ?? [];
    if (!history.length) return false;
    const currentCursor = historyCursor?.historyKey === historyKey ? historyCursor : null;
    if (direction === "previous") {
      const nextIndex = currentCursor ? Math.max(0, currentCursor.index - 1) : history.length - 1;
      setHistoryCursor({ historyKey, index: nextIndex, draft: currentCursor?.draft ?? value });
      setPromptValue(history[nextIndex] ?? "", event.currentTarget);
      onRecallHistory?.(history[nextIndex] ?? "", "previous");
      event.preventDefault();
      return true;
    }
    if (!currentCursor) return false;
    const nextIndex = currentCursor.index + 1;
    if (nextIndex >= history.length) {
      setHistoryCursor(null);
      setPromptValue(currentCursor.draft, event.currentTarget);
      onRecallHistory?.(null, "next");
    } else {
      setHistoryCursor({ ...currentCursor, index: nextIndex });
      setPromptValue(history[nextIndex] ?? "", event.currentTarget);
      onRecallHistory?.(history[nextIndex] ?? "", "next");
    }
    event.preventDefault();
    return true;
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    onInteractionCallback?.();
    const nativeEvent = event.nativeEvent as { isComposing?: boolean; keyCode?: number };
    if (isSending || isComposing || nativeEvent.isComposing || event.keyCode === 229 || nativeEvent.keyCode === 229) return;
    if (!event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey) {
      if (event.key === "ArrowUp" && navigateHistory(event, "previous")) return;
      if (event.key === "ArrowDown" && navigateHistory(event, "next")) return;
    }
    if (event.key !== "Enter" || event.shiftKey) return;
    event.preventDefault();
    submit();
  }

  function handleInput(event: FormEvent<HTMLTextAreaElement>) {
    const target = event.currentTarget;
    const nextValue = target.value;
    setHistoryCursor(null);
    onInputCallback?.();
    if (canSend && sessionId && isAgentSession && !value && !attachedFiles.length && nextValue.startsWith("/")) {
      send(nextValue);
      setValue("");
      target.value = "";
      target.style.height = "";
      window.requestAnimationFrame(onTerminalFocusRequest);
      return;
    }
    setValue(nextValue);
    resizeTextarea(target);
  }

  return (
    <>
    {canSend ? <div className="mobile-terminal-keys" role="group" aria-label="Terminal keys">
      {([["Esc", "\u001b"], ["Tab", "\t"], ["Ctrl+C", "\u0003"], ["↑", "\u001b[A"], ["↓", "\u001b[B"], ["←", "\u001b[D"], ["→", "\u001b[C"], ["Enter", "\r"]] as const).map(([label, data]) => (
        <button className="button compact" key={label} type="button" aria-label={`Terminal ${label}`} disabled={isSending} onPointerDown={(event) => event.preventDefault()} onClick={() => { onInteractionCallback?.(); send(data); }}>{label}</button>
      ))}
    </div> : null}
    <div className="prompt-input-bar" onPointerDown={() => onInteractionCallback?.()} aria-busy={isSending}>
      <span className="sr-only" role="status">{!canSend ? (onTakeControl && isTakingControl ? "正在接管终端" : unavailableReason) : ""}</span>
      {submitAttachmentPrompt && attachedFiles.length ? <ul className="prompt-attachment-list" aria-label="Attachments">
        {attachedFiles.map((file, index) => (
          <li key={`${index}-${file.name}`} title={file.name}>
            <span>{file.name}</span>
            <button type="button" aria-label={`Remove ${file.name}`} disabled={isSending} onClick={() => {
              attachmentRequests.current.delete(draftKey);
              setAttachmentDrafts((current) => ({ ...current, [draftKey]: { files: attachedFiles.filter((_, item) => item !== index) } }));
            }}>×</button>
          </li>
        ))}
      </ul> : null}
      {submitAttachmentPrompt && (attachmentDraft?.error || isSending) ? <div className="prompt-attachment-status" role={attachmentDraft?.error ? "alert" : "status"}>{attachmentDraft?.error ?? "Sending attachments…"}</div> : null}
      {codexTerminal && submitAttachmentPrompt ? <>
        <input ref={attachmentInputRef} type="file" multiple hidden onChange={(event) => {
          addFiles(Array.from(event.currentTarget.files ?? []));
          event.currentTarget.value = "";
        }} />
        <button type="button" aria-label="Attach files" title="Attach files" className="prompt-attachment-picker" disabled={!canSend || isSending} onClick={() => attachmentInputRef.current?.click()}>
          <PlusIcon />
        </button>
      </> : null}
      <textarea
        ref={textareaRef}
        className="prompt-input-textarea"
        aria-label="Terminal prompt"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        disabled={!sessionId}
        readOnly={isSending}
        placeholder={canSend ? "Type here… Enter to send, Shift+Enter for newline" : unavailableReason}
        rows={1}
        value={value}
        onCompositionStart={() => setIsComposing(true)}
        onCompositionEnd={() => setIsComposing(false)}
        onInput={handleInput}
        onKeyDown={handleKeyDown}
        onPaste={submitAttachmentPrompt ? (event) => {
          const files = Array.from(event.clipboardData.files);
          if (!files.length) return;
          event.preventDefault();
          addFiles(files);
        } : undefined}
        onChange={(e) => {
          setHistoryCursor(null);
          setValue(e.target.value);
        }}
      />
      <button aria-label={onTakeControl ? "接管终端" : "Send prompt"} className="prompt-input-send"
        disabled={onTakeControl ? isTakingControl : !canSend || isSending || (!value && !attachedFiles.length) || isComposing}
        title={onTakeControl ? "接管终端" : canSend ? "Send (Enter)" : unavailableReason} type="button"
        onPointerDown={onTakeControl ? (event) => { if (document.activeElement === textareaRef.current) event.preventDefault(); } : undefined}
        onClick={onTakeControl ? takeControl : submit}>
        {onTakeControl ? (isTakingControl ? "接管…" : "接管") : <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>}
      </button>
    </div>
    </>
  );
}

function EmptyState({ title, body }: { title: string; body: string }) {
  return <div className="empty-state"><strong>{title}</strong><span>{body}</span></div>;
}
