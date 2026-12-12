import { randomUUID } from "node:crypto";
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
import { HERO_PRODUCT_KEY, SETTINGS_CACHE_TAG } from "@/modules/settings/registry";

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

const id = randomUUID();
function edit() {
  const form = new FormData();
  form.set("expectedHeroProductId", "auto");
  form.set(HERO_PRODUCT_KEY, id);
  form.set("$ACTION_ID_test", "ignore");
  return form;
}

// Use the same action and mocks as the existing Next invalidation tests;
// the real transaction and authorization matrix run in storefront-featured.test.ts.
describe("Lite hero form boundary", () => {
  const actor = { id: "staff", role: "admin" };
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.user.mockResolvedValue(actor);
    mocks.updateSettings.mockResolvedValue([{ key: HERO_PRODUCT_KEY }]);
  });
  it.each(["blank", "missing", "twice", "missingExpected", "duplicateExpected", "combined"])(
    "rejects %s without persisting",
    async (scenario) => {
      const form = edit();
      switch (scenario) {
        case "blank":
          form.set(HERO_PRODUCT_KEY, " ");
          break;
        case "missing":
          form.delete(HERO_PRODUCT_KEY);
          break;
        case "twice":
          form.append(HERO_PRODUCT_KEY, "auto");
          break;
        case "missingExpected":
          form.delete("expectedHeroProductId");
          break;
        case "duplicateExpected":
          form.append("expectedHeroProductId", id);
          break;
        case "combined":
          form.set("llm.dailyTokenBudget", "120");
          break;
      }
      expect(await saveSettingsAction({ status: "idle" }, form)).toEqual({
        status: "error",
        code: "invalid",
        fields: [HERO_PRODUCT_KEY],
      });
      expect(mocks.updateSettings).not.toHaveBeenCalled();
      expect(mocks.revalidateTag).not.toHaveBeenCalled();
    },
  );
  it("uses the session actor, strips framework fields and refreshes the edited placement", async () => {
    const result = await saveSettingsAction({ status: "idle" }, edit());
    expect(result).toEqual({ status: "success", code: "saved", changed: [HERO_PRODUCT_KEY] });
    expect(mocks.updateSettings).toHaveBeenCalledWith({
      actor,
      changes: { [HERO_PRODUCT_KEY]: id },
      expectedHeroProductId: "auto",
    });
    expect(mocks.revalidateTag).toHaveBeenCalledWith(SETTINGS_CACHE_TAG, { expire: 0 });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/[locale]", "page");
  });
  it("does not tell an operator to retry a committed write if refresh fails", async () => {
    mocks.revalidatePath.mockImplementationOnce(() => {
      throw Error("cache unavailable");
    });
    const result = await saveSettingsAction({ status: "idle" }, edit());
    expect(result).toEqual({
      status: "success",
      code: "refresh_failed",
      changed: [HERO_PRODUCT_KEY],
    });
    expect(mocks.updateSettings).toHaveBeenCalledTimes(1);
  });
});
