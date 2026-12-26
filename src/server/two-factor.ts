const LOCAL = ["localhost", "127.0.0.1"];

/**
 * Administrateurs d'essai créés par `pnpm admin:test` (TEST_ADMINS, adresses séparées par des virgules).
 * La liste ne compte que si l'application tourne sur ce poste : en ligne, elle est ignorée.
 */
export function testAdmins(env: { APP_URL?: string; TEST_ADMINS?: string } = process.env as Record<string, string | undefined>): string[] {
  if (!env.APP_URL || !URL.canParse(env.APP_URL) || !LOCAL.includes(new URL(env.APP_URL).hostname)) return [];
  return (env.TEST_ADMINS ?? "").split(",").map((a) => a.trim().toLowerCase()).filter(Boolean);
}
