import { describe, expect, it } from "vitest";
import { PRIVACY_REQUEST_TYPES } from "@/modules/privacy/requests";
import {
  RESPONSE_TEMPLATES,
  RESPONSE_TEMPLATES_ES_MX,
  responseTemplatesFor,
} from "@/modules/privacy/response-templates";

describe("Unit: ARCO response templates", () => {
  it("covers every request type with resolved, rejected and awaiting wording", () => {
    for (const type of PRIVACY_REQUEST_TYPES) {
      const templates = responseTemplatesFor(type);
      expect(templates.map((entry) => entry.outcome).sort()).toEqual([
        "awaiting_subject",
        "rejected",
        "resolved",
      ]);
    }
  });

  it("has unique ids and a neutral reference placeholder", () => {
    const ids = RESPONSE_TEMPLATES.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const entry of RESPONSE_TEMPLATES) {
      expect(entry.body).toContain("{{reference}}");
      expect(entry.body).not.toContain("@");
    }
  });

  it("provides es-MX wording for every template", () => {
    expect(RESPONSE_TEMPLATES_ES_MX.map((entry) => entry.id)).toEqual(
      RESPONSE_TEMPLATES.map((entry) => entry.id),
    );
    for (const type of PRIVACY_REQUEST_TYPES) {
      const localized = responseTemplatesFor(type, "es-MX");
      expect(localized).toHaveLength(3);
      for (const entry of localized) expect(entry.body).toContain("{{reference}}");
    }
  });
});
