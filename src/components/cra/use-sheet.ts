"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { mergeDraft, type Draft } from "@/domain/cra";
import { saveSheetAction } from "@/server/actions";
import type { CraSheet } from "@/server/services/cra";

export type SaveState = "saved" | "pending" | "error" | "conflict";

const DELAY = 600;
const draftOf = (s: CraSheet): Draft => ({ entries: s.entries, notes: s.notes, comment: s.comment });

/** Brouillon local : enregistrement automatique, annulation, fusion avec ce qui change ailleurs. */
export function useSheet(sheet: CraSheet, locked: boolean) {
  const [draft, setDraft] = useState<Draft>(() => draftOf(sheet));
  const [state, setState] = useState<SaveState>("saved");
  const [canUndo, setCanUndo] = useState(false);

  const router = useRouter();
  const current = useRef(draft);
  /** Dernier contenu connu du serveur, pour savoir ce que l'utilisateur a changé depuis. */
  const base = useRef(draft);
  const version = useRef(sheet.version);
  const id = useRef(sheet.id);
  const dirty = useRef(false);
  const stale = useRef(false);
  const history = useRef<Draft[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const running = useRef<Promise<boolean> | null>(null);

  /** `create` : enregistre même sans saisie, pour un mois entièrement en congé. */
  const push = useCallback(async (create = false): Promise<boolean> => {
    clearTimeout(timer.current);
    // Boucle : plusieurs appels peuvent attendre le même enregistrement, un seul doit relancer.
    while (running.current) await running.current;
    if (!dirty.current && !(create && !id.current)) return true;
    const save = async () => {
      dirty.current = false;
      const sent = current.current;
      const r = await saveSheetAction(sheet.userId, sheet.month, { version: version.current, ...sent }).catch(
        () => ({ ok: false, error: "Connexion perdue. Votre saisie sera renvoyée dès que possible.", field: "network" }) as const,
      );
      if (r.ok) {
        version.current = r.data.version;
        base.current = sent;
        id.current = r.data.id;
        if (!dirty.current) setState("saved");
        return true;
      }
      dirty.current = true;
      if (r.field === "version") {
        // Un congé validé ou un autre onglet : on relit la page, l'effet plus bas fusionne.
        stale.current = true;
        timer.current = setTimeout(() => setState("conflict"), 5000);
      } else {
        setState("error");
        toast.error(r.error, { id: "cra-save" });
      }
      return false;
    };
    running.current = save().finally(() => {
      running.current = null;
      if (stale.current) router.refresh();
      stale.current = false;
    });
    return running.current;
  }, [sheet.userId, sheet.month, router]);

  const apply = useCallback(
    (next: Draft) => {
      current.current = next;
      setDraft(next);
      dirty.current = true;
      setState("pending");
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void push(), DELAY);
    },
    [push],
  );

  /** `merge` rattache le changement au geste en cours : un glisser s'annule d'un coup. */
  const change = useCallback(
    (update: (d: Draft) => Draft, merge = false) => {
      const next = update(current.current);
      if (next === current.current) return;
      if (!merge) {
        history.current = [...history.current.slice(-49), current.current];
        setCanUndo(true);
      }
      apply(next);
    },
    [apply],
  );

  const undo = useCallback(() => {
    const previous = history.current.pop();
    setCanUndo(history.current.length > 0);
    // Le commentaire du mois s'annule dans son champ, pas avec les cases.
    if (previous) apply({ ...previous, comment: current.current.comment });
  }, [apply]);

  // Le serveur a une version plus récente (congé validé, retour arrière du navigateur…).
  useEffect(() => {
    if (running.current || sheet.version === version.current) return;
    // Page relue depuis un cache : notre version est plus récente.
    if (sheet.id === id.current && sheet.version < version.current) return;
    const server = draftOf(sheet);
    const merged = dirty.current ? mergeDraft(base.current, current.current, server, sheet.days, sheet.unit, sheet.dayMinutes) : server;
    version.current = sheet.version;
    id.current = sheet.id;
    base.current = server;
    history.current = [];
    setCanUndo(false);
    clearTimeout(timer.current);
    if (dirty.current && locked) {
      toast.error("Ce CRA a été envoyé ou validé entre-temps : vos derniers changements n’ont pas été gardés.", { id: "cra-save" });
    } else if (dirty.current) {
      apply(merged);
      toast("Ce mois a changé entre-temps. Votre saisie a été conservée : vérifiez-la.", { id: "cra-save" });
      return;
    }
    dirty.current = false;
    current.current = locked ? server : merged;
    setDraft(current.current);
    setState("saved");
  }, [sheet, apply, locked]);

  useEffect(() => {
    const guard = (e: BeforeUnloadEvent) => {
      if (dirty.current || running.current) e.preventDefault();
    };
    const online = () => dirty.current && void push();
    window.addEventListener("beforeunload", guard);
    window.addEventListener("online", online);
    return () => {
      window.removeEventListener("beforeunload", guard);
      window.removeEventListener("online", online);
      // Changement de page dans l'application : on envoie ce qui reste.
      if (dirty.current) void push();
    };
  }, [push]);

  return { draft, state, canUndo, change, undo, flush: push, getId: () => id.current };
}
