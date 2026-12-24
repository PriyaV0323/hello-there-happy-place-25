-- Fan profiles are only read by the server (leaderboard, chat names), never directly from the browser.
DROP POLICY IF EXISTS "Anyone can read fan display names" ON public.users;
REVOKE SELECT ON public.users FROM anon, authenticated;