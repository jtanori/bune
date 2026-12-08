"use client";

import { useRouter } from "next/navigation";
import { startTransition } from "react";
import { useTranslations } from "next-intl";
import { AdminStateRegion } from "@/components/surfaces/admin/admin-state";
import { Button } from "@/components/ui/button";

// Route failure stays an error (never silently converted into an empty list).
// Do not expose database errors, query text, or PII to the browser.
export default function AdminError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations("Admin");
  const router = useRouter();
  return (
    <AdminStateRegion
      state="error"
      labels={{ error: t("listError") }}
      action={
        <Button
          onClick={() =>
            startTransition(() => {
              router.refresh();
              reset();
            })
          }
        >
          {t("listRetry")}
        </Button>
      }
    />
  );
}
