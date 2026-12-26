/** Nom de l'application. L'entreprise qui l'utilise a son propre nom et son propre logo, réglés dans Paramètres. */
export const APP_NAME = "CRA Manager";

/**
 * Logo par défaut, affiché tant que l'entreprise n'a pas téléversé le sien : un « c » dont le trait
 * se prolonge en « m », les deux arches du « m » étant deux personnes côte à côte.
 *
 * Construction, sur un trait de 33 : le « c » est un anneau de rayon 48,5 centré en (65, 122) ;
 * les arches ont un rayon de 41,5 et leurs jambes tombent en x = 113,5, 196,5 et 279,5.
 * La jambe de gauche est tangente à l'anneau, d'où le passage sans cassure du « c » au « m ».
 */
export const LOGO = {
  viewBox: "0 0 296 187",
  width: 296,
  height: 187,
  /** Le « c ». Il s'arrête à l'horizontale y = 141, où la première personne prend le relais. */
  ring: "M93.49 63.58A65 65 0 1 0 127.16 141H90.75A32 32 0 1 1 76.47 92.13Z",
  /**
   * Première personne, sans la jambe partagée. Elle descend un peu sous y = 141 et déborde de 1,5 sous
   * la jambe partagée : les formes tracées ensuite recouvrent les raccords, sans liseré.
   */
  first: {
    body: "M89.57 142.5A32 32 0 0 0 97 122V109A58 58 0 0 1 197.54 69.57A56.5 56.5 0 0 0 181.5 109H180A25 25 0 0 0 130 109V122A65 65 0 0 1 126.68 142.5Z",
    head: { cx: 155, cy: 18.5, r: 18.5 },
    from: 97,
    to: 213,
  },
  /** Seconde personne, sans la jambe partagée. Son dégradé part du bord gauche de cette jambe. */
  second: {
    body: "M195.46 69.57A58 58 0 0 1 296 109V187H263V109A25 25 0 0 0 213 109H211.5A56.5 56.5 0 0 0 195.46 69.57Z",
    head: { cx: 238, cy: 18.5, r: 18.5 },
    from: 180,
    to: 296,
  },
  /** La jambe que les deux personnes partagent, et la pointe où leurs épaules se croisent. */
  shared: { body: "M180 187V109A58 58 0 0 1 196.5 68.48A58 58 0 0 1 213 109V187Z", from: 180, to: 213 },
  /** Les deux personnes seules, jambe de gauche droite : pour l'icône carrée. */
  people: { viewBox: "97 0 199 187", first: "M97 187V109A58 58 0 0 1 197.54 69.57A56.5 56.5 0 0 0 181.5 109H180A25 25 0 0 0 130 109V187Z" },
  /** Chaque dégradé va de gauche à droite, d'un bord à l'autre de sa forme. */
  tones: {
    /** Sur fond clair. */
    color: {
      ring: "#000000",
      first: ["#47dea9", "#1f5f4c"],
      firstHead: "#4ee5b1",
      second: ["#1b1e67", "#464cf8"],
      secondHead: "#454dfa",
      shared: ["#379290", "#327697"],
    },
    /** Sur fond sombre : le « c » passe en blanc et les teintes s'éclaircissent pour rester lisibles. */
    white: {
      ring: "#ffffff",
      first: ["#5cf0bf", "#2bb98a"],
      firstHead: "#5cf0bf",
      second: ["#5d64f5", "#a3a8ff"],
      secondHead: "#a3a8ff",
      shared: ["#49c6b4", "#63a9e6"],
    },
  },
} as const;

export type LogoTone = keyof typeof LOGO.tones;
