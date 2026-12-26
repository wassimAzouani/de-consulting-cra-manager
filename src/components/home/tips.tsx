"use client";
import { cn } from "cn";
import { motion, useReducedMotion, useSpring } from "motion/react";
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";

/**
 * Bulle unique qui glisse d'une case à l'autre. Les cases portent `data-tip="titre|détail"`.
 * Elle précise ce qui est déjà écrit ailleurs : rien n'est accessible par elle seule.
 */
export function Tips({ children, className }: { children: ReactNode; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const still = useReducedMotion();
  const [tip, setTip] = useState<{ title: string; text: string; open: boolean }>({ title: "", text: "", open: false });
  const spring = { stiffness: 600, damping: 45, mass: 0.6 };
  const x = useSpring(0, spring);
  const y = useSpring(0, spring);
  const close = () => setTip((t) => (t.open ? { ...t, open: false } : t));
  useEffect(() => {
    window.addEventListener("resize", close);
    return () => window.removeEventListener("resize", close);
  }, []);
  const follow = (e: PointerEvent) => {
    const cell = (e.target as Element).closest<HTMLElement>("[data-tip]");
    if (!cell || !box.current) return close();
    const [title = "", text = ""] = cell.dataset.tip!.split("|");
    const a = box.current.getBoundingClientRect();
    const b = cell.getBoundingClientRect();
    const half = Math.min(96, a.width / 2);
    const left = Math.min(a.width - half, Math.max(half, b.left - a.left + b.width / 2));
    const top = b.top - a.top - 8;
    if (tip.open && !still) { x.set(left); y.set(top); }
    else { x.jump(left); y.jump(top); }
    setTip({ title, text, open: true });
  };
  return (
    <div ref={box} className={cn("relative", className)} onPointerOver={follow} onPointerLeave={close}>
      {children}
      {/* Coupée en largeur : restée en place, la bulle n'élargit pas la page quand l'écran rétrécit. */}
      <div className="pointer-events-none absolute inset-0 z-10 overflow-x-clip" aria-hidden>
      <motion.div style={{ x, y }} className="absolute top-0 left-0">
        <div className={cn("w-max max-w-48 -translate-x-1/2 -translate-y-full rounded-md bg-surface px-3 py-2 text-left text-ink shadow-md transition-opacity duration-150", tip.open ? "opacity-100" : "invisible opacity-0")}>
          <p className="text-sm font-semibold">{tip.text}</p>
          <p className="text-xs text-muted-foreground">{tip.title}</p>
        </div>
      </motion.div>
      </div>
    </div>
  );
}
