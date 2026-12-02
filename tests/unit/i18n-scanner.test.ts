import { describe, expect, it } from "vitest";
import { scanSourceForUnresolvedKeys } from "../helpers/i18n-scanner";

const catalog = new Set(["Booking.title", "Booking.status.confirmed", "Home.hero", "common.back"]);

describe("Unit: i18n key scanner", () => {
  it("accepts scoped translator bindings with existing keys", () => {
    const source = `
      const t = useTranslations("Booking");
      export function X() { return t("title"); }
    `;
    expect(scanSourceForUnresolvedKeys(source, catalog)).toEqual({ missing: [], dynamic: [] });
  });

  it("flags missing keys against a scoped binding", () => {
    const source = `
      const t = useTranslations("Booking");
      const x = t("nope");
    `;
    expect(scanSourceForUnresolvedKeys(source, catalog).missing).toEqual(["t -> Booking.nope"]);
  });

  it("tracks multiple bindings and getTranslations object form", () => {
    const source = `
      const bookingT = useTranslations("Booking");
      const homeT = await getTranslations({ locale, namespace: "Home" });
      a = bookingT("status.confirmed");
      b = homeT("hero");
      c = homeT("wrong");
    `;
    expect(scanSourceForUnresolvedKeys(source, catalog).missing).toEqual(["homeT -> Home.wrong"]);
  });

  it("supports no-namespace bindings with full dotted keys", () => {
    const source = `
      const t = useTranslations();
      a = t("common.back");
      b = t("common.missing");
    `;
    expect(scanSourceForUnresolvedKeys(source, catalog).missing).toEqual(["t -> common.missing"]);
  });

  it("supports t.rich and flags its missing keys", () => {
    const source = `
      const t = useTranslations("Home");
      a = t.rich("hero", {});
      b = t.rich("absent", {});
    `;
    expect(scanSourceForUnresolvedKeys(source, catalog).missing).toEqual(["t -> Home.absent"]);
  });

  it("rejects dynamic keys unless explicitly allowlisted", () => {
    const source = "const t = useTranslations(\"Booking\"); const x = t(`status.${s}`);";
    expect(scanSourceForUnresolvedKeys(source, catalog).dynamic).toHaveLength(1);
    expect(
      scanSourceForUnresolvedKeys(source, catalog, [/^status\.\$\{s\}$/]).dynamic
    ).toHaveLength(0);
  });
});
