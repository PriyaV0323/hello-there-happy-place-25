import type { BallEvent, SimState, TeamKey } from "@/lib/cricket/engine";

export type BallDTO = BallEvent;

export interface MatchDTO {
  id: string;
  title: string;
  venue: string;
  teamA: { name: string; short: string };
  teamB: { name: string; short: string };
  oversPerInnings: number;
  ballIntervalSeconds: number;
  status: string;
}

export interface ChatDTO {
  id: number;
  userId: string;
  displayName: string;
  body: string;
  createdAt: string;
}

export interface SyncDTO {
  match: MatchDTO;
  balls: BallDTO[];
  latestSeq: number;
  hasMore: boolean;
  /** True when the caller was too far behind and got a fresh snapshot instead of every ball. */
  resynced: boolean;
  /** When the next ball is due (ISO time); null when unknown. */
  nextBallAt: string | null;
  chat: ChatDTO[];
  serverTime: string;
}

export interface PredictionDTO {
  id: string;
  kind: "match_winner" | "over_runs";
  matchNo: number;
  innings: number;
  overNo: number;
  pick: string;
  status: "open" | "won" | "lost" | "void";
  points: number;
  createdAt: string;
}

export interface LeaderboardRow {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  points: number;
  won: number;
  settled: number;
}

export interface Citation {
  seq: number;
  matchNo: number;
  innings: number;
  label: string;
  summary: string;
}

export interface AskResult {
  ok: boolean;
  answer: string;
  grounded: boolean;
  citations: Citation[];
}

export type ActionResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

export type { SimState, TeamKey };

export const CATCHUP_PAGE = 100;
export const CATCHUP_WINDOW = 300;
export const SNAPSHOT_SIZE = 40;

export type PredictionInput =
  | { kind: "match_winner"; pick: "A" | "B"; matchNo: number }
  | { kind: "over_runs"; pick: "low" | "mid" | "high"; matchNo: number; innings: number; overNo: number };
