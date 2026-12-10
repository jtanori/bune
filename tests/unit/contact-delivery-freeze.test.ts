import { describe, expect, it } from "vitest";
import {
  readDeliveryFreeze,
  thawProblem,
  unknownRollbackProblem,
} from "../../scripts/contact-delivery-freeze";

const state = (overrides: Record<string, unknown> = {}) => ({
  frozen: true,
  generation: "generation-1",
  target: "dpl_1",
  status: "promoted",
  ...overrides,
});

describe("Unit: delivery freeze thaw guard", () => {
  it("reads the stored freeze, generation, target and status", () => {
    expect(readDeliveryFreeze(undefined)).toEqual({
      frozen: false,
      generation: null,
      target: null,
      status: null,
    });
    expect(
      readDeliveryFreeze({
        "contact.deliveryFreeze": true,
        "contact.deliveryFreezeGeneration": "generation-1",
        "contact.deliveryFreezeTarget": "dpl_1",
        "contact.deliveryFreezeStatus": "promoted",
      }),
    ).toEqual({
      frozen: true,
      generation: "generation-1",
      target: "dpl_1",
      status: "promoted",
    });
  });

  it("refuses a thaw with no freeze or no generation", () => {
    expect(thawProblem(readDeliveryFreeze(undefined), "generation-1")).toMatch(/not frozen/);
    expect(thawProblem(state({ generation: null }), "generation-1")).toMatch(/no generation/);
  });

  it("refuses a stale generation after a newer rollback", () => {
    expect(thawProblem(state({ generation: "generation-2" }), "generation-1")).toMatch(
      /generation changed/,
    );
    expect(thawProblem(state(), "generation-1")).toBeNull();
  });

  it("refuses an unknown outcome until a recovery attestation is given", () => {
    expect(thawProblem(state({ status: "unknown" }), "generation-1")).toMatch(/outcome is unknown/);
    expect(
      thawProblem(state({ status: "unknown" }), "generation-1", { confirmNoPromotion: true }),
    ).toBeNull();
    expect(
      thawProblem(state({ status: "unknown" }), "generation-1", {
        confirmPromotedRestored: true,
      }),
    ).toBeNull();
  });

  it("refuses a repeat rollback while the prior outcome is unknown", () => {
    expect(unknownRollbackProblem(readDeliveryFreeze(undefined))).toBeNull();
    expect(unknownRollbackProblem(state({ status: "promoted" }))).toBeNull();
    expect(unknownRollbackProblem(state({ status: "unknown" }))).toMatch(
      /generation-1.*dpl_1.*unknown outcome/,
    );
  });
});
