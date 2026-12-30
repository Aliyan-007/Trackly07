export type NativeCallbackGuard = {
  begin(key: string): boolean;
  finish(): void;
  reset(): void;
  isActive(): boolean;
};

/**
 * In-memory only: authorization codes are single-use and must never be persisted.
 * A key is retained after completion so appUrlOpen/browserFinished duplicates are ignored.
 */
export function createNativeCallbackGuard(): NativeCallbackGuard {
  let active = false;
  let lastKey = '';
  return {
    begin(key) {
      if (active || lastKey === key) return false;
      active = true;
      lastKey = key;
      return true;
    },
    finish() {
      active = false;
    },
    reset() {
      active = false;
      lastKey = '';
    },
    isActive() {
      return active;
    },
  };
}
