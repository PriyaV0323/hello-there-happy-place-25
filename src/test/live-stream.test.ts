import { describe, expect, it } from "vitest";
import { cursorId, parseCursorId, sseEvent, streamWaitMs, STREAM_MAX_WAIT_MS, STREAM_MIN_WAIT_MS } from "@/lib/live-stream";

describe("live push stream rules", () => {
  const now = Date.parse("2026-12-24T10:00:00.000Z");

  it("wakes up just after the next ball is due", () => {
    const wait = streamWaitMs("2026-12-24T10:00:01.000Z", now);
    expect(wait).toBeGreaterThanOrEqual(1000);
    expect(wait).toBeLessThanOrEqual(1100);
  });

  it("never sleeps past a ball: the wait is capped well under the 3 second ball interval", () => {
    expect(streamWaitMs("2026-12-24T10:00:30.000Z", now)).toBe(STREAM_MAX_WAIT_MS);
    expect(STREAM_MAX_WAIT_MS).toBeLessThan(3000);
  });

  it("does not spin when a ball is overdue or the due time is unknown", () => {
    expect(streamWaitMs("2026-12-24T09:59:50.000Z", now)).toBe(STREAM_MIN_WAIT_MS);
    expect(streamWaitMs(null, now)).toBe(1000);
    expect(streamWaitMs("not a date", now)).toBe(1000);
  });

  it("frames an event with its cursor id", () => {
    expect(sseEvent("sync", { a: 1 }, cursorId(120, 7))).toBe('id: 120:7\nevent: sync\ndata: {"a":1}\n\n');
    expect(sseEvent("ping", { latestSeq: 3 })).toBe('event: ping\ndata: {"latestSeq":3}\n\n');
  });

  it("resumes from a reconnect cursor and rejects anything else", () => {
    expect(parseCursorId("120:7")).toEqual({ seq: 120, chatId: 7 });
    expect(parseCursorId(cursorId(0, 0))).toEqual({ seq: 0, chatId: 0 });
    expect(parseCursorId("120")).toBeNull();
    expect(parseCursorId("-1:2")).toBeNull();
    expect(parseCursorId("abc:def")).toBeNull();
    expect(parseCursorId(null)).toBeNull();
  });
});
