import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/modules/auth/service";
import { hasActiveOwner } from "@/modules/authorization/owner-governance";
import { isOwnerSetupConfigured } from "@/modules/identity/owner-bootstrap";
import { claimOwnerAction } from "@/app/actions/owner-setup";

export const metadata = {
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

const ERROR_MESSAGES: Record<string, string> = {
  token: "Invalid owner setup token.",
  email: "This account is not allowed to claim ownership.",
  rate_limited: "Too many attempts. Try again in a few minutes.",
  setup_unavailable: "Owner setup is not configured on this deployment.",
  inactive: "This account is inactive.",
  not_found: "Account not found.",
};

export default async function OwnerSetupPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { locale } = await params;
  const { error } = await searchParams;
  const setupPath = `/${locale}/owner-setup`;

  const user = await getCurrentUser();
  if (!user) {
    redirect(`/${locale}/login?next=${encodeURIComponent(setupPath)}`);
  }

  if (await hasActiveOwner()) {
    notFound();
  }

  const configured = isOwnerSetupConfigured();
  const errorMessage = error ? ERROR_MESSAGES[error] : null;

  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center px-6 py-16">
      <div className="rounded-xl border border-border-subtle bg-surface-card p-8 shadow-xs">
        <p className="text-xs font-bold uppercase tracking-wider text-fg-muted">One-time setup</p>
        <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-fg-default">
          Claim store ownership
        </h1>
        <p className="mt-3 text-sm leading-6 text-fg-muted">
          This page is available only until the first owner exists. It promotes the signed-in
          account <span className="font-semibold text-fg-default">{user.email}</span> to the owner
          role.
        </p>

        {errorMessage && (
          <p className="mt-4 rounded-md border border-status-error-border bg-status-error-bg px-3 py-2 text-sm text-status-error-fg">
            {errorMessage}
          </p>
        )}

        {configured ? (
          <form action={claimOwnerAction} className="mt-6 space-y-4">
            <input type="hidden" name="locale" value={locale} />
            <div>
              <label
                htmlFor="owner-setup-token"
                className="block text-xs font-bold uppercase tracking-wider text-fg-muted"
              >
                Owner setup token
              </label>
              <input
                id="owner-setup-token"
                name="token"
                type="password"
                autoComplete="off"
                required
                className="mt-2 w-full rounded-md border border-border-default bg-surface-card px-3 py-2 text-sm text-fg-default outline-none focus:border-border-interactive"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-control bg-brand-primary px-4 py-2.5 text-sm font-semibold text-fg-on-brand hover:bg-brand-primary-hover"
            >
              Claim ownership
            </button>
          </form>
        ) : (
          <div className="mt-6 rounded-md border border-status-warning-border bg-status-warning-bg p-4 text-sm text-status-warning-fg">
            <p className="font-semibold">Owner setup is not configured.</p>
            <p className="mt-2 leading-6">
              Set <code className="rounded bg-status-warning-bg px-1">OWNER_SETUP_TOKEN</code> in
              the deployment and redeploy, or use the CLI fallback with direct database access:
            </p>
            <pre className="mt-3 overflow-x-auto rounded bg-status-warning-bg p-3 text-xs">
              npx tsx scripts/promote-owner.ts &lt;email&gt; --confirm
            </pre>
          </div>
        )}

        <p className="mt-6 text-xs leading-5 text-fg-muted">
          After the claim succeeds, remove{" "}
          <code className="rounded bg-surface-muted px-1">OWNER_SETUP_TOKEN</code> from the
          deployment and redeploy. This page then returns 404.
        </p>
      </div>
    </main>
  );
}
