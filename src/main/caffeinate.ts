import { spawn, type ChildProcess } from "node:child_process";

export class CaffeinateController {
  private child: ChildProcess | null = null;

  private running = false;

  constructor(private readonly onChange?: () => void) {}

  get active(): boolean { return this.running; }

  private setRunning(running: boolean): void {
    if (this.running === running) return;
    this.running = running;
    this.onChange?.();
  }

  async setActive(active: boolean): Promise<void> {
    if (!active) {
      const child = this.child;
      this.child = null;
      child?.kill();
      this.setRunning(false);
      return;
    }
    if (this.child || process.platform !== "darwin") return;

    const child = spawn("/usr/bin/caffeinate", ["-di", "-w", String(process.pid)], { stdio: "ignore" });
    this.child = child;
    const clear = () => {
      if (this.child === child) {
        this.child = null;
        this.setRunning(false);
      }
    };
    child.once("exit", clear);
    await new Promise<void>((resolve, reject) => {
      child.once("spawn", () => {
        if (this.child === child) this.setRunning(true);
        resolve();
      });
      child.once("error", (error) => {
        clear();
        reject(error);
      });
    });
  }
}
