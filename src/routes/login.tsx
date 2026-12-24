import { createFileRoute, Link } from "@tanstack/react-router";
import { z } from "zod";
import { BrandMark } from "@/components/BrandMark";
import { SignInButtons } from "@/components/match/AuthControls";

export const Route = createFileRoute("/login")({
  validateSearch: z.object({
    error: z.string().optional(),
    error_description: z.string().optional(),
  }),
  head: () => ({
    meta: [
      { title: "Sign in · Krikbuzz Live" },
      { name: "description", content: "Sign in or create a Krikbuzz Live account to predict, chat and ask the match." },
      { property: "og:title", content: "Sign in · Krikbuzz Live" },
      { property: "og:description", content: "Sign in or create a Krikbuzz Live account to predict, chat and ask the match." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: LoginPage,
});

function LoginPage() {
  const search = Route.useSearch();
  const failed = Boolean(search.error);
  return (
    <main className="flex min-h-screen items-center justify-center bg-pitch p-4">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-6">
        <div className="flex items-center gap-2">
          <BrandMark className="size-8" />
          <span className="font-display text-2xl font-bold uppercase">Krikbuzz Live</span>
        </div>
        <h1 className="mt-5 font-display text-3xl font-bold uppercase leading-tight">Get in the game</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Sign in to make predictions, join the fan chat and ask the match analyst. New here? Creating an account takes
          seconds and needs no email confirmation.
        </p>

        {failed && (
          <div role="alert" className="mt-4 rounded-lg bg-wicket/15 p-3 text-sm">
            <p className="font-semibold text-wicket">Sign-in did not complete.</p>
            <p className="mt-0.5 text-muted-foreground">
              {search.error === "access_denied"
                ? "This account is not allowed to sign in."
                : (search.error_description ?? "Please try again.")}
            </p>
          </div>
        )}

        <div className="mt-5">
          <SignInButtons />
        </div>
        <p className="mt-4 text-xs text-muted-foreground">Demo test logins are listed in the project README.</p>
        <Link to="/" className="mt-4 inline-block text-sm font-semibold text-primary hover:underline">
          ← Back to the live match
        </Link>
      </div>
    </main>
  );
}
