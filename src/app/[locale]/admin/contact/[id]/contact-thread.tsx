import { getTranslations } from "next-intl/server";
import type { ContactReply } from "@/modules/contact/service";

/** Staff thread: emailed replies and internal notes, oldest first. */
export async function ContactThread({
  locale,
  replies,
}: {
  locale: string;
  replies: ContactReply[];
}) {
  const t = await getTranslations({ locale, namespace: "Admin" });

  if (replies.length === 0) {
    return <p className="text-sm text-fg-muted">{t("contactNoReplies")}</p>;
  }

  return (
    <ol className="flex flex-col gap-3" data-testid="contact-thread">
      {replies.map((reply) => (
        <li
          key={reply.id}
          data-testid={`contact-reply-${reply.id}`}
          className={
            reply.isInternalNote
              ? "rounded-control border border-border-subtle bg-surface-sunken p-3"
              : "rounded-control border border-border-default bg-surface-card p-3"
          }
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-fg-default">
                {reply.authorEmail ?? t("contactInternalNote")}
              </span>
              {reply.isInternalNote ? (
                <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[0.65rem] font-semibold uppercase tracking-wide text-fg-muted">
                  {t("contactInternalNoteBadge")}
                </span>
              ) : null}
            </div>
            <span className="text-[0.7rem] text-fg-subtle">
              {(reply.sentAt ?? reply.createdAt).toLocaleString(locale)}
            </span>
          </div>
          <p className="mt-2 whitespace-pre-wrap text-sm text-fg-default">{reply.body}</p>
          {reply.providerMessageId && !reply.isInternalNote ? (
            <p className="mt-2 text-[0.65rem] text-fg-subtle">
              provider: {reply.providerMessageId}
            </p>
          ) : null}
        </li>
      ))}
    </ol>
  );
}
