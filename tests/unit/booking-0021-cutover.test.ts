import { describe, expect, it } from "vitest";
import { validateCutoverArgs } from "../../scripts/deploy/booking-0021-cutover";

describe("booking 0021 cutover launcher inputs", () => {
  const base = {
    tag: "v0.2.0",
    previousTag: "v0.1.9",
    baseUrl: "https://shop.example.com",
    execute: false,
  };

  it("accepts an ordered release-tag pair and a public HTTPS origin", () => {
    expect(validateCutoverArgs(base)).toEqual([]);
  });

  it("rejects invalid tags, identical tags, and URLs with credentials or non-HTTPS schemes", () => {
    expect(validateCutoverArgs({ ...base, tag: "release/latest" })).toContain(
      "--tag must be a v* release tag",
    );
    expect(validateCutoverArgs({ ...base, tag: base.previousTag })).toContain(
      "--tag and --previous-tag must differ",
    );
    expect(validateCutoverArgs({ ...base, baseUrl: "http://shop.example.com" })).toContain(
      "--base-url must be a public HTTPS origin without credentials, path, query, or fragment",
    );
    expect(
      validateCutoverArgs({ ...base, baseUrl: "https://user:secret@shop.example.com" }),
    ).toContain(
      "--base-url must be a public HTTPS origin without credentials, path, query, or fragment",
    );
  });
});
