import * as fs from "node:fs";
import type { AgentOutcome } from "../../shared/agent-status.js";

type StartedTurn = { id: string; startedAt: number };
type TurnObservation = { outcome?: AgentOutcome; latestTurn?: StartedTurn & { outcome?: AgentOutcome } };

// Only explicit rollout lifecycle records can supply missing turn events.
export class CodexTurnReader {
  private offset = 0;
  private pending = "";
  private outcomes = new Map<string, AgentOutcome>();
  private latestStart?: StartedTurn;
  constructor(private readonly file: string) {}
  read(turnId?: string): TurnObservation {
    let descriptor: number | undefined;
    try {
      descriptor = fs.openSync(this.file, "r");
      const size = fs.fstatSync(descriptor).size;
      if (size < this.offset) { this.offset = 0; this.pending = ""; this.outcomes.clear(); this.latestStart = undefined; }
      const start = Math.max(this.offset, size - 256 * 1024);
      const skipped = start !== this.offset;
      const buffer = Buffer.alloc(size - start);
      const count = fs.readSync(descriptor, buffer, 0, buffer.length, start);
      this.offset = start + count;
      const lines = ((skipped ? "" : this.pending) + buffer.subarray(0, count).toString("utf8")).split("\n");
      if (skipped) lines.shift();
      this.pending = lines.pop() ?? "";
      if (this.pending.length > 1024 * 1024) this.pending = "";
      for (const line of lines) {
        if (!/"(?:task_started|turn_started|task_complete|turn_complete|turn_aborted)"/.test(line)) continue;
        try {
          const record = JSON.parse(line);
          const payload = record.type === "event_msg" ? record.payload : undefined;
          if (typeof payload?.turn_id !== "string" || !payload.turn_id) continue;
          if (payload.type === "task_started" || payload.type === "turn_started") {
            const startedAt = typeof record.timestamp === "string" ? Date.parse(record.timestamp) : NaN;
            if (Number.isFinite(startedAt) && (!this.latestStart || startedAt >= this.latestStart.startedAt)) {
              this.latestStart = { id: payload.turn_id, startedAt };
            }
            continue;
          }
          let outcome: AgentOutcome;
          if (payload.type === "turn_aborted") outcome = payload.reason === "interrupted" ? "cancellation" : "failure";
          else if (payload.type === "task_complete" || payload.type === "turn_complete") outcome = "success";
          else continue;
          this.outcomes.delete(payload.turn_id); this.outcomes.set(payload.turn_id, outcome);
          if (this.outcomes.size > 128) this.outcomes.delete(this.outcomes.keys().next().value!);
        } catch { /* Partial or unrelated records carry no lifecycle evidence. */ }
      }
      return { outcome: turnId ? this.outcomes.get(turnId) : undefined, latestTurn: this.latestStart && {
        ...this.latestStart, outcome: this.outcomes.get(this.latestStart.id),
      } };
    } catch { return {}; }
    finally { if (descriptor !== undefined) fs.closeSync(descriptor); }
  }
}
