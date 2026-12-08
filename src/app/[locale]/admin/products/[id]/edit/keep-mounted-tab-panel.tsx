"use client";

import * as React from "react";

/**
 * KeepMountedTabPanel — one tab's panel, hidden rather than unmounted.
 *
 * The product editor's tab container used to render only the active tab. That
 * is fine for stateless panels, but the image gallery is stateful: an upload
 * that succeeded remains in `ProductImagesPanel`'s React state and is *not*
 * reflected in the server-rendered `initialImages`. Unmounting the panel on a
 * trip to "Details" discarded that state, so returning to "Images" resurrected
 * a stale gallery and the just-uploaded image appeared to vanish until a full
 * page reload.
 *
 * The fix is to keep the panel mounted and toggle `hidden`, which also keeps
 * the ARIA tab pattern honest — a panel that exists in the DOM but is not the
 * selected one should be hidden, not absent.
 *
 * `hidden` (rather than CSS class only) removes the subtree from the
 * accessibility tree and from tab order, which is what an unselected tab panel
 * needs.
 */
export function KeepMountedTabPanel({
  id,
  labelledBy,
  active,
  children,
}: {
  id: string;
  labelledBy?: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      id={id}
      className="pt-6"
      role="tabpanel"
      aria-labelledby={labelledBy}
      tabIndex={active ? 0 : -1}
      hidden={!active}
    >
      {children}
    </div>
  );
}
