import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { askMatch } from "@/lib/ask.server";
import {
  getLeaderboard,
  getProfile,
  listPredictions,
  placePrediction,
  sendChat,
  setDisplayName,
  syncMatch,
  type SessionUser,
} from "@/lib/match.server";

const matchId = z.string().min(1).max(40);

async function currentUser(): Promise<SessionUser | null> {
  const { getRequest, setResponseHeader } = await import("@tanstack/react-start/server");
  const { lovable } = await import("@/integrations/lovable.server");
  setResponseHeader("Cache-Control", "private, no-store");
  const session = await lovable.auth.getClientSession({ request: getRequest() });
  if (!session) return null;
  return { id: session.user.id, name: session.user.name, email: session.user.email, image: session.user.image };
}

const SIGN_IN = { ok: false as const, error: "Sign in to do that." };

export const syncMatchFn = createServerFn({ method: "GET" })
  .inputValidator((d) =>
    z
      .object({
        matchId,
        afterSeq: z.number().int().min(0).nullable(),
        afterChatId: z.number().int().min(0).nullable(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const { setResponseHeader } = await import("@tanstack/react-start/server");
    setResponseHeader("Cache-Control", "no-store");
    return syncMatch(data.matchId, data.afterSeq, data.afterChatId);
  });

export const leaderboardFn = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ matchId }).parse(d))
  .handler(async ({ data }) => getLeaderboard(data.matchId));

export const myPredictionsFn = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ matchId }).parse(d))
  .handler(async ({ data }) => {
    const user = await currentUser();
    if (!user) return [];
    return listPredictions(user.id, data.matchId);
  });

export const myProfileFn = createServerFn({ method: "GET" }).handler(async () => {
  const user = await currentUser();
  if (!user) return null;
  return getProfile(user);
});

export const placePredictionFn = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        matchId,
        prediction: z.discriminatedUnion("kind", [
          z.object({ kind: z.literal("match_winner"), pick: z.enum(["A", "B"]), matchNo: z.number().int().min(1) }),
          z.object({
            kind: z.literal("over_runs"),
            pick: z.enum(["low", "mid", "high"]),
            matchNo: z.number().int().min(1),
            innings: z.number().int().min(1).max(2),
            overNo: z.number().int().min(0).max(50),
          }),
        ]),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const user = await currentUser();
    if (!user) return SIGN_IN;
    return placePrediction(user, data.matchId, data.prediction);
  });

export const sendChatFn = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ matchId, body: z.string().min(1).max(500) }).parse(d))
  .handler(async ({ data }) => {
    const user = await currentUser();
    if (!user) return SIGN_IN;
    return sendChat(user, data.matchId, data.body);
  });

export const setDisplayNameFn = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ name: z.string().min(1).max(60) }).parse(d))
  .handler(async ({ data }) => {
    const user = await currentUser();
    if (!user) return SIGN_IN;
    return setDisplayName(user, data.name);
  });

export const askMatchFn = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ matchId, question: z.string().trim().min(3).max(300) }).parse(d))
  .handler(async ({ data }) => {
    const user = await currentUser();
    if (!user) return { ok: false, answer: "Sign in to ask the match.", grounded: false, citations: [] };
    return askMatch(data.matchId, data.question);
  });
