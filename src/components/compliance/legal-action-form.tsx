"use client";

import { useActionState, useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import type { LegalActionState } from "@/app/actions/legal";
import { Button } from "@/components/ui/button";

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
    <form action={submit} data-testid={testId} className="flex flex-col gap-4">
      <fieldset disabled={pending} className="flex flex-col gap-4">
        {children}
        <div>
          <Button type="submit" variant="primary" size="sm" loading={pending}>
            {pending ? t("saving") : label}
          </Button>
        </div>
      </fieldset>
      {state.code && (
        <p
          role="status"
          className={
            state.status === "error" ? "text-sm text-status-error" : "text-sm text-status-success"
          }
        >
          {messages[state.code]} {state.fields?.join(", ")}
        </p>
      )}
    </form>
  );
}
