/**
 * Test stand-in for the `server-only` package.
 *
 * `server-only` is not a real dependency: Next resolves it at bundle time and
 * uses it to fail the *client* build if a server module is imported there. It
 * has no runtime behaviour, so under vitest it is simply absent.
 *
 * Aliasing it to this empty module lets unit tests import server modules
 * directly (`src/modules/setup/wizard.ts`) without weakening the guarantee —
 * the guard still does its job in the Next build, which is the only place it
 * can.
 */
export {};
