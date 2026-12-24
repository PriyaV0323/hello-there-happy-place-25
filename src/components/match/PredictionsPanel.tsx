import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SignInPrompt, useFan } from "@/components/match/AuthControls";
import { POINTS, nextOverSlot, winnerSlot } from "@/lib/cricket/engine";
import { myPredictionsFn, placePredictionFn } from "@/lib/match.functions";
import type { BallDTO, MatchDTO, PredictionDTO, PredictionInput } from "@/lib/match.types";
import { cn } from "@/lib/utils";

const BANDS = [
  { pick: "low", label: "0–5 runs" },
  { pick: "mid", label: "6–9 runs" },
  { pick: "high", label: "10+ runs" },
] as const;

const STATUS_STYLE: Record<PredictionDTO["status"], string> = {
  open: "bg-secondary text-secondary-foreground",
  won: "bg-primary text-primary-foreground",
  lost: "bg-wicket/20 text-wicket",
  void: "bg-muted text-muted-foreground",
};

export function PredictionsPanel({ match, latest }: { match: MatchDTO; latest: BallDTO | null }) {
  const { session } = useFan();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const state = latest?.state ?? null;
  const overSlot = nextOverSlot(state, match.oversPerInnings);
  const winnerMatchNo = winnerSlot(state);

  const predictions = useQuery({
    queryKey: ["predictions", match.id, session?.user.id ?? null],
    queryFn: () => myPredictionsFn({ data: { matchId: match.id } }),
    enabled: !!session,
    refetchInterval: 8000,
  });

  // Picks settle when an over or innings ends: refresh shortly after.
  const settleKey = latest && (latest.overComplete || latest.inningsComplete) ? latest.ballSeq : 0;
  useEffect(() => {
    if (!settleKey) return;
    const t = setTimeout(() => {
      void queryClient.invalidateQueries({ queryKey: ["predictions", match.id] });
      void queryClient.invalidateQueries({ queryKey: ["leaderboard", match.id] });
    }, 2500);
    return () => clearTimeout(t);
  }, [settleKey, match.id, queryClient]);

  const place = useServerFn(placePredictionFn);
  const mutation = useMutation({
    mutationFn: (prediction: PredictionInput) => place({ data: { matchId: match.id, prediction } }),
    onSuccess: (res) => {
      setError(res.ok ? null : res.error);
      void queryClient.invalidateQueries({ queryKey: ["predictions", match.id] });
    },
    onError: () => setError("Could not save your prediction. Try again."),
  });

  const mine = predictions.data ?? [];
  const myOver = mine.find(
    (p) =>
      p.kind === "over_runs" && p.matchNo === overSlot.matchNo && p.innings === overSlot.innings && p.overNo === overSlot.overNo,
  );
  const currentMatchNo = state?.matchComplete ? state.matchNo + 1 : (state?.matchNo ?? 1);
  const myWinner = mine.find((p) => p.kind === "match_winner" && p.matchNo === (winnerMatchNo ?? currentMatchNo));
  const total = mine.reduce((sum, p) => sum + p.points, 0);

  return (
    <section aria-label="Match predictions" className="flex flex-col gap-3">
      <div>
        <h2 className="font-display text-xl font-semibold uppercase">Predictions</h2>
        <p className="text-xs text-muted-foreground">Call it before it happens. Points go on the leaderboard.</p>
      </div>

      {!session && (
        <SignInPrompt title="Sign in to predict" body="Create an account in seconds and start earning points." />
      )}

      <div className="rounded-xl border border-border bg-card p-4">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="font-semibold">
            Runs in over {overSlot.overNo + 1}
            <span className="text-muted-foreground"> · innings {overSlot.innings}</span>
          </h3>
          <span className="shrink-0 text-xs font-semibold text-primary">+{POINTS.over_runs} pts</span>
        </div>
        <p className="mt-0.5 text-xs text-muted-foreground">Locks when that over starts. You can change your pick until then.</p>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {BANDS.map((band) => (
            <Button
              key={band.pick}
              variant={myOver?.pick === band.pick ? "default" : "secondary"}
              disabled={!session || mutation.isPending}
              onClick={() =>
                mutation.mutate({
                  kind: "over_runs",
                  pick: band.pick,
                  matchNo: overSlot.matchNo,
                  innings: overSlot.innings,
                  overNo: overSlot.overNo,
                })
              }
              className="gap-1"
            >
              {myOver?.pick === band.pick && <Check className="size-4" />}
              {band.label}
            </Button>
          ))}
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card p-4">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="font-semibold">Who wins match #{winnerMatchNo ?? currentMatchNo}?</h3>
          <span className="shrink-0 text-xs font-semibold text-primary">+{POINTS.match_winner} pts</span>
        </div>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {winnerMatchNo === null
            ? "Closed for this match: picks lock when the first innings ends. Opens again next match."
            : "Open until the first innings ends."}
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          {(["A", "B"] as const).map((key) => {
            const team = key === "A" ? match.teamA : match.teamB;
            const picked = myWinner?.pick === key;
            return (
              <Button
                key={key}
                variant={picked ? "default" : "secondary"}
                disabled={!session || winnerMatchNo === null || mutation.isPending}
                onClick={() => {
                  if (winnerMatchNo !== null) mutation.mutate({ kind: "match_winner", pick: key, matchNo: winnerMatchNo });
                }}
                className="h-auto min-w-0 flex-col gap-0 py-2"
              >
                <span className="font-display text-lg font-bold uppercase">{team.short}</span>
                <span className="w-full truncate text-[11px] font-normal opacity-80">{team.name}</span>
              </Button>
            );
          })}
        </div>
      </div>

      {error && (
        <p role="alert" className="rounded-lg bg-wicket/15 px-3 py-2 text-sm text-wicket">
          {error}
        </p>
      )}

      {session && (
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="flex items-baseline justify-between">
            <h3 className="font-semibold">Your picks</h3>
            <span className="text-xs text-muted-foreground">{total} pts from the last {mine.length}</span>
          </div>
          {predictions.isError && <p className="mt-2 text-sm text-wicket">Could not load your picks.</p>}
          {mine.length === 0 && !predictions.isError && (
            <p className="mt-2 text-sm text-muted-foreground">No picks yet. Make your first call above.</p>
          )}
          <ul className="mt-2 flex flex-col divide-y divide-border">
            {mine.map((p) => (
              <li key={p.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-2 text-sm">
                <span className="min-w-0 truncate">
                  {p.kind === "over_runs"
                    ? `M${p.matchNo} · Inn ${p.innings} over ${p.overNo + 1}: ${BANDS.find((b) => b.pick === p.pick)?.label ?? p.pick}`
                    : `M${p.matchNo} winner: ${p.pick === "A" ? match.teamA.short : match.teamB.short}`}
                </span>
                <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold uppercase", STATUS_STYLE[p.status])}>
                  {p.status === "won" ? `+${p.points}` : p.status}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
