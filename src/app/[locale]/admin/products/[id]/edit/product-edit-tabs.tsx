"use client";

import React, { useState } from "react";
import { AdminTabNav } from "@/components/surfaces/admin/admin-tab-nav";

export interface EditTab {
  id: string;
  label: string;
  node: React.ReactNode;
}

/**
 * Minimal client-side tab container for the product edit screen (ISS-117
 * DASH-P1-AC-03 provides the container; ISS-116 adds the "Prompts" tab without
 * layout surgery). Pure presentational — server components pass pre-rendered
 * nodes for each tab.
 */
export function ProductEditTabs({ tabs }: { tabs: EditTab[] }) {
  const [active, setActive] = useState(tabs[0]?.id ?? "");

  return (
    <div>
      <AdminTabNav
        mode="buttons"
        kind="tabs"
        label={tabs.map((tab) => tab.label).join(" / ")}
        data-testid="product-edit-tabs"
        items={tabs.map((tab) => ({
          id: tab.id,
          label: tab.label,
          current: active === tab.id,
          onClick: () => setActive(tab.id),
          testId: `edit-tab-${tab.id}`,
        }))}
      />
      <div className="pt-6" role="tabpanel">
        {tabs.find((tab) => tab.id === active)?.node ?? null}
      </div>
    </div>
  );
}
