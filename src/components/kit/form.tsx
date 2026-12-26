"use client";

import { cn } from "cn";
import { Eye, EyeOff, Warning } from "@/components/icons";
import { useId, useState, type ComponentProps, type ReactNode } from "react";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Checkbox as BaseCheckbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input as BaseInput } from "@/components/ui/input";
import { Select as BaseSelect, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea as BaseTextarea } from "@/components/ui/textarea";

export interface Wrap {
  label: string;
  hint?: ReactNode;
  error?: string | null;
  className?: string;
  /** Libellé réservé aux lecteurs d'écran, quand la valeur affichée se suffit. */
  hideLabel?: boolean;
}

export function Wrapper({ id, label, hint, error, className, hideLabel, children }: Wrap & { id: string; children: ReactNode }) {
  return (
    <Field role={undefined} data-invalid={error ? true : undefined} className={cn("min-w-0 gap-1.5 self-start", className)}>
      <FieldLabel htmlFor={id} className={hideLabel ? "sr-only" : "text-ink"}>{label}</FieldLabel>
      {children}
      {error ? (
        <p id={`${id}-error`} className="flex items-start gap-1.5 text-sm font-semibold text-destructive">
          <Warning className="mt-0.5 size-4 shrink-0" aria-hidden />
          {error}
        </p>
      ) : hint ? (
        <FieldDescription id={`${id}-hint`} className="mt-0! text-pretty">{hint}</FieldDescription>
      ) : null}
    </Field>
  );
}

export const aria = (id: string, hint: unknown, error: unknown) => ({
  id,
  "aria-invalid": error ? true : undefined,
  "aria-describedby": error ? `${id}-error` : hint ? `${id}-hint` : undefined,
});

export function Input({ label, hint, error, className, hideLabel, ...props }: Wrap & Omit<ComponentProps<"input">, "className">) {
  const id = useId();
  return (
    <Wrapper {...{ id, label, hint, error, className, hideLabel }}>
      <BaseInput {...aria(id, hint, error)} {...props} />
    </Wrapper>
  );
}

export function Password({ label, hint, error, className, ...props }: Wrap & Omit<ComponentProps<"input">, "className" | "type">) {
  const id = useId();
  const [shown, setShown] = useState(false);
  const Icon = shown ? EyeOff : Eye;
  return (
    <Wrapper {...{ id, label, hint, error, className }}>
      <div className="relative">
        <BaseInput className="pr-11" type={shown ? "text" : "password"} {...aria(id, hint, error)} {...props} />
        <button
          type="button"
          onClick={() => setShown(!shown)}
          aria-label={shown ? "Masquer le mot de passe" : "Afficher le mot de passe"}
          className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-md text-muted-foreground hover:text-ink"
        >
          <Icon className="size-5" strokeWidth={1.75} aria-hidden />
        </button>
      </div>
    </Wrapper>
  );
}

export function Textarea({ label, hint, error, className, ...props }: Wrap & Omit<ComponentProps<"textarea">, "className">) {
  const id = useId();
  return (
    <Wrapper {...{ id, label, hint, error, className }}>
      <BaseTextarea rows={3} {...aria(id, hint, error)} {...props} />
    </Wrapper>
  );
}

export interface Option {
  value: string;
  label: string;
}
// Radix réserve la valeur vide à « rien de choisi » ; nos filtres s'en servent pour « Tous ».
const NONE = "__aucun";

/** Liste déroulante. Au clavier : flèches, ou premières lettres du nom. */
export function Select({ label, hint, error, className, hideLabel, size, filtered, options, value, onValueChange, placeholder = "Choisir", required, disabled }: Wrap & {
  options: readonly Option[];
  value: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
  size?: "sm" | "default";
  /** Filtre actif : la liste ressort. */
  filtered?: boolean;
  required?: boolean;
  disabled?: boolean;
}) {
  const id = useId();
  const known = options.some((o) => o.value === value);
  return (
    <Wrapper {...{ id, label, hint, error, className, hideLabel }}>
      <BaseSelect value={known ? value || NONE : ""} onValueChange={(v) => v && onValueChange(v === NONE ? "" : v)} required={required} disabled={disabled}>
        <SelectTrigger size={size} data-filtered={filtered ? "" : undefined} {...aria(id, hint, error)}><SelectValue placeholder={placeholder} /></SelectTrigger>
        <SelectContent>
          {options.map((o) => <SelectItem key={o.value} value={o.value || NONE}>{o.label}</SelectItem>)}
        </SelectContent>
      </BaseSelect>
    </Wrapper>
  );
}

export function Checkbox({ label, hint, className, onCheckedChange, ...props }: {
  label: string; hint?: string; className?: string; onCheckedChange?: (checked: boolean) => void;
} & Omit<ComponentProps<typeof BaseCheckbox>, "className" | "onCheckedChange">) {
  const id = useId();
  return (
    <div className={cn("flex items-start gap-3 py-1", className)}>
      <BaseCheckbox
        id={id}
        aria-describedby={hint ? `${id}-hint` : undefined}
        className="mt-0.5"
        onCheckedChange={(v) => onCheckedChange?.(v === true)}
        {...props}
      />
      <div>
        <label htmlFor={id} className="block">{label}</label>
        {hint ? <p id={`${id}-hint`} className="text-sm text-pretty text-muted-foreground">{hint}</p> : null}
      </div>
    </div>
  );
}

/** Choix exclusif court. Basé sur des boutons radio : clavier et lecteur d'écran natifs. */
export function Segmented<T extends string>({
  label, value, onChange, options, hideLabel, className,
}: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: readonly { value: T; label: string; disabled?: boolean }[];
  hideLabel?: boolean;
  className?: string;
}) {
  const name = useId();
  return (
    <fieldset className={className}>
      <legend className={hideLabel ? "sr-only" : "mb-1.5 text-sm font-semibold"}>{label}</legend>
      <div className="inline-flex max-w-full flex-wrap gap-0.5 rounded-md bg-hairline/70 p-0.5">
        {options.map((o) => (
          <label
            key={o.value}
            className="relative flex h-8 cursor-pointer items-center rounded-sm px-3.5 text-sm font-medium text-stone transition-colors has-checked:bg-card has-checked:text-ink has-checked:shadow-sm has-disabled:cursor-not-allowed has-disabled:opacity-50 has-focus-visible:ring-2 has-focus-visible:ring-ring pointer-coarse:h-9"
          >
            <input
              type="radio"
              className="absolute inset-0 cursor-pointer opacity-0"
              name={name}
              value={o.value}
              checked={value === o.value}
              disabled={o.disabled}
              onChange={() => onChange(o.value)}
            />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function FormError({ children }: { children: ReactNode }) {
  if (!children) return null;
  return <Alert variant="rose"><Warning aria-hidden /><AlertTitle className="text-sm">{children}</AlertTitle></Alert>;
}
