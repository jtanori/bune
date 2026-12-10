import { bulkContactMessagesAction } from "@/app/actions/contact";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { NativeHiddenInput } from "@/components/ui/hidden-input";
import { Select } from "@/components/ui/select";

/** Bulk form. Checkboxes in the list opt in through the `form` attribute. */
export function ContactBulkActions({
  locale,
  returnTo,
  labels,
}: {
  locale: string;
  returnTo: string;
  labels: {
    label: string;
    read: string;
    spam: string;
    open: string;
    delete: string;
    apply: string;
    confirmDelete: string;
  };
}) {
  return (
    <form
      id="contact-bulk-form"
      action={bulkContactMessagesAction}
      className="flex flex-wrap items-end gap-3 rounded-control border border-border-subtle bg-surface-card p-3"
      data-testid="contact-bulk-actions"
    >
      <NativeHiddenInput name="locale" value={locale} />
      <NativeHiddenInput name="returnTo" value={returnTo} />
      <Field label={labels.label} className="min-w-56">
        <Select name="action" size="sm" defaultValue="read">
          <option value="read">{labels.read}</option>
          <option value="spam">{labels.spam}</option>
          <option value="open">{labels.open}</option>
          <option value="delete">{labels.delete}</option>
        </Select>
      </Field>
      <label className="flex items-center gap-2 pb-1 text-xs text-fg-muted">
        <Checkbox name="confirm" value="1" />
        {labels.confirmDelete}
      </label>
      <Button type="submit" variant="outline" size="sm">
        {labels.apply}
      </Button>
    </form>
  );
}
