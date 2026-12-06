import { describe, expect, it } from "vitest";
import { mapProductionEnv } from "../../scripts/drills/drill";

describe("drill env mapping (ISS-159)", () => {
  it("maps setup-file keys to the production identities used by the guards", () => {
    const mapped = mapProductionEnv({
      DATABASE_URL: "postgres://db/app",
      DATABASE_URL_UNPOOLED: "postgres://direct/app",
      APP_URL: "https://shop.test",
    });
    expect(mapped).toMatchObject({
      PROD_DATABASE_URL: "postgres://db/app",
      PROD_DATABASE_URL_UNPOOLED: "postgres://direct/app",
      PROD_APP_URL: "https://shop.test",
    });
  });

  it("keeps explicit PROD_* values", () => {
    const mapped = mapProductionEnv({
      PROD_DATABASE_URL: "postgres://prod/app",
      APP_URL: "https://shop.test",
      PROD_APP_URL: "https://prod.test",
    });
    expect(mapped.PROD_DATABASE_URL).toBe("postgres://prod/app");
    expect(mapped.PROD_APP_URL).toBe("https://prod.test");
  });
});
