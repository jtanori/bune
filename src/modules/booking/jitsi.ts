import crypto from "node:crypto";

export interface JitsiMeetingDetails {
  roomName: string;
  meetingUrl: string;
  voiceOnlyUrl: string;
}

export function generateJitsiMeetingDetails(bookingNumber: string): JitsiMeetingDetails {
  const baseUrl = process.env.JITSI_BASE_URL || "https://meet.jit.si";
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const randomSuffix = crypto.randomBytes(4).toString("hex");
  const sanitizedBookingNumber = bookingNumber.replace(/[^a-zA-Z0-9-]/g, "");
  const roomName = `cs-${sanitizedBookingNumber}-${randomSuffix}`;

  const meetingUrl = `${cleanBase}/${roomName}`;
  const voiceOnlyUrl = `${cleanBase}/${roomName}?config.startWithVideoMuted=true#config.startAudioOnly=true`;

  return {
    roomName,
    meetingUrl,
    voiceOnlyUrl,
  };
}
