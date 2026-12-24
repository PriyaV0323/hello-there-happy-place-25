// Created by the Lovable Auth integration. Edit to tune SDK options; it is
// only re-created when deleted.
import { createAuthServer, type AuthServer } from "@lovable.dev/lovable-auth-js/server";

import { AUTH_SETUP } from "@/integrations/auth/setup";

let instance: AuthServer | null = null;

export function getAuth(): AuthServer {
  if (!instance) {
    instance = createAuthServer({
      setup: AUTH_SETUP,
      trustRequestOrigin: true,
      errorURL: "/login",
      hooks: {
        session: {
          create: {
            // Runs on every sign-in: gives the fan a row in public.users. Idempotent,
            // and a failure never blocks the sign-in (writes also upsert on demand).
            before: async ({ user }) => {
              try {
                const { ensureUser } = await import("@/lib/match.server");
                await ensureUser({ id: user.id, name: user.name, email: user.email, image: user.image });
              } catch (error) {
                console.error("Could not initialize the fan profile", error);
              }
            },
          },
        },
      },
    });
  }
  return instance;
}
