import { EmailSendResult, SendEmailOptions } from "./types";
import { EmailDeliveryError } from "./errors";

/**
 * Email transport selection (ISS-211 / audit finding G-S04).
 *
 * ## The finding this fixes
 *
 * `scripts/check-env-contract.ts` **blocked** a production deploy when
 * `SMTP_HOST` was missing or pointed at localhost, and `scripts/deploy/preflight.ts`
 * promoted `PROD_SMTP_HOST`/`PROD_SMTP_PORT` for it — while no runtime code read
 * either. Mail went out over HTTP (Mailpit, or Resend when `RESEND_API_KEY` was
 * set). An operator could therefore satisfy the gate and still have every
 * transactional email silently captured by a local Mailpit.
 *
 * ## The decision (recorded in ADR-036)
 *
 * Removing the gate was considered first, because "delete the claim" is the
 * cheapest way to stop a documented variable from lying. It was rejected: the
 * gate is the only thing that refuses a deploy whose mail goes nowhere, and
 * deleting it would have made the *real* failure mode — production sending to
 * Mailpit — undetectable.
 *
 * So the selection becomes explicit and the gate learns what production
 * actually does:
 *
 *   - `resend`  → Resend over HTTPS. Requires `RESEND_API_KEY`.
 *   - `smtp`    → a real SMTP host. `SMTP_HOST`/`SMTP_PORT` are *not* read by
 *                 the HTTP transports, so this selection is reported as a
 *                 hard error: the release gate refuses to deploy code that
 *                 cannot deliver. Wiring a dependency for SMTP is deferred
 *                 (ISS-211 §"Non-goals"); until then the correct answer is to
 *                 pick Resend rather than believe `SMTP_HOST` works.
 *   - `mailpit` → local capture. Allowed outside production; **blocked** in
 *                 production, which is the defect G-S04 named.
 *
 * This module is pure: it takes the environment as an argument, so the rule is
 * unit-testable and the same function is used by the release audit and the
 * runtime. One source of truth, no drift.
 */

export type EmailTransport = "resend" | "smtp" | "mailpit";

export interface TransportEnv {
  NODE_ENV?: string;
  EMAIL_PROVIDER?: string;
  RESEND_API_KEY?: string;
  SMTP_HOST?: string;
  SMTP_PORT?: string;
  MAILPIT_URL?: string;
  /**
   * ISS-127: the explicit staging escape hatch. Only the literal `true` (any
   * case) counts; anything else leaves Mailpit blocked in production.
   */
  EMAIL_ALLOW_MAILPIT_IN_PRODUCTION?: string;
}

export interface TransportDecision {
  /** What the runtime will actually use, or null when it cannot deliver. */
  transport: EmailTransport | null;
  /** True when this configuration must not be deployed to production. */
  blocked: boolean;
  /** Short machine-readable reason, used as a check id suffix and in logs. */
  reason: string;
  detail: string;
}

const SELECTIONS: readonly EmailTransport[] = ["resend", "smtp", "mailpit"];

function present(value: string | undefined): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

/** Only an explicit `true` opens the escape hatch. A typo keeps the block. */
export function mailpitOverrideEnabled(env: TransportEnv): boolean {
  return env.EMAIL_ALLOW_MAILPIT_IN_PRODUCTION?.trim().toLowerCase() === "true";
}

function normalizeSelection(value: string | undefined): EmailTransport | null {
  const raw = value?.trim().toLowerCase();
  if (!raw) return null;
  // `smtp` was the historical value in `.env.example` and does not name a
  // transport by itself; it means "a mail server", which today is Mailpit
  // locally and Resend in production.
  if (raw === "smtp") return "smtp";
  return SELECTIONS.find((entry) => entry === raw) ?? null;
}

/**
 * Decides the transport for an environment.
 *
 * Precedence: an explicit `EMAIL_PROVIDER` wins. When unset, production infers
 * `resend` if a key exists and otherwise reports that mail cannot be delivered;
 * development infers `mailpit`, which is what the sandbox and CI use.
 */
export function resolveEmailTransport(env: TransportEnv = process.env): TransportDecision {
  const production = env.NODE_ENV === "production";
  const selection = normalizeSelection(env.EMAIL_PROVIDER);

  if (selection === "smtp") {
    // The historical value. Local: means Mailpit. Production: the gate used to
    // require SMTP_HOST here and then ignore it, which is exactly G-S04.
    if (!production) {
      return {
        transport: "mailpit",
        blocked: false,
        reason: "smtp-local",
        detail: "EMAIL_PROVIDER=smtp outside production resolves to the Mailpit capture endpoint",
      };
    }
    return {
      transport: null,
      blocked: true,
      reason: "smtp-unsupported",
      detail:
        "EMAIL_PROVIDER=smtp cannot deliver in production: no SMTP transport is implemented, so SMTP_HOST is read by nothing. Set EMAIL_PROVIDER=resend and provide RESEND_API_KEY.",
    };
  }

  if (selection === "mailpit") {
    if (!production) {
      return {
        transport: "mailpit",
        blocked: false,
        reason: "mailpit-local",
        detail: "EMAIL_PROVIDER=mailpit outside production",
      };
    }
    // ISS-127: the escape hatch is for staging-only deployments that genuinely
    // want captured mail; it does not make Mailpit a delivering transport, so
    // the decision says so in `detail` and the release gate reports it as an
    // exception rather than a clean pass.
    if (mailpitOverrideEnabled(env)) {
      return {
        transport: "mailpit",
        blocked: false,
        reason: "mailpit-override",
        detail:
          "EMAIL_PROVIDER=mailpit with EMAIL_ALLOW_MAILPIT_IN_PRODUCTION=true: mail is captured, not delivered (staging escape hatch)",
      };
    }
    return {
      transport: null,
      blocked: true,
      reason: "mailpit-in-production",
      detail:
        "EMAIL_PROVIDER=mailpit in production captures mail locally and delivers nothing to customers (G-S04). Set EMAIL_PROVIDER=resend with RESEND_API_KEY, or set EMAIL_ALLOW_MAILPIT_IN_PRODUCTION=true for a staging-only deployment.",
    };
  }

  if (selection === "resend") {
    return present(env.RESEND_API_KEY)
      ? {
          transport: "resend",
          blocked: false,
          reason: "resend",
          detail: "Resend over HTTPS",
        }
      : {
          transport: null,
          blocked: production,
          reason: "resend-without-key",
          detail:
            "EMAIL_PROVIDER=resend requires RESEND_API_KEY; without it no transport can deliver",
        };
  }

  if (env.EMAIL_PROVIDER && env.EMAIL_PROVIDER.trim().length > 0) {
    return {
      transport: null,
      blocked: production,
      reason: "unknown-selection",
      detail: `EMAIL_PROVIDER="${env.EMAIL_PROVIDER}" is not one of ${SELECTIONS.join(" / ")}`,
    };
  }

  // Unset: infer, preserving the pre-ISS-211 behaviour for local runs.
  if (production) {
    return present(env.RESEND_API_KEY)
      ? {
          transport: "resend",
          blocked: false,
          reason: "inferred-resend",
          detail: "EMAIL_PROVIDER unset; production infers Resend from RESEND_API_KEY",
        }
      : {
          transport: null,
          blocked: true,
          reason: "no-transport",
          detail:
            "EMAIL_PROVIDER unset and RESEND_API_KEY empty: production has no way to deliver email",
        };
  }

  return {
    transport: "mailpit",
    blocked: false,
    reason: "inferred-mailpit",
    detail: "EMAIL_PROVIDER unset; non-production defaults to Mailpit",
  };
}

/** Sends through the selected transport. Never falls back silently. */
export async function deliver(
  transport: EmailTransport,
  options: SendEmailOptions,
  deps: {
    resendApiKey?: string;
    sendMailpit: (options: SendEmailOptions) => Promise<EmailSendResult>;
    sendResend: (options: SendEmailOptions, apiKey: string) => Promise<EmailSendResult>;
  },
): Promise<EmailSendResult> {
  if (transport === "resend") {
    if (!present(deps.resendApiKey)) {
      throw new EmailDeliveryError(
        "Email transport 'resend' selected but RESEND_API_KEY is empty; refusing to fall back to Mailpit in production (G-S04).",
        { confirmed: true },
      );
    }
    return deps.sendResend(options, deps.resendApiKey!);
  }

  if (transport === "smtp") {
    throw new EmailDeliveryError(
      "Email transport 'smtp' is not implemented (G-S04); no dependency is installed for it. Use 'resend'.",
      { confirmed: true },
    );
  }

  return deps.sendMailpit(options);
}
