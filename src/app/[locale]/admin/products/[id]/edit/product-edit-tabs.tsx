"use client";

import React, { useState } from "react";
import { AdminTabNav } from "@/components/surfaces/admin/admin-tab-nav";
import { KeepMountedTabPanel } from "./keep-mounted-tab-panel";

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
 *
 * Every panel stays mounted, with only the selected one visible. The image
 * gallery holds upload state that the page's `initialImages` snapshot cannot
 * know about, so unmounting it on a tab switch silently discarded successful
 * uploads. See `KeepMountedTabPanel`.
 */
const TAB_ID_PREFIX = "product-edit-tab";
const PANEL_ID_PREFIX = "product-edit-panel";

export function ProductEditTabs({ tabs }: { tabs: EditTab[] }) {
  const [active, setActive] = useState(tabs[0]?.id ?? "");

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
          controls: `${PANEL_ID_PREFIX}-${tab.id}`,
        }))}
      />
      {/*
        One panel per tab, all mounted. The ARIA tab pattern needs each panel to
        point back at its tab, so both directions of the link are present:
        `aria-controls` on the tab, `aria-labelledby` here.
      */}
      {tabs.map((tab) => (
        <KeepMountedTabPanel
          key={tab.id}
          id={`${PANEL_ID_PREFIX}-${tab.id}`}
          labelledBy={`${TAB_ID_PREFIX}-${tab.id}`}
          active={active === tab.id}
        >
          {tab.node}
        </KeepMountedTabPanel>
      ))}
    </div>
  );
}
