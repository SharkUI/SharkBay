import { execFile } from "node:child_process";
import { EventEmitter } from "node:events";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import * as pty from "./pty.js";
import { loadRuntimeConfig } from "./config.js";
import { resolveProjectUri } from "./path-safety.js";
import { toLocalProjectUri } from "../core/project-uri.js";
import { prependPathDirectories, resolveCommandSearchPaths } from "./command-path.js";
import { prepareAgentLaunch, reserveReviewPath, reserveArtifactPath, reviewPrompt, artifactPrompt } from "./harness.js";
import type { SessionHookCommand, SessionHookLaunch } from "./hooks/session-launch.js";
import { hasSessionHooks } from "../shared/session-hooks.js";
import type {
  RuntimePaths,
  TerminalCloseInput,
  TerminalControlState,
  TerminalCreateInput,
  TerminalDataEvent,
  TerminalExitEvent,
  TerminalInput,
  TerminalNotificationInput,
  TerminalNotificationResult,
  TerminalResizeInput,
  TerminalSession,
  TerminalUpdateEvent,
} from "../shared/types.js";

const execFileAsync = promisify(execFile);
const defaultTerminalInspectIntervalMs = 1000;
const defaultTerminalCwdInspectIntervalMs = 5000;
const initialCommandQuietDelayMs = 150;
const initialCommandMaxDelayMs = 900;
const staleSubmittedCommandMs = 2000;
const delayedBootstrapWriteMs = 2000;
const delayedBootstrapSubmitMs = 30;
const interactiveForegroundProcesses = new Set(["btop", "claude", "codex", "dsh-tui", "dst", "htop", "top"]);

type CwdInspector = (pid: number) => Promise<string | null>;

type TerminalRecord = TerminalSession & {
  pty: pty.IPty;
  cwd: string;
  projectRoot: string;
  currentCwd: string;
  foregroundProcess: string | null;
  activeCommandLine: string | null;
  activeCommandTitle: string | null;
  pendingInputLine: string;
  notificationInputBuffer: string[] | null;
  commandSubmittedAt: number | null;
  foregroundCommandObserved: boolean;
  inspectTimer: ReturnType<typeof setInterval> | null;
  cwdInspectedAt: number | null;
  inspecting: boolean;
  cleanup: (() => Promise<void>) | null;
};

export type TerminalManagerOptions = {
  inspectIntervalMs?: number;
  cwdInspectIntervalMs?: number;
  inspectProcessCwd?: CwdInspector;
  prepareHarness?: (repoPath: string) => Promise<string | undefined>;
  prepareAgentHooks?: (agentId: string, launch: SessionHookCommand) => Promise<SessionHookLaunch>;
  now?: () => number;
};

export type TerminalTitleInput = {
  projectRoot: string;
  currentCwd: string;
  shell: string;
  foregroundProcess?: string | null;
  activeCommandLine?: string | null;
  activeCommandTitle?: string | null;
  serviceLabel?: string | null;
};

export const terminalShellEnvironment = {
  PROCESS_LAUNCHED_BY_Q: "1",
  SHELL_SESSIONS_DISABLE: "1",
  TERM_PROGRAM: "SharkBay",
} as const;

export type TerminalManagerEvents = {
  data: [TerminalDataEvent];
  update: [TerminalUpdateEvent];
  exit: [TerminalExitEvent];
};

export class TerminalManager extends EventEmitter<TerminalManagerEvents> {
  private sessions = new Map<string, TerminalRecord>();
  private sequence = 0;
  private inspectIntervalMs: number;
  private cwdInspectIntervalMs: number;
  private inspectProcessCwd: CwdInspector;
  private now: () => number;
  private prepareHarness?: TerminalManagerOptions["prepareHarness"];
  private prepareAgentHooks?: TerminalManagerOptions["prepareAgentHooks"];

  constructor(options: TerminalManagerOptions = {}) {
    super();
    this.inspectIntervalMs = options.inspectIntervalMs ?? defaultTerminalInspectIntervalMs;
    this.cwdInspectIntervalMs = options.cwdInspectIntervalMs ?? defaultTerminalCwdInspectIntervalMs;
    this.inspectProcessCwd = options.inspectProcessCwd ?? resolveProcessCwd;
    this.prepareHarness = options.prepareHarness;
    this.prepareAgentHooks = options.prepareAgentHooks;
    this.now = options.now ?? Date.now;
  }

  async create(runtime: RuntimePaths, input: TerminalCreateInput): Promise<TerminalSession> {
    const spec = await this.resolveLaunchSpec(runtime, input.cwdUri);
    let initialCommand = normalizeTerminalCommandLine(input.initialCommand);
    const initialCommandTitle = initialCommand ? normalizeTerminalCommandLine(input.initialCommandTitle) : null;
    let delayedBootstrapPrompt: string | null = null;
    let launchWarning: string | undefined;
    const isSessionRestore = initialCommand ? /--resume\b|--continue\b|\bresume\b/u.test(initialCommand) : false;
    const hooks = input.agentId && initialCommand && !input.service
      ? await this.prepareAgentHooks?.(input.agentId, { command: initialCommand, cwd: spec.cwd, env: spec.env })
      : undefined;
    if (hooks?.command) initialCommand = hooks.command;
    if (hooks?.args?.length) initialCommand += ` ${hooks.args.map(shellQuote).join(" ")}`;
    if (input.agentId && initialCommand && !input.service && !isSessionRestore) {
      const codeGraphEnabled = input.protocolBootstrap?.codeGraphEnabled ?? false;
      let reviewPromptText: string | undefined;
      if (input.review) {
        const reviewPath = input.review.reviewPath ?? await reserveReviewPath(spec.projectRoot, input.review.taskId);
        reviewPromptText = reviewPrompt({ ...input.review, reviewPath }, { codeGraphEnabled });
      }
      let artifactPromptText: string | undefined;
      if (input.artifact) {
        const artifactPath = input.artifact.artifactPath ?? await reserveArtifactPath(spec.projectRoot, input.artifact.taskId);
        artifactPromptText = artifactPrompt({ ...input.artifact, artifactPath }, { codeGraphEnabled });
      }
      const launch = await prepareAgentLaunch(spec.projectRoot, input.agentId, initialCommand, {
        codeGraphEnabled,
        reviewPrompt: reviewPromptText,
        artifactPrompt: artifactPromptText,
        prepareHarness: !input.review && !input.artifact ? this.prepareHarness : undefined,
      });
      launchWarning = launch.launchWarning;
      if (launch.injected && input.agentId === "opencode") {
        delayedBootstrapPrompt = launch.bootstrapPrompt ?? null;
      }
      initialCommand = launch.initialCommand;
    }
    if (initialCommand && hooks) {
      const env = Object.entries(hooks.env ?? {}).map(([key, value]) => `${key}=${shellQuote(value)}`);
      if (input.agentId && hasSessionHooks(input.agentId)) env.push(`SHARKBAY_MANAGED_STATUS_HOOK_AGENT=${shellQuote(input.agentId)}`);
      if (hooks.disabled && input.agentId) env.push(`SHARKBAY_DISABLED_STATUS_HOOK_AGENT=${shellQuote(input.agentId)}`);
      if (env.length) initialCommand = `${env.join(" ")} ${initialCommand}`;
    }
    const shellInitialCommand = !input.service ? initialCommand : null;
    const command = input.service && initialCommand
      ? serviceTerminalCommand(spec.shell, initialCommand)
      : shellInitialCommand
        ? initialCommandTerminalCommand(spec.shell, shellInitialCommand)
      : spec.command;
    const id = `term-${Date.now().toString(36)}-${++this.sequence}`;
    const ptyProcess = pty.spawn(command.file, command.args, {
      cwd: spec.cwd,
      cols: input.cols ?? 80,
      rows: input.rows ?? 24,
      name: "xterm-256color",
      env: {
        ...spec.env,
        SHARKBAY_TERMINAL_SESSION_ID: id,
        SHARKBAY_AGENT_LAUNCH_TOKEN: id,
      },
    });
    const foregroundProcess = safeForegroundProcess(ptyProcess);
    const initialTitle = terminalDisplayTitle({
          projectRoot: spec.projectRoot,
          currentCwd: spec.projectRoot,
          shell: spec.shell,
          foregroundProcess,
          activeCommandLine: initialCommand,
          activeCommandTitle: initialCommandTitle,
          serviceLabel: input.service?.label,
        });
    const session: TerminalRecord = {
      id,
      cwdUri: spec.cwdUri,
      title: initialTitle,
      shell: spec.shell,
      pid: ptyProcess.pid ?? null,
      status: "running",
      createdAt: new Date().toISOString(),
      agentId: input.service ? undefined : input.agentId,
      statusHooksDisabled: hooks?.disabled,
      service: input.service,
      pty: ptyProcess,
      cwd: spec.cwd,
      projectRoot: spec.projectRoot,
      currentCwd: spec.projectRoot,
      foregroundProcess,
      activeCommandLine: initialCommand,
      activeCommandTitle: initialCommandTitle,
      pendingInputLine: "",
      notificationInputBuffer: null,
      commandSubmittedAt: initialCommand ? this.now() : null,
      foregroundCommandObserved: false,
      inspectTimer: null,
      cwdInspectedAt: null,
      inspecting: false,
      cleanup: spec.cleanup ?? null,
    };

    this.sessions.set(id, session);
    const initialCommandLine = initialCommand && !shellInitialCommand && !input.service
      ? initialCommand
      : null;
    let pendingInitialCommand = initialCommandLine;
    let pendingInitialCommandQuietTimer: ReturnType<typeof setTimeout> | null = null;
    let pendingInitialCommandDeadlineTimer: ReturnType<typeof setTimeout> | null = null;

    const clearPendingInitialCommandTimers = () => {
      if (pendingInitialCommandQuietTimer) {
        clearTimeout(pendingInitialCommandQuietTimer);
        pendingInitialCommandQuietTimer = null;
      }
      if (pendingInitialCommandDeadlineTimer) {
        clearTimeout(pendingInitialCommandDeadlineTimer);
        pendingInitialCommandDeadlineTimer = null;
      }
    };
    const writePendingInitialCommand = () => {
      const commandLine = pendingInitialCommand;
      pendingInitialCommand = null;
      clearPendingInitialCommandTimers();
      if (!commandLine || session.status !== "running") {
        return;
      }
      ptyProcess.write(`${commandLine}\r`);
    };
    const schedulePendingInitialCommand = () => {
      if (!pendingInitialCommand) {
        return;
      }
      if (pendingInitialCommandQuietTimer) {
        clearTimeout(pendingInitialCommandQuietTimer);
      }
      pendingInitialCommandQuietTimer = setTimeout(writePendingInitialCommand, initialCommandQuietDelayMs);
      pendingInitialCommandQuietTimer.unref?.();
    };

    ptyProcess.onData((data) => {
      this.emit("data", { sessionId: id, data, stream: "stdout" });
      schedulePendingInitialCommand();
    });
    ptyProcess.onExit(({ exitCode, signal }) => {
      pendingInitialCommand = null;
      clearPendingInitialCommandTimers();
      session.status = "exited";
      this.stopTitleInspection(session);
      void this.runCleanup(session);
      this.emit("exit", { sessionId: id, exitCode, signal: signal === undefined ? null : String(signal) });
    });
    this.startTitleInspection(session);
    if (pendingInitialCommand) {
      session.foregroundCommandObserved = false;
      schedulePendingInitialCommand();
      pendingInitialCommandDeadlineTimer = setTimeout(writePendingInitialCommand, initialCommandMaxDelayMs);
      pendingInitialCommandDeadlineTimer.unref?.();
    }
    if (delayedBootstrapPrompt) {
      const prompt = delayedBootstrapPrompt;
      const timer = setTimeout(() => {
        if (session.status === "running") {
          ptyProcess.write(`${"\b".repeat(100)}${prompt}`);
          const submitTimer = setTimeout(() => {
            if (session.status === "running") ptyProcess.write("\r");
          }, delayedBootstrapSubmitMs);
          submitTimer.unref?.();
        }
      }, delayedBootstrapWriteMs);
      timer.unref?.();
    }

    return { ...publicSession(session), ...(launchWarning ? { launchWarning } : {}) };
  }

  private async resolveLaunchSpec(runtime: RuntimePaths, cwdUri: string): Promise<TerminalLaunchSpec> {
    if (!cwdUri?.trim()) {
      throw new Error("Terminal cwd URI is required");
    }
    const resolved = await resolveTerminalCwd(runtime, cwdUri);
    const shell = preferredShell();
    const commandSearchPaths = await resolveCommandSearchPaths();
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      PATH: prependPathDirectories(process.env.PATH, commandSearchPaths),
      TERM: "xterm-256color",
      COLORTERM: "truecolor",
      ...terminalShellEnvironment,
      SHARKBAY_HOOK_CLIENT: path.join(runtime.userDataPath, "bin", "sharkbay-hook"),
      SHARKBAY_REVIEW_CONTROL_CLIENT: path.join(runtime.userDataPath, "bin", "sharkbay-review-control"),
    };
    // The host may run under a non-color automation console; the PTY is an xterm.
    delete env.NO_COLOR;
    // Each terminal owns its agent session; explicit restore commands set their own id.
    delete env.CODEX_THREAD_ID;
    delete env.KIRO_SESSION_ID;
    delete env.DSH_SESSION_ID;
    delete env.DSH_TUI_RESUME_SESSION;
    delete env.SHARKBAY_RESTORED_SESSION_ID;
    delete env.SHARKBAY_SESSION_ID;
    return {
      cwd: resolved.cwd,
      cwdUri: resolved.cwdUri,
      command: terminalCommand(shell),
      env,
      shell,
      projectRoot: resolved.cwd,
    };
  }

  private async runCleanup(session: TerminalRecord): Promise<void> {
    if (!session.cleanup) return;
    const fn = session.cleanup;
    session.cleanup = null;
    try { await fn(); } catch { /* ignore cleanup failure */ }
  }

  input(input: TerminalInput): TerminalSession {
    const session = this.requireSession(input.sessionId);
    if (session.status !== "running") {
      throw new Error("Terminal session has exited");
    }
    if (session.notificationInputBuffer) {
      session.notificationInputBuffer.push(input.data);
      return publicSession(session);
    }
    this.recordInput(session, input.data);
    session.pty.write(input.data);
    return publicSession(session);
  }

  inspect(sessionId: string): TerminalControlState {
    const session = this.requireSession(sessionId);
    return {
      session: publicSession(session),
      projectRoot: session.projectRoot,
      hasPendingInput: session.pendingInputLine.length > 0,
    };
  }

  notify(input: TerminalNotificationInput): TerminalNotificationResult {
    const session = this.requireSession(input.sessionId);
    if (session.status !== "running") {
      return { state: "exited", session: publicSession(session) };
    }
    if (session.pendingInputLine.length > 0) {
      return { state: "draft-pending", session: publicSession(session) };
    }
    if (!input.text.trim() || /[\r\n]/u.test(input.text)) {
      throw new Error("Terminal notification must be a non-empty single line");
    }

    this.recordInput(session, input.text);
    session.notificationInputBuffer = [];
    session.pty.write(input.text);
    const timer = setTimeout(() => {
      const bufferedInput = session.notificationInputBuffer ?? [];
      session.notificationInputBuffer = null;
      if (session.status !== "running") return;
      this.recordInput(session, "\r");
      session.pty.write("\r");
      for (const data of bufferedInput) {
        this.recordInput(session, data);
        session.pty.write(data);
      }
    }, Math.max(0, input.submitDelayMs ?? delayedBootstrapSubmitMs));
    timer.unref?.();
    return { state: "submitted", session: publicSession(session) };
  }

  resize(input: TerminalResizeInput): TerminalSession {
    const session = this.requireSession(input.sessionId);
    const cols = positiveTerminalDimension(input.cols);
    const rows = positiveTerminalDimension(input.rows);
    if (cols === null || rows === null) {
      return publicSession(session);
    }
    if (session.status === "running") {
      session.pty.resize(cols, rows);
    }
    return publicSession(session);
  }

  close(input: TerminalCloseInput): TerminalSession {
    const session = this.requireSession(input.sessionId);
    this.stopTitleInspection(session);
    if (session.status === "running") {
      session.status = "exited";
      session.pty.kill();
    }
    this.sessions.delete(input.sessionId);
    return publicSession(session);
  }

  list(): TerminalSession[] {
    return [...this.sessions.values()].map(publicSession);
  }

  closeAll(): void {
    for (const id of [...this.sessions.keys()]) {
      this.close({ sessionId: id });
    }
  }

  private requireSession(sessionId: string): TerminalRecord {
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new Error("Unknown terminal session");
    }
    return session;
  }

  private startTitleInspection(session: TerminalRecord): void {
    if (this.inspectIntervalMs <= 0) {
      return;
    }
    session.inspectTimer = setInterval(() => {
      void this.refreshTitle(session.id);
    }, this.inspectIntervalMs);
    session.inspectTimer.unref?.();
    void this.refreshTitle(session.id);
  }

  private stopTitleInspection(session: TerminalRecord): void {
    if (!session.inspectTimer) {
      return;
    }
    clearInterval(session.inspectTimer);
    session.inspectTimer = null;
  }

  private recordInput(session: TerminalRecord, data: string): void {
    const next = applyTerminalInputData(session.pendingInputLine, data);
    session.pendingInputLine = next.pendingInputLine;
    if (!next.submittedCommand) {
      return;
    }
    const foregroundProcess = safeForegroundProcess(session.pty);
    if (foregroundProcess) {
      session.foregroundProcess = foregroundProcess;
    }
    if (!isShellForeground(session.foregroundProcess, session.shell)) {
      return;
    }
    session.activeCommandLine = next.submittedCommand;
    session.activeCommandTitle = null;
    session.commandSubmittedAt = this.now();
    session.foregroundCommandObserved = false;
  }

  private async refreshTitle(sessionId: string): Promise<void> {
    const session = this.sessions.get(sessionId);
    if (!session || session.status !== "running" || session.inspecting) {
      return;
    }

    session.inspecting = true;
    try {
      const foregroundProcess = safeForegroundProcess(session.pty);
      if (foregroundProcess) {
        session.foregroundProcess = foregroundProcess;
      }

      const now = this.now();
      if (session.pid !== null && terminalCwdInspectionDue({
        lastInspectedAt: session.cwdInspectedAt,
        now,
        intervalMs: this.cwdInspectIntervalMs,
      }) && shouldInspectTerminalCwd({
        foregroundProcess: session.foregroundProcess,
        shell: session.shell,
        serviceLabel: session.service?.label,
      })) {
        session.cwdInspectedAt = now;
        const currentCwd = await this.inspectProcessCwd(session.pid);
        if (this.sessions.get(sessionId) !== session || session.status !== "running") {
          return;
        }
        if (currentCwd) {
          session.currentCwd = currentCwd;
        }
      }

      const shellForeground = isShellForeground(session.foregroundProcess, session.shell);
      if (!shellForeground) {
        session.foregroundCommandObserved = true;
      } else if (session.foregroundCommandObserved) {
        session.activeCommandLine = null;
        session.activeCommandTitle = null;
        session.commandSubmittedAt = null;
        session.foregroundCommandObserved = false;
      } else if (
        session.commandSubmittedAt !== null &&
        this.now() - session.commandSubmittedAt > staleSubmittedCommandMs
      ) {
        session.activeCommandLine = null;
        session.activeCommandTitle = null;
        session.commandSubmittedAt = null;
      }

      const nextTitle = terminalDisplayTitle({
        projectRoot: session.projectRoot,
        currentCwd: session.currentCwd,
        shell: session.shell,
        foregroundProcess: session.foregroundProcess,
        activeCommandLine: session.activeCommandLine,
        activeCommandTitle: session.activeCommandTitle,
        serviceLabel: session.service?.label,
      });
      if (nextTitle !== session.title) {
        session.title = nextTitle;
        this.emit("update", { session: publicSession(session) });
      }
    } finally {
      session.inspecting = false;
    }
  }
}

export async function resolveTerminalCwd(runtime: RuntimePaths, cwdUri: string): Promise<{ cwd: string; cwdUri: string }> {
  if (!cwdUri?.trim()) {
    throw new Error("Terminal cwd URI is required");
  }
  const config = await loadRuntimeConfig(runtime);
  const safeRepo = await resolveProjectUri(cwdUri, config.configuredRoots, config.configuredProjects);
  return { cwd: safeRepo.repoPath, cwdUri: safeRepo.projectUri };
}

type TerminalLaunchSpec = {
  cwd: string;
  cwdUri: string;
  command: { file: string; args: string[] };
  env: NodeJS.ProcessEnv;
  shell: string;
  projectRoot: string;
  cleanup?: () => Promise<void>;
};

export function terminalCommand(shell: string): { file: string; args: string[] } {
  return { file: shell, args: ["-l"] };
}

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`;
}

function serviceTerminalCommand(shell: string, command: string): { file: string; args: string[] } {
  return { file: shell, args: ["-lc", serviceCommandLine(command)] };
}

function initialCommandTerminalCommand(shell: string, command: string): { file: string; args: string[] } {
  return { file: shell, args: ["-lic", `${command}\nexec ${shellQuote(shell)} -l`] };
}

function positiveTerminalDimension(value: number | null | undefined): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return null;
  }
  const dimension = Math.floor(value);
  return dimension > 0 ? dimension : null;
}

export function terminalDisplayTitle(input: TerminalTitleInput): string {
  const serviceLabel = input.serviceLabel?.trim();
  if (serviceLabel) {
    return serviceLabel;
  }

  const activeCommandTitle = normalizeTerminalCommandLine(input.activeCommandTitle);
  if (activeCommandTitle && normalizeTerminalCommandLine(input.activeCommandLine)) {
    return activeCommandTitle;
  }

  const foregroundProcess = normalizeForegroundProcess(input.foregroundProcess);
  if (foregroundProcess && !isShellForeground(foregroundProcess, input.shell)) {
    if (isInteractiveForegroundProcess(foregroundProcess)) {
      return foregroundProcess;
    }
    return normalizeTerminalCommandLine(input.activeCommandLine) ?? foregroundProcess;
  }
  return relativeTerminalCwd(input.projectRoot, input.currentCwd);
}

export function shouldInspectTerminalCwd(input: Pick<TerminalTitleInput, "foregroundProcess" | "shell" | "serviceLabel">): boolean {
  const serviceLabel = input.serviceLabel?.trim();
  if (serviceLabel) {
    return false;
  }
  return isShellForeground(input.foregroundProcess, input.shell);
}

export function terminalCwdInspectionDue(input: { lastInspectedAt: number | null; now: number; intervalMs: number }): boolean {
  if (input.intervalMs <= 0) return false;
  return input.lastInspectedAt === null || input.now - input.lastInspectedAt >= input.intervalMs;
}

export function applyTerminalInputData(
  pendingInputLine: string,
  data: string,
): { pendingInputLine: string; submittedCommand: string | null } {
  let line = pendingInputLine;
  let submittedCommand: string | null = null;

  for (let index = 0; index < data.length;) {
    const char = data[index] ?? "";
    if (char === "\u001b") {
      index = skipEscapeSequence(data, index);
      continue;
    }
    if (char === "\r" || char === "\n") {
      submittedCommand = normalizeTerminalCommandLine(line) ?? submittedCommand;
      line = "";
      index += 1;
      continue;
    }
    if (char === "\u007f" || char === "\b") {
      line = Array.from(line).slice(0, -1).join("");
      index += 1;
      continue;
    }
    if (char === "\u0015") {
      line = "";
      index += 1;
      continue;
    }
    if (char >= " " && char !== "\u007f") {
      line += char;
    }
    index += 1;
  }

  return { pendingInputLine: line, submittedCommand };
}

export async function resolveProcessCwd(pid: number): Promise<string | null> {
  if (!Number.isInteger(pid) || pid <= 0) {
    return null;
  }

  try {
    if (process.platform === "linux") {
      return await fs.realpath(`/proc/${pid}/cwd`);
    }
    if (process.platform === "darwin") {
      const { stdout } = await execFileAsync("lsof", ["-a", "-p", String(pid), "-d", "cwd", "-Fn"], { timeout: 1000 });
      const pathLine = stdout.split(/\r?\n/).find((line) => line.startsWith("n"));
      return pathLine ? await fs.realpath(pathLine.slice(1)) : null;
    }
  } catch {
    return null;
  }

  return null;
}

function preferredShell(): string {
  const shell = process.env.SHELL;
  if (shell && path.isAbsolute(shell)) {
    return shell;
  }
  return os.userInfo().shell || "/bin/zsh";
}

function relativeTerminalCwd(projectRoot: string, currentCwd: string): string {
  const root = path.resolve(projectRoot);
  const cwd = path.resolve(currentCwd);
  const relative = path.relative(root, cwd);
  if (!relative) {
    return ".";
  }
  if (!relative.startsWith("..") && !path.isAbsolute(relative)) {
    return relative;
  }

  const home = os.homedir();
  const homeRelative = path.relative(home, cwd);
  if (!homeRelative) {
    return "~";
  }
  if (!homeRelative.startsWith("..") && !path.isAbsolute(homeRelative)) {
    return `~/${homeRelative}`;
  }

  return cwd;
}

function normalizeTerminalCommandLine(command: string | null | undefined): string | null {
  const normalized = command
    ?.replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return normalized || null;
}

function serviceCommandLine(command: string): string {
  return `(${command}); exit $?`;
}

function normalizeForegroundProcess(foregroundProcess: string | null | undefined): string | null {
  const normalized = foregroundProcess?.trim();
  if (!normalized || normalized === "kernel_task") {
    return null;
  }
  return path.basename(normalized).replace(/^-/, "") || normalized;
}

function isShellForeground(foregroundProcess: string | null | undefined, shell: string): boolean {
  const processName = normalizeForegroundProcess(foregroundProcess);
  if (!processName) {
    return true;
  }
  const shellName = path.basename(shell).replace(/^-/, "").toLowerCase();
  return processName.toLowerCase() === shellName || processName.toLowerCase() === "login";
}

function isInteractiveForegroundProcess(foregroundProcess: string): boolean {
  return interactiveForegroundProcesses.has(foregroundProcess.toLowerCase());
}

function safeForegroundProcess(ptyProcess: pty.IPty): string | null {
  try {
    return ptyProcess.process || null;
  } catch {
    return null;
  }
}

function skipEscapeSequence(value: string, startIndex: number): number {
  let index = startIndex + 1;
  if (value[index] === "[") {
    index += 1;
    while (index < value.length) {
      const code = value.charCodeAt(index);
      index += 1;
      if (code >= 0x40 && code <= 0x7e) {
        break;
      }
    }
    return index;
  }
  if (value[index] === "]") {
    index += 1;
    while (index < value.length) {
      if (value[index] === "\u0007") {
        return index + 1;
      }
      if (value[index] === "\u001b" && value[index + 1] === "\\") {
        return index + 2;
      }
      index += 1;
    }
    return value.length;
  }
  return Math.min(value.length, index + 1);
}

function publicSession(session: TerminalRecord | TerminalSession): TerminalSession {
  const currentCwdUri = "currentCwd" in session ? toLocalProjectUri(session.currentCwd) : session.currentCwdUri;
  return {
    id: session.id,
    cwdUri: session.cwdUri,
    currentCwdUri,
    title: session.title,
    shell: session.shell,
    pid: session.pid,
    status: session.status,
    createdAt: session.createdAt,
    agentId: session.agentId,
    statusHooksDisabled: session.statusHooksDisabled,
    service: session.service,
    cols: "pty" in session ? session.pty.cols : session.cols,
    rows: "pty" in session ? session.pty.rows : session.rows,
  };
}
