/** Erreur attendue, dont le message est destiné à l'utilisateur. */
export class UserError extends Error {
  readonly field?: string;
  constructor(message: string, field?: string) {
    super(message);
    this.name = "UserError";
    this.field = field;
  }
}
