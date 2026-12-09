import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  user: vi.fn(),
  updateSettings: vi.fn(),
  initializeLegal: vi.fn(),
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("next/cache", () => ({
  revalidateTag: mocks.revalidateTag,
  revalidatePath: mocks.revalidatePath,
}));
vi.mock("@/modules/auth/service", () => ({ getCurrentUser: mocks.user }));
vi.mock("@/modules/auth/permissions", () => ({ assertCan: vi.fn() }));
vi.mock("@/modules/settings/service", () => ({
  updateSettings: mocks.updateSettings,
  SettingsUpdateError: class SettingsUpdateError extends Error {},
}));
vi.mock("@/modules/compliance/editor", () => ({
  initializeLegal: mocks.initializeLegal,
}));

import { initializeLegalAction } from "@/app/actions/legal";
import { saveSettingsAction } from "@/app/actions/settings";
import { SETTINGS_CACHE_TAG } from "@/modules/settings/registry";

describe("Next 16 cache invalidation after a successful mutation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.user.mockResolvedValue({ id: "owner", role: "owner" });
    mocks.updateSettings.mockResolvedValue([]);
    mocks.initializeLegal.mockResolvedValue(undefined);
  });

  it("expires the legal cache immediately", async () => {
    await expect(initializeLegalAction({ status: "idle" }, new FormData())).resolves.toMatchObject({
      status: "success",
    });
    expect(mocks.revalidateTag).toHaveBeenCalledWith("legal", { expire: 0 });
  });

  it("expires the settings cache immediately", async () => {
    await expect(saveSettingsAction({ status: "idle" }, new FormData())).resolves.toMatchObject({
      status: "success",
    });
    expect(mocks.revalidateTag).toHaveBeenCalledWith(SETTINGS_CACHE_TAG, { expire: 0 });
  });
});
