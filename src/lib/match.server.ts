// Server-only match logic: simulator tick, catch-up sync, predictions, chat, leaderboard.
import { nextBall, openOverSlots, winnerSlot, type BallEvent, type SimConfig, type SimState } from "@/lib/cricket/engine";
import { moderateMessage } from "@/lib/moderation";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Database } from "@/integrations/supabase/types";
import {
  CATCHUP_PAGE,
  CATCHUP_WINDOW,
  SNAPSHOT_SIZE,
  type ActionResult,
  type BallDTO,
  type ChatDTO,
  type LeaderboardRow,
  type MatchDTO,
  type PredictionDTO,
  type PredictionInput,
  type SyncDTO,
} from "@/lib/match.types";

type MatchRow = Database["public"]["Tables"]["matches"]["Row"];
type BallRow = Database["public"]["Tables"]["balls"]["Row"];
type BallInsert = Database["public"]["Tables"]["balls"]["Insert"];

// After a quiet spell (nobody watching) the simulator resumes instead of replaying
// the whole gap: at most this many balls are generated in one tick.
const MAX_BALLS_PER_TICK = 20;

export function configOf(m: MatchRow): SimConfig {
  return {
    oversPerInnings: m.overs_per_innings,
    teamA: { name: m.team_a, short: m.team_a_short },
    teamB: { name: m.team_b, short: m.team_b_short },
  };
}

function matchDTO(m: MatchRow): MatchDTO {
  return {
    id: m.id,
    title: m.title,
    venue: m.venue,
    teamA: { name: m.team_a, short: m.team_a_short },
    teamB: { name: m.team_b, short: m.team_b_short },
    oversPerInnings: m.overs_per_innings,
    ballIntervalSeconds: m.ball_interval_seconds,
    status: m.status,
  };
}

function toRow(matchId: string, b: BallEvent): BallInsert {
  return {
    match_id: matchId,
    ball_seq: b.ballSeq,
    match_no: b.matchNo,
    innings: b.innings,
    over_no: b.overNo,
    ball_no: b.ballNo,
    kind: b.kind,
    runs_bat: b.runsBat,
    extras: b.extras,
    runs_total: b.runsTotal,
    is_legal: b.isLegal,
    is_wicket: b.isWicket,
    wicket_kind: b.wicketKind,
    batter: b.batter,
    non_striker: b.nonStriker,
    bowler: b.bowler,
    batting_team: b.battingTeam,
    commentary: b.commentary,
    score_runs: b.scoreRuns,
    score_wickets: b.scoreWickets,
    target: b.target,
    over_complete: b.overComplete,
    innings_complete: b.inningsComplete,
    match_complete: b.matchComplete,
    winner: b.winner,
    result_text: b.resultText,
    state: b.state as unknown as BallInsert["state"],
  };
}

function toDTO(r: BallRow): BallDTO {
  return {
    ballSeq: r.ball_seq,
    matchNo: r.match_no,
    innings: r.innings === 2 ? 2 : 1,
    overNo: r.over_no,
    ballNo: r.ball_no,
    kind: r.kind as BallDTO["kind"],
    runsBat: r.runs_bat,
    extras: r.extras,
    runsTotal: r.runs_total,
    isLegal: r.is_legal,
    isWicket: r.is_wicket,
    wicketKind: r.wicket_kind,
    batter: r.batter,
    nonStriker: r.non_striker,
    bowler: r.bowler,
    battingTeam: r.batting_team === "B" ? "B" : "A",
    commentary: r.commentary,
    scoreRuns: r.score_runs,
    scoreWickets: r.score_wickets,
    target: r.target,
    overComplete: r.over_complete,
    inningsComplete: r.innings_complete,
    matchComplete: r.match_complete,
    winner: r.winner === "A" || r.winner === "B" ? r.winner : null,
    resultText: r.result_text,
    state: r.state as unknown as SimState,
  };
}

export async function loadMatch(matchId: string): Promise<MatchRow | null> {
  const { data, error } = await supabaseAdmin.from("matches").select("*").eq("id", matchId).maybeSingle();
  if (error) throw new Error(`Could not load match: ${error.message}`);
  return data;
}

export async function latestBall(matchId: string): Promise<BallRow | null> {
  const { data, error } = await supabaseAdmin
    .from("balls")
    .select("*")
    .eq("match_id", matchId)
    .order("ball_seq", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`Could not load the latest ball: ${error.message}`);
  return data;
}

/**
 * Advances the always-live match to "now". One ball is due every
 * ball_interval_seconds since the anchor; any request can generate the due balls.
 * Generation is deterministic and inserts ignore duplicates, so concurrent ticks agree.
 * Returns the latest ball_seq and when the next ball is due (so a push stream can wake up for it).
 */
export async function tickMatch(m: MatchRow): Promise<{ latestSeq: number; nextBallAt: string | null }> {
  if (m.status !== "live") return { latestSeq: m.last_ball_seq, nextBallAt: null };
  const intervalMs = m.ball_interval_seconds * 1000;
  const now = Date.now();
  const anchorAt = Date.parse(m.sim_anchor_at);
  const dueAt = (seq: number) => new Date(anchorAt + (seq - m.sim_anchor_seq) * intervalMs).toISOString();
  let dueSeq = m.sim_anchor_seq + Math.floor((now - anchorAt) / intervalMs);
  if (dueSeq <= m.last_ball_seq) return { latestSeq: m.last_ball_seq, nextBallAt: dueAt(m.last_ball_seq + 1) };

  const last = await latestBall(m.id);
  const lastSeq = last?.ball_seq ?? 0;
  if (dueSeq <= lastSeq) return { latestSeq: lastSeq, nextBallAt: dueAt(lastSeq + 1) };

  let reanchor: { sim_anchor_at: string; sim_anchor_seq: number } | null = null;
  if (dueSeq - lastSeq > MAX_BALLS_PER_TICK) {
    // Resume after a quiet spell: the next ball is due right now.
    dueSeq = lastSeq + 1;
    reanchor = { sim_anchor_at: new Date(now - intervalMs).toISOString(), sim_anchor_seq: lastSeq };
  }

  const cfg = configOf(m);
  const generated: BallEvent[] = [];
  let state = last ? (last.state as unknown as SimState) : null;
  for (let seq = lastSeq + 1; seq <= dueSeq; seq++) {
    const ball = nextBall(state, seq, cfg);
    generated.push(ball);
    state = ball.state;
  }

  const { error: insertError } = await supabaseAdmin
    .from("balls")
    .upsert(generated.map((b) => toRow(m.id, b)), { onConflict: "match_id,ball_seq", ignoreDuplicates: true });
  if (insertError) throw new Error(`Could not store balls: ${insertError.message}`);

  const lastGenerated = generated[generated.length - 1];
  const { error: updateError } = await supabaseAdmin
    .from("matches")
    .update({
      last_ball_seq: dueSeq,
      current_match_no: lastGenerated?.matchNo ?? m.current_match_no,
      updated_at: new Date(now).toISOString(),
      ...(reanchor ?? {}),
    })
    .eq("id", m.id)
    .lt("last_ball_seq", dueSeq);
  if (updateError) console.error("Could not update match progress", updateError.message);

  if (generated.some((b) => b.overComplete || b.inningsComplete)) {
    const { error: resolveError } = await supabaseAdmin.rpc("resolve_predictions", { p_match_id: m.id });
    if (resolveError) console.error("Could not settle predictions", resolveError.message);
  }
  // After a re-anchor the ball just generated was due "now", so the next one is one interval away.
  return { latestSeq: dueSeq, nextBallAt: reanchor ? new Date(now + intervalMs).toISOString() : dueAt(dueSeq + 1) };
}

async function loadChat(matchId: string, afterChatId: number | null): Promise<ChatDTO[]> {
  const base = supabaseAdmin
    .from("chat_messages")
    .select("id, user_id, display_name, body, created_at")
    .eq("match_id", matchId)
    .eq("is_flagged", false);
  const { data, error } =
    afterChatId === null
      ? await base.order("id", { ascending: false }).limit(SNAPSHOT_SIZE)
      : await base.gt("id", afterChatId).order("id", { ascending: true }).limit(CATCHUP_PAGE);
  if (error) throw new Error(`Could not load chat: ${error.message}`);
  const rows = afterChatId === null ? [...(data ?? [])].reverse() : (data ?? []);
  return rows.map((r) => ({
    id: r.id,
    userId: r.user_id,
    displayName: r.display_name,
    body: r.body,
    createdAt: r.created_at,
  }));
}

/**
 * The single read path for live data and for reconnect catch-up.
 * - afterSeq null: a snapshot of the latest balls.
 * - afterSeq N: every ball with ball_seq > N in order, a page at a time (hasMore).
 * - more than CATCHUP_WINDOW behind: a fresh snapshot, flagged as resynced.
 */
export async function syncMatch(
  matchId: string,
  afterSeq: number | null,
  afterChatId: number | null,
): Promise<SyncDTO | null> {
  const m = await loadMatch(matchId);
  if (!m) return null;

  let latestSeq = m.last_ball_seq;
  let nextBallAt: string | null = null;
  try {
    ({ latestSeq, nextBallAt } = await tickMatch(m));
  } catch (error) {
    // Reads still work if a tick fails; the next request retries it.
    console.error("Simulator tick failed", error);
  }

  const resynced = afterSeq !== null && latestSeq - afterSeq > CATCHUP_WINDOW;
  const snapshot = afterSeq === null || resynced;

  const base = supabaseAdmin.from("balls").select("*").eq("match_id", matchId);
  // Nothing new since the caller's cursor: skip the read (the push stream asks often).
  const upToDate = !snapshot && afterSeq !== null && latestSeq <= afterSeq;
  // Balls and chat are independent reads, so they run side by side.
  const [{ data, error }, chat] = await Promise.all([
    upToDate
      ? Promise.resolve({ data: [] as BallRow[], error: null })
      : snapshot
        ? base.order("ball_seq", { ascending: false }).limit(SNAPSHOT_SIZE)
        : base.gt("ball_seq", afterSeq).order("ball_seq", { ascending: true }).limit(CATCHUP_PAGE),
    loadChat(matchId, afterChatId),
  ]);
  if (error) throw new Error(`Could not load balls: ${error.message}`);
  const rows = snapshot ? [...(data ?? [])].reverse() : (data ?? []);
  const balls = rows.map(toDTO);
  const lastReturned = balls[balls.length - 1]?.ballSeq ?? afterSeq ?? 0;

  return {
    match: matchDTO(m),
    balls,
    latestSeq: Math.max(latestSeq, lastReturned),
    hasMore: lastReturned < latestSeq,
    resynced,
    nextBallAt,
    chat,
    serverTime: new Date().toISOString(),
  };
}

export interface SessionUser {
  id: string;
  name?: string | null | undefined;
  email?: string | null | undefined;
  image?: string | null | undefined;
}

export function defaultDisplayName(user: SessionUser): string {
  const name = user.name?.trim();
  if (name) return name.slice(0, 24);
  return `Fan-${user.id.replace(/-/g, "").slice(0, 4).toUpperCase()}`;
}

/** Makes sure the signed-in fan has a row in users, and returns their display name. */
export async function ensureUser(user: SessionUser): Promise<string> {
  const fallback = defaultDisplayName(user);
  const { error } = await supabaseAdmin
    .from("users")
    .upsert(
      { user_id: user.id, display_name: fallback, avatar_url: user.image ?? null },
      { onConflict: "user_id", ignoreDuplicates: true },
    );
  if (error) throw new Error(`Could not save the fan profile: ${error.message}`);
  const { data } = await supabaseAdmin.from("users").select("display_name").eq("user_id", user.id).maybeSingle();
  return data?.display_name ?? fallback;
}

export async function setDisplayName(user: SessionUser, name: string): Promise<ActionResult<{ displayName: string }>> {
  const clean = name.trim().replace(/\s+/g, " ");
  if (clean.length < 2 || clean.length > 24) return { ok: false, error: "Use 2 to 24 characters." };
  const verdict = moderateMessage(clean);
  if (!verdict.ok) return { ok: false, error: "Pick a friendlier name." };
  await ensureUser(user);
  const { error } = await supabaseAdmin.from("users").update({ display_name: clean }).eq("user_id", user.id);
  if (error) return { ok: false, error: "Could not save your name. Try again." };
  return { ok: true, data: { displayName: clean } };
}

export async function getProfile(user: SessionUser): Promise<{ displayName: string }> {
  return { displayName: await ensureUser(user) };
}

function predictionDTO(r: Database["public"]["Tables"]["predictions"]["Row"]): PredictionDTO {
  return {
    id: r.id,
    kind: r.kind === "match_winner" ? "match_winner" : "over_runs",
    matchNo: r.match_no,
    innings: r.innings,
    overNo: r.over_no,
    pick: r.pick,
    status: r.status === "won" || r.status === "lost" || r.status === "void" ? r.status : "open",
    points: r.points,
    createdAt: r.created_at,
  };
}

export async function listPredictions(userId: string, matchId: string): Promise<PredictionDTO[]> {
  const { data, error } = await supabaseAdmin
    .from("predictions")
    .select("*")
    .eq("user_id", userId)
    .eq("match_id", matchId)
    .order("created_at", { ascending: false })
    .limit(30);
  if (error) throw new Error(`Could not load predictions: ${error.message}`);
  return (data ?? []).map(predictionDTO);
}

export async function placePrediction(
  user: SessionUser,
  matchId: string,
  input: PredictionInput,
): Promise<ActionResult<PredictionDTO>> {
  const m = await loadMatch(matchId);
  if (!m) return { ok: false, error: "Match not found." };
  await ensureUser(user);
  const last = await latestBall(matchId);
  const state = last ? (last.state as unknown as SimState) : null;

  let slot: { match_no: number; innings: number; over_no: number };
  if (input.kind === "match_winner") {
    const open = winnerSlot(state);
    if (open === null || open !== input.matchNo) {
      return { ok: false, error: "Winner picks close when the first innings ends." };
    }
    slot = { match_no: open, innings: 0, over_no: 0 };
  } else {
    const open = openOverSlots(state, m.overs_per_innings).find(
      (o) => o.matchNo === input.matchNo && o.innings === input.innings && o.overNo === input.overNo,
    );
    if (!open) return { ok: false, error: "That over has already started. Pick the next one." };
    slot = { match_no: open.matchNo, innings: open.innings, over_no: open.overNo };
  }

  const { data: existing } = await supabaseAdmin
    .from("predictions")
    .select("id, status")
    .eq("user_id", user.id)
    .eq("match_id", matchId)
    .eq("kind", input.kind)
    .eq("match_no", slot.match_no)
    .eq("innings", slot.innings)
    .eq("over_no", slot.over_no)
    .maybeSingle();

  if (existing && existing.status !== "open") return { ok: false, error: "That prediction is already settled." };

  const query = existing
    ? supabaseAdmin.from("predictions").update({ pick: input.pick }).eq("id", existing.id).eq("status", "open")
    : supabaseAdmin
        .from("predictions")
        .insert({ user_id: user.id, match_id: matchId, kind: input.kind, pick: input.pick, ...slot });
  const { data, error } = await query.select("*").maybeSingle();
  if (error || !data) return { ok: false, error: "Could not save your prediction. Try again." };
  return { ok: true, data: predictionDTO(data) };
}

export async function getLeaderboard(matchId: string): Promise<LeaderboardRow[]> {
  const { data, error } = await supabaseAdmin.rpc("leaderboard", { p_match_id: matchId, p_limit: 25 });
  if (error) throw new Error(`Could not load the leaderboard: ${error.message}`);
  return (data ?? []).map((r) => ({
    userId: r.user_id,
    displayName: r.display_name,
    avatarUrl: r.avatar_url,
    points: Number(r.points),
    won: Number(r.won),
    settled: Number(r.settled),
  }));
}

export async function sendChat(user: SessionUser, matchId: string, body: string): Promise<ActionResult<ChatDTO>> {
  const m = await loadMatch(matchId);
  if (!m) return { ok: false, error: "Match not found." };
  const displayName = await ensureUser(user);
  const text = body.trim();
  const verdict = moderateMessage(text);
  const { data, error } = await supabaseAdmin
    .from("chat_messages")
    .insert({
      match_id: matchId,
      user_id: user.id,
      display_name: displayName,
      body: text.slice(0, 500),
      is_flagged: !verdict.ok,
      flag_reason: verdict.reason,
    })
    .select("id, user_id, display_name, body, created_at")
    .single();
  if (!verdict.ok) return { ok: false, error: verdict.reason ?? "Message blocked." };
  if (error || !data) return { ok: false, error: "Could not send your message. Try again." };
  return {
    ok: true,
    data: { id: data.id, userId: data.user_id, displayName: data.display_name, body: data.body, createdAt: data.created_at },
  };
}

export async function ballsForQA(matchId: string, currentMatchNo: number): Promise<BallDTO[]> {
  const { data, error } = await supabaseAdmin
    .from("balls")
    .select("*")
    .eq("match_id", matchId)
    .gte("match_no", Math.max(1, currentMatchNo - 1))
    .order("ball_seq", { ascending: true })
    .limit(400);
  if (error) throw new Error(`Could not load balls: ${error.message}`);
  return (data ?? []).map(toDTO);
}
