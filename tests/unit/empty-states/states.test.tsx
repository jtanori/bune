import React from "react";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { EmptyState } from "@/components/ui/empty-state";
import { CartEmptyState } from "@/components/cart/cart-empty-state";
import {
  ContactInboxEmpty,
  classifyContactInboxEmpty,
} from "@/app/[locale]/admin/contact/contact-inbox-empty";
import {
  AdminDataTable,
  type AdminDataTableColumn,
} from "@/components/surfaces/admin/admin-data-table";
import { ImageDropzone, type ImageDropzoneLabels } from "@/components/catalog/image-dropzone";
import en from "../../../messages/en.json";

/**
 * Empty / first-run / offline state coverage.
 *
 * The five states below have one thing in common: they are the states nobody
 * looks at while building a feature, so they rot first. Each assertion names the
 * *behaviour* that makes the state honest:
 *
 *   1. Inbox zero          — a cleared inbox is a success, a filtered view is not
 *   2. No results          — "filters matched nothing" ≠ "store has no products"
 *   3. Empty cart          — no summary, no checkout CTA, a way back
 *   4. No tasks            — an empty queue says who fills it
 *   5. Offline             — the shell owns it and never claims unsynced success
 *   6. First product       — the create action, not a reset link
 *   7. No messages         — account regions explain when content appears
 *   8. No files            — an uploader with nothing in it says so
 *   9. No alerts           — a zero list is an answer, not a blank panel
 *  10. Drop zone           — rules live in the pure module (image-upload.test.ts)
 *
 * Rendering goes through `react-dom/server`, the same path server components use
 * (the unit environment is `node`; see `tests/unit/components/render.ts`).
 */

function render(element: React.ReactElement): string {
  return renderToStaticMarkup(element);
}

const cartLabels = {
  title: "Your shopping cart is currently empty.",
  description: "Nothing here yet.",
  continueShoppingLabel: "Continue Shopping",
  browseCatalogLabel: "Browse the catalog",
  homeHref: "/en",
  catalogHref: "/en/catalog",
};

describe("2 — no results: EmptyState distinguishes absence from exclusion", () => {
  it("renders both actions when the caller supplies a primary and a secondary", () => {
    const html = render(
      <EmptyState
        title="No products match these filters"
        description="Filters are still applied."
        action={<a href="/en/catalog">Clear all filters</a>}
        secondaryAction={<a href="/en">Back to the store</a>}
      />,
    );
    expect(html).toContain("Clear all filters");
    expect(html).toContain("Back to the store");
    // The actions sit in one flex row, so a second action never stacks under the
    // first and change the region's height between variants.
    expect(html).toContain("flex-wrap items-center justify-center gap-inline");
  });

  it("still renders a complete region with no action at all", () => {
    const html = render(<EmptyState title="The catalog is empty" description="No products yet." />);
    expect(html).toContain("The catalog is empty");
    expect(html).toContain("No products yet.");
    expect(html).not.toContain("<button");
    expect(html).not.toContain('role="alert"');
  });

  it("keeps the no-results copy distinguishable in the catalog", () => {
    // The catalog route picks a different region per truth; if the copy collapsed
    // to one string the distinction would be invisible to a shopper.
    expect(en.Catalog.emptyFilteredTitle).not.toBe(en.Catalog.emptyCatalogTitle);
    expect(en.Catalog.emptyFilteredHint).not.toBe(en.Catalog.emptyCatalogHint);
    expect(en.Catalog.clearFilters.length).toBeGreaterThan(0);
  });
});

describe("3 — empty cart", () => {
  it("offers both a way back and the catalog, and no checkout CTA", () => {
    const html = render(<CartEmptyState {...cartLabels} />);
    expect(html).toContain("Continue Shopping");
    expect(html).toContain("Browse the catalog");
    expect(html).toContain('href="/en/catalog"');
    // An empty basket must never suggest checkout (Cart surface §5.3).
    expect(html.toLowerCase()).not.toContain("checkout");
  });

  it("is the same region in the drawer and on the page", () => {
    const page = render(<CartEmptyState {...cartLabels} />);
    const drawer = render(<CartEmptyState {...cartLabels} data-testid="cart-drawer-empty" />);
    expect(page).toContain('data-testid="cart-empty"');
    expect(drawer).toContain('data-testid="cart-drawer-empty"');
    // Same copy, same actions; only the test id differs.
    expect(page.replace(/data-testid="[^"]*"/, "")).toBe(drawer.replace(/data-testid="[^"]*"/, ""));
  });

  it("marks the glyph decorative so the title is the announced content", () => {
    const html = render(<CartEmptyState {...cartLabels} />);
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toContain('role="alert"');
  });
});

describe("1 — inbox zero", () => {
  const totals = (
    values: Partial<Record<"open" | "read" | "replied" | "spam" | "total", number>>,
  ) => ({
    open: 0,
    read: 0,
    replied: 0,
    spam: 0,
    total: 0,
    ...values,
  });

  /** What the route passes for `?status=all` (its copy differs from `open`). */
  const labelsForAll = {
    firstRunTitle: en.Admin.contactEmpty,
    pageEmptyTitle: en.Admin.inboxPageEmpty,
    pageEmptyHint: en.Admin.inboxPageEmptyHint,
    inboxZeroTitle: en.Admin.inboxZeroAll,
    inboxZeroHint: en.Admin.inboxZeroAllHint,
    filteredTitle: en.Admin.contactEmpty,
    filteredHint: en.Admin.inboxFilteredNoneHint,
    viewAllLabel: en.Admin.viewAllMessages,
  };

  /** What the route passes for a specific status tab. */
  const labelsForOpen = {
    ...labelsForAll,
    inboxZeroTitle: en.Admin.inboxZero,
    inboxZeroHint: en.Admin.inboxZeroHint,
  };

  it("classifies a never-used inbox as first-run, not as victory", () => {
    expect(classifyContactInboxEmpty("all", totals({}))).toBe("first-run");
    expect(classifyContactInboxEmpty("open", totals({}))).toBe("first-run");
  });

  it("classifies a cleared open queue with history as inbox zero", () => {
    expect(classifyContactInboxEmpty("open", totals({ replied: 4, total: 4 }))).toBe("inbox-zero");
  });

  it("classifies a cleared all view with history as inbox zero", () => {
    expect(classifyContactInboxEmpty("all", totals({ spam: 2, total: 2 }))).toBe("inbox-zero");
  });

  it("never calls an empty status tab 'inbox zero'", () => {
    // `spam` is empty while `replied` has mail: the operator must be sent back to
    // the whole inbox, not told everything is handled.
    expect(classifyContactInboxEmpty("spam", totals({ replied: 3, total: 3 }))).toBe("filtered");
  });

  it("renders the inbox-zero region with a success-flavoured explanation", () => {
    const html = render(
      <ContactInboxEmpty
        filter="all"
        totals={totals({ replied: 5, total: 5 })}
        allHref="/en/admin/contact?status=all"
        labels={labelsForAll}
      />,
    );
    expect(html).toContain('data-inbox-state="inbox-zero"');
    expect(html).toContain(en.Admin.inboxZeroAll);
    expect(html).toContain(en.Admin.inboxZeroAllHint);

    // The `open` tab gets the shorter copy, because "the whole inbox is clear"
    // and "nothing is waiting on you" are different claims.
    const openHtml = render(
      <ContactInboxEmpty
        filter="open"
        totals={totals({ replied: 5, total: 5 })}
        allHref="/en/admin/contact?status=all"
        labels={labelsForOpen}
      />,
    );
    expect(openHtml).toContain(en.Admin.inboxZero);
    // Inbox zero is not an error and must not be announced as one.
    expect(html).not.toContain('role="alert"');
  });

  it("never calls a page past the end an empty inbox", () => {
    // `?status=all&page=2` with one message: rows exist, this page has none.
    // Classifying from the totals alone would render "all messages handled"
    // while a message is still waiting.
    const html = render(
      <ContactInboxEmpty
        filter="all"
        totals={totals({ open: 1, total: 1 })}
        allHref="/en/admin/contact?status=all"
        labels={labelsForAll}
        outOfRange
      />,
    );
    expect(html).toContain('data-inbox-state="out-of-range"');
    expect(html).toContain(en.Admin.inboxPageEmpty);
    expect(html).not.toContain(en.Admin.inboxZeroAll);
    expect(html).toContain('href="/en/admin/contact?status=all"');
  });

  it("gives the filtered-empty region a link back to the whole inbox", () => {
    const html = render(
      <ContactInboxEmpty
        filter="spam"
        totals={totals({ replied: 3, total: 3 })}
        allHref="/en/admin/contact?status=all"
        labels={labelsForOpen}
      />,
    );
    expect(html).toContain('data-inbox-state="filtered"');
    expect(html).toContain(en.Admin.viewAllMessages);
    expect(html).toContain('href="/en/admin/contact?status=all"');
  });

  it("renders first-run copy without inventing a next step", () => {
    const html = render(
      <ContactInboxEmpty
        filter="all"
        totals={totals({})}
        allHref="/en/admin/contact?status=all"
        labels={labelsForAll}
      />,
    );
    expect(html).toContain('data-inbox-state="first-run"');
    expect(html).toContain(en.Admin.contactEmpty);
    expect(html).not.toContain("<button");
  });
});

describe("4 + 7 + 8 + 6 + 9 — a list region is never a blank panel", () => {
  const columns: AdminDataTableColumn[] = [{ id: "name", header: "Name" }];

  const renderTable = (overrides: {
    emptyTitle?: string;
    emptyDescription?: string;
    emptyAction?: React.ReactNode;
  }) =>
    render(
      <AdminDataTable
        caption="Work"
        columns={columns}
        rows={[]}
        rowKey={(row: { id: string }) => row.id}
        renderRow={() => null}
        {...overrides}
      />,
    );

  it("explains an empty list rather than rendering an empty tbody", () => {
    const html = renderTable({
      emptyTitle: en.Collaborator.noSessions,
      emptyDescription: en.Collaborator.noSessionsHint,
    });
    expect(html).toContain('data-state="empty"');
    expect(html).toContain(en.Collaborator.noSessions);
    expect(html).toContain(en.Collaborator.noSessionsHint);
    // An empty region is not an error.
    expect(html).not.toContain('role="alert"');
  });

  it("puts the create action in the region for a first product", () => {
    const html = renderTable({
      emptyTitle: en.Admin.noProductsFound,
      emptyDescription: en.Admin.firstProductHint,
      emptyAction: <a href="/en/admin/products/new">{en.Admin.firstProductCta}</a>,
    });
    expect(html).toContain(en.Admin.firstProductCta);
    expect(html).toContain('href="/en/admin/products/new"');
    expect(html).toContain(en.Admin.firstProductHint);
  });

  it("keeps the no-files copy available for an uploader with nothing in it", () => {
    expect(en.Admin.noFiles.length).toBeGreaterThan(0);
    expect(en.Admin.noFilesHint.length).toBeGreaterThan(0);
    expect(en.Admin.noAlerts.length).toBeGreaterThan(0);
    expect(en.Account.noOrdersHint.length).toBeGreaterThan(0);
    expect(en.Account.noDeliverablesHint.length).toBeGreaterThan(0);
  });

  it("keeps every new state string translated in both locales", () => {
    // `tests/unit/i18n.test.ts` proves key parity; this proves the *states* have
    // real copy rather than a placeholder, which parity alone cannot catch.
    const es = require("../../../messages/es-MX.json") as Record<string, Record<string, unknown>>;
    const enMessages = en as unknown as Record<string, Record<string, unknown>>;
    const pairs: Array<[string, string, string]> = [
      ["common", "offlineTitle", "offlineBody"],
      ["Cart", "empty", "emptyHint"],
      ["Catalog", "emptyFilteredTitle", "emptyCatalogTitle"],
      ["Admin", "inboxZero", "inboxZeroHint"],
      ["Admin", "noAlerts", "noAlertsHint"],
      ["Admin", "firstProductTitle", "firstProductHint"],
      ["Home", "featuredEmptyTitle", "featuredEmptyHint"],
    ];
    for (const [namespace, first, second] of pairs) {
      for (const key of [first, second]) {
        const enValue = enMessages[namespace]?.[key];
        const esValue = es[namespace]?.[key];
        expect(typeof enValue, `en ${namespace}.${key} is a string`).toBe("string");
        expect(enValue, `en ${namespace}.${key}`).toBeTruthy();
        expect(esValue, `es-MX ${namespace}.${key}`).toBeTruthy();
        expect(esValue, `es-MX ${namespace}.${key} must not be English`).not.toBe(enValue);
      }
    }
  });
});

describe("5 — offline state", () => {
  const source = fs.readFileSync(
    path.resolve(process.cwd(), "src/components/layout/offline-notice.tsx"),
    "utf8",
  );
  const layout = fs.readFileSync(
    path.resolve(process.cwd(), "src/app/[locale]/layout.tsx"),
    "utf8",
  );

  it("is mounted once in the shared shell, so every route inherits it", () => {
    expect(layout).toContain("<OfflineNotice />");
    // Mounted inside the layout's provider tree, before <main>.
    expect(layout.indexOf("<OfflineNotice />")).toBeLessThan(layout.indexOf("<main"));
  });

  it("listens to the browser's connectivity events and cleans up", () => {
    expect(source).toContain('addEventListener("offline"');
    expect(source).toContain('addEventListener("online"');
    expect(source).toContain('removeEventListener("offline"');
    expect(source).toContain('removeEventListener("online"');
  });

  it("never reloads automatically — an unsaved checkout form must survive", () => {
    // A reload is only allowed inside the explicit retry handler.
    const outsideHandler = source.replace(/onClick=\{\(\) => window\.location\.reload\(\)\}/, "");
    expect(outsideHandler).not.toContain("location.reload()");
  });

  it("assumes online on first paint so SSR does not flash a false alarm", () => {
    expect(source).toContain("useState(false)");
  });

  it("keeps one polite live region mounted for the life of the shell (ARIA22)", () => {
    // A status container that is mounted *on* the transition is often missed by
    // assistive technology, so the region is unconditional and only its text
    // changes. The visible banner is conditional; the two are separate nodes.
    expect(source).toContain('role="status"');
    // One live region only: the banner delegates to it rather than adding a
    // second (`live="off"`), and nothing here is assertive.
    expect(source).toContain('live="off"');
    expect(source).not.toContain('live="assertive"');
    expect(source).toContain('data-testid="offline-announcement"');
    // The announcement is derived, never conditionally mounted.
    expect(source).toContain("const announcement =");
  });

  it("offers a real retry control while offline", () => {
    expect(source).toContain('data-testid="offline-retry"');
  });

  it("confirms recovery once, and only after a real offline period", () => {
    expect(source).toContain("wasOffline");
    expect(source).toContain('t("offlineRestored")');
    // An offline first paint must count as offline history, or a page opened
    // offline never announces its recovery.
    expect(source).toContain("goOffline()");
  });
});

describe("10 — the product editor exposes the drop zone", () => {
  const route = fs.readFileSync(
    path.resolve(process.cwd(), "src/app/api/v1/admin/products/[id]/images/route.ts"),
    "utf8",
  );
  const panel = fs.readFileSync(
    path.resolve(
      process.cwd(),
      "src/app/[locale]/admin/products/[id]/edit/product-images-panel.tsx",
    ),
    "utf8",
  );
  const page = fs.readFileSync(
    path.resolve(process.cwd(), "src/app/[locale]/admin/products/[id]/edit/page.tsx"),
    "utf8",
  );

  it("re-checks the capability on the upload route rather than trusting the UI", () => {
    expect(route).toContain('requireCapability(user, "catalog:manage")');
  });

  it("reports a dead object store as 503, not a generic 500", () => {
    expect(route).toContain('"storage_not_configured"');
    expect(route).toContain("503");
  });

  it("validates bytes, size, and count server-side", () => {
    expect(route).toContain("matchesMagicNumber");
    expect(route).toContain("PRODUCT_IMAGE_MAX_BYTES");
    expect(route).toContain("PRODUCT_IMAGE_MAX_COUNT");
  });

  it("keeps the failed row so the operator can see why", () => {
    expect(panel).toContain('status: "failed"');
    expect(panel).toContain("error:");
  });

  it("registers the images tab next to details and prompts", () => {
    expect(page).toContain('id: "images"');
    expect(page).toContain("<ProductImagesPanel");
  });

  it("retries with the retained File instead of re-announcing the failure", () => {
    // A failed row must be able to issue another request; without the retained
    // File, "Retry" was a no-op that only re-rendered the same error.
    expect(panel).toContain("retryableFiles");
    expect(panel).toContain("void uploadOne(id, file, altText)");
  });

  it("distinguishes the image-count rejection from a bad file type", () => {
    // Both arrive as 422; only the error code tells the operator which fix to
    // apply (remove one image vs. choose another file).
    expect(panel).toContain('code === "image_limit_reached"');
    expect(panel).toContain("labels.rejectCount");
  });

  it("keeps the gallery mounted across tab switches, so uploads survive", () => {
    const tabs = fs.readFileSync(
      path.resolve(
        process.cwd(),
        "src/app/[locale]/admin/products/[id]/edit/product-edit-tabs.tsx",
      ),
      "utf8",
    );
    // Mount every panel and hide the inactive ones: unmounting discarded the
    // gallery state and made a successful upload look like it vanished.
    expect(tabs).toContain("tabs.map(");
    expect(tabs).toContain("KeepMountedTabPanel");
    expect(tabs).not.toContain("tabs[activeIndex]");
  });
});

describe("10 — drop zone markup", () => {
  const labels: ImageDropzoneLabels = {
    dropHere: "Drag and drop images here",
    browse: "or choose files",
    limits: "PNG, JPEG, WebP or AVIF",
    altLabel: "Alt text for the next upload",
    altPlaceholder: "Describe the image for screen readers",
    upload: "Upload",
    uploading: "Uploading…",
    remove: "Remove",
    removeLabel: "Dismiss",
    retry: "Retry",
    emptyTitle: en.Admin.noFiles,
    emptyHint: en.Admin.noFilesHint,
    rejectType: en.Admin.imageRejectType,
    rejectSize: en.Admin.imageRejectSize,
    rejectCount: en.Admin.imageRejectCount,
    rejectEmpty: en.Admin.imageRejectEmpty,
    rejectDuplicate: en.Admin.imageRejectDuplicate,
    rejectAltLength: en.Admin.imageRejectAltLength,
    rejectUploadFailed: en.Admin.imageRejectUploadFailed,
  };

  const noop = async () => {};

  it("binds the drop surface to the real file input (keyboard parity)", () => {
    const html = render(
      <ImageDropzone existing={[]} staged={[]} labels={labels} onUpload={noop} />,
    );
    expect(html).toContain('for="image-dropzone-input"');
    expect(html).toContain('id="image-dropzone-input"');
    expect(html).toContain('type="file"');
    // Visually hidden but still in the accessibility tree.
    expect(html).toContain("sr-only");
    expect(html).not.toContain("display:none");
  });

  it("filters the picker with the same types the rules module accepts", () => {
    const html = render(
      <ImageDropzone existing={[]} staged={[]} labels={labels} onUpload={noop} />,
    );
    expect(html).toContain('accept="image/png,image/jpeg,image/webp,image/avif"');
    expect(html).toContain("multiple");
  });

  it("says what is missing when there are no files yet", () => {
    const html = render(
      <ImageDropzone existing={[]} staged={[]} labels={labels} onUpload={noop} />,
    );
    expect(html).toContain('data-testid="image-dropzone-empty"');
    expect(html).toContain(en.Admin.noFiles);
    expect(html).toContain(en.Admin.noFilesHint);
    expect(html).not.toContain('data-testid="image-dropzone-files"');
  });

  it("shows the limits before a drop rather than after a rejection", () => {
    const html = render(
      <ImageDropzone existing={[]} staged={[]} labels={labels} onUpload={noop} />,
    );
    expect(html).toContain(labels.limits);
    expect(html).toContain("0/10");
    expect(html).toContain("5.0 MB");
  });

  it("renders an upload in flight as a row, not as a silent wait", () => {
    const html = render(
      <ImageDropzone
        existing={[]}
        staged={[{ id: "s1", name: "hoodie.png", size: 2_048, altText: "", status: "uploading" }]}
        labels={labels}
        onUpload={noop}
      />,
    );
    expect(html).toContain('data-status="uploading"');
    expect(html).toContain(labels.uploading);
    expect(html).toContain("2 KB");
  });

  it("offers a retry on a failed row instead of dropping it", () => {
    const html = render(
      <ImageDropzone
        existing={[]}
        staged={[
          {
            id: "s2",
            name: "broken.png",
            size: 10,
            altText: "",
            status: "failed",
            error: en.Admin.imageRejectUploadFailed,
          },
        ]}
        labels={labels}
        onUpload={noop}
        onRetry={() => {}}
      />,
    );
    expect(html).toContain('data-status="failed"');
    expect(html).toContain(en.Admin.imageRejectUploadFailed);
    expect(html).toContain(labels.retry);
  });

  it("disables the zone at the 10-image ceiling", () => {
    const existing = Array.from({ length: 10 }, (_, index) => ({
      id: `e${index}`,
      name: `photo-${index}.png`,
      url: `/p/${index}.png`,
      altText: "",
    }));
    const html = render(
      <ImageDropzone existing={existing} staged={[]} labels={labels} onUpload={noop} />,
    );
    expect(html).toContain('data-disabled="true"');
    expect(html).toContain("10/10");
  });
});
