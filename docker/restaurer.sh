#!/bin/sh
# Remplace TOUTE la base par une sauvegarde. Tout ou rien : en cas d'erreur, la base reste intacte.
# docker compose stop app && docker compose run --rm sauvegarde sh /outils/restaurer.sh <fichier.dump> && docker compose start app
set -eu
fichier="/sauvegardes/$(basename "${1:?Indiquez le fichier à restaurer}")"
[ -f "$fichier" ] || { echo "Introuvable : $fichier" >&2; exit 1; }
pg_restore --clean --if-exists --no-owner --single-transaction --exit-on-error -d "$PGDATABASE" "$fichier"
echo "Base restaurée depuis $fichier"
