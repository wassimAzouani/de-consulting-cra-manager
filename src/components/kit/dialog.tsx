"use client";

import { useState, useTransition, type ComponentProps, type ReactNode } from "react";
import { toast } from "sonner";
import { Dialog as DialogRoot, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { Result } from "@/server/action";
import { Button } from "./core";
import { FormError, Textarea } from "./form";

/** Fenêtre centrée sur ordinateur, feuille qui monte du bas sur téléphone. */
export function Dialog({
  open, onOpenChange, title, description, children, wide,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <DialogRoot open={open} onOpenChange={onOpenChange}>
      <DialogContent className={wide ? "sm:max-w-[880px]" : undefined}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className={description ? undefined : "sr-only"}>{description ?? title}</DialogDescription>
        </DialogHeader>
        <div className="overflow-y-auto px-4 pt-1 pb-[max(16px,env(safe-area-inset-bottom))] has-data-[slot=dialog-footer]:pb-0 sm:px-7 sm:pb-7 [&>*>*]:min-w-0">{children}</div>
      </DialogContent>
    </DialogRoot>
  );
}

export const DialogActions = DialogFooter;

/**
 * Bouton d'action serveur. Avec `confirm`, une fenêtre demande confirmation ;
 * avec `reason`, elle demande aussi un motif.
 */
export function ActionButton({
  action, success, children, confirm, reason, variant = "outline", size, className, onDone, disabled,
}: {
  action: (reason: string) => Promise<Result<unknown>>;
  success: string;
  children: ReactNode;
  confirm?: { title: string; body?: string; label: string };
  reason?: { label: string; hint?: string; suggestions?: readonly string[] };
  variant?: ComponentProps<typeof Button>["variant"];
  size?: ComponentProps<typeof Button>["size"];
  className?: string;
  onDone?: () => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const go = () =>
    start(async () => {
      const result = await action(text);
      if (result.ok) {
        setOpen(false);
        setText("");
        setError(null);
        toast.success(success);
        onDone?.();
      } else if (open) setError(result.error);
      else toast.error(result.error);
    });

  return (
    <>
      <Button
        variant={variant}
        size={size}
        className={className}
        disabled={disabled}
        pending={pending && !open}
        onClick={() => (confirm ? (setError(null), setOpen(true)) : go())}
      >
        {children}
      </Button>
      {confirm ? (
        <Dialog open={open} onOpenChange={setOpen} title={confirm.title} description={confirm.body}>
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              go();
            }}
          >
            {reason ? (
              <>
                {reason.suggestions?.length ? (
                  <div className="flex flex-wrap gap-2">
                    {reason.suggestions.map((s) => (
                      <Button key={s} size="sm" onClick={() => setText(s)}>{s}</Button>
                    ))}
                  </div>
                ) : null}
                <Textarea label={reason.label} hint={reason.hint} value={text} onChange={(e) => setText(e.target.value)} required maxLength={1000} autoFocus />
              </>
            ) : null}
            <FormError>{error}</FormError>
            <DialogActions>
              <Button onClick={() => setOpen(false)}>Annuler</Button>
              <Button type="submit" variant={variant === "destructive" ? "dark" : "default"} pending={pending}>{confirm.label}</Button>
            </DialogActions>
          </form>
        </Dialog>
      ) : null}
    </>
  );
}
