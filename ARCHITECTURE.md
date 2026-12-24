# Krikbuzz Live – Architecture

## System diagram

```mermaid
flowchart LR
  subgraph Browser["Browser (mobile-first React UI)"]
    UI["Match Centre<br/>scoreboard · commentary · predict · board · chat · ask"]
    Feed["useMatchFeed<br/>cursor = lastSeenSeq (localStorage)"]
    UI --- Feed
  end

  subgraph Edge["TanStack Start server (Cloudflare Workers, stateless)"]
    Sync["syncMatch(after_seq)<br/>tick + read"]
    Sim["Deterministic simulator<br/>nextBall(state, seq)"]
    Writes["placePrediction · sendChat<br/>(session check + moderation)"]
    Ask["askMatch<br/>prompt = ball events only"]
    Pub["GET /api/public/matches/:id/balls?after_seq"]
    AuthR["/api/auth/* (session cookie)"]
  end

  subgraph Cloud["Lovable Cloud (Postgres + RLS)"]
    DB[("users · matches · balls<br/>predictions · chat_messages")]
    Fn["resolve_predictions()<br/>leaderboard()"]
  end

  IdP["Lovable Auth<br/>hosted sign-in pages"]
  LLM["Lovable AI Gateway<br/>openai/gpt-6-astra"]

  Feed -- "poll every 2s: after_seq, after_chat_id" --> Sync
  Sync --> Sim
  Sim -- "insert balls (ignore duplicates)" --> DB
  Sync -- "balls > after_seq" --> DB
  Sync --> Fn
  UI --> Writes --> DB
  UI --> Ask --> DB
  Ask --> LLM
  UI -- "sign in / sign up" --> IdP --> AuthR
  Pub --> DB
```

## Data model

```mermaid
erDiagram
  users ||--o{ predictions : makes
  users ||--o{ chat_messages : writes
  matches ||--o{ balls : has
  matches ||--o{ predictions : has
  matches ||--o{ chat_messages : has

  users {
    uuid user_id PK "id from the sign-in provider"
    text display_name
    text avatar_url
  }
  matches {
    text id PK "demo"
    text team_a
    text team_b
    int overs_per_innings
    int ball_interval_seconds
    bigint last_ball_seq
    int current_match_no
    timestamptz sim_anchor_at
    bigint sim_anchor_seq
  }
  balls {
    text match_id PK
    bigint ball_seq PK "monotonic, gap-free"
    int match_no "which loop of the demo"
    smallint innings
    smallint over_no
    smallint ball_no
    text kind "dot run four six wide no_ball wicket"
    int score_runs
    int score_wickets
    bool over_complete
    bool innings_complete
    bool match_complete
    jsonb state "full simulator state after the ball"
  }
  predictions {
    uuid id PK
    uuid user_id FK
    text match_id FK
    text kind "over_runs | match_winner"
    int match_no
    smallint innings
    smallint over_no
    text pick
    text status "open won lost void"
    int points
  }
  chat_messages {
    bigint id PK
    text match_id FK
    uuid user_id FK
    text body
    bool is_flagged
    text flag_reason
  }
```

Access rules (row-level security): matches, balls and non-flagged chat are readable
by anyone; predictions are readable only by their owner; the users table is read only by the server. **Nothing is writable from the browser**: every
write goes through a server function that checks the session and uses a server-only key.

## The always-live simulator

The server platform is stateless, so there is no process to hold a timer. Instead the match is a
function of time:

- `due_seq = sim_anchor_seq + floor((now - sim_anchor_at) / 3s)`
- Any sync request generates the balls between `last_ball_seq` and `due_seq`.
- `nextBall(state, seq)` is **pure and seeded by `seq`**: the same input always gives the same ball. Two
  servers racing for ball 501 compute identical rows, and the insert uses "on conflict do nothing" on
  `(match_id, ball_seq)`. No locks, no duplicates, no gaps.
- Every ball row stores the full state after it, so the next ball needs only the previous row.
- After a quiet spell with no viewers, the anchor is moved to "now" instead of replaying hours of
  cricket (at most 20 balls are generated per tick).
- An innings is 5 overs, so over changes, the innings change and the match reset all show up within
  about three minutes. After the result, match `N+1` starts on the next ball.

## Reconnect catch-up flow

```mermaid
sequenceDiagram
  participant C as Client (lastSeenSeq = 120)
  participant S as Server
  participant DB as Postgres

  Note over C: network drop / tab asleep / page refresh
  C--xS: sync(after_seq=120) fails
  Note over C: status = reconnecting, retry with backoff 1s, 2s, 4s, 5s
  Note over S,DB: other viewers keep the match moving: balls 121..163 are stored
  C->>S: sync(after_seq=120)
  S->>DB: generate due balls, then select ball_seq > 120 order by ball_seq limit 100
  DB-->>S: balls 121..163
  S-->>C: balls, latestSeq=163, hasMore=false
  Note over C: merge by ball_seq, lastSeenSeq = 163, toast "Caught up 43 balls"
  loop every 2s
    C->>S: sync(after_seq=163)
    S-->>C: new balls only
  end
```

Rules that make it lossless:

1. **One cursor.** The client keeps the highest `ball_seq` it has rendered (`lastSeenSeq`) in memory and
   in `localStorage`, and every request is "give me everything after it".
2. **Ordered pages.** The server returns balls in `ball_seq` order, at most 100 per response, with
   `hasMore`; the client keeps requesting until it is false.
3. **Idempotent merge.** Balls are merged into a map keyed by `ball_seq`, so a repeated response can
   never duplicate a ball.
4. **The cursor only moves forward after a successful response**, so a failed request loses nothing.
5. **Bounded resync.** A device more than 300 balls (15 minutes) behind gets a fresh snapshot flagged
   `resynced` instead of hundreds of balls it would never read.
6. Triggers for an immediate sync: the `online` event, the tab becoming visible, and page load.

## Ask the match: grounding

1. The server loads the ball rows of the current and previous demo match.
2. Each ball becomes one line with its `#seq`; the model sees only those lines and the question.
3. The model must return `{ answerable, answer, cited_seqs }` (strict JSON schema).
4. The server keeps only citations whose `seq` was in the prompt, maps them to `over.ball` labels, and
   **replaces the answer with a refusal if no valid citation remains**.
5. Tapping a citation scrolls to and highlights that ball in the commentary.

## Trade-offs

| Decision | Why | Cost |
| --- | --- | --- |
| Short polling (2s) instead of WebSocket/SSE | Works on stateless workers, through any proxy, and the same request *is* the catch-up path, so there is one code path to get right | Up to 2s latency per ball; more requests per viewer |
| Request-driven simulator instead of a cron job | No always-on compute; deterministic and race-free | The match only advances while someone watches (it resumes instantly on the next visit) |
| Full simulator state stored on every ball | Any server can continue from the last row; debugging is trivial | Around 300 bytes extra per ball |
| All writes through server functions with a server-only key | The browser can never forge a ball, a settled prediction or another fan's chat message | The server is on the path of every write |
| Word-list chat moderation | Instant, free, predictable, testable | Misses context and novel insults; a model-based classifier is the next step |
| Predictions settle in SQL (`resolve_predictions`) as a sweep | Idempotent; a crashed request is healed by the next over | Settlement happens up to one poll after the over ends |
| AI answers need sign-in | Keeps the AI budget from being spent by anonymous traffic | One extra step before the first question |
| Hosted sign-in pages | Passwords, codes and Google sign-in handled by the platform | The form is not inside the app |
| 5-over innings | Judges see wickets, over changes, the innings change and a result within minutes | Not a real T20 |
