"use client";

import React, { useState } from "react";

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
      <div className="flex gap-1 border-b border-slate-200" role="tablist">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            role="tab"
            type="button"
            aria-selected={active === tab.id}
            data-testid={`edit-tab-${tab.id}`}
            onClick={() => setActive(tab.id)}
            className={`-mb-px border-b-2 px-4 py-2 text-sm font-semibold transition-colors ${
              active === tab.id
                ? "border-slate-900 text-slate-900"
                : "border-transparent text-slate-500 hover:text-slate-700"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div className="pt-6" role="tabpanel">
        {tabs.find((tab) => tab.id === active)?.node ?? null}
      </div>
    </div>
  );
}
