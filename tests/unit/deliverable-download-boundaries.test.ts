import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  user: vi.fn(),
  cookies: vi.fn(),
  download: vi.fn(),
  requireApiUser: vi.fn(),
}));
vi.mock("@/modules/auth/service", () => ({ getCurrentUser: mocks.user }));
vi.mock("next/headers", () => ({ cookies: mocks.cookies }));
vi.mock("@/modules/deliverables/download", () => ({
  createAuthorizedDownloadUrl: mocks.download,
  DOWNLOAD_TTL_SECONDS: 3600,
}));
vi.mock("@/app/api/v1/_lib/auth", () => ({ requireApiUser: mocks.requireApiUser }));

const actor = { id: "user-a", role: "customer" };
const req = new NextRequest("https://example.test/api/v1/account/deliverables/item/download");
const context = { params: Promise.resolve({ id: "item" }) };

let getDeliverableDownloadUrlAction: typeof import("@/app/actions/deliverables").getDeliverableDownloadUrlAction;
let GET: typeof import("@/app/api/v1/account/deliverables/[id]/download/route").GET;

beforeEach(async () => {
  vi.resetModules();
  vi.resetAllMocks();
  ({ getDeliverableDownloadUrlAction } = await import("@/app/actions/deliverables"));
  ({ GET } = await import("@/app/api/v1/account/deliverables/[id]/download/route"));
  mocks.cookies.mockResolvedValue({ get: () => ({ value: "guest-proof" }) });
  mocks.requireApiUser.mockResolvedValue(actor);
});

describe("deliverable download entry points", () => {
  it("passes anonymous order proof to the shared authorization boundary", async () => {
    mocks.user.mockResolvedValue(null);
    mocks.download.mockResolvedValue("signed-url");
    expect(await getDeliverableDownloadUrlAction("item")).toEqual({
      success: true,
      downloadUrl: "signed-url",
    });
    expect(mocks.download).toHaveBeenCalledWith("item", null, "guest-proof");
  });

  it("passes the guest proof to the shared boundary even for an authenticated caller", async () => {
    mocks.user.mockResolvedValue(actor);
    mocks.download.mockResolvedValue("signed-url");
    expect(await getDeliverableDownloadUrlAction("item")).toEqual({
      success: true,
      downloadUrl: "signed-url",
    });
    // Matches the order page, which accepts a guest proof after sign-in; the
    // policy still refuses an account-owned order.
    expect(mocks.download).toHaveBeenCalledWith("item", actor, "guest-proof");
    expect(mocks.cookies).toHaveBeenCalled();
  });

  it("uses the shared policy and a stable 404 in the authenticated API", async () => {
    mocks.download.mockResolvedValue(null);
    const response = await GET(req, context);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({
      error: { code: "deliverable_not_found", message: "Deliverable not found" },
    });
    expect(mocks.download).toHaveBeenCalledWith("item", actor);
  });

  it("hides database and storage errors at both boundaries", async () => {
    mocks.user.mockResolvedValue(actor);
    mocks.download.mockRejectedValue(new Error("synthetic secret not found"));
    expect(await getDeliverableDownloadUrlAction("item")).toEqual({
      success: false,
      error: "Download unavailable",
    });
    const response = await GET(req, context);
    expect(response.status).toBe(503);
    expect(JSON.stringify(await response.json())).not.toContain("synthetic secret");
  });
});
