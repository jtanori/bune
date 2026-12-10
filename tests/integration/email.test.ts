import { describe, it, expect } from "vitest";
import { emailService } from "../../src/modules/email/service";
import { getMailpitMessage, getMailpitMessages } from "../../src/modules/email/mailpit";

describe("Integration: Transactional Email via Mailpit", () => {
  it("delivers an email to local Mailpit HTTP endpoint and confirms receipt", async () => {
    const testRecipient = `customer_${Date.now()}@commerce.local`;
    const testSubject = `Order Delivered ${Date.now()}`;

    const sendResult = await emailService.send({
      to: testRecipient,
      subject: testSubject,
      replyTo: "reply-to@example.test",
      html: `<h1>Order Confirmed</h1><p>Your order has been placed successfully.</p>`,
      text: "Order Confirmed: Your order has been placed successfully.",
    });

    expect(sendResult.success).toBe(true);
    expect(sendResult.id).toBeDefined();

    // Verify receipt in local Mailpit
    const inbox = await getMailpitMessages();
    expect(inbox.total).toBeGreaterThan(0);

    const received = inbox.messages.find((m) => m.Subject === testSubject);
    expect(received).toBeDefined();
    if (!received || !received.To[0]) {
      throw new Error("Expected received message with at least one recipient");
    }
    expect(received.To[0].Address).toBe(testRecipient);
    const full = await getMailpitMessage(received.ID);
    expect(full?.ReplyTo?.[0]?.Address).toBe("reply-to@example.test");
  });
});
