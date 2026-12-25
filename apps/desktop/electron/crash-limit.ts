const MOST = 3;
const WITHIN_MS = 5 * 60_000;

// Whether to start something that crashed again without asking: at most 3 times in 5 minutes, as VS
// Code does for its extensions, so a fault that comes straight back never loops.
export class CrashLimit {
  #crashes: number[] = [];

  allows(now = Date.now()): boolean {
    this.#crashes = [...this.#crashes.filter((at) => now - at < WITHIN_MS), now];
    return this.#crashes.length <= MOST;
  }

  // The user chose to try again.
  reset(): void {
    this.#crashes = [];
  }
}
