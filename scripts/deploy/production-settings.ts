import type { VercelProject } from "./vercel";

export interface ProductionSettingsEvaluation {
  ok: boolean;
  failures: string[];
  autoAssignCustomDomains?: boolean;
  createDeployments?: string;
}

/**
 * The release/rollback state machine needs both settings:
 * - autoAssignCustomDomains=true so an explicit promotion moves the custom hosts.
 * - createDeployments="disabled" so Git pushes cannot deploy production outside
 *   the protected release workflow.
 */
export function evaluateProductionSettings(
  project: Pick<VercelProject, "autoAssignCustomDomains" | "gitProviderOptions">,
): ProductionSettingsEvaluation {
  const failures: string[] = [];
  const autoAssignCustomDomains = project.autoAssignCustomDomains;
  const createDeployments = project.gitProviderOptions?.createDeployments;

  if (autoAssignCustomDomains !== true) {
    failures.push(
      "autoAssignCustomDomains must be true so explicit promotion/rollback assigns the configured production hostnames.",
    );
  }
  if (createDeployments !== "disabled") {
    failures.push(
      'gitProviderOptions.createDeployments must be "disabled" so Git pushes cannot deploy production outside the protected workflow.',
    );
  }

  return {
    ok: failures.length === 0,
    failures,
    autoAssignCustomDomains,
    createDeployments,
  };
}
