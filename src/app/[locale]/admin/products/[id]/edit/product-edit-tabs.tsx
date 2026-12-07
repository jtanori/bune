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
const TAB_ID_PREFIX = "product-edit-tab";
const PANEL_ID = "product-edit-panel";

export function ProductEditTabs({ tabs }: { tabs: EditTab[] }) {
  const [active, setActive] = useState(tabs[0]?.id ?? "");
  const activeIndex = tabs.findIndex((tab) => tab.id === active);

  return (
    <div>
      <AdminTabNav
        mode="buttons"
        kind="tabs"
        idPrefix={TAB_ID_PREFIX}
        label={tabs.map((tab) => tab.label).join(" / ")}
        data-testid="product-edit-tabs"
        items={tabs.map((tab) => ({
          id: tab.id,
          label: tab.label,
          current: active === tab.id,
          onClick: () => setActive(tab.id),
          testId: `edit-tab-${tab.id}`,
          controls: PANEL_ID,
        }))}
      />
      {/*
        One panel for whichever tab is active. The ARIA tab pattern needs the
        panel to point back at the selected tab, so both directions of the link
        are present: `aria-controls` on the tab, `aria-labelledby` here.
      */}
      <div
        id={PANEL_ID}
        className="pt-6"
        role="tabpanel"
        aria-labelledby={active ? `${TAB_ID_PREFIX}-${active}` : undefined}
        tabIndex={0}
      >
        {activeIndex >= 0 ? (tabs[activeIndex]?.node ?? null) : null}
      </div>
    </div>
  );
}
