import { Link } from "@tanstack/react-router";
import { BrandMark } from "@/components/BrandMark";
import { AccountMenu } from "@/components/match/AuthControls";
import { SQUADS, oversText, type TeamKey } from "@/lib/cricket/engine";
import type { FeedStatus } from "@/hooks/use-match-feed";
import type { BallDTO, MatchDTO } from "@/lib/match.types";
import { cn } from "@/lib/utils";

export function tokenClass(token: string): string {
  if (token === "W") return "bg-wicket text-destructive-foreground";
  if (token === "4") return "bg-four text-background";
  if (token === "6") return "bg-six text-primary-foreground";
  if (token === "wd" || token.startsWith("nb")) return "bg-extra text-background";
  if (token === "0") return "bg-muted text-muted-foreground";
  return "bg-secondary text-secondary-foreground";
}

function short(match: MatchDTO, team: TeamKey) {
  return team === "A" ? match.teamA.short : match.teamB.short;
}

const STATUS_TEXT: Record<FeedStatus, string> = {
  live: "Live",
  reconnecting: "Reconnecting",
  offline: "Offline",
};

export function Scoreboard({ match, latest, status }: { match: MatchDTO; latest: BallDTO | null; status: FeedStatus }) {
  const s = latest?.state ?? null;
  const batting: TeamKey = s?.battingTeam ?? "A";
  const bowling: TeamKey = batting === "A" ? "B" : "A";
  const crr = s && s.legalBalls > 0 ? ((s.runs * 6) / s.legalBalls).toFixed(2) : "0.00";
  const ballsLeft = s ? match.oversPerInnings * 6 - s.legalBalls : 0;
  const need = s && s.target !== null ? Math.max(0, s.target - s.runs) : null;

  let situation = `${match.oversPerInnings}-over match · ${match.venue}`;
  if (s?.matchComplete) situation = `${latest?.resultText ?? "Match over"} · next match starting`;
  else if (s?.inningsComplete) situation = `Innings break · ${short(match, bowling)} need ${s.runs + 1} to win`;
  else if (s && need !== null) situation = `${short(match, batting)} need ${need} off ${ballsLeft} ball${ballsLeft === 1 ? "" : "s"}`;

  const striker = s ? (SQUADS[batting][s.striker] ?? "") : "";
  const nonStriker = s ? (SQUADS[batting][s.nonStriker] ?? "") : "";
  const strikerScore = s?.bat[String(s.striker)];
  const nonStrikerScore = s?.bat[String(s.nonStriker)];

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-pitch shadow-lg">
      <div className="mx-auto w-full max-w-5xl px-3 pt-2 pb-2">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
          <Link to="/" className="flex min-w-0 items-center gap-2">
            <BrandMark className="size-6 shrink-0" />
            <span className="truncate font-display text-lg font-bold uppercase tracking-wide">Krikbuzz Live</span>
            <span
              className={cn(
                "flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase",
                status === "live" ? "bg-live/20 text-live" : "bg-extra/20 text-extra",
              )}
              role="status"
            >
              <span className={cn("size-1.5 rounded-full", status === "live" ? "animate-pulse bg-live" : "bg-extra")} />
              {STATUS_TEXT[status]}
            </span>
          </Link>
          <AccountMenu />
        </div>

        <div className="mt-2 grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3">
          <div className="min-w-0">
            <div className="flex items-baseline gap-2">
              <span className="font-display text-2xl font-bold uppercase text-primary">{short(match, batting)}</span>
              <span className="font-display text-4xl font-bold leading-none tabular-nums" data-testid="score">
                {s ? `${s.runs}/${s.wickets}` : "0/0"}
              </span>
              <span className="text-sm text-muted-foreground tabular-nums">
                ({s ? oversText(s.legalBalls) : "0.0"}/{match.oversPerInnings} ov)
              </span>
            </div>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">
              {s && s.innings === 2 && s.firstInningsRuns !== null
                ? `${short(match, bowling)} ${s.firstInningsRuns} · `
                : `vs ${short(match, bowling)} · `}
              CRR {crr} · Match #{s?.matchNo ?? 1}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap justify-end gap-1" aria-label="This over">
            {(s?.thisOver ?? []).slice(-8).map((t, i) => (
              <span
                key={`${i}-${t}`}
                className={cn(
                  "flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-[11px] font-bold",
                  tokenClass(t),
                )}
              >
                {t}
              </span>
            ))}
          </div>
        </div>

        <p className="mt-1.5 truncate text-sm font-medium text-foreground">{situation}</p>
        {s && !s.inningsComplete && (
          <p className="truncate text-xs text-muted-foreground">
            <span className="text-foreground">{striker}*</span> {strikerScore?.r ?? 0}({strikerScore?.b ?? 0}) · {nonStriker}{" "}
            {nonStrikerScore?.r ?? 0}({nonStrikerScore?.b ?? 0}) · Bowling: {latest?.bowler}
          </p>
        )}
      </div>
    </header>
  );
}
