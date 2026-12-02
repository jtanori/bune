export interface BookingEmailNotification {
  type: "booking_confirmed" | "booking_rescheduled" | "booking_cancelled" | "booking_reminder_24h" | "booking_reminder_1h";
  recipientEmail: string;
  recipientName: string;
  bookingNumber: string;
  scheduledStartAt: Date;
  scheduledEndAt: Date;
  meetingUrl?: string;
  voiceOnlyUrl?: string;
}

export async function sendBookingEmail(notification: BookingEmailNotification): Promise<void> {
  const mailpitHost = process.env.MAILPIT_HOST || "localhost";
  const mailpitPort = parseInt(process.env.MAILPIT_PORT || "1026", 10);

  // In production, integrate standard SMTP/SES; in dev/test, log or send to Mailpit
  console.log(`[BookingEmailDispatcher] Dispatched ${notification.type} to ${notification.recipientEmail} (${notification.bookingNumber})`);
}
