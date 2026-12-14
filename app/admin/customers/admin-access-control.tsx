"use client";

import { LoaderCircle, ShieldCheck, UserRound } from "lucide-react";
import { useState, useTransition } from "react";
import { setCustomerAdminAccess, type AdminAccessResult } from "./actions";

type Props = {
  userId: string;
  initialIsAdmin: boolean;
  adminRole?: string | null;
  isCurrentUser?: boolean;
  onResult?: (result: AdminAccessResult) => void;
};

export default function AdminAccessControl({
  userId, initialIsAdmin, adminRole, isCurrentUser = false, onResult,
}: Props) {
  const [isAdmin, setIsAdmin] = useState(initialIsAdmin);
  const [feedback, setFeedback] = useState<AdminAccessResult | null>(null);
  const [pending, startTransition] = useTransition();

  function changeAccess() {
    if (pending || isCurrentUser) return;
    const grant = !isAdmin;
    if (!grant && !window.confirm("Remove administrator access from this account?")) return;
    setFeedback(null);
    startTransition(async () => {
      try {
        const result = await setCustomerAdminAccess(userId, grant);
        if (result.ok) setIsAdmin(Boolean(result.isAdmin));
        setFeedback(result);
        onResult?.(result);
      } catch {
        const result: AdminAccessResult = {
          ok: false, message: "Administrator access could not be updated.",
        };
        setFeedback(result);
        onResult?.(result);
      }
    });
  }

  return <div className="st-customers-v2__access-control">
    <span className={`st-customers-v2__pill ${isAdmin ? "is-admin" : "is-muted"}`}>
      {isAdmin ? <ShieldCheck aria-hidden="true" /> : <UserRound aria-hidden="true" />}
      {isAdmin ? adminRole?.trim() || "Administrator" : "Customer"}
    </span>
    {isCurrentUser ? <span className="st-customers-v2__access-self">
      Your own administrator access is protected.
    </span> : <button type="button" onClick={changeAccess} disabled={pending}
      className={`st-customers-v2__access-button ${isAdmin ? "is-remove" : ""}`}>
      {pending ? <LoaderCircle className="st-customers-v2__spin" aria-hidden="true" />
        : isAdmin ? <UserRound aria-hidden="true" /> : <ShieldCheck aria-hidden="true" />}
      {pending ? "Updating" : isAdmin ? "Remove admin" : "Grant admin"}
    </button>}
    {feedback ? <p role="status" className={`st-customers-v2__access-feedback ${feedback.ok ? "is-success" : "is-error"}`}>
      {feedback.message}
    </p> : null}
  </div>;
}
