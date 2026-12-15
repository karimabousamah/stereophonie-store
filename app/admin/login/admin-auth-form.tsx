"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";

import { useFormStatus } from "react-dom";

import {
  ArrowRight,
  ArrowLeft,
  Eye,
  EyeOff,
  LoaderCircle,
  LockKeyhole,
  Mail,
} from "lucide-react";

import { login, verifyAdminOtp } from "./actions";

function AuthSubmit({
  otpMode,
  locked,
  ready,
  codeValid,
  onSettled,
}: {
  otpMode: boolean;
  locked: boolean;
  ready: boolean;
  codeValid: boolean;
  onSettled: () => void;
}) {
  const { pending } = useFormStatus();
  const observedPending = useRef(false);

  useEffect(() => {
    if (pending) {
      observedPending.current = true;
      return;
    }

    if (observedPending.current) {
      observedPending.current = false;
      onSettled();
    }
  }, [pending, onSettled]);

  const busy = locked || pending;

  return (
    <>
      <button
        type="submit"
        className="authv2-submit"
        disabled={!ready || busy || !codeValid}
        aria-busy={busy}
      >
        {busy ? (
          <>
            <LoaderCircle
              size={18}
              className="authv2-spinner"
              aria-hidden="true"
            />
            <span>
              {otpMode
                ? "Verifying code..."
                : "Signing in..."}
            </span>
          </>
        ) : (
          <>
            <span>
              {otpMode
                ? "Verify and continue"
                : "Sign in"}
            </span>
            <ArrowRight size={17} aria-hidden="true" />
          </>
        )}
      </button>


      {otpMode ? (
        busy ? (
          <span className="authv2-back is-disabled">
            <ArrowLeft size={14} />
            Back to sign in
          </span>
        ) : (
          <a
            className="authv2-back"
            href="/admin/login"
          >
            <ArrowLeft size={14} />
            Back to sign in
          </a>
        )
      ) : null}
    </>
  );
}

export default function AdminAuthForm({
  otpMode = false,
}: {
  otpMode?: boolean;
}) {
  const submissionLock = useRef(false);

  const [ready, setReady] = useState(false);
  const [locked, setLocked] = useState(false);
  const [showPassword, setShowPassword] =
    useState(false);

  const [code, setCode] = useState("");

  useEffect(() => {
    setReady(true);
  }, []);

  const releaseLock = useCallback(() => {
    submissionLock.current = false;
    setLocked(false);
  }, []);

  useEffect(() => {
    function restorePage(event: PageTransitionEvent) {
      if (event.persisted) releaseLock();
    }

    window.addEventListener("pageshow", restorePage);

    return () => {
      window.removeEventListener(
        "pageshow",
        restorePage
      );
    };
  }, [releaseLock]);

  function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    if (
      !ready ||
      submissionLock.current ||
      (otpMode && !/^\d{6}$/.test(code))
    ) {
      event.preventDefault();
      return;
    }

    // Synchronous lock: blocks another submission
    // before React has completed its next render.
    submissionLock.current = true;
    setLocked(true);
  }

  return (
    <form
      className="authv2-form"
      action={otpMode ? verifyAdminOtp : login}
      onSubmit={handleSubmit}
      aria-busy={locked}
    >
      {otpMode ? (
        <div className="authv2-field">
          <label htmlFor="admin-code">
            Security code
          </label>

          <input
            id="admin-code"
            name="code"
            className="authv2-code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={6}
            placeholder="000000"
            required
            autoFocus
            readOnly={locked}
            value={code}
            onChange={event => {
              setCode(
                event.target.value
                  .replace(/\D/g, "")
                  .slice(0, 6)
              );
            }}
          />

          <p className="authv2-field-help">
            Check your email for the six-digit code.
          </p>
        </div>
      ) : (
        <>
          <div className="authv2-field">
            <label htmlFor="admin-email">
              Email address
            </label>

            <div className="authv2-input-shell">
              <Mail size={17} aria-hidden="true" />

              <input
                id="admin-email"
                name="email"
                type="email"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="Administrator email"
                required
                readOnly={locked}
              />
            </div>
          </div>

          <div className="authv2-field">
            <label htmlFor="admin-password">
              Password
            </label>

            <div className="authv2-input-shell">
              <LockKeyhole
                size={17}
                aria-hidden="true"
              />

              <input
                id="admin-password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                placeholder="Enter your password"
                required
                readOnly={locked}
              />

              <button
                type="button"
                className="authv2-password-toggle"
                aria-label={
                  showPassword
                    ? "Hide password"
                    : "Show password"
                }
                aria-pressed={showPassword}
                disabled={locked}
                onClick={() => {
                  setShowPassword(value => !value);
                }}
              >
                {showPassword
                  ? <EyeOff size={17} />
                  : <Eye size={17} />}
              </button>
            </div>
          </div>
        </>
      )}

      <AuthSubmit
        otpMode={otpMode}
        locked={locked}
        ready={ready}
        codeValid={!otpMode || code.length === 6}
        onSettled={releaseLock}
      />
    </form>
  );
}
