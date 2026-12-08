"use client";

import { Button } from "@/components/ui/button";

export function RevokeSessionsForm({ action, userId, label, confirmation }: {
  action: (formData: FormData) => Promise<void>;
  userId?: string;
  label: string;
  confirmation: string;
}) {
  return (
    <form action={action} className="mt-2 flex justify-end" onSubmit={(event) => {
      if (!window.confirm(confirmation)) event.preventDefault();
    }}>
      {userId && <input type="hidden" name="userId" value={userId} />}
      <Button type="submit" variant="secondary" size="sm">{label}</Button>
    </form>
  );
}
