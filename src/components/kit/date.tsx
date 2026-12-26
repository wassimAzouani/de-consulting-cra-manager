"use client";

import { cn } from "cn";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from "@/components/icons";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useState, type ComponentProps } from "react";
import { fr } from "react-day-picker/locale";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Input as BaseInput } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { capitalize, dayOfMonth, firstDay, formatDateLong, formatMonthTitle, isISODate, makeDate, monthName, monthOf, MONTHS_SHORT, yearOf, type ISODate, type ISOMonth } from "@/domain/dates";
import { aria, Wrapper, type Wrap } from "./form";

/* Les dates de l'application sont des jours « AAAA-MM-JJ », sans heure ni fuseau. Le calendrier, lui, parle en Date locale. */
export const toDate = (d: ISODate) => new Date(yearOf(d), Number(d.slice(5, 7)) - 1, dayOfMonth(d));
export const toISO = (d: Date): ISODate => makeDate(d.getFullYear(), d.getMonth() + 1, d.getDate());

/** Calendrier de l'application : en français, semaine au lundi, week-ends et jours fériés hachurés. */
export function DayCalendar({ holidays = {}, ...props }: ComponentProps<typeof Calendar> & { holidays?: Record<ISODate, string> }) {
  return (
    <Calendar
      locale={fr}
      formatters={{ formatMonthDropdown: (d) => capitalize(monthName(monthOf(toISO(d)))), formatCaption: (d) => formatMonthTitle(monthOf(toISO(d))) }}
      modifiers={{ off: [{ dayOfWeek: [0, 6] }, ...Object.keys(holidays).map(toDate)] }}
      labels={{
        labelPrevious: () => "Mois précédent",
        labelNext: () => "Mois suivant",
        labelMonthDropdown: () => "Mois",
        labelYearDropdown: () => "Année",
        labelDayButton: (date) => {
          const d = toISO(date);
          return `${formatDateLong(d)}${holidays[d] ? `, ${holidays[d]}` : ""}`;
        },
      }}
      {...props}
    />
  );
}

const show = (d: string) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "");

/** Comprend 05/01/2027, 5/1/2027 et 2027-01-05. Vide si la date est incomplète ou n'existe pas. */
function read(text: string): ISODate | "" {
  const t = text.trim();
  if (isISODate(t)) return t;
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
  const d = m ? `${m[3]}-${m[2]!.padStart(2, "0")}-${m[1]!.padStart(2, "0")}` : "";
  return isISODate(d) ? d : "";
}

/** Les barres se posent seules pendant la frappe : « 05012027 » devient « 05/01/2027 ». */
function slashes(text: string) {
  if (/^\d{4}-/.test(text)) return text;
  const padded = text.replace(/^(\d)\//, "0$1/").replace(/^(\d\d)\/(\d)\//, "$1/0$2/");
  const n = padded.replace(/\D/g, "").slice(0, 8);
  return n.length > 4 ? `${n.slice(0, 2)}/${n.slice(2, 4)}/${n.slice(4)}` : n.length > 2 ? `${n.slice(0, 2)}/${n.slice(2)}` : n;
}

/** Date au clavier ou au calendrier. Remplace le champ du navigateur, dont la langue et l'aspect changent d'un poste à l'autre. */
export function DateInput({ label, hint, error, className, name, value, defaultValue = "", onValueChange, required, min, picker = true }: Wrap & {
  name?: string;
  value?: ISODate | "";
  defaultValue?: ISODate | "";
  onValueChange?: (d: ISODate | "") => void;
  required?: boolean;
  min?: ISODate;
  /** À couper quand un calendrier est déjà affiché à côté. */
  picker?: boolean;
}) {
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [own, setOwn] = useState(defaultValue);
  const date = value ?? own;
  const [text, setText] = useState(show(date));
  const [seen, setSeen] = useState(date);
  // La date a changé ailleurs (calendrier, autre champ) : le texte suit. Une frappe en cours n'est pas touchée.
  if (date !== seen) {
    setSeen(date);
    if (read(text) !== date) setText(show(date));
  }
  const commit = (d: ISODate | "") => {
    if (d === date) return;
    setOwn(d);
    onValueChange?.(d);
  };

  useEffect(() => {
    field.current?.setCustomValidity(text && !date ? "Indiquez une date complète, par exemple 05/01/2027." : date && min && date < min ? `Choisissez une date à partir du ${show(min)}.` : "");
  }, [text, date, min]);
  useEffect(() => {
    const form = field.current?.form;
    const reset = () => (setOwn(defaultValue), setText(show(defaultValue)));
    form?.addEventListener("reset", reset);
    return () => form?.removeEventListener("reset", reset);
  }, [defaultValue]);

  return (
    <Wrapper {...{ id, label, hint, error, className }}>
      <div className="relative">
        <BaseInput
          ref={field} className={cn("tabular", picker && "pr-11")} inputMode="numeric" autoComplete="off" placeholder="JJ/MM/AAAA" required={required} {...aria(id, hint, error)}
          value={text}
          onChange={(e) => {
            const raw = e.target.value;
            // Correction au milieu du texte : on laisse la main, sinon le curseur saute à la fin.
            const typed = e.target.selectionStart === raw.length && raw.length > text.length ? slashes(raw) : raw;
            const d = read(typed);
            setText(d ? show(d) : typed);
            commit(d);
          }}
          onBlur={() => {
            const short = /^(\d{1,2}\/\d{1,2}\/)(\d{2})$/.exec(text.trim());
            const d = read(short ? `${short[1]}20${short[2]}` : text);
            if (d) (setText(show(d)), commit(d));
          }}
        />
        {name ? <input type="hidden" name={name} value={date} /> : null}
        {picker ? <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <button type="button" aria-label="Ouvrir le calendrier" className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-xs text-stone hover:text-ink">
              <CalendarDays className="size-4.5" strokeWidth={1.75} aria-hidden />
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" collisionPadding={8} className="w-auto p-3" onOpenAutoFocus={(e) => e.preventDefault()}>
            <DayCalendar
              mode="single" autoFocus captionLayout="dropdown" selected={date ? toDate(date) : undefined} defaultMonth={date ? toDate(date) : min ? toDate(min) : undefined}
              startMonth={new Date(1990, 0)} endMonth={new Date(new Date().getFullYear() + 5, 11)} disabled={min ? { before: toDate(min) } : undefined}
              onSelect={(d) => {
                if (d) commit(toISO(d));
                setOpen(false);
              }}
            />
          </PopoverContent>
        </Popover> : null}
      </div>
    </Wrapper>
  );
}

/** Titre d'un mois, qui ouvre le choix direct d'un autre mois. Porté par l'adresse, comme les filtres. */
export function MonthPicker({ month, title }: { month: ISOMonth; title: string }) {
  const params = useSearchParams();
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(yearOf(month));
  const href = (m: ISOMonth) => {
    const next = new URLSearchParams(params);
    next.set("date", firstDay(m));
    return `?${next}`;
  };
  return (
    <Popover open={open} onOpenChange={(o) => (setOpen(o), setYear(yearOf(month)))}>
      <PopoverTrigger asChild>
        <button type="button" className="figure flex h-10 min-w-40 items-center justify-center gap-1.5 rounded-md px-3 text-lg hover:bg-ink/5 data-open:bg-ink/5">
          {title}<ChevronDown className="size-4 text-muted-foreground" aria-hidden /><span className="sr-only">, choisir un autre mois</span>
        </button>
      </PopoverTrigger>
      <PopoverContent collisionPadding={8} className="w-72 p-3">
        <div className="flex items-center justify-between">
          <Button variant="ghost" size="icon-sm" aria-label="Année précédente" onClick={() => setYear(year - 1)}><ChevronLeft className="size-5" aria-hidden /></Button>
          <p className="figure text-base" aria-live="polite">{year}</p>
          <Button variant="ghost" size="icon-sm" aria-label="Année suivante" onClick={() => setYear(year + 1)}><ChevronRight className="size-5" aria-hidden /></Button>
        </div>
        <ul className="grid grid-cols-3 gap-1">
          {MONTHS_SHORT.map((label, i) => {
            const m = monthOf(makeDate(year, i + 1, 1));
            const on = m === month;
            return (
              <li key={m}>
                <Link
                  href={href(m)} scroll={false} onClick={() => setOpen(false)} aria-current={on ? "date" : undefined} aria-label={formatMonthTitle(m)}
                  className={cn("flex h-10 items-center justify-center rounded-md text-sm font-medium first-letter:uppercase pointer-coarse:h-11", on ? "bg-brand text-ink" : "hover:bg-secondary")}
                >
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
