import { afterEach, describe, expect, it } from "vitest";
import { generateJitsiMeetingDetails } from "@/modules/booking/jitsi";

const originalBase = process.env.JITSI_BASE_URL;

afterEach(() => {
  if (originalBase === undefined) delete process.env.JITSI_BASE_URL;
  else process.env.JITSI_BASE_URL = originalBase;
});

describe("Unit: Jitsi meeting details", () => {
  it("generates a room name from a sanitized booking number", () => {
    delete process.env.JITSI_BASE_URL;
    const details = generateJitsiMeetingDetails("BK 123/ABC!");
    expect(details.roomName).toMatch(/^cs-BK123ABC-[0-9a-f]{8}$/);
    expect(details.meetingUrl).toBe(`https://meet.jit.si/${details.roomName}`);
  });

  it("normalizes a trailing slash on a custom base URL", () => {
    process.env.JITSI_BASE_URL = "https://meet.example.com/";
    const details = generateJitsiMeetingDetails("BK-1");
    expect(details.meetingUrl).toBe(`https://meet.example.com/${details.roomName}`);
    expect(details.meetingUrl).not.toContain("//cs-");
  });

  it("provides a voice-only URL with mute and audio-only parameters", () => {
    delete process.env.JITSI_BASE_URL;
    const details = generateJitsiMeetingDetails("BK-2");
    expect(details.voiceOnlyUrl).toContain("config.startWithVideoMuted=true");
    expect(details.voiceOnlyUrl).toContain("config.startAudioOnly=true");
  });
});
