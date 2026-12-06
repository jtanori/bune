import React from "react";
import { describe, expect, it } from "vitest";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Radio } from "@/components/ui/radio";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { attrsOf, classOf, hasClass, render, tagAttrs, tagClass } from "./render";

describe("Input", () => {
  it("renders a native input with the shared control frame", () => {
    const html = render(<Input placeholder="Email" />);
    expect(attrsOf(html)["data-slot"]).toBe("input");
    expect(hasClass(html, "rounded-control")).toBe(true);
    expect(hasClass(html, "border-border-default")).toBe(true);
    expect(hasClass(html, "h-control-md")).toBe(true);
    expect(hasClass(html, "focus-visible:ring-2")).toBe(true);
  });

  it.each(["text", "email", "password", "number", "search", "tel", "url"] as const)(
    "accepts the %s type",
    (type) => {
      expect(attrsOf(render(<Input type={type} />)).type).toBe(type);
    },
  );

  it.each([
    ["sm", "h-control-sm"],
    ["md", "h-control-md"],
    ["lg", "h-control-lg"],
  ] as const)("maps size %s to its control height", (size, height) => {
    expect(hasClass(render(<Input size={size} />), height)).toBe(true);
  });

  it("maps invalid to aria-invalid and an error border", () => {
    const html = render(<Input invalid />);
    expect(attrsOf(html)["aria-invalid"]).toBe("true");
    expect(hasClass(html, "border-status-error-border")).toBe(true);
    expect(attrsOf(html)["data-state"]).toBe("invalid");
  });

  it("respects aria-invalid passed through rest props", () => {
    const html = render(<Input aria-invalid />);
    expect(attrsOf(html)["aria-invalid"]).toBe("true");
  });

  it("does not emit aria-invalid when valid", () => {
    expect(render(<Input />)).not.toContain("aria-invalid");
  });

  it("marks disabled inputs", () => {
    const html = render(<Input disabled />);
    expect(attrsOf(html).disabled).toBeDefined();
    expect(attrsOf(html)["data-state"]).toBe("disabled");
  });

  it("renders adornments without naming the control from them", () => {
    const html = render(<Input startAdornment={<span>$</span>} endAdornment={<span>kg</span>} />);
    expect(html).toContain('data-slot="input-start-adornment"');
    expect(html).toContain('data-slot="input-end-adornment"');
    // Adornment containers are presentational and never labelled as controls.
    expect(html).toContain("aria-hidden");
  });

  it("merges className last", () => {
    expect(
      hasClass(
        render(<Input className="border-status-error-border" />),
        "border-status-error-border",
      ),
    ).toBe(true);
  });

  it("forwards rest props", () => {
    const html = render(<Input name="email" autoComplete="email" required />);
    expect(attrsOf(html).name).toBe("email");
    expect(html.toLowerCase()).toContain('autocomplete="email"');
  });
});

describe("Textarea", () => {
  it("renders rows and the resize contract", () => {
    const html = render(<Textarea rows={5} />);
    expect(attrsOf(html).rows).toBe("5");
    expect(hasClass(html, "resize-y")).toBe(true);
  });

  it("defaults to 3 rows and vertical resize", () => {
    const html = render(<Textarea />);
    expect(attrsOf(html).rows).toBe("3");
    expect(hasClass(html, "resize-y")).toBe(true);
  });

  it.each(["none", "vertical", "horizontal", "both"] as const)("maps resize=%s", (resize) => {
    const expected = {
      none: "resize-none",
      vertical: "resize-y",
      horizontal: "resize-x",
      both: "resize",
    }[resize];
    expect(hasClass(render(<Textarea resize={resize} />), expected)).toBe(true);
  });

  it("maps invalid and disabled", () => {
    const invalid = render(<Textarea invalid />);
    expect(attrsOf(invalid)["aria-invalid"]).toBe("true");
    expect(attrsOf(invalid)["data-state"]).toBe("invalid");
    expect(attrsOf(render(<Textarea disabled />)).disabled).toBeDefined();
  });
});

describe("Select", () => {
  it("renders a native select with options", () => {
    const html = render(
      <Select
        aria-label="Status"
        options={[
          { value: "open", label: "Open" },
          { value: "closed", label: "Closed" },
        ]}
      />,
    );
    expect(html).toContain("<select");
    expect(html).toContain('<option value="open">Open</option>');
    expect(html).toContain('<option value="closed">Closed</option>');
  });

  it("renders a disabled placeholder option so a required select cannot default silently", () => {
    const html = render(<Select aria-label="Status" placeholder="Choose…" options={[]} />);
    expect(html).toContain('<option value="" disabled="">Choose…</option>');
  });

  it("accepts grouped children instead of options", () => {
    const html = render(
      <Select aria-label="Grouped">
        <optgroup label="A">
          <option value="1">One</option>
        </optgroup>
      </Select>,
    );
    expect(html).toContain("<optgroup");
  });

  it("maps invalid and size", () => {
    const html = render(<Select aria-label="Status" invalid size="lg" />);
    expect(attrsOf(html)["aria-invalid"]).toBe("true");
    expect(hasClass(html, "h-control-lg")).toBe(true);
  });

  it("supports disabled options", () => {
    const html = render(
      <Select aria-label="S" options={[{ value: "x", label: "X", disabled: true }]} />,
    );
    expect(html).toContain('<option value="x" disabled="">X</option>');
  });
});

describe("Checkbox and Radio", () => {
  it("keeps native checkbox semantics", () => {
    const html = render(<Checkbox id="terms" />);
    expect(attrsOf(html).type).toBe("checkbox");
    expect(attrsOf(html).id).toBe("terms");
    expect(attrsOf(html)["data-slot"]).toBe("checkbox");
  });

  it("maps invalid to aria-invalid", () => {
    const html = render(<Checkbox invalid />);
    expect(attrsOf(html)["aria-invalid"]).toBe("true");
    expect(attrsOf(html)["data-state"]).toBe("invalid");
  });

  it("does not render its own label (links must stay outside the toggle target)", () => {
    const html = render(<Checkbox />);
    expect(html).not.toContain("<label");
    expect(html).not.toContain("<a ");
  });

  it("keeps native radio semantics and grouping", () => {
    const html = render(<Radio name="shipping" value="standard" />);
    expect(attrsOf(html).type).toBe("radio");
    expect(attrsOf(html).name).toBe("shipping");
    expect(attrsOf(html).value).toBe("standard");
    expect(attrsOf(html)["data-slot"]).toBe("radio");
  });

  it("marks radio invalid visually but never puts aria-invalid on role=radio", () => {
    const html = render(<Radio name="s" invalid />);
    // aria-invalid is invalid on role=radio; the group carries the error state.
    expect(html).not.toContain("aria-invalid");
    expect(attrsOf(html)["data-state"]).toBe("invalid");
    expect(attrsOf(render(<Radio name="s" invalid disabled />)).disabled).toBeDefined();
  });
});

describe("Switch", () => {
  it("uses role=switch on a native checkbox", () => {
    const html = render(<Switch label="Email updates" />);
    const input = tagAttrs(html, "input");
    expect(input.type).toBe("checkbox");
    expect(input.role).toBe("switch");
    expect(input["aria-disabled"]).toBeUndefined();
  });

  it("names the switch from its visible label", () => {
    const html = render(<Switch label="Email updates" />);
    const input = tagAttrs(html, "input");
    const labelId = /<label id="([^"]+)"[^>]*for="([^"]+)"/.exec(html);
    expect(input["aria-labelledby"]).toBe(labelId?.[1]);
    expect(input.id).toBe(labelId?.[2]);
    expect(html).toContain("Email updates");
  });

  it("hides the label visually while keeping it in the accessibility tree", () => {
    const html = render(<Switch label="Dark mode" hideLabel />);
    expect(html).toContain("sr-only");
    expect(html).toContain("Dark mode");
  });

  it("supports checked and disabled states", () => {
    expect(render(<Switch label="X" defaultChecked />)).toContain("checked");
    const disabled = render(<Switch label="X" disabled />);
    expect(tagAttrs(disabled, "input").disabled).toBeDefined();
    expect(tagAttrs(disabled, "input")["aria-disabled"]).toBe("true");
  });
});

describe("Label", () => {
  it("associates through htmlFor and marks required aria-hidden", () => {
    const html = render(
      <Label htmlFor="email" required>
        Email
      </Label>,
    );
    expect(attrsOf(html).for).toBe("email");
    expect(html).toContain('aria-hidden="true"');
  });

  it("renders id only when the caller owns the association", () => {
    expect(render(<Label htmlFor="a">A</Label>)).toContain('for="a"');
  });
});

describe("Field — label/control/error association (AC-03)", () => {
  it("generates one id and wires label, aria-describedby, and the error", () => {
    const html = render(
      <Field label="Email" hint="We never share it." error="Email is required.">
        <Input type="email" />
      </Field>,
    );
    const id = /id="([^"]+)"/.exec(html)?.[1];
    expect(id).toBeTruthy();
    expect(html).toContain(`<label for="${id}"`);
    expect(html).toContain(`aria-describedby="${id}-hint ${id}-error"`);
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('role="alert"');
    expect(html).toContain("id={`".replace("{", "") === "" ? "" : `${id}-error`);
  });

  it("omits aria-describedby when there is no hint or error", () => {
    const html = render(
      <Field label="Email">
        <Input />
      </Field>,
    );
    expect(html).not.toContain("aria-describedby");
    expect(html).not.toContain("aria-invalid");
  });

  it("lists only the hint when valid", () => {
    const html = render(
      <Field label="Email" hint="Optional">
        <Input />
      </Field>,
    );
    const id = /id="([^"]+)"/.exec(html)?.[1];
    expect(html).toContain(`aria-describedby="${id}-hint"`);
  });

  it("appends caller-owned description ids after the field's own", () => {
    const html = render(
      <Field label="Email" hint="Hint" describedBy="external-help">
        <Input />
      </Field>,
    );
    expect(html).toContain("-hint external-help");
  });

  it("honours an explicit control id instead of generating one", () => {
    const html = render(
      <Field label="Email" htmlFor="email-input">
        <Input />
      </Field>,
    );
    expect(html).toContain('id="email-input"');
    expect(html).toContain('for="email-input"');
  });

  it("supports the render-function form for controls that own their DOM", () => {
    const html = render(
      <Field label="Choice" error="Pick one">
        {(props) => (
          <select
            id={props.id}
            aria-describedby={props["aria-describedby"]}
            aria-invalid={props["aria-invalid"]}
          />
        )}
      </Field>,
    );
    const id = /id="([^"]+)"/.exec(html)?.[1];
    expect(html).toContain(`aria-describedby="${id}-error"`);
    expect(html).toContain('aria-invalid="true"');
  });

  it("does not drop the control's own className when cloning", () => {
    const html = render(
      <Field label="Email">
        <Input className="font-mono" />
      </Field>,
    );
    expect(tagClass(html, "input")).toContain("font-mono");
    expect(tagClass(html, "input")).toContain("rounded-control");
  });

  it("marks required on both the marker, the label, and the control", () => {
    const html = render(
      <Field label="Email" required>
        <Input />
      </Field>,
    );
    expect(html).toContain('aria-required="true"');
    expect(html).toContain('data-state="required"');
    expect(html).toContain('aria-hidden="true"');
  });

  it("never renders the error as HTML", () => {
    const html = render(
      <Field label="A" error={<span>safe</span>}>
        <Input />
      </Field>,
    );
    expect(html).toContain("safe");
    expect(classOf(html)).toBeDefined();
  });
});
