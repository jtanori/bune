import { evaluateCompliance } from "./readiness";
import type { LegalBundle } from "./types";

/** No second set of rules: the CLI and dashboard render these exact results. */
export function evaluateComplianceReport(bundles: readonly LegalBundle[]) {
  const results = bundles.map((bundle) => ({
    locale: bundle.locale,
    ...evaluateCompliance(bundle),
  }));
  return {
    checks: results.flatMap((result) =>
      result.checks.map((check) => ({ ...check, check: `${result.locale}/${check.check}` })),
    ),
    ready: results.length > 0 && results.every((result) => result.ready),
    canRelease: results.length > 0 && results.every((result) => result.canRelease),
  };
}
export type ComplianceReport = ReturnType<typeof evaluateComplianceReport>;
