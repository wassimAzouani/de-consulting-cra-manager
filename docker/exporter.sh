#!/bin/sh
# Export complet et lisible sans l'application : un CSV par table, les fichiers d'origine, et le tout en SQL.
# docker compose exec sauvegarde sh /outils/exporter.sh
set -eu
# Données personnelles : lisibles par root seulement.
umask 077
dossier="/sauvegardes/export-$(date +%Y-%m-%d-%H%M)"
mkdir -p "$dossier/fichiers"
# Mots de passe chiffrés, sessions et clés de double authentification : sans valeur hors de l'application.
prives="'account','session','two_factor','access_token','verification'"
psql -v ON_ERROR_STOP=1 -tAc "select tablename from pg_tables where schemaname = 'public' and tablename not in ($prives)" > "$dossier/.tables"
while read -r table; do
  colonnes='*'
  [ "$table" = file ] && colonnes='id, owner_id, kind, name, mime, sha256, created_at'
  psql -v ON_ERROR_STOP=1 -qc "copy (select $colonnes from public.\"$table\") to stdout with (format csv, header)" < /dev/null > "$dossier/$table.csv"
done < "$dossier/.tables"
psql -v ON_ERROR_STOP=1 -tAF ' ' -c "select id, case mime when 'application/pdf' then 'pdf' when 'image/png' then 'png' else 'jpg' end from file" > "$dossier/.fichiers"
while read -r id ext; do
  psql -v ON_ERROR_STOP=1 -tAc "select encode(data, 'base64') from file where id = '$id'" < /dev/null | base64 -d > "$dossier/fichiers/$id.$ext"
done < "$dossier/.fichiers"
pg_dump --no-owner --exclude-table-data=account --exclude-table-data=session --exclude-table-data=two_factor \
  --exclude-table-data=access_token --exclude-table-data=verification -f "$dossier/base.sql"
rm "$dossier/.tables" "$dossier/.fichiers"
echo "Export terminé : $dossier"
