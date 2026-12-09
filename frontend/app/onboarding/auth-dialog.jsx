"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useCallback, useState } from "react";

import { XIcon } from "../components/icons";
import {
  registerWithPassword,
  signInWithGoogle,
  signInWithPassword,
} from "./auth-client";
import GoogleSignIn from "./google-sign-in";

function errorMessage(error) {
  const details = error?.details || {};
  const firstDetail = details.detail || Object.entries(details)
    .filter(([key]) => key !== "code")
    .flatMap(([, value]) => value)
    .find(Boolean);
  return firstDetail || error?.message || "We couldn’t sign you in. Please try again.";
}

export default function AuthDialog({
  open,
  onOpenChange,
  onAuthenticated,
  initialMode = "signin",
  pilot = false,
  description = "Sign in to save this conversation and pick it up on another visit.",
}) {
  const [mode, setMode] = useState(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [firstName, setFirstName] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const handleOpenChange = useCallback((nextOpen) => {
    if (!nextOpen) {
      setError("");
      setPassword("");
      setInviteCode("");
      setMode(initialMode);
    }
    onOpenChange(nextOpen);
  }, [initialMode, onOpenChange]);

  const finish = useCallback(async (request) => {
    setBusy(true);
    setError("");
    try {
      const user = await request;
      await onAuthenticated(user);
      handleOpenChange(false);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }, [handleOpenChange, onAuthenticated]);

  function submit(event) {
    event.preventDefault();
    finish(
      mode === "signin"
        ? signInWithPassword({ email, password })
        : registerWithPassword({ email, password, firstName, inviteCode: pilot ? inviteCode.trim() : undefined }),
    );
  }

  const handleGoogleCredential = useCallback((credential) => {
    finish(signInWithGoogle(credential));
  }, [finish]);

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="review-backdrop" />
        <Dialog.Content className="auth-dialog" aria-describedby="auth-description">
          <div className="auth-dialog-heading">
            <div>
              <p className="prompt-kicker">Keep your progress</p>
              <Dialog.Title>{mode === "signin" ? "Welcome back" : "Create your IJE account"}</Dialog.Title>
            </div>
            <Dialog.Close className="close-review" aria-label="Close sign in"><XIcon size={20} aria-hidden="true" /></Dialog.Close>
          </div>
          <Dialog.Description id="auth-description">
            {description}
          </Dialog.Description>

          {!pilot ? <>
            <GoogleSignIn disabled={busy} onCredential={handleGoogleCredential} onError={setError} />
            <div className="auth-divider"><span>or use email</span></div>
          </> : null}

          <form className="auth-form" onSubmit={submit}>
            {mode === "register" ? (
              <label>
                First name <span>optional</span>
                <input autoComplete="given-name" value={firstName} onChange={(event) => setFirstName(event.target.value)} />
              </label>
            ) : null}
            {pilot && mode === "register" ? (
              <label>
                Pilot invite code
                <input required autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={100}
                  value={inviteCode} onChange={(event) => setInviteCode(event.target.value)} />
              </label>
            ) : null}
            <label>
              Email
              <input required type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} />
            </label>
            <label>
              Password
              <input required minLength={8} type="password" autoComplete={mode === "signin" ? "current-password" : "new-password"} value={password} onChange={(event) => setPassword(event.target.value)} />
            </label>
            {mode === "register" ? <p className="auth-hint">Use at least eight characters and avoid a common password.</p> : null}
            {error ? <p className="field-error" role="alert">{error}</p> : null}
            <button className="primary-button auth-submit" type="submit" disabled={busy}>
              {busy ? "One moment…" : pilot ? (mode === "signin" ? "Sign in" : "Join the pilot") : mode === "signin" ? "Sign in and save" : "Create account and save"}
            </button>
          </form>

          <button
            className="auth-mode-toggle"
            type="button"
            disabled={busy}
            onClick={() => {
              setMode((current) => current === "signin" ? "register" : "signin");
              setError("");
            }}
          >
            {mode === "signin" ? "New to IJE? Create an account" : "Already have an account? Sign in"}
          </button>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
