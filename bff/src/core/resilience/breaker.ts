import { CoreUnavailableError } from "../contract/client.js";

export function createBreaker(options: {
  volume: number;
  errorPercent: number;
  resetMs: number;
  now?: () => number;
  onChange?: (key: string, open: boolean) => void;
}) {
  const states = new Map<
    string,
    { outcomes: boolean[]; openedAt?: number; trial: boolean; generation: number }
  >();
  const now = options.now ?? Date.now;
  return {
    acquire(key: string): (failure: boolean | null) => void {
      let state = states.get(key);
      if (!state) {
        state = { outcomes: [], trial: false, generation: 0 };
        states.set(key, state);
      }
      const current = state;
      let trial = false;
      if (current.openedAt !== undefined) {
        const remaining = options.resetMs - (now() - current.openedAt);
        if (remaining > 0 || current.trial)
          throw new CoreUnavailableError("circuit_open", Math.max(1, Math.ceil(remaining / 1000)));
        current.trial = true;
        trial = true;
      }
      const generation = current.generation;
      let done = false;
      return (failure) => {
        if (done) return;
        done = true;
        if (generation !== current.generation) return;
        if (trial) {
          current.trial = false;
          if (failure === null) return;
          current.generation++;
          if (failure) current.openedAt = now();
          else {
            current.openedAt = undefined;
            current.outcomes = [];
            options.onChange?.(key, false);
          }
          return;
        }
        if (failure === null || current.openedAt !== undefined) return;
        current.outcomes.push(failure);
        if (current.outcomes.length > Math.max(options.volume, 20)) current.outcomes.shift();
        if (
          current.outcomes.length >= options.volume &&
          current.outcomes.filter(Boolean).length * 100 >=
            options.errorPercent * current.outcomes.length
        ) {
          current.openedAt = now();
          current.generation++;
          options.onChange?.(key, true);
        }
      };
    },
  };
}
