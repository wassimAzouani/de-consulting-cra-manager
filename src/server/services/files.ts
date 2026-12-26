import { createHash } from "node:crypto";
import type { Db } from "../db";
import { file } from "../db/schema";
import { UserError } from "../errors";

const MAX_BYTES = 5 * 1024 * 1024;

/** Type déduit du contenu : l'extension et le type annoncés ne sont pas fiables. */
export function sniff(b: Buffer): string | null {
  if (b.subarray(0, 5).toString("latin1") === "%PDF-") return "application/pdf";
  if (b.subarray(0, 8).toString("hex") === "89504e470d0a1a0a") return "image/png";
  if (b.subarray(0, 3).toString("hex") === "ffd8ff") return "image/jpeg";
  return null;
}

export async function storeFile(db: Db, upload: File, kind: "logo" | "leave_attachment", ownerId: string | null) {
  if (upload.size > MAX_BYTES) throw new UserError("Le fichier dépasse 5 Mo.", "file");
  const data = Buffer.from(await upload.arrayBuffer());
  const mime = sniff(data);
  if (!mime || (kind === "logo" && mime === "application/pdf"))
    throw new UserError(
      kind === "logo" ? "Choisissez une image PNG ou JPEG." : "Choisissez un fichier PDF, PNG ou JPEG.",
      "file",
    );
  return storeBuffer(db, data, { kind, ownerId, mime, name: upload.name.slice(0, 200) });
}

export async function storeBuffer(
  db: Db,
  data: Buffer,
  meta: { kind: "logo" | "leave_attachment" | "cra_pdf"; ownerId: string | null; mime: string; name: string },
) {
  const [row] = await db
    .insert(file)
    .values({ ...meta, data, sha256: createHash("sha256").update(data).digest("hex") })
    .returning({ id: file.id });
  return row!;
}
