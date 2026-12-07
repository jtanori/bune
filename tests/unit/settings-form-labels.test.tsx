import React from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/app/actions/settings", () => ({ saveSettingsAction: async () => ({ status: "idle" }) }));

import { SettingsForm } from "@/components/settings/settings-form";

/**
 * Review follow-up (PR #134): a claim that the settings controls have no
 * accessible name because `AdminFormSection` renders the label as a heading.
 *
 * The heading is real, but the control is labelled by the `Field` wrapper's
 * `<label htmlFor>`, not by the heading. This asserts the association exists for
 * all three control branches (boolean select, options select, scalar input) so
 * the claim cannot silently become true.
 */
describe("SettingsForm accessible names", () => {
  const labels = {
    explain: "Explain",
    save: "Save",
    saving: "Saving",
    saved: "Saved",
  } as never;

  const html = renderToStaticMarkup(
    React.createElement(SettingsForm, {
      labels,
      settings: [
        {
          key: "feature.enabled",
          label: "Feature enabled",
          value: true,
          source: "stored",
          sourceLabel: "Stored",
          help: "Turns the feature on.",
        },
        {
          key: "mode",
          label: "Mode",
          value: "fast",
          options: ["fast", "slow"],
          source: "default",
          sourceLabel: "Default",
          help: "How fast.",
        },
        {
          key: "threshold",
          label: "Threshold",
          value: 10,
          source: "env",
          sourceLabel: "Environment",
          help: "Trigger level.",
          unit: "%",
        },
      ],
    } as never),
  );

  const labelFor = (id: string) => {
    const match = new RegExp(`<label[^>]*for="${id}"[^>]*>([\\s\\S]*?)</label>`).exec(html);
    return match?.[1]?.replace(/<[^>]+>/g, "").trim() ?? "";
  };

  it.each([
    ["feature.enabled", "Feature enabled"],
    ["mode", "Mode"],
    ["threshold", "Threshold"],
  ])("labels the %s control with its own text", (key, text) => {
    expect(labelFor(`setting-${key}`)).toBe(text);
  });

  it("gives every control a matching id so the label points at something", () => {
    for (const key of ["feature.enabled", "mode", "threshold"]) {
      expect(html).toContain(`id="setting-${key}"`);
    }
  });
});
