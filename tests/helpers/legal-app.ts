import { test as base } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import postgres from "postgres";
import { migrationDatabaseUrl } from "../../src/infrastructure/db/urls";
import { seedLegalDefaults } from "../../src/modules/compliance/seed";
import { createDisposableDatabase } from "./disposable-database";

type DatabaseFixture = Awaited<ReturnType<typeof createDisposableDatabase>>;
interface LegalApp {
  url: string;
  database: DatabaseFixture["connection"];
}

async function freePort() {
  const probe = net.createServer();
  probe.listen(0, "127.0.0.1");
  await once(probe, "listening");
  const port = (probe.address() as net.AddressInfo).port;
  await new Promise<void>((resolve, reject) =>
    probe.close((error) => (error ? reject(error) : resolve())),
  );
  return port;
}
async function stop(server: ChildProcess) {
  if (server.exitCode !== null || server.signalCode !== null) return;
  const exited = once(server, "exit");
  server.kill("SIGTERM");
  await Promise.race([exited, delay(5000, undefined, { ref: false })]);
  if (server.exitCode === null && server.signalCode === null) {
    server.kill("SIGKILL");
    await exited;
  }
}

/** Owner mutation journeys must not alter the normal E2E application's settings,
 * revision or immutable history. A separate database AND .next cache isolate the
 * entire HTTP app, not only a test-side DB connection. Teardown drops only the
 * guarded test-owned database; immutable-history triggers are never disabled. */
export const test = base.extend<
  Record<never, never>,
  { legalApp: LegalApp; legalSettingsUnavailable: boolean }
>({
  legalSettingsUnavailable: [false, { scope: "worker", option: true }],
  legalApp: [
    async ({ browserName, legalSettingsUnavailable }, use) => {
      const root = process.cwd();
      const fixture = await createDisposableDatabase();
      const directory = path.join(root, ".cache", `legal-app-${browserName}-${randomUUID()}`);
      const shared = postgres(migrationDatabaseUrl(), { max: 1, onnotice: () => {} });
      let server: ChildProcess | undefined;
      const sharedState = async () =>
        JSON.stringify(
          await shared`select
      (select jsonb_agg(to_jsonb(s)) from legal_settings s) as settings,
      (select jsonb_agg(to_jsonb(d) order by d.id) from legal_documents d) as documents,
      (select count(*) from legal_document_versions) as versions,
      (select count(*) from admin_audit_log where action like 'legal.%') as audits`,
        );
      let before: string | undefined;
      try {
        before = await sharedState();
        await fixture.migrateThrough();
        await seedLegalDefaults(fixture.connection);
        if (legalSettingsUnavailable) {
          // Cold-start failure after MX was configured, only inside this test DB.
          await fixture.client`update legal_settings set jurisdiction_packs = '["mx"]'::jsonb`;
          await fixture.client`alter table legal_settings rename to unavailable_settings_fixture`;
        }
        fs.mkdirSync(directory, { recursive: true });
        // Separate build copy avoids sharing Next's persistent legal cache with
        // the normal app on port 3000. Dependencies/public/source are read-only links.
        const build = path.join(root, ".next");
        fs.cpSync(build, path.join(directory, ".next"), {
          recursive: true,
          filter: (source) => !path.relative(build, source).split(path.sep).includes("cache"),
        });
        for (const name of [
          "node_modules",
          "public",
          "src",
          "messages",
          "package.json",
          "next.config.ts",
          "tsconfig.json",
        ]) {
          if (fs.existsSync(path.join(root, name)))
            fs.symlinkSync(path.join(root, name), path.join(directory, name));
        }
        const port = await freePort();
        const url = `http://localhost:${port}`;
        server = spawn(
          process.execPath,
          [
            path.join(root, "node_modules/next/dist/bin/next"),
            "start",
            directory,
            "--hostname",
            "0.0.0.0",
            "--port",
            String(port),
          ],
          {
            cwd: directory,
            env: {
              ...process.env,
              DATABASE_URL: fixture.url,
              DATABASE_URL_UNPOOLED: fixture.url,
              APP_URL: url,
              NEXT_PUBLIC_APP_URL: url,
            },
            stdio: ["ignore", "pipe", "pipe"],
          },
        );
        let log = "";
        server.stdout?.on("data", (chunk) => {
          log = (log + String(chunk)).slice(-16000);
        });
        server.stderr?.on("data", (chunk) => {
          log = (log + String(chunk)).slice(-16000);
        });
        let ready = false;
        const deadline = Date.now() + 60000;
        while (Date.now() < deadline) {
          if (server.exitCode !== null || server.signalCode !== null) break;
          try {
            if ((await fetch(`${url}/api/health`, { signal: AbortSignal.timeout(1000) })).ok) {
              ready = true;
              break;
            }
          } catch {
            /* startup only, bounded by the deadline */
          }
          await delay(100);
        }
        if (!ready) throw new Error(`Isolated legal app failed to start: ${log}`);
        await use({ url, database: fixture.connection });
      } finally {
        if (server) await stop(server);
        await fixture.close();
        fs.rmSync(directory, { recursive: true, force: true });
        const unchanged = before === undefined || before === (await sharedState());
        await shared.end({ timeout: 2 });
        if (!unchanged)
          throw new Error("Owner E2E changed shared legal settings/content/history/audit");
      }
    },
    { scope: "worker", timeout: 90000 },
  ],
  baseURL: async ({ legalApp }, provide) => provide(legalApp.url),
});
export { expect } from "@playwright/test";
