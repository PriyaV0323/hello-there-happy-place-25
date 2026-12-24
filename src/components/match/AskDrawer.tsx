import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle, DrawerTrigger } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { SignInPrompt, useFan } from "@/components/match/AuthControls";
import { askMatchFn } from "@/lib/match.functions";
import type { AskResult } from "@/lib/match.types";

const SUGGESTIONS = ["Who took the last wicket?", "How many sixes so far in this innings?", "What happened in the last over?"];

interface Exchange {
  id: number;
  question: string;
  result: AskResult | null;
}

export function AskDrawer({ matchId, onCite }: { matchId: string; onCite: (seq: number) => void }) {
  const { session } = useFan();
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [exchanges, setExchanges] = useState<Exchange[]>([]);
  const ask = useServerFn(askMatchFn);
  const mutation = useMutation({
    mutationFn: (vars: { id: number; question: string }) => ask({ data: { matchId, question: vars.question } }),
    onSuccess: (result, vars) =>
      setExchanges((prev) => prev.map((x) => (x.id === vars.id ? { ...x, result } : x))),
    onError: (_e, vars) =>
      setExchanges((prev) =>
        prev.map((x) =>
          x.id === vars.id
            ? { ...x, result: { ok: false, answer: "The analyst could not answer right now. Try again.", grounded: false, citations: [] } }
            : x,
        ),
      ),
  });

  function submit(q: string) {
    const clean = q.trim();
    if (clean.length < 3 || mutation.isPending) return;
    const id = Date.now();
    setExchanges((prev) => [...prev, { id, question: clean, result: null }]);
    setQuestion("");
    mutation.mutate({ id, question: clean });
  }

  return (
    <Drawer open={open} onOpenChange={setOpen}>
      <DrawerTrigger asChild>
        <Button className="fixed right-3 bottom-20 z-30 gap-2 rounded-full px-4 shadow-glow lg:bottom-6 lg:right-6" size="lg">
          <Sparkles className="size-5" /> Ask the match
        </Button>
      </DrawerTrigger>
      <DrawerContent className="max-h-[88vh]">
        <div className="mx-auto flex w-full max-w-2xl flex-col overflow-hidden">
          <DrawerHeader className="text-left">
            <DrawerTitle className="font-display text-2xl uppercase">Ask the match</DrawerTitle>
            <DrawerDescription>
              Answers come only from the balls actually bowled, and every answer cites its over.ball.
            </DrawerDescription>
          </DrawerHeader>

          <div className="flex flex-col gap-3 overflow-y-auto px-4 pb-2">
            {exchanges.length === 0 && session && (
              <div className="flex flex-wrap gap-2">
                {SUGGESTIONS.map((s) => (
                  <Button key={s} variant="secondary" size="sm" className="h-auto py-1.5 whitespace-normal text-left" onClick={() => submit(s)}>
                    {s}
                  </Button>
                ))}
              </div>
            )}
            {exchanges.map((x) => (
              <div key={x.id} className="flex flex-col gap-1.5">
                <p className="self-end rounded-2xl bg-primary px-3 py-1.5 text-sm text-primary-foreground">{x.question}</p>
                <div className="rounded-2xl border border-border bg-card p-3 text-sm" aria-live="polite">
                  {x.result === null ? (
                    <p className="animate-pulse text-muted-foreground">Checking the ball-by-ball record…</p>
                  ) : (
                    <>
                      <p className="whitespace-pre-wrap">{x.result.answer}</p>
                      {x.result.grounded && x.result.citations.length > 0 && (
                        <div className="mt-2 border-t border-border pt-2">
                          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                            From these balls
                          </p>
                          <ul className="flex flex-col gap-1">
                            {x.result.citations.map((c) => (
                              <li key={c.seq} className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-2">
                                <button
                                  type="button"
                                  className="rounded-full bg-secondary px-2 py-0.5 text-xs font-bold tabular-nums text-primary hover:bg-accent"
                                  onClick={() => {
                                    setOpen(false);
                                    onCite(c.seq);
                                  }}
                                  title="Show this ball in the commentary"
                                >
                                  {c.label}
                                </button>
                                <span className="text-xs text-muted-foreground">
                                  Inn {c.innings} · {c.summary}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {x.result.ok && !x.result.grounded && (
                        <p className="mt-2 text-[11px] text-muted-foreground">No ball in the record supports an answer, so none was given.</p>
                      )}
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="safe-bottom border-t border-border px-4 pt-3">
            {session ? (
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  submit(question);
                }}
              >
                <Input
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="Ask about this match…"
                  maxLength={300}
                  aria-label="Your question"
                />
                <Button type="submit" disabled={mutation.isPending || question.trim().length < 3}>
                  Ask
                </Button>
              </form>
            ) : (
              <SignInPrompt title="Sign in to ask" body="The match analyst is available to signed-in fans." />
            )}
          </div>
        </div>
      </DrawerContent>
    </Drawer>
  );
}
