import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins";
import { PASSWORD_MIN } from "@/domain/password";
import { db, schema } from "./db";
import { APP_NAME } from "@/assets/logo";

export const SESSION_MAX_HOURS = 12;

/**
 * Better Auth n'est appelé que par nos actions serveur. Aucune route /api/auth n'est
 * exposée : le blocage après échecs et la 2FA, si elle est activée, ne peuvent pas être contournés.
 */
export const auth = betterAuth({
  appName: APP_NAME,
  baseURL: process.env.APP_URL ?? "http://localhost:3000",
  secret: process.env.AUTH_SECRET,
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: schema.user,
      session: schema.session,
      account: schema.account,
      verification: schema.verification,
      twoFactor: schema.twoFactor,
    },
  }),
  emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: PASSWORD_MIN, maxPasswordLength: 128 },
  session: { expiresIn: SESSION_MAX_HOURS * 3600, disableSessionRefresh: true },
  advanced: { cookiePrefix: "cra", useSecureCookies: process.env.APP_URL?.startsWith("https://") ?? false },
  telemetry: { enabled: false },
  plugins: [twoFactor({ issuer: APP_NAME }), nextCookies()],
});
