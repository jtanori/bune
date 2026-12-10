#!/usr/bin/env node
/*
 * Narrow in-memory Mailpit HTTP API stub for local sandbox tests.
 * Implements only the endpoints used by src/modules/email/mailpit.ts.
 * It does not expose SMTP or model Mailpit's full API.
 */
const http = require("node:http");
const { randomUUID } = require("node:crypto");

const host = process.env.MAILPIT_STUB_HOST || "127.0.0.1";
const port = Number(process.env.MAILPIT_STUB_PORT || 8026);
const messages = [];

function json(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json",
    "content-length": Buffer.byteLength(payload),
  });
  res.end(payload);
}

function recipients(list = []) {
  return list.map((entry) => ({
    Address: entry.Address ?? entry.Email ?? entry.email ?? "",
    Name: entry.Name ?? entry.name ?? "",
  }));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${host}:${port}`);

  if (req.method === "GET" && (url.pathname === "/healthz" || url.pathname === "/api/v1/info")) {
    return json(res, 200, { version: "local-mailpit-stub", status: "ok" });
  }

  if (req.method === "POST" && url.pathname === "/api/v1/send") {
    let raw = "";
    for await (const chunk of req) raw += chunk;

    let payload;
    try {
      payload = JSON.parse(raw);
    } catch {
      return json(res, 400, { error: "invalid JSON" });
    }

    const id = randomUUID();
    const from = payload.From ?? {};
    messages.unshift({
      ID: id,
      MessageID: `<${id}@mailpit.stub>`,
      Date: new Date().toISOString(),
      Created: new Date().toISOString(),
      From: {
        Address: from.Address ?? from.Email ?? "",
        Name: from.Name ?? "",
      },
      To: recipients(payload.To),
      ReplyTo: recipients(payload.ReplyTo),
      Cc: recipients(payload.Cc),
      Bcc: recipients(payload.Bcc),
      Subject: payload.Subject ?? "",
      Text: payload.Text ?? "",
      HTML: payload.HTML ?? "",
      Attachments: [],
      Read: false,
    });
    return json(res, 200, { ID: id });
  }

  if (req.method === "GET" && url.pathname === "/api/v1/messages") {
    const requested = Number(url.searchParams.get("limit") ?? 1000);
    const limit = Number.isFinite(requested) ? Math.max(0, Math.min(requested, 1000)) : 1000;
    return json(res, 200, {
      total: messages.length,
      unread: messages.length,
      count: Math.min(messages.length, limit),
      messages: messages.slice(0, limit),
    });
  }

  const match = /^\/api\/v1\/message\/([^/]+)$/.exec(url.pathname);
  if (req.method === "GET" && match) {
    const id = decodeURIComponent(match[1]);
    const message = messages.find((entry) => entry.ID === id);
    if (!message) return json(res, 404, { error: "message not found" });
    return json(res, 200, message);
  }

  return json(res, 404, { error: "not found", path: url.pathname });
});

server.listen(port, host, () => {
  console.log(`[mailpit-stub] HTTP API listening at http://${host}:${port}`);
});

function shutdown() {
  server.close(() => process.exit(0));
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
