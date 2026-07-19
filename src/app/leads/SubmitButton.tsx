"use client";

import { useFormStatus } from "react-dom";

// Shows a live "working…" state while the server action runs, so a long
// discovery/import doesn't look frozen. Disables to prevent double-submits.
export function SubmitButton({
  idle,
  pending,
  className,
}: {
  idle: string;
  pending: string;
  className: string;
}) {
  const { pending: busy } = useFormStatus();
  return (
    <button disabled={busy} className={`${className} disabled:opacity-70`}>
      {busy ? (
        <span className="inline-flex items-center gap-2">
          <span className="inline-block w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin" />
          {pending}
        </span>
      ) : (
        idle
      )}
    </button>
  );
}
