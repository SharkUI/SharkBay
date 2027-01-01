import Xterm from "@xterm/headless";
import type { Terminal } from "@xterm/headless";
import Serialization from "@xterm/addon-serialize";
import type { SerializeAddon } from "@xterm/addon-serialize";
import type { CoreRuntime } from "../core/core-runtime.js";
import type { TerminalSession, TerminalDataEvent, TerminalUpdateEvent } from "../shared/types.js";
import { ApplicationError, type TerminalFrame } from "../shared/application-api.js";
import { xtermMouse } from "../shared/xterm-mouse.js";

import { readCodexScreenActivity } from "../shared/codex-input-state.js";
import type { AgentDisplayState } from "../shared/agent-status.js";

type Screen = { codexActivity?: AgentDisplayState | null; terminal: Terminal; serializer: SerializeAddon; queue: Promise<void>; sequence: number };

export class TerminalState {
  private readonly screens = new Map<string, Screen>();
  private readonly owners = new Map<string, string>();
  constructor(private readonly core: CoreRuntime, private readonly emit: (channel: string, payload: unknown) => void, private readonly onActivityChange?: () => void) {
    core.on("terminalUpdate", this.onUpdate);
    core.on("terminalData", this.onData);
  }

  private readonly onUpdate = (event: TerminalUpdateEvent) => {
    if (event.reason === "closed") this.forget(event.session.id);
    if (event.reason === "created") this.register(event.session);
  };
  private readonly onData = (event: TerminalDataEvent) => {
    const screen = this.screens.get(event.sessionId);
    if (!screen) return; // Late output from a closed PTY must not recreate its screen.
    void this.enqueue(screen, async () => {
      await new Promise<void>((done) => screen.terminal.write(event.data, done));
      this.emit("terminal:data", { ...event, sequence: ++screen.sequence } satisfies TerminalFrame);
    }).catch((error) => console.error("Terminal screen:", error));
  };
  private enqueue(screen: Screen, action: () => void | Promise<void>): Promise<void> {
    const operation = screen.queue.then(action);
    // A failed attach/resize is reported to its caller without poisoning later output.
    screen.queue = operation.catch(() => {});
    return operation;
  }
  private screen(sessionId: string): Screen {
    const screen = this.screens.get(sessionId);
    if (!screen) throw new ApplicationError("UNKNOWN_TERMINAL", "Terminal session no longer exists", 404);
    return screen;
  }
  private snapshot(sessionId: string, screen: Screen): TerminalFrame {
    // Cancel incomplete ANSI input and reset in the write queue before replaying the snapshot.
    // SerializeAddon includes mouse tracking but omits the mouse report encoding.
    const encoding = xtermMouse(screen.terminal).activeEncoding;
    const mouseEncoding = encoding === "SGR" ? "\x1b[?1006h" : encoding === "SGR_PIXELS" ? "\x1b[?1016h" : "";
    return { sessionId, stream: "stdout", data: `\x18\x1bc${screen.serializer.serialize({ scrollback: 2000 })}${mouseEncoding}`, sequence: screen.sequence,
      reset: true, cols: screen.terminal.cols, rows: screen.terminal.rows };
  }
  register(session: TerminalSession): void {
    const terminal = new Xterm.Terminal({ cols: session.cols ?? 80, rows: session.rows ?? 24, scrollback: 2000, allowProposedApi: true });
    const serializer = new Serialization.SerializeAddon();
    terminal.loadAddon(serializer);
    // The controlling renderer answers queries (including its actual theme colors).
    // Without a controller, keep headless query replies available to background PTYs.
    terminal.onData((data) => { if (!this.owners.has(session.id)) this.core.inputTerminal({ sessionId: session.id, data }); });
    const screen: Screen = { terminal, serializer, queue: Promise.resolve(), sequence: 0 };
    this.screens.set(session.id, screen);
    if (session.agentId === "codex") terminal.onWriteParsed(() => {
      const activity = readCodexScreenActivity(terminal);
      if (screen.codexActivity !== activity) {
        screen.codexActivity = activity;
        this.onActivityChange?.();
      }
    });
  }
  attach(sessionId: string, send: (frame: TerminalFrame) => void): Promise<void> {
    const screen = this.screen(sessionId);
    return this.enqueue(screen, () => send(this.snapshot(sessionId, screen)));
  }
  codexActivity(sessionId: string) { return this.screens.get(sessionId)?.codexActivity ?? null; }
  owner(sessionId: string): string | null { return this.owners.get(sessionId) ?? null; }
  acceptsBracketedPaste(sessionId: string): boolean { return this.screen(sessionId).terminal.modes.bracketedPasteMode; }
  claudeDraftImageCount(sessionId: string): number {
    const buffer = this.screen(sessionId).terminal.buffer.active;
    // Claude wraps even inside an image marker on narrow terminals. Ignore earlier turns.
    let draft = "";
    for (let row = buffer.cursorY; row >= 0; row--) {
      const line = buffer.getLine(buffer.baseY + row)?.translateToString(true) ?? "";
      if (/^\s*─{3}/.test(line)) break;
      draft = line.trim() + draft;
      if (/^\s*❯/.test(line)) return draft.match(/\[Image\s*#\d+\]/g)?.length ?? 0;
    }
    return 0;
  }
  claim(sessionId: string, clientId: string): { ownerId: string } {
    this.screen(sessionId);
    this.owners.set(sessionId, clientId);
    this.emit("terminal:control", { sessionId, ownerId: clientId });
    return { ownerId: clientId };
  }
  assertControl(sessionId: string, clientId: string): void {
    if (this.owner(sessionId) !== clientId) throw new ApplicationError("TERMINAL_OBSERVER", "This terminal is controlled by another connection. Take control to type or resize.", 409);
  }
  resize(sessionId: string, clientId: string, cols: number, rows: number): Promise<void> {
    this.assertControl(sessionId, clientId);
    const screen = this.screen(sessionId);
    return this.enqueue(screen, () => {
      this.assertControl(sessionId, clientId);
      if (!this.core.resizeTerminal({ sessionId, cols, rows })) throw new ApplicationError("TERMINAL_EXITED", "Terminal process has exited", 409);
      screen.terminal.resize(cols, rows);
      screen.sequence++;
      this.emit("terminal:data", this.snapshot(sessionId, screen));
    });
  }
  releaseClient(clientId: string): void {
    for (const [sessionId, owner] of this.owners) if (owner === clientId) {
      this.owners.delete(sessionId);
      this.emit("terminal:control", { sessionId, ownerId: null });
    }
  }
  forget(sessionId: string): void {
    const screen = this.screens.get(sessionId);
    if (screen) void screen.queue.then(() => screen.terminal.dispose());
    this.screens.delete(sessionId); this.owners.delete(sessionId);
  }
  async dispose(): Promise<void> {
    this.core.off("terminalUpdate", this.onUpdate); this.core.off("terminalData", this.onData);
    await Promise.all([...this.screens.values()].map((screen) => screen.queue));
    for (const screen of this.screens.values()) screen.terminal.dispose();
    this.screens.clear(); this.owners.clear();
  }
}
