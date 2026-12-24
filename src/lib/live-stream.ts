// Pure rules for the live push stream (Server-Sent Events). No I/O here, so they are unit-tested.

/** One stream stays open this long, then ends cleanly and the browser reopens it from its cursor. */
export const STREAM_LIFETIME_MS = 25_000;
/** Longest gap between two checks for new chat while no ball is due. */
export const STREAM_MAX_WAIT_MS = 1_500;
export const STREAM_MIN_WAIT_MS = 200;
/** Small margin so the check lands just after the ball is due, not just before. */
const DUE_MARGIN_MS = 40;

/** How long the stream sleeps before it looks again: until the next ball is due, within bounds. */
export function streamWaitMs(nextBallAt: string | null, now: number): number {
  const due = nextBallAt === null ? Number.NaN : Date.parse(nextBallAt);
  if (!Number.isFinite(due)) return 1_000;
  return Math.min(STREAM_MAX_WAIT_MS, Math.max(STREAM_MIN_WAIT_MS, due - now + DUE_MARGIN_MS));
}

/** Frames one Server-Sent Event. The id carries the cursor so a reconnect can resume from it. */
export function sseEvent(event: string, data: unknown, id?: string): string {
  const payload = JSON.stringify(data ?? null);
  return `${id === undefined ? "" : `id: ${id}\n`}event: ${event}\ndata: ${payload}\n\n`;
}

export function cursorId(seq: number, chatId: number): string {
  return `${seq}:${chatId}`;
}

/** Reads "seq:chatId" (the Last-Event-ID a browser sends when it reconnects on its own). */
export function parseCursorId(value: string | null | undefined): { seq: number; chatId: number } | null {
  if (!value) return null;
  const match = /^(\d{1,15}):(\d{1,15})$/.exec(value.trim());
  if (!match) return null;
  return { seq: Number(match[1]), chatId: Number(match[2]) };
}
