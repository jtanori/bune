import { deleteContactMessageAction, retryContactNotificationAction } from "@/app/actions/contact";
import { ContactPendingButton } from "./contact-pending-button";
import { NativeHiddenInput } from "@/components/ui/hidden-input";

export function ContactRecoveryActions({
  locale,
  id,
  failed,
  labels,
}: {
  locale: string;
  id: string;
  failed: boolean;
  labels: { retry: string; delete: string; confirm: string; confirmButton: string };
}) {
  return (
    <>
      {failed && (
        <form action={retryContactNotificationAction}>
          <NativeHiddenInput name="locale" value={locale} />
          <NativeHiddenInput name="id" value={id} />
          <ContactPendingButton>{labels.retry}</ContactPendingButton>
        </form>
      )}
      <details>
        <summary className="cursor-pointer text-sm underline">{labels.delete}</summary>
        <p className="text-sm">{labels.confirm}</p>
        <form action={deleteContactMessageAction}>
          <NativeHiddenInput name="locale" value={locale} />
          <NativeHiddenInput name="id" value={id} />
          <NativeHiddenInput name="confirm" value="1" />
          <ContactPendingButton>{labels.confirmButton}</ContactPendingButton>
        </form>
      </details>
    </>
  );
}
