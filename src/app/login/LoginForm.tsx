"use client";
import { useActionState, useEffect, useState } from "react";
import { MailOutlined, LockOutlined } from "@ant-design/icons";
import { LockKeyhole } from "lucide-react";
import { AntInput, AntPassword } from "@/components/ui/antd";
import { toast } from "@/components/ui/Toaster";
import { RequiredMark } from "@/components/ui/FieldLabel";
import { isValidEmail } from "@/lib/form-validation";
import { login, signup } from "@/server/auth";
import s from "./login.module.css";

type Policy = { hasAccounts: boolean; open: boolean; domain: string | null };

export function LoginForm({ policy, next, appName = "Eram Tracker" }: { policy: Policy; next: string; appName?: string }) {
  const mode: "login" | "signup" = policy.hasAccounts ? "login" : "signup";
  const [loginState, loginAction, loginPending] = useActionState(login, undefined);
  const [signupState, signupAction, signupPending] = useActionState(signup, undefined);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [clientError, setClientError] = useState("");
  const su = mode === "signup";
  const serverError = su ? signupState?.error : loginState?.error;
  const error = clientError || serverError;
  const pending = su ? signupPending : loginPending;

  useEffect(() => {
    if (serverError) toast.error(serverError);
  }, [serverError]);

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    setClientError("");
    if (su && !firstName.trim()) {
      e.preventDefault();
      const msg = "Enter your first name.";
      setClientError(msg);
      toast.error(msg);
      return;
    }
    if (!email.trim()) {
      e.preventDefault();
      const msg = "Enter your email address.";
      setClientError(msg);
      toast.error(msg);
      return;
    }
    if (!isValidEmail(email)) {
      e.preventDefault();
      const msg = "Enter a valid email address.";
      setClientError(msg);
      toast.error(msg);
      return;
    }
    if (!password) {
      e.preventDefault();
      const msg = "Enter your password.";
      setClientError(msg);
      toast.error(msg);
      return;
    }
    if (su && password.length < 8) {
      e.preventDefault();
      const msg = "Use a password of at least 8 characters.";
      setClientError(msg);
      toast.error(msg);
    }
  };

  const title = !policy.hasAccounts
    ? "Set up Eram Tracker✦!"
    : su
    ? "Create your account✦!"
    : "Welcome to Eram Tracker✦!";

  const sub = !policy.hasAccounts
    ? "Create the first account. It becomes the owner with full admin rights."
    : su
    ? policy.domain
      ? `Use your @${policy.domain} email. All saved data will be stored securely.`
      : "Credentials are only used to authenticate in Eram Tracker. All saved data will be stored in your database."
    : "Credentials are only used to authenticate in Eram Tracker. All saved data will be stored in your database.";

  const fullName = [firstName.trim(), lastName.trim()].filter(Boolean).join(" ");

  return (
    <div className={s.cardWrapper}>
      {/* 3D Glass Squircle Icon in Eram teal/cyan theme perched on top of the card */}
      <div className={s.appIcon} aria-hidden="true">
        <div className={s.iconGlow} />
        <div className={s.iconSquircle}>
          <img src="/eram-logo.png" alt="ERAM HCM" className={s.iconGraphic} />
        </div>
      </div>

      <form className={s.card} action={su ? signupAction : loginAction} key={mode} noValidate onSubmit={handleSubmit}>
        <div className={s.cardHeader}>
          <h1 className={s.title}>{title}</h1>
          <p className={s.sub}>{sub}</p>
        </div>

        <input type="hidden" name="next" value={next} />

        {su && (
          <div className={s.nameRow}>
            <div className={s.fieldCol}>
              <label htmlFor="firstName" className={s.label}>First name<RequiredMark /></label>
              <AntInput
                id="firstName"
                placeholder="Emily"
                autoComplete="given-name"
                aria-required
                autoFocus
                value={firstName}
                onChange={e => { setFirstName(e.target.value); if (clientError) setClientError(""); }}
              />
            </div>
            <div className={s.fieldCol}>
              <label htmlFor="lastName" className={s.label}>Last name</label>
              <AntInput
                id="lastName"
                placeholder="Jhonson"
                autoComplete="family-name"
                value={lastName}
                onChange={e => setLastName(e.target.value)}
              />
            </div>
            <input type="hidden" name="name" value={fullName} />
          </div>
        )}

        <div className={s.field}>
          <label htmlFor="email" className={s.label}>Email<RequiredMark /></label>
          <AntInput
            id="email"
            name="email"
            type="email"
            prefix={<MailOutlined className={s.inputIcon} />}
            placeholder="emily@gmail.com"
            autoComplete="username"
            aria-required
            autoFocus={!su}
            value={email}
            onChange={e => { setEmail(e.target.value); if (clientError) setClientError(""); }}
          />
        </div>

        <div className={s.field}>
          <label htmlFor="password" className={s.label}>Password<RequiredMark /></label>
          <AntPassword
            id="password"
            name="password"
            prefix={<LockOutlined className={s.inputIcon} />}
            placeholder="••••••••••"
            autoComplete={su ? "new-password" : "current-password"}
            aria-required
            value={password}
            onChange={e => { setPassword(e.target.value); if (clientError) setClientError(""); }}
          />
        </div>

        {error && (
          <p className={s.errorMsg} role="alert">
            {error}
          </p>
        )}

        <button className={s.submitBtn} type="submit" disabled={pending}>
          <span>{pending ? "PLEASE WAIT…" : su ? "CREATE ADMIN ACCOUNT" : "SIGN IN"}</span>
        </button>

        <div className={s.securityNotice}>
          <LockKeyhole size={12} className={s.securityIcon} />
          <span>Secure, private access for your team</span>
        </div>
      </form>
    </div>
  );
}
