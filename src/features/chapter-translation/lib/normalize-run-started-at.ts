const UNKNOWN_RUN_STARTED_AT_MS = 0;

export function NormalizeRunStartedAtMs(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? value
    : UNKNOWN_RUN_STARTED_AT_MS;
}
