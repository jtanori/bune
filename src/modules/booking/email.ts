import { emailService } from "@/modules/email/service";

export interface BookingEmailNotification {
  type:
    | "booking_confirmed"
    | "booking_rescheduled"
    | "booking_cancelled"
    | "booking_reminder_24h"
    | "booking_reminder_1h";
  recipientEmail: string;
  recipientName: string;
  bookingNumber: string;
  scheduledStartAt: Date;
  scheduledEndAt: Date;
  meetingUrl?: string;
  voiceOnlyUrl?: string;
}

const SUBJECTS: Record<BookingEmailNotification["type"], string> = {
  booking_confirmed: "Booking confirmed",
  booking_rescheduled: "Booking rescheduled",
  booking_cancelled: "Booking cancelled",
  booking_reminder_24h: "Reminder: session in 24 hours",
  booking_reminder_1h: "Reminder: session in 1 hour",
};

/** The recipient name is staff-correctable through ARCO rectification. */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export async function sendBookingEmail(notification: BookingEmailNotification): Promise<void> {
  const { type, recipientEmail, recipientName, bookingNumber, scheduledStartAt, scheduledEndAt } =
    notification;
  const subject = SUBJECTS[type];
  const when = `${scheduledStartAt.toUTCString()} - ${scheduledEndAt.toUTCString()}`;

  const linkLines = [
    notification.meetingUrl ? `Video: ${notification.meetingUrl}` : "",
    notification.voiceOnlyUrl ? `Voice only: ${notification.voiceOnlyUrl}` : "",
  ].filter(Boolean);

  const linkHtml = [
    notification.meetingUrl
      ? `<p>Video: <a href="${notification.meetingUrl}">${notification.meetingUrl}</a></p>`
      : "",
    notification.voiceOnlyUrl
      ? `<p>Voice only: <a href="${notification.voiceOnlyUrl}">${notification.voiceOnlyUrl}</a></p>`
      : "",
  ].join("");

  await emailService.send({
    to: recipientEmail,
    subject: `${subject} (${bookingNumber})`,
    text: [
      `Hi ${recipientName},`,
      "",
      `${subject} - booking ${bookingNumber}`,
      `When: ${when}`,
      ...linkLines,
    ].join("\n"),
    html: `<p>Hi ${escapeHtml(recipientName)},</p><p><strong>${subject}</strong> - booking <code>${bookingNumber}</code></p><p>When: ${when}</p>${linkHtml}`,
  });
}
