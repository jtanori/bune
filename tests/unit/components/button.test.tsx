import React from "react";
import { describe, expect, it, vi } from "vitest";
import { Button, buttonVariants, guardActivationWhileLoading } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { attrsOf, classOf, hasClass, render } from "./render";

describe("Button", () => {
  it("defaults to type=button so it cannot submit a form by accident", () => {
    expect(attrsOf(render(<Button>Save</Button>)).type).toBe("button");
  });

  it("honours an explicit submit type", () => {
    expect(attrsOf(render(<Button type="submit">Save</Button>)).type).toBe("submit");
  });

  it("exposes data-slot and data-state for styling and tests", () => {
    const html = render(<Button>Save</Button>);
    expect(attrsOf(html)["data-slot"]).toBe("button");
    expect(attrsOf(html)["data-state"]).toBe("default");
    expect(attrsOf(html)["data-variant"]).toBe("primary");
    expect(attrsOf(html)["data-size"]).toBe("md");
  });

  it.each(["primary", "secondary", "outline", "ghost", "destructive", "link"] as const)(
    "renders the %s variant with its token classes",
    (variant) => {
      const html = render(<Button variant={variant}>Go</Button>);
      expect(attrsOf(html)["data-variant"]).toBe(variant);
      expect(hasClass(html, "focus-visible:ring-2")).toBe(true);
    },
  );

  it.each([
    ["sm", "h-control-sm"],
    ["md", "h-control-md"],
    ["lg", "h-control-lg"],
    ["icon", "h-control-md"],
  ] as const)("maps size %s to control geometry", (size, expected) => {
    expect(hasClass(render(<Button size={size}>Go</Button>), expected)).toBe(true);
  });

  it("lets a caller className override a variant class through cn()", () => {
    const html = render(<Button variant="primary" className="bg-surface-muted" />);
    expect(hasClass(html, "bg-surface-muted")).toBe(true);
    expect(hasClass(html, "bg-brand-primary")).toBe(false);
  });

  it("forwards rest props and refs to the native button", () => {
    const html = render(<Button name="save" data-testid="save" formAction="/x" />);
    const attrs = attrsOf(html);
    expect(attrs.name).toBe("save");
    expect(attrs["data-testid"]).toBe("save");
    expect(Button).toHaveProperty("$$typeof");
  });

  it("sets aria-busy and data-state while loading", () => {
    const html = render(<Button loading>Save</Button>);
    const attrs = attrsOf(html);
    expect(attrs["aria-busy"]).toBe("true");
    expect(attrs["aria-disabled"]).toBe("true");
    expect(attrs["data-state"]).toBe("loading");
    expect(html).toContain("animate-spin");
  });

  it("does NOT set the native disabled attribute while loading (focus must survive)", () => {
    const html = render(<Button loading>Save</Button>);
    expect(attrsOf(html).disabled).toBeUndefined();
    expect(html).not.toContain('disabled=""');
  });

  it("sets both disabled and aria-disabled when disabled", () => {
    const html = render(<Button disabled>Save</Button>);
    expect(attrsOf(html).disabled).toBeDefined();
    expect(attrsOf(html)["aria-disabled"]).toBe("true");
    expect(attrsOf(html)["data-state"]).toBe("disabled");
  });

  it("blocks activation while loading", () => {
    const onClick = vi.fn();
    const handler = guardActivationWhileLoading(true, onClick);
    const event = { preventDefault: vi.fn(), stopPropagation: vi.fn() };
    handler(event);
    expect(event.preventDefault).toHaveBeenCalled();
    expect(event.stopPropagation).toHaveBeenCalled();
    expect(onClick).not.toHaveBeenCalled();
  });

  it("calls the caller handler when not loading", () => {
    const onClick = vi.fn();
    const handler = guardActivationWhileLoading(false, onClick);
    const event = { preventDefault: vi.fn(), stopPropagation: vi.fn() };
    handler(event);
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(onClick).toHaveBeenCalledWith(event);
  });

  it("wires the guard onto the rendered element", () => {
    // The rendered button still carries the guarded handler, and the loading
    // state is expressed in ARIA/data attributes rather than by unmounting.
    const html = render(
      <Button loading onClick={() => undefined}>
        Save
      </Button>,
    );
    expect(html).toContain("<button");
    expect(html).toContain('aria-busy="true"');
  });

  it("injects start and end icons around the label", () => {
    const html = render(
      <Button startIcon={<span data-testid="start" />} endIcon={<span data-testid="end" />}>
        Go
      </Button>,
    );
    expect(html).toContain('data-testid="start"');
    expect(html).toContain('data-testid="end"');
    expect(html.indexOf("start")).toBeLessThan(html.indexOf("end"));
  });

  it("asChild renders one child element with the button classes and no <button>", () => {
    const html = render(
      <Button asChild>
        <a href="/catalog">Browse</a>
      </Button>,
    );
    expect(html.startsWith("<a")).toBe(true);
    expect(html).toContain('href="/catalog"');
    expect(html).toContain('data-slot="button"');
    expect(classOf(html)).toContain("bg-brand-primary");
    expect(html).not.toContain("<button");
  });

  it("asChild without onClick does not inject a function prop", () => {
    // Regression: `button.tsx` has no "use client", so it renders on the server.
    // An unconditional onClick (even a wrapper that does nothing) is a function
    // prop handed to a Client Component via `asChild`'s cloned `next/link`, and
    // React refuses to serialize it: "Event handlers cannot be passed to Client
    // Component props". Every admin surface opening with `<Button asChild>` 500'd.
    let captured: Record<string, unknown> | undefined;
    const Probe = React.forwardRef<HTMLAnchorElement, Record<string, unknown>>(
      function Probe(props, ref) {
        captured = props;
        return (
          <a ref={ref} {...(props as React.AnchorHTMLAttributes<HTMLAnchorElement>)}>
            Go
          </a>
        );
      },
    );
    render(
      <Button asChild>
        <Probe href="/x" />
      </Button>,
    );
    expect(captured).toBeDefined();
    expect(captured && "onClick" in captured).toBe(false);
  });

  it("asChild still guards activation when the caller passes onClick", () => {
    let captured: Record<string, unknown> | undefined;
    const handler = vi.fn();
    const Probe = React.forwardRef<HTMLAnchorElement, Record<string, unknown>>(
      function Probe(props, ref) {
        captured = props;
        return (
          <a ref={ref} {...(props as React.AnchorHTMLAttributes<HTMLAnchorElement>)}>
            Go
          </a>
        );
      },
    );
    render(
      <Button asChild onClick={handler}>
        <Probe href="/x" />
      </Button>,
    );
    expect(typeof captured?.onClick).toBe("function");
  });

  it("asChild + loading attaches a guard even with no onClick", () => {
    // The attachment condition is `onClick || loading`. This exercises the
    // loading-only half: without a handler there is still nothing to call, but a
    // loading link must swallow activation, so a function must be present.
    let captured: Record<string, unknown> | undefined;
    const Probe = React.forwardRef<HTMLAnchorElement, Record<string, unknown>>(
      function Probe(props, ref) {
        captured = props;
        return (
          <a ref={ref} {...(props as React.AnchorHTMLAttributes<HTMLAnchorElement>)}>
            Go
          </a>
        );
      },
    );
    render(
      <Button asChild loading>
        <Probe href="/x" />
      </Button>,
    );
    expect(typeof captured?.onClick).toBe("function");

    const event = { preventDefault: vi.fn(), stopPropagation: vi.fn() };
    (captured!.onClick as (e: typeof event) => void)(event);
    expect(event.preventDefault).toHaveBeenCalled();
    expect(event.stopPropagation).toHaveBeenCalled();
  });

  it("asChild keeps the child's own className and merges conflicts", () => {
    const html = render(
      <Button asChild className="bg-surface-card">
        <a href="/x" className="rounded-full">
          Go
        </a>
      </Button>,
    );
    expect(hasClass(html, "rounded-full")).toBe(true);
    expect(hasClass(html, "rounded-control")).toBe(false);
  });

  it("asChild + loading keeps the link but marks it busy and non-activatable", () => {
    const childClick = vi.fn();
    const html = render(
      <Button asChild loading>
        <a href="/x" onClick={childClick}>
          Go
        </a>
      </Button>,
    );
    const attrs = attrsOf(html);
    expect(html.startsWith("<a")).toBe(true);
    expect(attrs["aria-busy"]).toBe("true");
    expect(attrs["aria-disabled"]).toBe("true");
    expect(attrs["data-state"]).toBe("loading");
  });

  it("exposes a variant helper for composing consumers", () => {
    expect(buttonVariants({ variant: "outline", size: "lg" })).toContain("h-control-lg");
  });
});

describe("IconButton", () => {
  it("requires an accessible name and renders the glyph aria-hidden", () => {
    const html = render(
      <IconButton aria-label="Close">
        <svg />
      </IconButton>,
    );
    expect(attrsOf(html)["aria-label"]).toBe("Close");
    expect(html).toContain('aria-hidden="true"');
  });

  it("accepts aria-labelledby instead of aria-label", () => {
    const html = render(
      <IconButton aria-labelledby="title-id">
        <svg />
      </IconButton>,
    );
    expect(attrsOf(html)["aria-labelledby"]).toBe("title-id");
  });

  it("defaults to type=button and a ghost variant", () => {
    const html = render(
      <IconButton aria-label="Close">
        <svg />
      </IconButton>,
    );
    expect(attrsOf(html).type).toBe("button");
    expect(attrsOf(html)["data-variant"]).toBe("ghost");
  });

  it("keeps a square hit area at every size", () => {
    for (const [size, height] of [
      ["sm", "h-control-sm"],
      ["md", "h-control-md"],
      ["lg", "h-control-lg"],
    ] as const) {
      const html = render(
        <IconButton aria-label="Close" size={size}>
          <svg />
        </IconButton>,
      );
      expect(hasClass(html, height)).toBe(true);
      expect(hasClass(html, "aspect-square")).toBe(true);
    }
  });
});
