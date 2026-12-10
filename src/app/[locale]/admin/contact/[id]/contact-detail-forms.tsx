import { getTranslations } from "next-intl/server";
import { AdminFormSection } from "@/components/surfaces/admin/admin-form-section";
import { Button } from "@/components/ui/button";
import { NativeHiddenInput } from "@/components/ui/hidden-input";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  addContactNoteAction,
  assignContactMessageAction,
  replyContactMessageAction,
  setContactMessageTagsAction,
} from "@/app/actions/contact";

/** Assignment, tags, reply and internal-note forms for one message. */
export async function ContactDetailForms({
  locale,
  id,
  assignedToUserId,
  tags,
  staff,
}: {
  locale: string;
  id: string;
  assignedToUserId: string | null;
  tags: string[];
  staff: Array<{ id: string; email: string }>;
}) {
  const t = await getTranslations({ locale, namespace: "Admin" });

  return (
    <>
      <AdminFormSection title={t("contactAssignment")} data-testid="contact-assignment-form">
        <form action={assignContactMessageAction} className="flex flex-wrap items-end gap-3">
          <NativeHiddenInput name="locale" value={locale} />
          <NativeHiddenInput name="id" value={id} />
          <Field label={t("contactAssignee")} className="min-w-56">
            <Select name="assignee" defaultValue={assignedToUserId ?? ""} size="sm">
              <option value="">{t("contactUnassigned")}</option>
              {staff.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.email}
                </option>
              ))}
            </Select>
          </Field>
          <Button type="submit" variant="outline" size="sm">
            {t("contactSaveAssignment")}
          </Button>
        </form>
      </AdminFormSection>

      <AdminFormSection title={t("contactTags")} data-testid="contact-tags-form">
        <form action={setContactMessageTagsAction} className="flex flex-wrap items-end gap-3">
          <NativeHiddenInput name="locale" value={locale} />
          <NativeHiddenInput name="id" value={id} />
          <Field label={t("contactTags")} className="min-w-64 flex-1">
            <Input
              name="tags"
              size="sm"
              defaultValue={tags.join(", ")}
              placeholder={t("contactTagsPlaceholder")}
            />
          </Field>
          <Button type="submit" variant="outline" size="sm">
            {t("contactSaveTags")}
          </Button>
        </form>
      </AdminFormSection>

      <AdminFormSection title={t("contactReply")} data-testid="contact-reply-form">
        <form action={replyContactMessageAction} className="flex flex-col gap-3">
          <NativeHiddenInput name="locale" value={locale} />
          <NativeHiddenInput name="id" value={id} />
          <Field label={t("contactReply")}>
            <Textarea
              name="body"
              rows={5}
              required
              maxLength={5000}
              placeholder={t("contactReplyPlaceholder")}
            />
          </Field>
          <div>
            <Button type="submit" variant="primary" size="sm">
              {t("contactSendReply")}
            </Button>
          </div>
        </form>
      </AdminFormSection>

      <AdminFormSection title={t("contactInternalNote")} data-testid="contact-note-form">
        <form action={addContactNoteAction} className="flex flex-col gap-3">
          <NativeHiddenInput name="locale" value={locale} />
          <NativeHiddenInput name="id" value={id} />
          <Field label={t("contactInternalNote")}>
            <Textarea
              name="body"
              rows={4}
              required
              maxLength={5000}
              placeholder={t("contactNotePlaceholder")}
            />
          </Field>
          <div>
            <Button type="submit" variant="outline" size="sm">
              {t("contactSaveNote")}
            </Button>
          </div>
        </form>
      </AdminFormSection>
    </>
  );
}
