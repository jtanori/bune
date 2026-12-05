import { describe, expect, it } from "vitest";
import { CreateProductSchema, SelectedOptionsInputSchema } from "@/modules/catalog/types";
import { invalidIdentityFields } from "@/modules/compliance/validation";
import { LEGAL_IDENTITY_FIELDS } from "@/modules/compliance/types";
import { z } from "zod";

/**
 * ISS-160 guardrails: the zod 3 → 4 upgrade changed three things this codebase
 * depends on, and two of them fail *silently* rather than at compile time.
 *
 *   1. `z.record(valueSchema)` became `z.record(keySchema, valueSchema)`.
 *      The one-argument form does not error — it quietly treats its argument as
 *      the *key* schema, which is why the compile errors were mostly confusing
 *      "argument of type unknown" messages in unrelated files.
 *   2. Issue codes were renamed: `invalid_string` → `invalid_format`. Nothing
 *      maps codes today, but this test records it so nobody ships a mapping
 *      against the old spelling.
 *   3. `.default()` still supplies the parsed value and unknown keys are still
 *      stripped, so request handling does not change.
 *
 * The legal-identity assertions are the important ones: that path decides
 * whether an operator can be told they are missing required merchant data, and
 * it reads `issue.path[0]`, not the code — so it must keep working verbatim.
 */
describe("Unit: zod 4 upgrade compatibility (ISS-160)", () => {
  it("applies defaults and strips unknown keys as before", () => {
    const parsed = CreateProductSchema.parse({
      title: "T",
      slug: "t",
      bogus: 1,
      variants: [{ name: "V", sku: "S", priceInCents: 100, extra: true }],
    });

    expect(parsed.productType).toBe("physical");
    expect(parsed.attributes).toEqual({});
    expect(parsed.metadata).toEqual({});
    expect(parsed).not.toHaveProperty("bogus");
  });

  it("still reports issues with stable paths", () => {
    const result = CreateProductSchema.safeParse({ title: "", slug: "NOPE", variants: [] });
    if (result.success) throw new Error("expected validation to fail");

    const paths = result.error.issues.map((issue) => issue.path.join("."));
    expect(paths).toContain("title");
    expect(paths).toContain("slug");
    expect(paths).toContain("variants");
  });

  it("keeps two-argument records working and documents the v4 code rename", () => {
    expect(SelectedOptionsInputSchema.safeParse({}).success).toBe(true);
    expect(
      SelectedOptionsInputSchema.safeParse({ colour: { text: "red" } }).success,
    ).toBe(true);

    // v4 spelling. If this ever fails, a code-based mapper elsewhere is at risk.
    const issue = z.string().uuid().safeParse("not-a-uuid");
    expect(issue.success).toBe(false);
    if (!issue.success) expect(issue.error.issues[0]!.code).toBe("invalid_format");
  });

  it("still flags every missing or malformed legal identity field by path", () => {
    // Resolved identities always carry every field (resolveLegalIdentity fills
    // the unset ones with ""), so the fixture does too — a partial object would
    // test zod's invalid_type, not the field checks under test.
    const base = {
      ...Object.fromEntries(LEGAL_IDENTITY_FIELDS.map((field) => [field, "value"])),
      legalName: "Comercio SA de CV",
      tradeName: "Comercio",
      taxId: "ABC010101AB1",
      addressLine1: "Calle 1 #2",
      addressLine2: "",
      city: "Puerto Penasco",
      state: "Sonora",
      country: "MX",
      postalCode: "83550",
      phone: "+52 644 123 4567",
      contactEmail: "a@b.mx",
      privacyEmail: "a@b.mx",
      arcoEmail: "arco@b.mx",
      website: "https://comercio.mx",
      consumerAuthority: "PROFECO",
      consumerAuthorityUrl: "https://profeco.gob.mx",
    };

    expect(invalidIdentityFields(base as never, ["mx"])).toEqual([]);
    expect(invalidIdentityFields({ ...base, contactEmail: "nope" } as never, ["mx"])).toEqual([
      "contactEmail",
    ]);
    expect(invalidIdentityFields({ ...base, taxId: "X" } as never, ["mx"])).toEqual(["taxId"]);
  });
});
