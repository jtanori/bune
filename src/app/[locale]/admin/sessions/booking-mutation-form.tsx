"use client";

import { useState, useTransition, type ReactNode, type FormEvent } from "react";
import { useRouter } from "next/navigation";

export type BookingMutationAction = (formData: FormData) => Promise<void | "booking_conflict">;

export function BookingMutationForm({
  action,
  className,
  conflictLabel,
  failureLabel,
  children,
}: {
  action: BookingMutationAction;
  className: string;
  conflictLabel: string;
  failureLabel: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    setError(null);
    startTransition(async () => {
      try {
        const result = await action(formData);
        if (result === "booking_conflict") {
          setError(conflictLabel);
          return;
        }
        router.refresh();
      } catch {
        setError(failureLabel);
      }
    });
  }

  return (
    <form
      action={action as (formData: FormData) => void | Promise<void>}
      onSubmit={submit}
      className={className}
    >
      <fieldset disabled={pending} className="flex min-w-0 items-center gap-1">
        {children}
      </fieldset>
      {error ? (
        <p role="alert" aria-live="polite" className="mt-1 text-xs text-fg-muted">
          {error}
        </p>
      ) : null}
    </form>
  );
}
