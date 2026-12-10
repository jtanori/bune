import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  user: vi.fn(),
  contact: vi.fn(),
  newsletter: vi.fn(),
  retry: vi.fn(),
  remove: vi.fn(),
  status: vi.fn(),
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
      for (const action of [
        updateContactStatusAction,
        retryContactNotificationAction,
        deleteContactMessageAction,
      ]) {
        await expect(action(form)).rejects.toThrow("redirect:/en/login");
      }
      expect(mocks.status).not.toHaveBeenCalled();
      expect(mocks.retry).not.toHaveBeenCalled();
      expect(mocks.remove).not.toHaveBeenCalled();
    });
  }
});
