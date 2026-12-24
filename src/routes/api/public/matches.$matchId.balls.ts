import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

// Public, read-only catch-up endpoint: GET /api/public/matches/demo/balls?after_seq=120
// Returns every ball with ball_seq > after_seq in order (up to `limit`), plus the
// latest ball_seq so a caller knows whether to page again. Match data is public;
// nothing here is private and nothing is written.
const query = z.object({
  after_seq: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

export const Route = createFileRoute("/api/public/matches/$matchId/balls")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const url = new URL(request.url);
        const parsed = query.safeParse(Object.fromEntries(url.searchParams));
        if (!parsed.success) {
          return Response.json({ error: "after_seq and limit must be whole numbers" }, { status: 400 });
        }
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: match } = await supabaseAdmin
          .from("matches")
          .select("id, last_ball_seq")
          .eq("id", params.matchId)
          .maybeSingle();
        if (!match) return Response.json({ error: "Match not found" }, { status: 404 });
        const { data, error } = await supabaseAdmin
          .from("balls")
          .select(
            "ball_seq, match_no, innings, over_no, ball_no, kind, runs_bat, extras, runs_total, is_legal, is_wicket, wicket_kind, batter, bowler, batting_team, commentary, score_runs, score_wickets, target, over_complete, innings_complete, match_complete, winner, result_text, created_at",
          )
          .eq("match_id", params.matchId)
          .gt("ball_seq", parsed.data.after_seq)
          .order("ball_seq", { ascending: true })
          .limit(parsed.data.limit);
        if (error) return Response.json({ error: "Could not load balls" }, { status: 500 });
        const balls = data ?? [];
        const last = balls[balls.length - 1]?.ball_seq ?? parsed.data.after_seq;
        return Response.json(
          {
            match_id: match.id,
            after_seq: parsed.data.after_seq,
            latest_seq: match.last_ball_seq,
            has_more: last < match.last_ball_seq,
            balls,
          },
          { headers: { "Cache-Control": "no-store" } },
        );
      },
    },
  },
});
