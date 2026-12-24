import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { SendHorizontal, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SignInPrompt, useFan } from "@/components/match/AuthControls";
import { sendChatFn } from "@/lib/match.functions";
import type { ChatDTO } from "@/lib/match.types";
import { CHAT_MAX_LENGTH } from "@/lib/moderation";
import { cn } from "@/lib/utils";

export function FanChat({ matchId, chat, onSent }: { matchId: string; chat: ChatDTO[]; onSent: (m: ChatDTO) => void }) {
  const { session, userId } = useFan();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const send = useServerFn(sendChatFn);
  const mutation = useMutation({
    mutationFn: (body: string) => send({ data: { matchId, body } }),
    onSuccess: (res) => {
      if (res.ok) {
        onSent(res.data);
        setText("");
        setError(null);
      } else {
        setError(res.error);
      }
    },
    onError: () => setError("Could not send your message. Try again."),
  });

  const lastId = chat[chat.length - 1]?.id ?? 0;
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lastId]);

  return (
    <section aria-label="Fan chat" className="flex flex-col gap-3">
      <div>
        <h2 className="font-display text-xl font-semibold uppercase">Fan chat</h2>
        <p className="flex items-center gap-1 text-xs text-muted-foreground">
          <ShieldCheck className="size-3.5 text-primary" /> Moderated: abusive messages are blocked.
        </p>
      </div>

      <div
        ref={listRef}
        className="flex h-[46vh] min-h-64 flex-col gap-2 overflow-y-auto rounded-xl border border-border bg-card p-3"
        aria-live="polite"
      >
        {chat.length === 0 && (
          <p className="m-auto text-center text-sm text-muted-foreground">No messages yet. Say hello to the stands.</p>
        )}
        {chat.map((m) => {
          const own = m.userId === userId;
          return (
            <div key={m.id} className={cn("flex max-w-[85%] flex-col", own ? "self-end items-end" : "self-start")}>
              <span className="px-1 text-[11px] text-muted-foreground">
                {own ? "You" : m.displayName} ·{" "}
                {new Date(m.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
              </span>
              <p
                className={cn(
                  "rounded-2xl px-3 py-1.5 text-sm break-words",
                  own ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground",
                )}
              >
                {m.body}
              </p>
            </div>
          );
        })}
      </div>

      {session ? (
        <form
          className="flex flex-col gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            const body = text.trim();
            if (body) mutation.mutate(body);
          }}
        >
          <div className="flex gap-2">
            <Input
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setError(null);
              }}
              placeholder="Cheer for your team…"
              maxLength={CHAT_MAX_LENGTH}
              aria-label="Chat message"
            />
            <Button type="submit" disabled={mutation.isPending || text.trim().length === 0} aria-label="Send message">
              <SendHorizontal className="size-4" />
            </Button>
          </div>
          {error && (
            <p role="alert" className="text-sm text-wicket">
              {error}
            </p>
          )}
        </form>
      ) : (
        <SignInPrompt title="Join the chat" body="Sign in to send messages. Everyone can read along." />
      )}
    </section>
  );
}
