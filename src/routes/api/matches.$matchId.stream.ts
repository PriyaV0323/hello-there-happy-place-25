import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { cursorId, parseCursorId, sseEvent, streamWaitMs, STREAM_LIFETIME_MS } from "@/lib/live-stream";

// Live push over Server-Sent Events: GET /api/matches/demo/stream?after_seq=120&after_chat_id=7
// The server keeps the response open, generates each ball the moment it is due and pushes it.
// Every event is the result of syncMatch (the same read used for catch-up), so a stream that
// drops loses nothing: the browser reopens it with its cursor and gets every ball after it.
// Match data and visible chat are public; nothing private is sent.
const query = z.object({
  after_seq: z.coerce.number().int().min(0).optional(),
  after_chat_id: z.coerce.number().int().min(0).optional(),
});

export const Route = createFileRoute("/api/matches/$matchId/stream")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const url = new URL(request.url);
        const parsed = query.safeParse(Object.fromEntries(url.searchParams));
        if (!parsed.success) {
          return Response.json({ error: "after_seq and after_chat_id must be whole numbers" }, { status: 400 });
        }
        const resumed = parseCursorId(request.headers.get("last-event-id"));
        let seq = resumed?.seq ?? parsed.data.after_seq ?? 0;
        let chatId = resumed?.chatId ?? parsed.data.after_chat_id ?? 0;

        const { syncMatch } = await import("@/lib/match.server");
        const matchId = params.matchId;
        const encoder = new TextEncoder();
        const deadline = Date.now() + STREAM_LIFETIME_MS;
        let closed = false;
        let wake: (() => void) | null = null;
        const sleep = (ms: number) =>
          new Promise<void>((resolve) => {
            const timer = setTimeout(done, ms);
            function done() {
              clearTimeout(timer);
              wake = null;
              resolve();
            }
            wake = done;
          });

        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            const send = (text: string) => {
              if (!closed) controller.enqueue(encoder.encode(text));
            };
            const run = async () => {
              send("retry: 1000\n\n");
              let first = true;
              while (!closed) {
                const res = await syncMatch(matchId, seq, chatId);
                if (closed) return;
                if (!res) {
                  send(sseEvent("gone", { error: "Match not found" }));
                  break;
                }
                seq = Math.max(seq, res.resynced ? res.latestSeq : (res.balls[res.balls.length - 1]?.ballSeq ?? seq));
                chatId = Math.max(chatId, res.chat[res.chat.length - 1]?.id ?? 0);
                if (first || res.balls.length > 0 || res.chat.length > 0 || res.resynced) {
                  send(sseEvent("sync", res, cursorId(seq, chatId)));
                } else {
                  send(sseEvent("ping", { latestSeq: res.latestSeq }));
                }
                first = false;
                if (res.hasMore) continue;
                if (Date.now() >= deadline) {
                  send(sseEvent("end", { latestSeq: res.latestSeq }));
                  break;
                }
                await sleep(streamWaitMs(res.nextBallAt, Date.now()));
              }
            };
            run()
              .catch((error: unknown) => console.error("Live stream failed", error))
              .finally(() => {
                if (closed) return;
                closed = true;
                try {
                  controller.close();
                } catch {
                  // The browser already went away.
                }
              });
          },
          cancel() {
            closed = true;
            wake?.();
          },
        });

        return new Response(stream, {
          headers: {
            "Content-Type": "text/event-stream; charset=utf-8",
            // no-transform keeps proxies from buffering or re-encoding the stream.
            "Cache-Control": "no-cache, no-store, no-transform",
            "X-Accel-Buffering": "no",
          },
        });
      },
    },
  },
});
