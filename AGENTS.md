<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

- **Live data has one read path.** Clients read balls and chat only through `syncMatch` (after_seq cursor); new live data rides the same poll. Why: catch-up and live updates must share one code path.
- **The simulator stays pure.** `src/lib/cricket/engine.ts` has no I/O, clock or unseeded randomness; ball N+1 depends only on the state after ball N and its seq. Why: concurrent servers must generate identical rows.
- **Browser never writes to the database.** Every write is a server function in `src/lib/*.functions.ts` that checks the session, with logic in `*.server.ts`. Why: balls, points and chat authorship must not be forgeable.
- **Rules live in tested pure modules.** Cricket, prediction-slot and moderation rules go in `src/lib` with tests in `src/test`. Why: they decide points and what is allowed.
