/**
 * Client instrumentation runs before the App Router hydrates. Zod 4 probes
 * `new Function` when a schema is first constructed/parsed; under a strict CSP
 * that throws (safely) but still emits a `securitypolicyviolation`. Configuring
 * `jitless` here happens before page modules initialize their schemas, which a
 * call inside a provider cannot guarantee.
 */
import { configureZodForCsp } from "@/infrastructure/security/zod-csp";

configureZodForCsp();
