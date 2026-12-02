// Run a test body as if the device were in another time zone. Node re-reads process.env.TZ on
// assignment, so `new Date(y, m, d)` and friends follow it immediately.
// The app tsconfig has no Node types (browser code), hence the narrow cast.

const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } })
  .process.env;

export function withDeviceTimeZone(timeZone: string, body: () => void): void {
  const previous = env['TZ'];
  env['TZ'] = timeZone;
  try {
    body();
  } finally {
    env['TZ'] = previous;
  }
}

/** The instant of a Nepal wall-clock time (UTC+05:45), e.g. nepalTime(2026, 12, 1, 9, 30). */
export function nepalTime(year: number, month: number, day: number, hour = 12, minute = 0): Date {
  return new Date(Date.UTC(year, month - 1, day, hour, minute) - (5 * 60 + 45) * 60_000);
}
