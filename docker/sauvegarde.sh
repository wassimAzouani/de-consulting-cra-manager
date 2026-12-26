#!/bin/sh
# Sauvegarde complète : données, justificatifs et PDF (tous stockés en base).
# Sans argument : une sauvegarde tout de suite, puis chaque nuit à 2 h. Avec « une-fois » : une seule.
set -u
# Données personnelles : lisibles par root seulement.
umask 077
DOSSIER=/sauvegardes
JOURS=30

sauvegarder() {
  nom="$DOSSIER/cra-$(date +%Y-%m-%d-%H%M).dump"
  # Écrite à part puis renommée : un fichier présent est toujours complet.
  if pg_dump -Fc -f "$nom.partiel" && pg_restore -l "$nom.partiel" > /dev/null; then
    mv "$nom.partiel" "$nom"
    find "$DOSSIER" -name 'cra-*.dump' -mtime "+$JOURS" -delete
    echo "Sauvegarde terminée : $nom"
  else
    rm -f "$nom.partiel"
    echo "ÉCHEC de la sauvegarde du $(date)" >&2
    return 1
  fi
}

[ "${1:-}" = "une-fois" ] && { sauvegarder; exit $?; }
while true; do
  if sauvegarder; then
    maintenant=$(( $(date +%-H) * 60 + $(date +%-M) ))
    attente=$(( (1440 + 120 - maintenant) % 1440 ))
    [ "$attente" -lt 5 ] && attente=1440
    sleep $(( attente * 60 ))
  else
    sleep 900
  fi
done
