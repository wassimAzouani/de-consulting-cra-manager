"use client";

import { Check, Copy } from "@/components/icons";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  confirmTwoFactorAction, createFirstAccountAction, requestResetAction, setPasswordAction, signInAction, startTwoFactorAction, verifyAccountAction, verifyCodeAction,
} from "@/server/actions";
import { PASSWORD_MIN } from "@/domain/password";
import { Checkbox as Tick } from "@/components/ui/checkbox";
import { Button, LinkButton, Notice } from "./kit/core";
import { Checkbox, FormError, Input, Password } from "./kit/form";

type Failure = { error: string; field?: string } | null;
const of = (f: Failure, field: string) => (f?.field === field ? f.error : null);

/** Adresse mémorisée sur cet appareil, à la demande de la personne. Jamais le mot de passe, ni la session. */
const REMEMBERED = "cra.email";
const storage = { // Le stockage du navigateur peut être fermé (navigation privée, réglage d'entreprise) : on s'en passe alors.
  read: () => { try { return localStorage.getItem(REMEMBERED); } catch { return null; } },
  write: (email: string | null) => { try { if (email) localStorage.setItem(REMEMBERED, email); else localStorage.removeItem(REMEMBERED); } catch { /* sans stockage, rien à mémoriser */ } },
};

/**
 * Adresse du compte qui vient d'être validé, passée à l'écran de connexion jusqu'à la première entrée :
 * on se connecte avec l'adresse réellement enregistrée, même si elle a été saisie avec une faute.
 * Elle n'est effacée qu'à la connexion : en développement, React affiche l'écran deux fois de suite.
 */
const VALIDATED = "cra.valide";
const validated = {
  read: () => { try { return sessionStorage.getItem(VALIDATED); } catch { return null; } },
  clear: () => { try { sessionStorage.removeItem(VALIDATED); } catch { /* rien à effacer */ } },
  leave: (email: string) => { try { sessionStorage.setItem(VALIDATED, email); } catch { /* sans stockage, l'adresse se saisit à la main */ } },
};

export function LoginForm() {
  const router = useRouter();
  const [step, setStep] = useState<"password" | "code" | "backup">("password");
  const [email, setEmail] = useState("");
  const [remember, setRemember] = useState(false);
  const [failure, setFailure] = useState<Failure>(null);
  const [pending, start] = useTransition();
  const tick = useId();

  // Après l'affichage : le serveur ne connaît pas l'adresse mémorisée.
  useEffect(() => {
    const fresh = validated.read();
    if (fresh) return setEmail(fresh);
    const saved = storage.read();
    if (!saved) return;
    setEmail(saved);
    setRemember(true);
  }, []);

  const enter = () => {
    router.replace("/accueil");
    router.refresh();
  };

  if (step === "password")
    return (
      <form
        className="grid gap-(--auth-field)"
        action={(form) =>
          start(async () => {
            // Lu dans le champ, pas dans l'état : le navigateur a pu le remplir avant que la page soit active.
            const typed = String(form.get("email"));
            setEmail(typed);
            const r = await signInAction({ email: typed, password: String(form.get("password")) });
            if (!r.ok) return setFailure(r);
            setFailure(null);
            storage.write(remember ? typed.trim() : null);
            validated.clear();
            if (r.data.needsCode) setStep("code");
            else enter();
          })
        }
      >
        <Input label="Adresse e-mail" name="email" type="email" autoComplete="username" placeholder="ex. prenom.nom@entreprise.fr" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} error={of(failure, "email")} />
        <Password label="Mot de passe" name="password" autoComplete="current-password" placeholder="Votre mot de passe" required />
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-[13px] leading-5">
          <span className="flex items-center gap-2">
            <Tick id={tick} checked={remember} onCheckedChange={(v) => setRemember(v === true)} className="size-4 border-ash data-checked:border-jade data-checked:bg-jade data-checked:text-surface [&_svg]:size-3" />
            <label htmlFor={tick}>Mémoriser mon e-mail</label>
          </span>
          <Link href="/mot-de-passe-oublie" className="font-bold text-ink underline">Mot de passe oublié</Link>
        </div>
        <FormError>{failure && !failure.field ? failure.error : null}</FormError>
        <Button type="submit" variant="default" size="lg" pending={pending} className="mt-[calc(var(--auth-block)-var(--auth-field))]">Se connecter</Button>
        <p className="mt-[calc(var(--auth-block)-var(--auth-field))] text-center text-[13px] leading-5 text-pretty">
          Pas de compte ? <strong className="font-bold">Votre administrateur vous invite par e-mail.</strong>
        </p>
      </form>
    );

  const backup = step === "backup";
  return (
    <form
      key={step}
      className="grid gap-4"
      action={(form) =>
        start(async () => {
          const r = await verifyCodeAction({ code: String(form.get("code")), backup });
          if (r.ok) return enter();
          setFailure(r);
          if (r.field === "restart") setStep("password");
        })
      }
    >
      <CodeInput backup={backup} error={of(failure, "code")} />
      <FormError>{failure && failure.field !== "code" ? failure.error : null}</FormError>
      <Button type="submit" variant="default" size="lg" pending={pending}>Vérifier</Button>
      <Button variant="ghost" onClick={() => (setFailure(null), setStep(backup ? "code" : "backup"))}>
        {backup ? "Utiliser mon application" : "Je n’ai pas mon téléphone"}
      </Button>
    </form>
  );
}

function CodeInput({ backup, error }: { backup?: boolean; error?: string | null }) {
  return backup ? (
    <Input label="Code de secours" name="code" required autoFocus autoComplete="off" spellCheck={false} error={error} hint="L’un des codes remis à l’activation. Chacun ne sert qu’une fois." />
  ) : (
    <Input
      label="Code à 6 chiffres" name="code" required autoFocus inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7}
      error={error} hint="Ouvrez votre application d’authentification et recopiez le code affiché."
    />
  );
}

export function ResetRequestForm() {
  const [sent, setSent] = useState<string | null>(null);
  const [failure, setFailure] = useState<Failure>(null);
  const [pending, start] = useTransition();
  if (sent)
    return (
      <div className="grid gap-4">
        <p>
          Si un compte existe pour <strong>{sent}</strong>, un lien valable une heure vient de partir. Pensez à regarder dans les courriers indésirables.
        </p>
        <LinkButton href="/connexion">Revenir à la connexion</LinkButton>
      </div>
    );
  return (
    <form
      className="grid gap-4"
      action={(form) =>
        start(async () => {
          const email = String(form.get("email"));
          const r = await requestResetAction({ email });
          if (r.ok) setSent(email);
          else setFailure(r);
        })
      }
    >
      <Input label="Adresse e-mail" name="email" type="email" autoComplete="username" required autoFocus error={failure?.error} />
      <Button type="submit" variant="default" size="lg" pending={pending}>Recevoir un lien</Button>
      <Link href="/connexion" className="justify-self-center py-2 text-sm font-semibold text-coal underline">Revenir à la connexion</Link>
    </form>
  );
}

const passwordHint = (password: string) => {
  const missing = PASSWORD_MIN - password.length;
  if (!password) return `${PASSWORD_MIN} caractères au moins. Une phrase facile à retenir convient très bien.`;
  return missing > 0 ? `Encore ${missing} caractère${missing > 1 ? "s" : ""}.` : "Longueur suffisante.";
};

/** Première utilisation : le client crée lui-même son compte administrateur, puis le valide depuis l'e-mail reçu. */
export function FirstAccountForm() {
  const [password, setPassword] = useState("");
  const [sent, setSent] = useState<string | null>(null);
  const [failure, setFailure] = useState<Failure>(null);
  const [pending, start] = useTransition();
  const fields = ["firstName", "lastName", "email", "password"];
  if (sent)
    return (
      <div className="grid gap-(--auth-block)">
        <Notice tone="mint" title="Vérifiez votre boîte de réception">
          Un e-mail vient de partir à <strong className="font-semibold break-all">{sent}</strong>. Ouvrez-le et cliquez sur « Valider mon compte » : le lien est valable 24 heures.
        </Notice>
        <p className="text-center text-[13px] leading-5 text-pretty">
          Rien reçu, ou une erreur dans l’adresse ? Regardez dans les courriers indésirables, ou{" "}
          <button type="button" className="font-bold text-ink underline" onClick={() => setSent(null)}>recommencez l’inscription</button>.
        </p>
      </div>
    );
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        const read = (name: string) => String(form.get(name));
        const email = read("email").trim();
        const typed = read("password");
        setPassword(typed);
        start(async () => {
          const r = await createFirstAccountAction({ firstName: read("firstName"), lastName: read("lastName"), email, password: typed });
          if (!r.ok) return setFailure(r);
          setFailure(null);
          setSent(email);
        });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Prénom" name="firstName" autoComplete="given-name" required autoFocus maxLength={80} error={of(failure, "firstName")} />
        <Input label="Nom" name="lastName" autoComplete="family-name" required maxLength={80} error={of(failure, "lastName")} />
      </div>
      <Input label="Adresse e-mail" name="email" type="email" autoComplete="username" required error={of(failure, "email")} hint="Elle vous servira à vous connecter." />
      <Password
        label="Mot de passe" name="password" autoComplete="new-password" required minLength={PASSWORD_MIN} value={password}
        onChange={(e) => (setPassword(e.target.value), setFailure(null))}
        error={of(failure, "password")} hint={passwordHint(password)}
      />
      <FormError>{failure && !fields.includes(failure.field ?? "") ? failure.error : null}</FormError>
      <Button type="submit" variant="default" size="lg" pending={pending}>Créer mon compte</Button>
    </form>
  );
}

/** Le bouton de la page ouverte depuis l'e-mail de validation. Un geste, pas un simple affichage : un antivirus qui visite le lien ne valide rien. */
export function VerifyAccountForm({ token }: { token: string }) {
  const router = useRouter();
  const [failure, setFailure] = useState<Failure>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="grid gap-4"
      action={() =>
        start(async () => {
          const r = await verifyAccountAction({ token });
          if (!r.ok) return setFailure(r);
          validated.leave(r.data.email);
          router.replace("/connexion?motif=valide");
          router.refresh();
        })
      }
    >
      <FormError>{failure?.error}</FormError>
      <Button type="submit" variant="default" size="lg" pending={pending}>Valider mon compte</Button>
    </form>
  );
}

export function NewPasswordForm({ token, email }: { token: string; email: string }) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [failure, setFailure] = useState<Failure>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        // Même précaution qu'à la connexion : le champ fait foi.
        const typed = String(new FormData(e.currentTarget).get("password"));
        setPassword(typed);
        start(async () => {
          const r = await setPasswordAction({ token, password: typed });
          if (!r.ok) return setFailure(r);
          const login = await signInAction({ email, password: typed });
          router.replace(login.ok && !login.data.needsCode ? "/accueil" : "/connexion");
          router.refresh();
        });
      }}
    >
      <input type="email" name="username" autoComplete="username" value={email} readOnly hidden />
      <Password
        label="Nouveau mot de passe" name="password" autoComplete="new-password" required autoFocus minLength={PASSWORD_MIN} value={password}
        onChange={(e) => (setPassword(e.target.value), setFailure(null))}
        error={of(failure, "password")}
        hint={passwordHint(password)}
      />
      <FormError>{failure && failure.field !== "password" ? failure.error : null}</FormError>
      <Button type="submit" variant="default" size="lg" pending={pending}>Enregistrer et entrer</Button>
    </form>
  );
}

/** Activation de la 2FA en trois temps : mot de passe, code, codes de secours. */
export function TwoFactorSetup({ onDone }: { onDone: () => void }) {
  const router = useRouter();
  const [setup, setSetup] = useState<{ uri: string; codes: string[]; qr: string } | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [kept, setKept] = useState(false);
  const [failure, setFailure] = useState<Failure>(null);
  const [pending, start] = useTransition();

  if (!setup)
    return (
      <form
        className="grid gap-4"
        action={(form) =>
          start(async () => {
            const r = await startTwoFactorAction({ password: String(form.get("password")) });
            if (!r.ok) return setFailure(r);
            const { toString } = await import("qrcode");
            const qr = await toString(r.data.uri, { type: "svg", margin: 0, color: { dark: "#000000", light: "#ffffff" } });
            setFailure(null);
            setSetup({ ...r.data, qr });
          })
        }
      >
        <Password label="Confirmez votre mot de passe" name="password" autoComplete="current-password" required autoFocus error={failure?.error} />
        <Button type="submit" variant="default" size="lg" pending={pending}>Continuer</Button>
      </form>
    );

  if (!confirmed) {
    const secret = new URL(setup.uri).searchParams.get("secret") ?? "";
    return (
      <form
        className="grid gap-4"
        action={(form) =>
          start(async () => {
            const r = await confirmTwoFactorAction({ code: String(form.get("code")) });
            if (!r.ok) return setFailure(r);
            setFailure(null);
            setConfirmed(true);
          })
        }
      >
        <p>Scannez ce code avec une application d’authentification, comme Google Authenticator, Microsoft Authenticator ou 2FAS.</p>
        <div
          role="img" aria-label="Code QR d’activation"
          className="mx-auto size-48 rounded-lg bg-surface p-3 shadow-ring [&>svg]:size-full"
          dangerouslySetInnerHTML={{ __html: setup.qr }}
        />
        <details className="text-sm">
          <summary className="font-semibold text-coal underline">Je ne peux pas scanner</summary>
          <p className="mt-2">
            Saisissez cette clé dans l’application : <code className="block font-mono rounded-md bg-canvas p-3 text-base break-all select-all">{secret}</code>
          </p>
        </details>
        <CodeInput error={failure?.error} />
        <Button type="submit" variant="default" size="lg" pending={pending}>Activer</Button>
      </form>
    );
  }

  return (
    <div className="grid gap-4">
      <p>
        <strong>C’est activé.</strong> Gardez ces codes de secours en lieu sûr : ils vous ouvriront l’accès si vous perdez votre téléphone. Ils ne seront plus affichés.
      </p>
      <ul className="grid font-mono grid-cols-2 gap-x-6 gap-y-1 rounded-lg bg-canvas p-4 select-all">
        {setup.codes.map((c) => <li key={c}>{c}</li>)}
      </ul>
      <Button
        onClick={async () => {
          await navigator.clipboard.writeText(setup.codes.join("\n"));
          toast.success("Codes copiés");
        }}
      >
        <Copy className="size-4" aria-hidden /> Copier les codes
      </Button>
      <Checkbox label="J’ai rangé ces codes en lieu sûr" checked={kept} onCheckedChange={setKept} />
      <Button
        variant="default" size="lg" disabled={!kept}
        onClick={() => {
          onDone();
          router.refresh();
        }}
      >
        <Check className="size-5" aria-hidden /> Terminer
      </Button>
    </div>
  );
}
