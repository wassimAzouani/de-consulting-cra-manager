import { build } from "esbuild";

/** Regroupe les scripts d'exploitation : l'image de production n'embarque ni sources ni dépendances de développement. */
await build({
  entryPoints: ["scripts/migrate.ts", "scripts/create-admin.ts"],
  outdir: "dist",
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  external: ["pg-native"],
  banner: { js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' },
});
