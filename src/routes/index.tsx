import { useCallback, useEffect, useState } from "react";
import { createFileRoute, notFound, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { z } from "zod";
import { MessagesSquare, Radio, Target, Trophy } from "lucide-react";
import { AskDrawer } from "@/components/match/AskDrawer";
import { CommentaryFeed } from "@/components/match/CommentaryFeed";
import { FanChat } from "@/components/match/FanChat";
import { Leaderboard } from "@/components/match/Leaderboard";
import { PredictionsPanel } from "@/components/match/PredictionsPanel";
import { Scoreboard } from "@/components/match/Scoreboard";
import { useMatchFeed } from "@/hooks/use-match-feed";
import { syncMatchFn } from "@/lib/match.functions";
import { cn } from "@/lib/utils";

const MATCH_ID = "demo";

const TABS = [
  { id: "live", label: "Live", icon: Radio },
  { id: "predict", label: "Predict", icon: Target },
  { id: "board", label: "Board", icon: Trophy },
  { id: "chat", label: "Chat", icon: MessagesSquare },
] as const;
type TabId = (typeof TABS)[number]["id"];

export const Route = createFileRoute("/")({
  validateSearch: z.object({ tab: z.string().optional() }),
  loader: async () => {
    const snapshot = await syncMatchFn({ data: { matchId: MATCH_ID, afterSeq: null, afterChatId: null } });
    if (!snapshot) throw notFound();
    return snapshot;
  },
  head: () => ({
    meta: [
      { title: "Krikbuzz Live · Live Match Centre" },
      {
        name: "description",
        content: "Follow the always-live demo match ball by ball, make predictions, chat with fans and ask the AI match analyst.",
      },
      { property: "og:title", content: "Krikbuzz Live · Live Match Centre" },
      {
        property: "og:description",
        content: "Ball-by-ball commentary, predictions, leaderboard, fan chat and grounded AI answers.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: MatchCentre,
  errorComponent: MatchError,
  notFoundComponent: () => (
    <div className="flex min-h-screen items-center justify-center p-6 text-center text-muted-foreground">
      The demo match could not be found.
    </div>
  ),
});

function MatchError({ reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="font-display text-2xl font-bold uppercase">The match centre didn't load</h1>
      <p className="text-sm text-muted-foreground">The live feed could not be reached. Try again in a moment.</p>
      <button
        className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
        onClick={() => {
          void router.invalidate();
          reset();
        }}
      >
        Try again
      </button>
    </div>
  );
}

function MatchCentre() {
  const initial = Route.useLoaderData();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const tab: TabId = TABS.find((t) => t.id === search.tab)?.id ?? "live";
  const { balls, chat, status, transport, lastSeenSeq, addChat, simulateDrop } = useMatchFeed(MATCH_ID, initial);
  const [highlightSeq, setHighlightSeq] = useState<number | null>(null);
  const latest = balls[balls.length - 1] ?? null;
  const match = initial.match;

  const setTab = useCallback(
    (id: TabId) => {
      void navigate({ to: ".", search: id === "live" ? {} : { tab: id }, replace: true, resetScroll: false });
    },
    [navigate],
  );

  useEffect(() => {
    if (highlightSeq === null) return;
    const el = document.getElementById(`ball-${highlightSeq}`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    const t = setTimeout(() => setHighlightSeq(null), 3000);
    return () => clearTimeout(t);
  }, [highlightSeq, tab]);

  const side = tab === "live" ? "predict" : tab;

  return (
    <div className="min-h-screen bg-background pb-24 lg:pb-8">
      <Scoreboard match={match} latest={latest} status={status} />

      <main className="mx-auto grid w-full max-w-5xl gap-6 px-3 pt-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <h1 className="sr-only">{match.title}</h1>
        <div className={cn(tab === "live" ? "block" : "hidden", "lg:block")}>
          <CommentaryFeed
            match={match}
            balls={balls}
            status={status}
            transport={transport}
            lastSeenSeq={lastSeenSeq}
            highlightSeq={highlightSeq}
            onSimulateDrop={() => simulateDrop(10)}
          />
        </div>

        <div className={cn(tab === "live" ? "hidden" : "block", "lg:block")}>
          <nav className="mb-4 hidden gap-1 rounded-xl bg-card p-1 lg:flex" aria-label="Match sections">
            {TABS.filter((t) => t.id !== "live").map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                aria-current={side === t.id ? "page" : undefined}
                className={cn(
                  "flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-sm font-semibold",
                  side === t.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <t.icon className="size-4" /> {t.label}
              </button>
            ))}
          </nav>
          {side === "predict" && <PredictionsPanel match={match} latest={latest} />}
          {side === "board" && <Leaderboard matchId={MATCH_ID} />}
          {side === "chat" && <FanChat matchId={MATCH_ID} chat={chat} onSent={addChat} />}
        </div>
      </main>

      <AskDrawer
        matchId={MATCH_ID}
        onCite={(seq) => {
          setTab("live");
          setHighlightSeq(seq);
        }}
      />

      <nav
        className="safe-bottom fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-border bg-surface pt-1 lg:hidden"
        aria-label="Match sections"
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            aria-current={tab === t.id ? "page" : undefined}
            className={cn(
              "flex flex-col items-center gap-0.5 py-1.5 text-[11px] font-semibold",
              tab === t.id ? "text-primary" : "text-muted-foreground",
            )}
          >
            <t.icon className="size-5" />
            {t.label}
          </button>
        ))}
      </nav>
    </div>
  );
}
