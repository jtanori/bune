import { AsyncLocalStorage } from "node:async_hooks";

export type LogLevel = "debug" | "info" | "warn" | "error";

export interface RequestLogContext {
  requestId: string;
  userId?: string;
  method?: string;
  path?: string;
}

const requestContext = new AsyncLocalStorage<RequestLogContext>();
const LEVEL_WEIGHT: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };
const SECRET_KEY =
  /(secret|password|passwd|api[_-]?key|apikey|token|totp|credential|authorization|database_url|db_url|_dsn\b|connection_string|card|cvv|email)/i;

export function runWithRequestContext<T>(context: RequestLogContext, fn: () => T): T {
  return requestContext.run(context, fn);
}

export function getRequestContext(): RequestLogContext | undefined {
  return requestContext.getStore();
}

/** Redact secret-ish keys and PII before serialization. */
export function redact(value: unknown, key = "", depth = 0): unknown {
  if (depth > 6) return "[truncated]";
  if (Array.isArray(value)) return value.map((entry) => redact(entry, key, depth + 1));
  if (value instanceof Error) {
    // Even Error.name is caller-controlled. Do not serialize message, stack,
    // causes or custom properties: they can contain SQL, PII or credentials.
    return { type: "Error" };
  }
  if (value && typeof value === "object") {
    const output: Record<string, unknown> = {};
    for (const [entryKey, entryValue] of Object.entries(value as Record<string, unknown>)) {
      if (/^(error|err|cause)$/i.test(entryKey)) {
        output[entryKey] = "[redacted-error]";
      } else if (SECRET_KEY.test(entryKey)) {
        output[entryKey] = entryKey.toLowerCase() === "email" ? "[redacted-email]" : "[redacted]";
      } else {
        output[entryKey] = redact(entryValue, entryKey, depth + 1);
      }
    }
    return output;
  }
  if (typeof value === "string" && key && SECRET_KEY.test(key)) return "[redacted]";
  return value;
}

function configuredLevel(): LogLevel {
  const value = process.env.LOG_LEVEL?.trim().toLowerCase();
  return value === "debug" || value === "info" || value === "warn" || value === "error"
    ? value
    : "info";
}

export interface Logger {
  debug: (msg: string, fields?: Record<string, unknown>) => void;
  info: (msg: string, fields?: Record<string, unknown>) => void;
  warn: (msg: string, fields?: Record<string, unknown>) => void;
  error: (msg: string, fields?: Record<string, unknown>) => void;
}

/**
 * One JSON line per event. `requestId` and `userId` come from the async request
 * context when a route/action has entered one; they are omitted otherwise.
 */
export function createLogger(scope: string): Logger {
  const write = (level: LogLevel, msg: string, fields?: Record<string, unknown>) => {
    if (LEVEL_WEIGHT[level] < LEVEL_WEIGHT[configuredLevel()]) return;
    const context = getRequestContext();
    const record = {
      level,
      time: new Date().toISOString(),
      scope,
      msg,
      ...(context?.requestId ? { requestId: context.requestId } : {}),
      ...(context?.userId ? { userId: context.userId } : {}),
      ...(context?.method ? { method: context.method } : {}),
      ...(context?.path ? { path: context.path } : {}),
      ...(fields ? (redact(fields) as Record<string, unknown>) : {}),
    };
    const line = `${JSON.stringify(record)}\n`;
    if (level === "error" || level === "warn") process.stderr.write(line);
    else process.stdout.write(line);
  };

  return {
    debug: (msg, fields) => write("debug", msg, fields),
    info: (msg, fields) => write("info", msg, fields),
    warn: (msg, fields) => write("warn", msg, fields),
    error: (msg, fields) => write("error", msg, fields),
  };
}
