import { describe, expect, it } from "vitest";
import { MAX_PAGE, searchPattern } from "@/lib/pagination";

/**
 * The shared policy is exercised through both consumers (ISS-190 / #176):
 * `tests/unit/admin-list-pagination.test.tsx` proves the admin lists still use
 * it unchanged, and `tests/unit/catalog-browse-filters.test.ts` proves the
 * storefront parser and link builder use the same rules.
 */
describe("shared pagination policy (src/lib/pagination.ts)", () => {
  it("exposes one cap for every list route", () => {
    expect(MAX_PAGE).toBe(40_000);
  });

  it("escapes LIKE metacharacters so a search is literal", () => {
    expect(searchPattern("hoodie")).toBe("%hoodie%");
    expect(searchPattern("  hoodie  ")).toBe("%hoodie%");
    expect(searchPattern("100%")).toBe("%100\\%%");
    expect(searchPattern("a_b")).toBe("%a\\_b%");
    expect(searchPattern("c:\\path")).toBe("%c:\\\\path%");
    expect(searchPattern("%_\\")).toBe("%\\%\\_\\\\%");
    // A quote cannot terminate the pattern: it is not an escape character.
    expect(searchPattern("O'Brien")).toBe("%O'Brien%");
  });
});
