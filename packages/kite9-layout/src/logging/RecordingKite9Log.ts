import type { Kite9Log } from "./Kite9Log.js";
import type { Logable } from "./Logable.js";

/**
 * Appends log lines to a shared buffer.
 * `go()` is false so call sites build the message and pass it to `send`,
 * matching {@link NullKite9Log}.
 */
export class RecordingKite9Log implements Kite9Log {
  constructor(
    private readonly logFor: Logable,
    private readonly push: (line: string) => void,
  ) {}

  go(): boolean {
    return false;
  }

  send(...args: unknown[]): void {
    if (!this.logFor.isLoggingEnabled) return;
    const prefix = this.logFor.prefix ?? "";
    if (args.length >= 2 && typeof args[0] === "number") {
      const text = args[1];
      if (text == null) return;
      this.push(`${prefix}${" ".repeat(args[0])}${String(text)}`);
      return;
    }
    if (args.length >= 2) {
      const head = args[0] == null ? "" : String(args[0]);
      if (head) this.push(`${prefix} ${head}`);
      this.pushItems(args[1]);
      return;
    }
    const text = args[0];
    if (text == null) return;
    this.push(text === "" ? "" : `${prefix} ${String(text)}`);
  }

  error(...args: unknown[]): void {
    const prefix = this.logFor.prefix ?? "";
    const text = args[0];
    if (typeof text === "string" && text) {
      this.push(`${prefix} ${text}`);
    }
    const err = args[1];
    if (err instanceof Error) {
      this.push(err.stack ?? err.message);
    } else if (err != null) {
      this.push(String(err));
    }
  }

  private pushItems(items: unknown): void {
    if (items instanceof Map) {
      for (const [key, value] of items) {
        this.push(`\t${String(key)} ${String(value)}`);
      }
      return;
    }
    if (items != null && typeof items === "object" && Symbol.iterator in items) {
      for (const item of items as Iterable<unknown>) {
        this.push(`\t${String(item)}`);
      }
    }
  }
}
