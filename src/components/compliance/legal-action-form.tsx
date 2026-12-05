"use client";

import { useActionState, useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import type { LegalActionState } from "@/app/actions/legal";

export function LegalActionForm({
  action,
  children,
  label,
  testId,
}: {
  action: (previous: LegalActionState, form: FormData) => Promise<LegalActionState>;
  children?: ReactNode;
  label: string;
  testId: string;
}) {
  const [state, submit, pending] = useActionState(action, { status: "idle" });
  const router = useRouter();
  const t = useTranslations("LegalAdmin");
  useEffect(() => {
    if (state.status === "success") router.refresh();
  }, [state, router]);
  const messages = {
    saved: t("saved"),
    conflict: t("conflict"),
    invalid: t("invalid"),
    not_found: t("notFound"),
    review_required: t("reviewRequired"),
    unavailable: t("unavailable"),
  };
  return (
    <form action={submit} data-testid={testId} className="space-y-4">
      <fieldset disabled={pending} className="space-y-4">
        {children}
        <button
          type="submit"
          className="rounded-lg bg-zinc-900 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
        >
          {pending ? t("saving") : label}
        </button>
      </fieldset>
      {state.code && (
        <p
          role="status"
          className={state.status === "error" ? "text-sm text-red-700" : "text-sm text-emerald-700"}
        >
          {messages[state.code]} {state.fields?.join(", ")}
        </p>
      )}
    </form>
  );
}
