import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { syncMatchFn } from "@/lib/match.functions";
import type { BallDTO, ChatDTO, SyncDTO } from "@/lib/match.types";

export type FeedStatus = "live" | "reconnecting" | "offline";
/** How new balls reach this device: pushed over an open stream, or fetched every 2 seconds. */
export type FeedTransport = "push" | "polling";

const POLL_MS = 2000;
// Push stream (Server-Sent Events). If it goes silent or fails repeatedly, polling takes over.
const STREAM_SILENCE_MS = 8000;
const STREAM_FAILS_BEFORE_POLLING = 3;
const STREAM_RETRY_MS = 30000;
const MAX_BALLS = 300;
const MAX_CHAT = 200;

function mergeBalls(prev: BallDTO[], incoming: BallDTO[]): BallDTO[] {
  if (incoming.length === 0) return prev;
  const bySeq = new Map<number, BallDTO>();
  for (const b of prev) bySeq.set(b.ballSeq, b);
  for (const b of incoming) bySeq.set(b.ballSeq, b);
  return [...bySeq.values()].sort((a, b) => a.ballSeq - b.ballSeq).slice(-MAX_BALLS);
}

function mergeChat(prev: ChatDTO[], incoming: ChatDTO[]): ChatDTO[] {
  if (incoming.length === 0) return prev;
  const byId = new Map<number, ChatDTO>();
  for (const c of prev) byId.set(c.id, c);
  for (const c of incoming) byId.set(c.id, c);
  return [...byId.values()].sort((a, b) => a.id - b.id).slice(-MAX_CHAT);
}

/**
 * Live feed with reconnect catch-up.
 * The cursor is the highest ball_seq this device has seen (lastSeenSeq, kept in
 * localStorage). Balls are pushed over a Server-Sent Events stream opened at the cursor;
 * if the stream cannot be used, the same sync is fetched every 2 seconds instead. Either
 * way each response is "everything after the cursor", so after a refresh, a network drop
 * or a sleeping tab the next response holds exactly the missed balls.
 */
export function useMatchFeed(matchId: string, initial: SyncDTO) {
  const [balls, setBalls] = useState<BallDTO[]>(initial.balls);
  const [chat, setChat] = useState<ChatDTO[]>(initial.chat);
  const [status, setStatus] = useState<FeedStatus>("live");
  const [transport, setTransport] = useState<FeedTransport>("polling");
  const [lastSeenSeq, setLastSeenSeq] = useState<number>(initial.balls[initial.balls.length - 1]?.ballSeq ?? 0);
  const dropUntil = useRef(0);
  const dropNow = useRef<() => void>(() => {});

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let watchdog: ReturnType<typeof setTimeout> | undefined;
    let source: EventSource | null = null;
    let inFlight = false;
    const key = `kb:lastSeenSeq:${matchId}`;
    const snapshotMax = initial.balls[initial.balls.length - 1]?.ballSeq ?? 0;
    const canStream = typeof EventSource !== "undefined";

    let cursor = snapshotMax;
    let chatCursor = initial.chat[initial.chat.length - 1]?.id ?? 0;
    let missedFrom: number | null = null;
    let missed = 0;
    let failures = 0;
    let streamFailures = 0;
    let pollUntil = 0;

    const stored = Number(window.localStorage.getItem(key));
    if (Number.isFinite(stored) && stored > 0 && stored < snapshotMax) {
      // This device saw up to `stored` before; ask for everything after it.
      cursor = stored;
      missedFrom = stored;
    }

    const schedule = (ms: number) => {
      if (cancelled) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(step, ms);
    };
    const backoff = () => Math.min(1000 * 2 ** (failures - 1), 5000);

    /** The one place a sync result is applied, whether it was pushed or fetched. */
    function apply(res: SyncDTO) {
      const newMax = res.balls[res.balls.length - 1]?.ballSeq ?? cursor;
      if (missedFrom !== null) {
        const from = missedFrom;
        missed += res.resynced ? Math.max(0, res.latestSeq - from) : res.balls.filter((b) => b.ballSeq > cursor).length;
      }
      setBalls((prev) => (res.resynced ? res.balls : mergeBalls(prev, res.balls)));
      setChat((prev) => mergeChat(prev, res.chat));
      cursor = Math.max(cursor, newMax);
      chatCursor = Math.max(chatCursor, res.chat[res.chat.length - 1]?.id ?? 0);
      window.localStorage.setItem(key, String(cursor));
      setLastSeenSeq(cursor);
      failures = 0;

      if (!res.hasMore) {
        if (missedFrom !== null && missed > 0) {
          toast.success(`Caught up ${missed} ball${missed === 1 ? "" : "s"} you missed`, {
            description: res.resynced ? "You were away a while, so we jumped to live." : "Nothing skipped: the feed is complete.",
          });
        }
        missedFrom = null;
        missed = 0;
        setStatus("live");
      }
    }

    function markFailure() {
      failures += 1;
      if (missedFrom === null) {
        missedFrom = cursor;
        missed = 0;
      }
      setStatus(typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "reconnecting");
    }

    function closeStream() {
      if (watchdog) clearTimeout(watchdog);
      source?.close();
      source = null;
    }

    function streamFailed() {
      closeStream();
      if (cancelled) return;
      streamFailures += 1;
      if (streamFailures >= STREAM_FAILS_BEFORE_POLLING) {
        // The stream is not getting through (a proxy, an old browser): fetch instead for a while.
        streamFailures = 0;
        pollUntil = Date.now() + STREAM_RETRY_MS;
        setTransport("polling");
        schedule(0);
        return;
      }
      markFailure();
      schedule(backoff());
    }

    function openStream() {
      const es = new EventSource(
        `/api/matches/${encodeURIComponent(matchId)}/stream?after_seq=${cursor}&after_chat_id=${chatCursor}`,
      );
      source = es;
      const arm = () => {
        if (watchdog) clearTimeout(watchdog);
        watchdog = setTimeout(() => {
          if (source === es) streamFailed();
        }, STREAM_SILENCE_MS);
      };
      arm();
      es.addEventListener("sync", (event) => {
        if (source !== es) return;
        try {
          const res = JSON.parse((event as MessageEvent<string>).data) as SyncDTO;
          arm();
          streamFailures = 0;
          setTransport("push");
          apply(res);
        } catch {
          streamFailed();
        }
      });
      es.addEventListener("ping", () => {
        if (source === es) arm();
      });
      // The server ends each stream after a while; reopen from the cursor straight away.
      es.addEventListener("end", () => {
        if (source !== es) return;
        closeStream();
        schedule(0);
      });
      es.onerror = () => {
        if (source === es) streamFailed();
      };
    }

    async function poll() {
      if (cancelled || inFlight) return;
      inFlight = true;
      try {
        const res = await syncMatchFn({ data: { matchId, afterSeq: cursor, afterChatId: chatCursor } });
        if (cancelled) return;
        if (!res) throw new Error("Match not found");
        apply(res);
        inFlight = false;
        schedule(res.hasMore ? 0 : POLL_MS);
      } catch {
        inFlight = false;
        if (cancelled) return;
        markFailure();
        schedule(backoff());
      }
    }

    function step() {
      if (cancelled || source) return;
      if (Date.now() < dropUntil.current) {
        // Simulated network drop: nothing gets through until it ends.
        markFailure();
        schedule(backoff());
        return;
      }
      if (canStream && Date.now() >= pollUntil) openStream();
      else void poll();
    }

    dropNow.current = () => {
      closeStream();
      markFailure();
      schedule(backoff());
    };
    const onOnline = () => schedule(0);
    const onVisible = () => {
      if (document.visibilityState === "visible" && !source) schedule(0);
    };
    const onOffline = () => setStatus("offline");
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    document.addEventListener("visibilitychange", onVisible);
    schedule(0);

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      closeStream();
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      document.removeEventListener("visibilitychange", onVisible);
    };
    // The initial snapshot only seeds the feed; it must not restart the stream.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchId]);

  const addChat = useCallback((message: ChatDTO) => setChat((prev) => mergeChat(prev, [message])), []);

  /** Lets a judge prove catch-up: nothing gets through for `seconds`, then the feed recovers. */
  const simulateDrop = useCallback((seconds: number) => {
    dropUntil.current = Date.now() + seconds * 1000;
    dropNow.current();
  }, []);

  return { balls, chat, status, transport, lastSeenSeq, addChat, simulateDrop };
}
