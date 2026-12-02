import { describe, it, expect, beforeEach } from "vitest";
import React from "react";
import {
  registerCommerceScreen,
  getCommerceScreen,
  clearCommerceScreens,
  validateCommerceScreensPack,
  registerCommerceScreensPack,
  type CommerceScreensPack,
} from "../../src/themes/screen-registry";
import { editorialReferenceScreensPack } from "../../src/themes/screens-packs/editorial-reference";

describe("Commerce Screen Registry & Pack Validator", () => {
  beforeEach(() => {
    clearCommerceScreens();
  });

  it("validates a well-formed CommerceScreensPack", () => {
    const result = validateCommerceScreensPack(editorialReferenceScreensPack);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it("fails validation when name or version is missing", () => {
    const invalidPack = {
      screens: {},
    };
    const result = validateCommerceScreensPack(invalidPack);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.includes("name"))).toBe(true);
  });

  it("registers and retrieves full-screen component overrides", () => {
    registerCommerceScreensPack(editorialReferenceScreensPack);

    const LandingScreen = getCommerceScreen("LandingScreen");
    const CatalogScreen = getCommerceScreen("CatalogScreen");

    expect(LandingScreen).toBeDefined();
    expect(CatalogScreen).toBeDefined();
  });

  it("registers individual screens cleanly", () => {
    const CustomAbout = () => React.createElement("div", null, "Custom About Page");
    registerCommerceScreen("AboutScreen", CustomAbout);

    const RetrievedAbout = getCommerceScreen("AboutScreen");
    expect(RetrievedAbout).toBe(CustomAbout);
  });
});
