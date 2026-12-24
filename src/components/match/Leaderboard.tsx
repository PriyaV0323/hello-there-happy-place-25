import { useQuery } from "@tanstack/react-query";
import { Trophy } from "lucide-react";
import { useFan } from "@/components/match/AuthControls";
import { leaderboardFn } from "@/lib/match.functions";
import { cn } from "@/lib/utils";

export function Leaderboard({ matchId }: { matchId: string }) {
  const { userId } = useFan();
  const board = useQuery({
    queryKey: ["leaderboard", matchId],
    queryFn: () => leaderboardFn({ data: { matchId } }),
    refetchInterval: 10_000,
  });
  const rows = board.data ?? [];

  return (
    <section aria-label="Leaderboard" className="flex flex-col gap-3">
      <div>
        <h2 className="font-display text-xl font-semibold uppercase">Leaderboard</h2>
        <p className="text-xs text-muted-foreground">Top predictors across every demo match.</p>
      </div>
      <div className="rounded-xl border border-border bg-card">
        {board.isPending && <p className="p-4 text-sm text-muted-foreground">Loading the table…</p>}
        {board.isError && <p className="p-4 text-sm text-wicket">Could not load the leaderboard.</p>}
        {!board.isPending && !board.isError && rows.length === 0 && (
          <div className="flex flex-col items-center gap-2 p-6 text-center">
            <Trophy className="size-8 text-primary" />
            <p className="text-sm text-muted-foreground">Nobody is on the board yet. Make a prediction to take first place.</p>
          </div>
        )}
        <ol className="divide-y divide-border">
          {rows.map((row, i) => (
            <li
              key={row.userId}
              className={cn(
                "grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3",
                row.userId === userId && "bg-primary/10",
              )}
            >
              <span
                className={cn(
                  "flex size-7 items-center justify-center rounded-full font-display text-sm font-bold",
                  i === 0 ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground",
                )}
              >
                {i + 1}
              </span>
              <div className="min-w-0">
                <p className="truncate font-semibold">
                  {row.displayName}
                  {row.userId === userId && <span className="text-primary"> (you)</span>}
                </p>
                <p className="text-xs text-muted-foreground">
                  {row.won} of {row.settled} correct
                </p>
              </div>
              <span className="font-display text-xl font-bold tabular-nums">{row.points}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
