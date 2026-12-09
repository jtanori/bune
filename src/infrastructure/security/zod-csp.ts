import { z } from "zod";

/**
 * Disable Zod 4's JIT compiler in the browser.
 *
 * Zod compiles object schemas with `new Function`. A strict CSP rejects that,
 * and even though Zod catches the throw and falls back to the interpreted
 * parser, the browser still reports a `securitypolicyviolation` — noise that
 * looks like a real breach and floods the report sink. Zod documents
 * `jitless` as the CSP-safe mode.
 *
 * Called from the root layout (server) and a client provider so every bundle
 * configures Zod before the first parse.
 */
export function configureZodForCsp(): void {
  z.config({ jitless: true });
}
