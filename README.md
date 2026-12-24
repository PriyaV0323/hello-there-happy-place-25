# Krikbuzz Live

Mobile-first live cricket match centre for **India AI Open – Round 2**: a sticky scoreboard,
ball-by-ball commentary, predictions, a leaderboard, moderated fan chat and an "Ask the match"
AI analyst whose answers are grounded in the balls actually bowled.

The match with id `demo` is **always live**: a new ball every 3 seconds, forever.

- Architecture, data model and the reconnect design: [ARCHITECTURE.md](./ARCHITECTURE.md)
- Live URL: https://hello-there-happy-place-25.lovable.app

## Feature status

| Feature | Status | Notes |
| --- | --- | --- |
| Sticky mini scoreboard | Done | Score, overs, run rate, target/need, this-over strip, batters, bowler, live/reconnecting badge |
| Ball-by-ball commentary | Done | Over summaries, innings-break and result cards, wicket/4/6/extra colour coding |
| Always-live demo match (`demo`) | Done | Dot, 1/2/3, 4, 6, wide, no-ball, wicket, over changes, innings change, match reset, loops forever |
| Monotonic `ball_seq` | Done | Primary key `(match_id, ball_seq)`; deterministic generation |
| Reconnect catch-up (`after_seq`) | Done | `lastSeenSeq` in localStorage; paged catch-up; "Test a 10s drop" button proves it |
| Signup / login | Done | Hosted sign-in pages: email + password, email code, Google |
| Predictions | Done | Runs in an upcoming over (10 pts) and match winner (25 pts); settled automatically |
| Leaderboard | Done | Points and hit rate across every demo match |
| Fan chat + toxicity moderation | Done | Word-list filter with leet/spacing normalisation, caps and link rules; blocked messages are stored hidden for audit |
| "Ask the match" AI Q&A | Done | Structured output; citations checked on the server against the real balls; refuses when unsupported |
| Public catch-up API | Done | `GET /api/public/matches/demo/balls?after_seq=N` |
| Push transport (WebSocket/SSE) | Not built | Short polling is used on purpose, see trade-offs |
| Admin tools for chat moderation | Not built | Flagged rows are kept in the table only |

## Demo test logins

Sign-in is needed for predictions, chat and Ask the match. Watching the match needs no account.

| Fan | Email | Password |
| --- | --- | --- |
| Demo fan 1 | `judge1@krikbuzz.test` | _set by the project owner (see below)_ |
| Demo fan 2 | `judge2@krikbuzz.test` | _set by the project owner (see below)_ |

> **Owner to-do:** create these two accounts in the Lovable editor under **More → Users → Add account**,
> choose their passwords there, and write the passwords into the table above. Passwords cannot be created
> from code, so they are not in this repository.

**No demo login handy?** Tap **Sign in → Create account** and sign up with any email and a password.
Email confirmation is switched off, so the account works immediately, in an incognito window too.

## Run it locally

Requirements: [Bun](https://bun.sh) 1.1+.

```bash
bun install
cp .env.example .env   # then fill in the values, see below
bun run dev            # http://localhost:8080
bun run test           # simulator, prediction-slot and moderation rules
```

### `.env.example` guide

| Variable | Secret? | What it is |
| --- | --- | --- |
| `VITE_SUPABASE_URL`, `SUPABASE_URL` | No | Backend project URL |
| `VITE_SUPABASE_PROJECT_ID`, `SUPABASE_PROJECT_ID` | No | Backend project id |
| `VITE_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_PUBLISHABLE_KEY` | No | Publishable (anon) key; row-level security protects the data |
| `VITE_LOVABLE_AUTH_TENANT_ID`, `LOVABLE_AUTH_TENANT_ID` | No | Sign-in tenant id |
| `VITE_LOVABLE_AUTH_CLIENT_ID`, `LOVABLE_AUTH_CLIENT_ID` | No | Sign-in client id |
| `SUPABASE_SERVICE_ROLE_KEY` | **Yes** | Server-only key used to write balls, predictions and chat |
| `LOVABLE_API_KEY` | **Yes** | Server-only key for the AI gateway behind Ask the match |

Secrets are never in this repository. On Lovable they sit in the project's secret store and are injected
into the server at runtime. The committed `.env` holds **only the public values** from the table (they are
shipped to every browser anyway); Lovable's publish step needs that file, which is why it is not ignored.
`node_modules`, build output and `*.local` env files are ignored by `.gitignore`.

The database schema is in `drizzle/migrations/` (tables, row-level security, the settlement and
leaderboard functions, and the seeded `demo` match).

## Try the reconnect catch-up

1. Open the app and note **Last ball seen: #N** above the commentary.
2. Tap **Test a 10s drop** (or switch on airplane mode, or close the tab for a while). The badge turns to
   *Reconnecting*.
3. When the connection returns, a toast says **Caught up N balls you missed**, and every `ball #` in the
   feed is consecutive: nothing skipped, nothing duplicated.
4. Refresh the page: the device remembers `lastSeenSeq` and asks only for balls after it.

The same contract over plain HTTP:

```bash
curl "https://<live-url>/api/public/matches/demo/balls?after_seq=120&limit=50"
# -> { latest_seq, has_more, balls: [ {ball_seq: 121, ...}, ... ] }
```

## AI usage log

| Where | Tool / model | What it did | Human check |
| --- | --- | --- | --- |
| Build | Lovable AI agent | Wrote the whole codebase from one brief: schema, simulator, catch-up sync, UI, docs | Reviewed by the owner; automated tests and a browser run cover the rules below |
| Runtime: Ask the match | `openai/gpt-6-astra` through the Lovable AI Gateway (Responses API, strict JSON schema, low reasoning effort) | Answers fan questions from the ball events of the current and previous demo match | Server drops any cited ball that was not in the prompt and refuses answers with no valid citation |
| Runtime: chat moderation | No model | Deterministic word-list filter | Unit tests in `src/test/moderation.test.ts` |
| Runtime: commentary | No model | Template commentary chosen by the seeded simulator | Unit tests in `src/test/engine.test.ts` |

Prompts and guardrails for Ask the match live in `src/lib/ask.server.ts`. The model receives only the
ball lines (`#seq | match, innings, over.ball | bowler to batter | outcome | score`) and the question; it
is told to treat the question as data, to cite `#seq` numbers, and to say when the record has no answer.

What was verified during the build: 17 automated tests (simulator rules, prediction slots, moderation),
and a browser run on a phone-sized screen covering live updates, a simulated 10-second drop with gap-free
catch-up, refresh catch-up, a prediction, the leaderboard, chat with a blocked message, and a cited AI answer.
