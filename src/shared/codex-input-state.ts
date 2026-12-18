import { mergeAgentScreenState, type AgentDisplayState } from "./agent-status.js";
type CodexActivity = AgentDisplayState;

function liveLines(screenLines: readonly string[]): string[] {
  const lines = screenLines.map((line) => line.trim());
  while (lines.length && !lines[lines.length - 1]) lines.pop();
  return lines;
}

// Inspect only Codex's live footer, never question text in terminal scrollback.
export function codexHasPendingInput(screenLines: readonly string[]): boolean {
  const footer = liveLines(screenLines).slice(-8);
  const text = footer.join("\n");
  const collapsed = footer.some((line) => /^(?:\?\s*)?[1-9]\d*\s+questions?(?:\s|$)/i.test(line))
    && /(?:^|\n)(?:⇧←|shift\+left)\s+to\s+answer(?:\n|$)/i.test(text);
  const expanded = /(?:^|\n)enter\s+submit\s+\^\]\s+skip\s+(?:⇧→|shift\+right)\s+main\s+prompt(?:\n|$)/i.test(text);
  return collapsed || expanded;
}

export function codexTerminalActivity(screenLines: readonly string[]): CodexActivity | null {
  if (codexHasPendingInput(screenLines)) return "waiting";
  const lines = liveLines(screenLines);
  // Queued or multiline input can put the live progress indicator well above
  // the footer. A later completion banner retires any older progress line.
  // The caller supplies the live screen, never scrollback rows.
  let working = false;
  let completed = false;
  for (const line of lines) {
    if (/\besc to interrupt\)(?:\s*[·•].*)?\s*$/i.test(line)) working = true;
    else if (/^Worked for \d+(?:\.\d+)?[hms](?:\s+\d+(?:\.\d+)?[hms])*(?:\s*[·•].*)?$/i.test(line)) { working = false; completed = true; }
  }
  if (working) return "working";
  if (lines.slice(-8).some((line) => /^[›❯](?:\s|$)/.test(line))) return completed ? "done" : "idle";
  return null;
}

export function codexActivityWithHook(terminalState: CodexActivity, hookState?: CodexActivity): CodexActivity {
  return mergeAgentScreenState(terminalState, hookState);
}

export function readCodexScreenActivity(terminal: Pick<import("@xterm/headless").Terminal, "rows" | "buffer">): CodexActivity | null {
  const buffer = terminal.buffer.active;
  const lines: string[] = [];
  for (let row = 0; row < terminal.rows; row++) {
    const line = buffer.getLine(buffer.baseY + row);
    if (!line) continue;
    const text = line.translateToString(false);
    if (line.isWrapped && lines.length > 0) lines[lines.length - 1] += text;
    else lines.push(text);
  }
  return codexTerminalActivity(lines);
}
