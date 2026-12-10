"use client";

import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/button";

export function ContactPendingButton({ children }: { children: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="outline" size="sm" loading={pending}>
      {children}
    </Button>
  );
}
