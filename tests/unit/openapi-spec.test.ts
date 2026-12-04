import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { buildOpenApiDocument } from "@/modules/api/openapi";
import { buildAgentSpec } from "@/modules/api/agent-spec";

interface OpenApiDocument {
  openapi: string;
  info: { title: string; version: string };
  servers: Array<{ url: string }>;
  paths: Record<string, Record<string, unknown>>;
  components: {
    securitySchemes: Record<string, unknown>;
    schemas: Record<string, unknown>;
  };
  "x-deferred-endpoints": Array<{ path: string; reason: string }>;
}

const API_ROOT = path.join(process.cwd(), "src", "app", "api", "v1");

function findRouteFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) return findRouteFiles(fullPath);
    return entry.name === "route.ts" ? [fullPath] : [];
  });
}

function routeFileToApiPath(file: string): string {
  const relative = path.relative(API_ROOT, file).replace(/\\/g, "/");
  const withoutRoute = relative.replace(/\/route\.ts$/, "");
  const segments = withoutRoute
    .split("/")
    .filter(Boolean)
    .map((segment) => segment.replace(/^\[(.+)\]$/, "{$1}"));
  return `/api/v1/${segments.join("/")}`;
}

describe("Unit: OpenAPI 3.1 contract coverage", () => {
  const document = buildOpenApiDocument("https://api.example.com") as unknown as OpenApiDocument;

  it("is a valid OpenAPI 3.1.0 document with a dynamic server URL", () => {
    expect(document.openapi).toBe("3.1.0");
    expect(document.info.title).toContain("Commerce Starter");
    expect(document.servers[0]?.url).toBe("https://api.example.com");
  });

  it("documents every shipped /api/v1 route file", () => {
    const routeFiles = findRouteFiles(API_ROOT);
    expect(routeFiles.length).toBeGreaterThan(20);

    const missing = routeFiles
      .map(routeFileToApiPath)
      .filter((apiPath) => document.paths[apiPath] === undefined);

    expect(missing, `Missing OpenAPI paths:\n${missing.join("\n")}`).toEqual([]);
  });

  it("declares Bearer and cookie security schemes", () => {
    expect(document.components.securitySchemes.bearerAuth).toBeDefined();
    expect(document.components.securitySchemes.cookieAuth).toBeDefined();
  });

  it("models the ISS-115 customization contracts", () => {
    const serialized = JSON.stringify(document);
    expect(serialized).toContain("selectedOptions");
    expect(serialized).toContain("optionsSnapshot");
    expect(document.components.schemas.SelectedOptions).toBeDefined();
    expect(document.components.schemas.OrderItem).toBeDefined();
  });

  it("records the remaining Stream-A dependent endpoint as deferred", () => {
    const deferred = document["x-deferred-endpoints"].map((entry) => entry.path);
    expect(deferred).toContain("/api/v1/admin/products/{id}/prompts");
    expect(deferred).not.toContain("/api/v1/newsletter");
    expect(document.paths["/api/v1/newsletter"]).toBeDefined();
  });

  it("builds an agent pack with the dynamic base URL and all three recipes", () => {
    const markdown = buildAgentSpec("https://api.example.com");
    expect(markdown).toContain("Base URL: `https://api.example.com`");
    expect(markdown).toContain("Authorization: Bearer");
    expect(markdown).toContain("X-Cart-Id");
    expect(markdown).toContain("/api/v1/newsletter");
    expect(markdown).toContain("Option 1 — Public storefront only");
    expect(markdown).toContain("Option 2 — Public storefront + customer portal");
    expect(markdown).toContain("Option 3 — Full public + customer + admin UI");
    expect(markdown).toContain("mfa_required");
    expect(markdown).toContain("not_configured");
    expect(markdown).toContain("Deferred endpoints");
  });
});
