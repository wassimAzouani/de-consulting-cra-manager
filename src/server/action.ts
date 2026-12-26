import { unstable_rethrow } from "next/navigation";
import { ZodError } from "zod";
import { UserError } from "./errors";

export type Result<T = void> = { ok: true; data: T } | { ok: false; error: string; field?: string };

/** Transforme les erreurs attendues en message ; les autres sont journalisées, jamais affichées. */
export async function run<T>(fn: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof UserError) return { ok: false, error: error.message, field: error.field };
    if (error instanceof ZodError) {
      const issue = error.issues[0];
      return { ok: false, error: issue?.message ?? "Saisie invalide.", field: issue?.path.map(String).join(".") };
    }
    console.error(error);
    return { ok: false, error: "L’opération n’a pas abouti. Réessayez dans un instant." };
  }
}
