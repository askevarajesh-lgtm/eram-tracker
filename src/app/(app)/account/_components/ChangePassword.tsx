"use client";
import { useState, useTransition } from "react";
import { changeOwnPassword } from "@/server/accounts";
import { toast } from "@/components/ui/Toaster";
import { FieldError, RequiredMark } from "@/components/ui/FieldLabel";
import { validateRules, type FieldErrors } from "@/lib/form-validation";
import { AntPassword } from "@/components/ui/antd";

export function ChangePassword() {
  const [cur, setCur] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors<"cur" | "next" | "again">>({});
  const [busy, start] = useTransition();
  return (
    <form
      className="form"
      style={{ gridTemplateColumns: "1fr" }}
      noValidate
      onSubmit={e => {
        e.preventDefault();
        const v = validateRules<"cur" | "next" | "again">([
          { field: "cur", check: () => (!cur ? "Please enter your current password." : null) },
          {
            field: "next",
            check: () => {
              if (!next) return "Please enter a new password.";
              if (next.length < 8) return "New password must be at least 8 characters.";
              return null;
            },
          },
          {
            field: "again",
            check: () => {
              if (!again) return "Please confirm your new password.";
              if (next !== again) return "The new passwords don't match.";
              return null;
            },
          },
        ]);
        if (!v.ok) {
          setFieldErrors(v.errors);
          setError("");
          toast.error(v.firstError);
          return;
        }
        setFieldErrors({});
        start(async () => {
          setError("");
          const r = await changeOwnPassword(cur, next);
          if (!r.ok) {
            setError(r.error);
            toast.error(r.error);
            return;
          }
          setCur(""); setNext(""); setAgain("");
          toast.success("Password changed");
        });
      }}
    >
      <h2 className="sec" style={{ margin: 0 }}>Change password</h2>
      <div className={"field" + (fieldErrors.cur ? " has-error" : "")}>
        <label htmlFor="pw_cur">Current password<RequiredMark /></label>
        <AntPassword id="pw_cur" autoComplete="current-password" aria-required value={cur} onChange={e => { setCur(e.target.value); setFieldErrors(p => ({ ...p, cur: undefined })); setError(""); }} />
        <FieldError message={fieldErrors.cur} />
      </div>
      <div className={"field" + (fieldErrors.next ? " has-error" : "")}>
        <label htmlFor="pw_new">New password<RequiredMark /></label>
        <AntPassword id="pw_new" autoComplete="new-password" aria-required value={next} onChange={e => { setNext(e.target.value); setFieldErrors(p => ({ ...p, next: undefined })); setError(""); }} />
        <FieldError message={fieldErrors.next} />
      </div>
      <div className={"field" + (fieldErrors.again ? " has-error" : "")}>
        <label htmlFor="pw_again">New password again<RequiredMark /></label>
        <AntPassword id="pw_again" autoComplete="new-password" aria-required value={again} onChange={e => { setAgain(e.target.value); setFieldErrors(p => ({ ...p, again: undefined })); setError(""); }} />
        <FieldError message={fieldErrors.again} />
      </div>
      {error && <p role="alert" style={{ color: "var(--bad)", margin: 0 }}>{error}</p>}
      <div><button className="btn primary" type="submit" disabled={busy}>{busy ? "Saving…" : "Change password"}</button></div>
    </form>
  );
}
