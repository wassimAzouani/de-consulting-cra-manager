import { Avatar, Style } from "@dicebear/core/lite";
import definition from "@dicebear/styles/thumbs.json";

/**
 * Avatars des personnes, dessinés sur place par DiceBear (style « Thumbs », licence CC0) : aucun appel à un service extérieur,
 * aucun nom ne quitte l'application. L'entrée « lite » suffit : la définition vient du paquet et les options d'ici.
 *
 * - Salarié : un avatar tiré de son nom, toujours le même pour la même personne, dans la palette d'origine du style.
 * - Administrateur : un seul avatar, le même pour tous, aux couleurs de l'application (`night`, `brand`, `ink`),
 *   pour que le rôle se lise d'un coup d'œil. Un SVG généré ne lit pas les variables CSS : ces trois valeurs sont recopiées ici.
 */
const style = new Style(definition);
const ADMIN = {
  seed: "administrateur", backgroundColor: ["#05535d"], shapeColor: ["#00f872"], eyesColor: ["#003d3d"], mouthColor: ["#003d3d"],
  eyesVariant: "variant06", mouthVariant: "variant01",
} as const;

const drawn = new Map<string, string>();

/** L'avatar en adresse `data:`, à poser dans une balise `img`. */
export function avatarUri(name: string, admin: boolean): string {
  const key = admin ? "" : name.trim().toLowerCase();
  let uri = drawn.get(key);
  if (!uri) {
    uri = new Avatar(style, admin ? { ...ADMIN, animation: false } : { seed: key, animation: false }).toDataUri();
    drawn.set(key, uri);
  }
  return uri;
}
