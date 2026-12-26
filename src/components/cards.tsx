import { cn } from "cn";
import { formatDays, formatNumber, formatRange } from "@/domain/dates";
import { describeHalves } from "@/domain/leave";
import type { Balance, LeaveRow } from "@/server/services/leave";
import { LeaveTag } from "./kit/core";

const CELLS = [
  { key: "free", className: "bg-coal", label: "Disponible" },
  { key: "pending", className: "bg-yellow", label: "En attente" },
  { key: "taken", className: "bg-hairline", label: "Pris ou planifié" },
] as const;

/** Un jour de congé, une case : ce qui reste, ce qui attend une réponse, ce qui est pris. */
function BalanceCells({ balance: b }: { balance: Balance }) {
  if (b.remaining === null || b.remaining < b.pending || !b.granted || b.granted > 45) return null;
  const free = b.remaining - b.pending;
  const bounds = { free: [0, free], pending: [free, b.remaining], taken: [b.remaining, b.granted] } as const;
  return (
    <dd className="col-span-2 mt-3 flex gap-0.5 sm:gap-1" aria-hidden>
      {Array.from({ length: Math.ceil(b.granted) }, (_, i) => (
        <span key={i} className="fill-up flex h-6 max-w-6 min-w-0 flex-1 overflow-hidden rounded-sm" style={{ animationDelay: `${i * 22}ms` }}>
          {CELLS.map((c) => {
            const part = Math.min(i + 1, bounds[c.key][1]) - Math.max(i, bounds[c.key][0]);
            return part > 0 ? <span key={c.key} className={c.className} style={{ width: `${part * 100}%` }} /> : null;
          })}
        </span>
      ))}
    </dd>
  );
}

export function Balances({ balances }: { balances: Balance[] }) {
  if (balances.length === 0) return <p className="text-sm text-muted-foreground">Aucun type d’absence n’a de solde.</p>;
  return (
    <>
    <dl className="divide-y divide-border">
      {balances.map((b) => (
        <div key={b.typeId} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 py-4 first:pt-0">
          <dt>
            <span className="font-semibold">{b.label}</span>
            <span className="block text-sm text-muted-foreground">
              {b.remaining === null
                ? "Solde non renseigné par l’administrateur"
                : b.pending ? `${formatDays(b.pending)} en attente de réponse` : b.taken ? `${formatDays(b.taken)} pris ou planifié${b.taken >= 2 ? "s" : ""}` : "Aucun jour pris"}
            </span>
          </dt>
          <dd className="whitespace-nowrap">
            {b.remaining === null ? <span className="text-muted-foreground">Non suivi</span> : (
              <><span className={cn("figure text-2xl", b.remaining < 0 && "text-danger")}>{formatNumber(b.remaining)}</span> j</>
            )}
          </dd>
          <BalanceCells balance={b} />
        </div>
      ))}
    </dl>
    {balances.some((b) => b.granted && b.remaining !== null && b.remaining >= b.pending && b.granted <= 45) ? (
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
        {CELLS.filter((c) => c.key !== "pending" || balances.some((b) => b.pending)).map((c) => <li key={c.key} className="flex items-center gap-2"><span className={cn("size-3 rounded-sm", c.className)} aria-hidden />{c.label}</li>)}
      </ul>
    ) : null}
    </>
  );
}

export function LeaveLines({ leaves }: { leaves: LeaveRow[] }) {
  return (
    <ul className="divide-y divide-border">
      {leaves.map((l) => (
        <li key={l.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3 first:pt-0 last:pb-0">
          <div>
            <p className="font-semibold">{formatRange(l.startDate, l.endDate).replace(/^./, (c) => c.toUpperCase())}{describeHalves(l) ? `, ${describeHalves(l)}` : ""}</p>
            <p className="text-sm text-muted-foreground">{l.typeLabel}, {formatDays(l.days)}</p>
          </div>
          <LeaveTag status={l.status} />
        </li>
      ))}
    </ul>
  );
}
