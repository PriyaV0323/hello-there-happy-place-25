-- Krikbuzz Live core schema

CREATE TABLE public.users (
  user_id uuid PRIMARY KEY,
  display_name text NOT NULL DEFAULT 'Fan',
  avatar_url text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.users TO anon, authenticated;
GRANT ALL ON public.users TO service_role;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can read fan display names" ON public.users
  FOR SELECT TO anon, authenticated USING (true);

CREATE TABLE public.matches (
  id text PRIMARY KEY,
  title text NOT NULL,
  team_a text NOT NULL,
  team_a_short text NOT NULL,
  team_b text NOT NULL,
  team_b_short text NOT NULL,
  venue text NOT NULL DEFAULT '',
  overs_per_innings integer NOT NULL DEFAULT 5,
  ball_interval_seconds integer NOT NULL DEFAULT 3,
  status text NOT NULL DEFAULT 'live',
  current_match_no integer NOT NULL DEFAULT 1,
  last_ball_seq bigint NOT NULL DEFAULT 0,
  sim_anchor_at timestamptz NOT NULL DEFAULT now(),
  sim_anchor_seq bigint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.matches TO anon, authenticated;
GRANT ALL ON public.matches TO service_role;
ALTER TABLE public.matches ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can read matches" ON public.matches
  FOR SELECT TO anon, authenticated USING (true);

CREATE TABLE public.balls (
  match_id text NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  ball_seq bigint NOT NULL,
  match_no integer NOT NULL,
  innings smallint NOT NULL,
  over_no smallint NOT NULL,
  ball_no smallint NOT NULL,
  kind text NOT NULL,
  runs_bat smallint NOT NULL DEFAULT 0,
  extras smallint NOT NULL DEFAULT 0,
  runs_total smallint NOT NULL DEFAULT 0,
  is_legal boolean NOT NULL DEFAULT true,
  is_wicket boolean NOT NULL DEFAULT false,
  wicket_kind text,
  batter text NOT NULL,
  non_striker text NOT NULL,
  bowler text NOT NULL,
  batting_team text NOT NULL,
  commentary text NOT NULL,
  score_runs integer NOT NULL,
  score_wickets integer NOT NULL,
  target integer,
  over_complete boolean NOT NULL DEFAULT false,
  innings_complete boolean NOT NULL DEFAULT false,
  match_complete boolean NOT NULL DEFAULT false,
  winner text,
  result_text text,
  state jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, ball_seq)
);
CREATE INDEX balls_match_over_idx ON public.balls (match_id, match_no, innings, over_no);
GRANT SELECT ON public.balls TO anon, authenticated;
GRANT ALL ON public.balls TO service_role;
ALTER TABLE public.balls ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can read balls" ON public.balls
  FOR SELECT TO anon, authenticated USING (true);

CREATE TABLE public.predictions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(user_id) ON DELETE CASCADE,
  match_id text NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  match_no integer NOT NULL,
  kind text NOT NULL,
  innings smallint NOT NULL DEFAULT 0,
  over_no smallint NOT NULL DEFAULT 0,
  pick text NOT NULL,
  status text NOT NULL DEFAULT 'open',
  points integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  CONSTRAINT predictions_kind_chk CHECK (kind IN ('match_winner', 'over_runs')),
  CONSTRAINT predictions_status_chk CHECK (status IN ('open', 'won', 'lost', 'void')),
  CONSTRAINT predictions_one_per_slot UNIQUE (user_id, match_id, match_no, kind, innings, over_no)
);
CREATE INDEX predictions_open_idx ON public.predictions (match_id, status, kind, match_no, innings, over_no);
CREATE INDEX predictions_user_idx ON public.predictions (user_id, created_at DESC);
GRANT SELECT ON public.predictions TO authenticated;
GRANT ALL ON public.predictions TO service_role;
ALTER TABLE public.predictions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Fans read their own predictions" ON public.predictions
  FOR SELECT TO authenticated USING (user_id = (select auth.uid()));

CREATE TABLE public.chat_messages (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  match_id text NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.users(user_id) ON DELETE CASCADE,
  display_name text NOT NULL,
  body text NOT NULL,
  is_flagged boolean NOT NULL DEFAULT false,
  flag_reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX chat_messages_match_idx ON public.chat_messages (match_id, id);
CREATE INDEX chat_messages_user_idx ON public.chat_messages (user_id);
GRANT SELECT ON public.chat_messages TO anon, authenticated;
GRANT ALL ON public.chat_messages TO service_role;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can read clean chat messages" ON public.chat_messages
  FOR SELECT TO anon, authenticated USING (is_flagged = false);

-- Settles every open prediction whose over or match has finished. Idempotent.
CREATE OR REPLACE FUNCTION public.resolve_predictions(p_match_id text)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  -- Over-runs: settle once the over (or the innings) has ended.
  WITH done AS (
    SELECT b.match_no, b.innings, b.over_no, sum(b.runs_total)::int AS runs
    FROM public.balls b
    WHERE b.match_id = p_match_id
      AND (b.match_no, b.innings, b.over_no) IN (
        SELECT p.match_no, p.innings, p.over_no FROM public.predictions p
        WHERE p.match_id = p_match_id AND p.status = 'open' AND p.kind = 'over_runs')
    GROUP BY b.match_no, b.innings, b.over_no
    HAVING bool_or(b.over_complete OR b.innings_complete)
  )
  UPDATE public.predictions p
  SET status = CASE WHEN p.pick = (CASE WHEN d.runs <= 5 THEN 'low' WHEN d.runs <= 9 THEN 'mid' ELSE 'high' END)
                    THEN 'won' ELSE 'lost' END,
      points = CASE WHEN p.pick = (CASE WHEN d.runs <= 5 THEN 'low' WHEN d.runs <= 9 THEN 'mid' ELSE 'high' END)
                    THEN 10 ELSE 0 END,
      resolved_at = now()
  FROM done d
  WHERE p.match_id = p_match_id AND p.status = 'open' AND p.kind = 'over_runs'
    AND p.match_no = d.match_no AND p.innings = d.innings AND p.over_no = d.over_no;

  -- Over-runs for an over that was never bowled (innings ended first): void.
  UPDATE public.predictions p
  SET status = 'void', resolved_at = now()
  WHERE p.match_id = p_match_id AND p.status = 'open' AND p.kind = 'over_runs'
    AND EXISTS (
      SELECT 1 FROM public.balls b
      WHERE b.match_id = p_match_id AND b.match_no = p.match_no
        AND b.innings = p.innings AND b.innings_complete);

  -- Match winner.
  UPDATE public.predictions p
  SET status = CASE WHEN b.winner IS NULL THEN 'void' WHEN p.pick = b.winner THEN 'won' ELSE 'lost' END,
      points = CASE WHEN b.winner IS NOT NULL AND p.pick = b.winner THEN 25 ELSE 0 END,
      resolved_at = now()
  FROM public.balls b
  WHERE p.match_id = p_match_id AND p.status = 'open' AND p.kind = 'match_winner'
    AND b.match_id = p_match_id AND b.match_no = p.match_no AND b.match_complete;

  -- Anything still open from an earlier loop of the match can never settle: void.
  UPDATE public.predictions p
  SET status = 'void', resolved_at = now()
  FROM public.matches m
  WHERE m.id = p_match_id AND p.match_id = p_match_id AND p.status = 'open'
    AND p.match_no < m.current_match_no - 1;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.resolve_predictions(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_predictions(text) TO service_role;

CREATE OR REPLACE FUNCTION public.leaderboard(p_match_id text, p_limit integer DEFAULT 20)
RETURNS TABLE (user_id uuid, display_name text, avatar_url text, points bigint, won bigint, settled bigint)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT p.user_id, u.display_name, u.avatar_url,
         sum(p.points)::bigint AS points,
         count(*) FILTER (WHERE p.status = 'won')::bigint AS won,
         count(*) FILTER (WHERE p.status IN ('won', 'lost'))::bigint AS settled
  FROM public.predictions p
  JOIN public.users u ON u.user_id = p.user_id
  WHERE p.match_id = p_match_id
  GROUP BY p.user_id, u.display_name, u.avatar_url
  ORDER BY points DESC, won DESC, min(p.created_at) ASC
  LIMIT greatest(1, least(p_limit, 100));
$$;
REVOKE EXECUTE ON FUNCTION public.leaderboard(text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.leaderboard(text, integer) TO service_role;

INSERT INTO public.matches (id, title, team_a, team_a_short, team_b, team_b_short, venue, overs_per_innings, ball_interval_seconds)
VALUES ('demo', 'Krikbuzz Super 5 · Always-Live Demo', 'Mumbai Mavericks', 'MUM', 'Chennai Chargers', 'CHE', 'Krikbuzz Arena, Bengaluru', 5, 3);
