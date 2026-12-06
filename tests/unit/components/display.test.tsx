import React from "react";
import { describe, expect, it } from "vitest";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Money } from "@/components/ui/money";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { attrsOf, hasClass, render, tagAttrs } from "./render";

describe("Card", () => {
  it("renders a surface with padding and data hooks", () => {
    const html = render(<Card>Body</Card>);
    const attrs = attrsOf(html);
    expect(attrs["data-slot"]).toBe("card");
    expect(attrs["data-padding"]).toBe("md");
    expect(attrs["data-tone"]).toBe("default");
    expect(hasClass(html, "bg-surface-card")).toBe(true);
    expect(hasClass(html, "rounded-card")).toBe(true);
    expect(hasClass(html, "p-card")).toBe(true);
  });

  it.each(["default", "muted", "sunken", "inverse"] as const)("renders tone %s", (tone) => {
    expect(attrsOf(render(<Card tone={tone} />))["data-tone"]).toBe(tone);
  });

  it("reflects the selected state in aria-selected and data-state", () => {
    const html = render(<Card selected />);
    expect(attrsOf(html)["aria-selected"]).toBe("true");
    expect(attrsOf(html)["data-state"]).toBe("selected");
  });

  it("does not fake interactivity without a real control", () => {
    const html = render(<Card interactive />);
    expect(html).not.toContain("tabindex");
    expect(html).not.toContain('role="button"');
  });

  it("composes explicit subcomponents", () => {
    const html = render(
      <Card>
        <CardHeader>
          <CardTitle>Title</CardTitle>
          <CardDescription>Description</CardDescription>
        </CardHeader>
        <CardContent>Content</CardContent>
        <CardFooter>Footer</CardFooter>
      </Card>,
    );
    expect(html).toContain('data-slot="card-header"');
    expect(html).toContain("<h3");
    expect(html).toContain('data-slot="card-description"');
    expect(html).toContain('data-slot="card-footer"');
  });

  it("allows a heading level override", () => {
    expect(render(<CardTitle as="h2">T</CardTitle>)).toContain("<h2");
  });
});

describe("Badge", () => {
  it.each(["neutral", "brand", "success", "warning", "danger", "info"] as const)(
    "renders tone %s with data-tone",
    (tone) => {
      expect(attrsOf(render(<Badge tone={tone}>New</Badge>))["data-tone"]).toBe(tone);
    },
  );

  it("uses a pill radius and the badge height token", () => {
    const html = render(<Badge>New</Badge>);
    expect(hasClass(html, "rounded-pill")).toBe(true);
    expect(hasClass(html, "h-badge")).toBe(true);
  });

  it("maps size to the type scale", () => {
    expect(hasClass(render(<Badge size="sm">S</Badge>), "text-2xs")).toBe(true);
    expect(hasClass(render(<Badge size="md">M</Badge>), "text-xs")).toBe(true);
  });
});

describe("Alert", () => {
  it("renders a polite status region by default", () => {
    const html = render(<Alert>Saved</Alert>);
    expect(attrsOf(html).role).toBe("status");
    expect(attrsOf(html)["aria-live"]).toBe("polite");
  });

  it("renders an assertive alert region when asked", () => {
    const html = render(<Alert live="assertive">Failed</Alert>);
    expect(attrsOf(html).role).toBe("alert");
    expect(attrsOf(html)["aria-live"]).toBe("assertive");
  });

  it("renders no live region when live=off", () => {
    const html = render(<Alert live="off">Static</Alert>);
    expect(html).not.toContain("role=");
    expect(html).not.toContain("aria-live");
  });

  it.each(["neutral", "info", "success", "warning", "danger"] as const)(
    "renders tone %s",
    (tone) => {
      expect(attrsOf(render(<Alert tone={tone} />))["data-tone"]).toBe(tone);
    },
  );

  it("renders title, body, and action in order", () => {
    const html = render(
      <Alert title="Heads up" action={<button type="button">Undo</button>}>
        Body
      </Alert>,
    );
    expect(html.indexOf("Heads up")).toBeLessThan(html.indexOf("Body"));
    expect(html.indexOf("Body")).toBeLessThan(html.indexOf("Undo"));
  });

  it("gives the dismiss control an accessible name", () => {
    const html = render(
      <Alert dismissible dismissLabel="Dismiss message">
        Body
      </Alert>,
    );
    expect(html).toContain('aria-label="Dismiss message"');
    expect(attrsOf(html)["data-state"]).toBe("dismissible");
  });

  it("renders no dismiss control unless dismissible", () => {
    expect(render(<Alert>Body</Alert>)).not.toContain("<button");
  });
});

describe("Spinner", () => {
  it("announces a status region and hides the glyph", () => {
    const html = render(<Spinner label="Loading products" />);
    expect(attrsOf(html).role).toBe("status");
    expect(html).toContain("Loading products");
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain("animate-spin");
  });

  it("keeps the label in the accessibility tree when hidden visually", () => {
    const html = render(<Spinner label="Loading" hideLabel />);
    expect(html).toContain("sr-only");
    expect(html).toContain("Loading");
  });

  it.each([
    ["sm", "h-icon-sm"],
    ["md", "h-icon-md"],
    ["lg", "h-icon-lg"],
  ] as const)("maps size %s", (size, height) => {
    // The glyph carries the size class, so assert on the rendered SVG.
    expect(render(<Spinner label="L" size={size} />)).toContain(height);
    expect(attrsOf(render(<Spinner label="L" size={size} />))["data-size"]).toBe(size);
  });
});

describe("Skeleton", () => {
  it("is presentational and reserves its own box", () => {
    const html = render(<Skeleton className="h-4 w-full" />);
    expect(attrsOf(html)["aria-hidden"]).toBe("true");
    expect(attrsOf(html)["data-slot"]).toBe("skeleton");
    expect(hasClass(html, "bg-skeleton-base")).toBe(true);
    expect(hasClass(html, "animate-pulse")).toBe(true);
    expect(hasClass(html, "h-4")).toBe(true);
  });

  it("supports a circular variant", () => {
    expect(
      hasClass(render(<Skeleton circle className="h-icon-lg w-icon-lg" />), "rounded-full"),
    ).toBe(true);
  });
});

describe("Separator", () => {
  it("is decorative by default and stays out of the accessibility tree", () => {
    const html = render(<Separator />);
    expect(attrsOf(html)["aria-hidden"]).toBe("true");
    expect(html).not.toContain("<hr");
  });

  it("renders a real <hr> with role=separator when semantic", () => {
    const html = render(<Separator decorative={false} />);
    expect(html.startsWith("<hr")).toBe(true);
    expect(attrsOf(html).role).toBe("separator");
    expect(attrsOf(html)["aria-orientation"]).toBe("horizontal");
  });

  it("supports vertical orientation", () => {
    expect(attrsOf(render(<Separator orientation="vertical" />))["data-orientation"]).toBe(
      "vertical",
    );
  });
});

describe("VisuallyHidden", () => {
  it("uses sr-only rather than display:none", () => {
    const html = render(<VisuallyHidden>Order total</VisuallyHidden>);
    expect(hasClass(html, "sr-only")).toBe(true);
    expect(html).not.toContain("hidden=");
    expect(html).not.toContain("display: none");
  });
});

describe("Money", () => {
  it("formats integer minor units for the given locale", () => {
    expect(render(<Money amountInCents={1999} />)).toContain("$19.99");
    expect(render(<Money amountInCents={35000} currency="MXN" locale="es-MX" />)).toContain(
      "350.00",
    );
  });

  it("exposes the raw minor units in a <data> element when asked", () => {
    const html = render(<Money as="data" amountInCents={4200} currency="USD" />);
    expect(html.startsWith("<data")).toBe(true);
    expect(tagAttrs(html, "data").value).toBe("4200");
    expect(html).toContain("$42.00");
  });

  it("never renders a float from a non-integer input", () => {
    // The formatter divides once; a fractional minor unit still renders a
    // currency string rather than raw float noise.
    expect(render(<Money amountInCents={1999.4} />)).toContain("$19.99");
  });

  it("is tabular so columns of prices align", () => {
    expect(hasClass(render(<Money amountInCents={1} />), "tabular-nums")).toBe(true);
  });
});
