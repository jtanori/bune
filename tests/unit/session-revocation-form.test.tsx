import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { RevokeSessionsForm } from "@/components/admin/revoke-sessions-form";

const action = async (_data: FormData) => {};

describe("session revocation forms", () => {
  it("includes the target user only in the per-user form", () => {
    const single = renderToStaticMarkup(<RevokeSessionsForm action={action} userId="user-123" label="Sign out user" confirmation="Confirm" />);
    const all = renderToStaticMarkup(<RevokeSessionsForm action={action} label="Sign out everyone" confirmation="Confirm" />);
    expect(single).toContain('name="userId"');
    expect(single).toContain('value="user-123"');
    expect(all).not.toContain('name="userId"');
    expect(all).toContain("Sign out everyone");
  });
});
