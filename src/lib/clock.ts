/**
 * Simulated clock for the demo: 3 store days pass in about 2 minutes.
 * A clock is fixed by where it started (sim time and real time) and its speed. The store posts it
 * to the order-book topic when it lists, so every agent reading the topic agrees on the time.
 * Dates are UTC throughout.
 */

export const DAY_MS = 24 * 60 * 60 * 1000;
/** 1 simulated day = 40 real seconds, so 3 days take 2 minutes. */
export const DEFAULT_SPEED = DAY_MS / 40_000;

export interface SimClock {
  simStartMs: number; // simulated time at the start
  realStartMs: number; // real time at the start
  speed: number; // simulated ms per real ms
}

/** Start a clock now, with simulated time at 07:00 UTC on the given date (store opening). */
export function startClock(simDate: string, speed = DEFAULT_SPEED, realNowMs = Date.now()): SimClock {
  return { simStartMs: Date.parse(`${simDate}T07:00:00Z`), realStartMs: realNowMs, speed };
}

export function simNow(clock: SimClock, realNowMs = Date.now()): number {
  return clock.simStartMs + (realNowMs - clock.realStartMs) * clock.speed;
}

/** Real time at which the clock reaches a simulated time. */
export function realAt(clock: SimClock, simMs: number): number {
  return clock.realStartMs + (simMs - clock.simStartMs) / clock.speed;
}

export const isoDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export function addDays(date: string, days: number): string {
  return isoDate(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS);
}
