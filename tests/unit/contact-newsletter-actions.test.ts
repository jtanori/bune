import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  user: vi.fn(),
  contact: vi.fn(),
  newsletter: vi.fn(),
  retry: vi.fn(),
  remove: vi.fn(),
  status: vi.fn(),
  reply: vi.fn(),
  note: vi.fn(),
  assign: vi.fn(),
  tags: vi.fn(),
  bulk: vi.fn(),
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" }),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`redirect:${url}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/modules/auth/service", () => ({ getCurrentUser: mocks.user }));
vi.mock("@/modules/compliance/communications-consent", () => ({
  resolveCommunicationsConsent: async () => ({ version: "v1" }),
}));
vi.mock("@/modules/contact/service", () => ({
  CONTACT_HONEYPOT_FIELD: "website",
  ContactError: class ContactError extends Error {
    code = "error";
  },
  consentAccepted: () => true,
  submitContactMessage: mocks.contact,
  retryContactNotification: mocks.retry,
  deleteContactMessage: mocks.remove,
  updateContactMessageStatus: mocks.status,
  replyToContactMessage: mocks.reply,
  addContactInternalNote: mocks.note,
  assignContactMessage: mocks.assign,
  setContactMessageTags: mocks.tags,
  bulkUpdateContactMessages: mocks.bulk,
}));
vi.mock("@/modules/marketing/newsletter", () => ({ consentAccepted: () => true }));
vi.mock("@/modules/marketing/newsletter-service", () => ({
  subscribeToNewsletter: mocks.newsletter,
}));

import {
  submitContactFormAction,
  retryContactNotificationAction,
  deleteContactMessageAction,
  updateContactStatusAction,
  replyContactMessageAction,
  addContactNoteAction,
  assignContactMessageAction,
  setContactMessageTagsAction,
  bulkContactMessagesAction,
} from "@/app/actions/contact";
import { subscribeNewsletterAction } from "@/app/actions/newsletter";

beforeEach(() => {
  vi.clearAllMocks();
});
describe("communication server action boundaries", () => {
  it("passes the request IP to both submission services", async () => {
    mocks.contact.mockResolvedValue({ status: "stored" });
    mocks.newsletter.mockResolvedValue({ status: "subscribed" });
    const form = new FormData();
    form.set("email", "person@example.test");
    form.set("consent", "on");
    await submitContactFormAction(form);
    await subscribeNewsletterAction(form);
    expect(mocks.contact).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ ip: "203.0.113.7" }),
    );
    expect(mocks.newsletter).toHaveBeenCalledWith(
      expect.objectContaining({ fingerprint: "203.0.113.7" }),
    );
  });
  for (const role of ["customer", "collaborator"]) {
    it(`rejects ${role} from every admin contact mutation`, async () => {
      mocks.user.mockResolvedValue({ id: "user-id", role });
      const form = new FormData();
      form.set("id", "message-id");
      form.set("confirm", "1");
      form.set("status", "read");
      form.set("action", "read");
      form.append("ids", "message-id");
      for (const action of [
        updateContactStatusAction,
        retryContactNotificationAction,
        deleteContactMessageAction,
        replyContactMessageAction,
        addContactNoteAction,
        assignContactMessageAction,
        setContactMessageTagsAction,
        bulkContactMessagesAction,
      ]) {
        await expect(action(form)).rejects.toThrow("redirect:/en/login");
      }
      expect(mocks.status).not.toHaveBeenCalled();
      expect(mocks.retry).not.toHaveBeenCalled();
      expect(mocks.remove).not.toHaveBeenCalled();
      expect(mocks.reply).not.toHaveBeenCalled();
      expect(mocks.note).not.toHaveBeenCalled();
      expect(mocks.assign).not.toHaveBeenCalled();
      expect(mocks.tags).not.toHaveBeenCalled();
      expect(mocks.bulk).not.toHaveBeenCalled();
    });
  }

  it("applies bulk actions for staff and reports the counts", async () => {
    mocks.user.mockResolvedValue({ id: "admin-id", role: "admin" });
    mocks.bulk.mockResolvedValue({ updated: 2, skipped: 1 });
    const form = new FormData();
    form.set("locale", "en");
    form.set("action", "read");
    form.append("ids", "a");
    form.append("ids", "b");
    await expect(bulkContactMessagesAction(form)).rejects.toThrow(
      "redirect:/en/admin/contact?updated=bulk&count=2&skipped=1",
    );
    expect(mocks.bulk).toHaveBeenCalledWith({
      ids: ["a", "b"],
      action: "read",
      actorUserId: "admin-id",
    });
  });

  it("passes reply, note, assignment and tag inputs to the service for staff", async () => {
    mocks.user.mockResolvedValue({ id: "admin-id", role: "admin" });
    mocks.reply.mockResolvedValue({ id: "reply-id" });
    mocks.note.mockResolvedValue({ id: "note-id" });
    mocks.assign.mockResolvedValue(undefined);
    mocks.tags.mockResolvedValue(["order"]);

    const replyForm = new FormData();
    replyForm.set("locale", "en");
    replyForm.set("id", "message-id");
    replyForm.set("body", "We are on it.");
    await expect(replyContactMessageAction(replyForm)).rejects.toThrow(
      "redirect:/en/admin/contact/message-id?updated=reply",
    );
    expect(mocks.reply).toHaveBeenCalledWith({
      id: "message-id",
      actorUserId: "admin-id",
      body: "We are on it.",
    });

    const noteForm = new FormData();
    noteForm.set("locale", "en");
    noteForm.set("id", "message-id");
    noteForm.set("body", "Internal only.");
    await expect(addContactNoteAction(noteForm)).rejects.toThrow(
      "redirect:/en/admin/contact/message-id?updated=note",
    );
    expect(mocks.note).toHaveBeenCalledWith({
      id: "message-id",
      actorUserId: "admin-id",
      body: "Internal only.",
    });

    const assignForm = new FormData();
    assignForm.set("locale", "en");
    assignForm.set("id", "message-id");
    assignForm.set("assignee", "owner-id");
    await expect(assignContactMessageAction(assignForm)).rejects.toThrow(
      "redirect:/en/admin/contact/message-id?updated=assignment",
    );
    expect(mocks.assign).toHaveBeenCalledWith({
      id: "message-id",
      actorUserId: "admin-id",
      assigneeUserId: "owner-id",
    });

    const tagForm = new FormData();
    tagForm.set("locale", "en");
    tagForm.set("id", "message-id");
    tagForm.set("tags", "order, return");
    await expect(setContactMessageTagsAction(tagForm)).rejects.toThrow(
      "redirect:/en/admin/contact/message-id?updated=tags",
    );
    expect(mocks.tags).toHaveBeenCalledWith({
      id: "message-id",
      actorUserId: "admin-id",
      tags: ["order", "return"],
    });
  });
});
