import { useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ManageAccountButton, SignInButton, SignOutButton, SignUpButton } from "@lovable.dev/lovable-auth-js";
import { LogOut, Settings, UserRound } from "lucide-react";
import { lovable } from "@/integrations/lovable-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { myProfileFn, setDisplayNameFn } from "@/lib/match.functions";

export function useFan() {
  const { data: session, isPending } = lovable.auth.useSession();
  const profile = useQuery({
    queryKey: ["profile", session?.user.id ?? null],
    queryFn: () => myProfileFn(),
    enabled: !!session,
    staleTime: 60_000,
  });
  return {
    session,
    isPending,
    userId: session?.user.id ?? null,
    displayName: profile.data?.displayName ?? session?.user.name ?? "Fan",
  };
}

export function SignInButtons({
  size = "default",
  showSignUp = true,
  returnTo = "/",
}: {
  size?: "default" | "sm";
  showSignUp?: boolean;
  returnTo?: string;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const done = () => {
    void router.invalidate();
  };
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <SignInButton
          client={lovable.auth}
          callbackURL={returnTo}
          errorCallbackURL="/login"
          locale="en"
          onSignedIn={done}
          onError={(e) => setError(e.message)}
        >
          <Button size={size}>Sign in</Button>
        </SignInButton>
        {showSignUp && (
          <SignUpButton
            client={lovable.auth}
            callbackURL={returnTo}
            errorCallbackURL="/login"
            locale="en"
            onSignedIn={done}
            onError={(e) => setError(e.message)}
          >
            <Button size={size} variant="secondary">
              Create account
            </Button>
          </SignUpButton>
        )}
      </div>
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

export function SignInPrompt({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <h3 className="font-display text-xl font-semibold uppercase">{title}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{body}</p>
      <div className="mt-3">
        <SignInButtons size="sm" />
      </div>
    </div>
  );
}

export function AccountMenu() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { session, isPending, displayName } = useFan();
  const [name, setName] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const save = useServerFn(setDisplayNameFn);
  const rename = useMutation({
    mutationFn: (value: string) => save({ data: { name: value } }),
    onSuccess: (res) => {
      if (res.ok) {
        setMessage("Saved. New chat messages use this name.");
        setError(null);
        setName("");
        void queryClient.invalidateQueries({ queryKey: ["profile"] });
        void queryClient.invalidateQueries({ queryKey: ["leaderboard"] });
      } else {
        setError(res.error);
        setMessage(null);
      }
    },
    onError: () => setError("Could not save your name. Try again."),
  });

  if (!session) {
    if (isPending) return <div className="h-8 w-16" aria-hidden="true" />;
    return <SignInButtons size="sm" showSignUp={false} />;
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="secondary" size="sm" className="max-w-36 gap-1.5 px-2.5" aria-label="Your account">
          {session.user.image ? (
            <img src={session.user.image} alt="" className="size-5 rounded-full" />
          ) : (
            <UserRound className="size-4 shrink-0" />
          )}
          <span className="truncate">{displayName}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72">
        <p className="truncate font-semibold">{displayName}</p>
        {session.user.email && <p className="truncate text-xs text-muted-foreground">{session.user.email}</p>}
        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) rename.mutate(name);
          }}
        >
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Change fan name"
            maxLength={24}
            aria-label="Fan name"
          />
          <Button type="submit" size="sm" disabled={rename.isPending || name.trim().length < 2}>
            Save
          </Button>
        </form>
        {message && <p className="mt-1 text-xs text-primary">{message}</p>}
        {error && (
          <p role="alert" className="mt-1 text-xs text-destructive">
            {error}
          </p>
        )}
        <div className="mt-3 flex flex-col gap-2 border-t border-border pt-3">
          <ManageAccountButton client={lovable.auth} locale="en" onError={(e) => setError(e.message)}>
            <Button variant="ghost" size="sm" className="justify-start gap-2">
              <Settings className="size-4" /> Manage account
            </Button>
          </ManageAccountButton>
          <SignOutButton
            client={lovable.auth}
            callbackURL="/"
            onSignedOut={() => {
              void router.invalidate();
            }}
            onError={(e) => setError(e.message)}
          >
            <Button variant="ghost" size="sm" className="justify-start gap-2">
              <LogOut className="size-4" /> Sign out
            </Button>
          </SignOutButton>
        </div>
      </PopoverContent>
    </Popover>
  );
}
