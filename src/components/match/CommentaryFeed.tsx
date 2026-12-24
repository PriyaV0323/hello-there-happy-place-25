import { Fragment } from "react";
import { WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { tokenClass } from "@/components/match/Scoreboard";
import type { FeedStatus, FeedTransport } from "@/hooks/use-match-feed";
import type { BallDTO, MatchDTO } from "@/lib/match.types";
import { cn } from "@/lib/utils";

function ballToken(b: BallDTO): string {
  switch (b.kind) {
    case "wicket":
      return "W";
    case "wide":
      return "wd";
    case "no_ball":
      return "nb";
    case "dot":
      return "0";
    default:
      return String(b.runsBat);
  }
}

function teamShort(match: MatchDTO, key: "A" | "B") {
  return key === "A" ? match.teamA.short : match.teamB.short;
}

export function CommentaryFeed({
  match,
  balls,
  status,
  transport,
  lastSeenSeq,
  highlightSeq,
  onSimulateDrop,
}: {
  transport: FeedTransport;
  match: MatchDTO;
  balls: BallDTO[];
  status: FeedStatus;
  lastSeenSeq: number;
  highlightSeq: number | null;
  onSimulateDrop: () => void;
}) {
  const ordered = [...balls].reverse();
  const overRuns = new Map<string, number>();
  for (const b of balls) {
    const key = `${b.matchNo}-${b.innings}-${b.overNo}`;
    overRuns.set(key, (overRuns.get(key) ?? 0) + b.runsTotal);
  }

  return (
    <section aria-label="Ball-by-ball commentary" className="flex flex-col gap-2">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <div className="min-w-0">
          <h2 className="font-display text-xl font-semibold uppercase">Ball by ball</h2>
          <p className="truncate text-xs text-muted-foreground" data-testid="last-seen">
            Last ball seen: #{lastSeenSeq} · a new ball every {match.ballIntervalSeconds}s ·{" "}
            <span data-testid="transport">{transport === "push" ? "live push" : "checking every 2s"}</span>
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="shrink-0 gap-1.5"
          onClick={onSimulateDrop}
          disabled={status !== "live"}
          title="Cuts this device off for 10 seconds, then catches up every missed ball"
        >
          <WifiOff className="size-4" />
          {status === "live" ? "Test a 10s drop" : "Catching up…"}
        </Button>
      </div>

      {ordered.length === 0 && (
        <p className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">
          The first ball is on its way…
        </p>
      )}

      <ol className="flex flex-col gap-1.5">
        {ordered.map((b) => {
          const token = ballToken(b);
          return (
            <Fragment key={b.ballSeq}>
              {b.matchComplete && (
                <li className="rounded-xl border border-primary/40 bg-primary/10 p-3 text-center">
                  <p className="font-display text-lg font-bold uppercase text-primary">{b.resultText}</p>
                  <p className="text-xs text-muted-foreground">Match #{b.matchNo} is over. The next one starts right away.</p>
                </li>
              )}
              {b.inningsComplete && !b.matchComplete && (
                <li className="rounded-xl border border-four/40 bg-four/10 p-3 text-center">
                  <p className="font-display text-lg font-bold uppercase text-four">Innings break</p>
                  <p className="text-xs text-muted-foreground">
                    {teamShort(match, b.battingTeam)} finish on {b.scoreRuns}/{b.scoreWickets}. Target {b.scoreRuns + 1}.
                  </p>
                </li>
              )}
              {b.overComplete && (
                <li className="flex items-center gap-2 px-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  <span className="h-px flex-1 bg-border" />
                  End of over {b.overNo + 1} · {overRuns.get(`${b.matchNo}-${b.innings}-${b.overNo}`) ?? 0} runs ·{" "}
                  {teamShort(match, b.battingTeam)} {b.scoreRuns}/{b.scoreWickets}
                  <span className="h-px flex-1 bg-border" />
                </li>
              )}
              <li
                id={`ball-${b.ballSeq}`}
                className={cn(
                  "grid animate-ball-in grid-cols-[auto_minmax(0,1fr)] gap-3 rounded-xl border border-border bg-card p-3",
                  b.isWicket && "border-wicket/50",
                  highlightSeq === b.ballSeq && "animate-cite ring-2 ring-primary",
                )}
              >
                <div className="flex w-11 flex-col items-center gap-1">
                  <span
                    className={cn(
                      "flex size-9 items-center justify-center rounded-full font-display text-base font-bold",
                      tokenClass(token),
                    )}
                  >
                    {token}
                  </span>
                  <span className="text-xs font-semibold tabular-nums text-muted-foreground">
                    {b.overNo}.{b.ballNo}
                  </span>
                </div>
                <div className="min-w-0">
                  <p className="text-sm leading-snug">{b.commentary}</p>
                  <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
                    {teamShort(match, b.battingTeam)} {b.scoreRuns}/{b.scoreWickets} · Inn {b.innings} · ball #{b.ballSeq}
                  </p>
                </div>
              </li>
            </Fragment>
          );
        })}
      </ol>
    </section>
  );
}
