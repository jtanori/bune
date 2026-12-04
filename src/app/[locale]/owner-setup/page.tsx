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
      <div className="rounded-xl border border-zinc-200 bg-white p-8 shadow-xs">
        <p className="text-xs font-bold uppercase tracking-wider text-zinc-500">One-time setup</p>
        <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-zinc-900">
          Claim store ownership
        </h1>
        <p className="mt-3 text-sm leading-6 text-zinc-600">
          This page is available only until the first owner exists. It promotes the signed-in
          account <span className="font-semibold text-zinc-900">{user.email}</span> to the owner
          role.
        </p>

        {errorMessage && (
          <p className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {errorMessage}
          </p>
        )}

        {configured ? (
          <form action={claimOwnerAction} className="mt-6 space-y-4">
            <input type="hidden" name="locale" value={locale} />
            <div>
              <label
                htmlFor="owner-setup-token"
                className="block text-xs font-bold uppercase tracking-wider text-zinc-500"
              >
                Owner setup token
              </label>
              <input
                id="owner-setup-token"
                name="token"
                type="password"
                autoComplete="off"
                required
                className="mt-2 w-full rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900 outline-none focus:border-zinc-900"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-md bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-zinc-800"
            >
              Claim ownership
            </button>
          </form>
        ) : (
          <div className="mt-6 rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <p className="font-semibold">Owner setup is not configured.</p>
            <p className="mt-2 leading-6">
              Set <code className="rounded bg-amber-100 px-1">OWNER_SETUP_TOKEN</code> in the
              deployment and redeploy, or use the CLI fallback with direct database access:
            </p>
            <pre className="mt-3 overflow-x-auto rounded bg-amber-100 p-3 text-xs">
              npx tsx scripts/promote-owner.ts &lt;email&gt; --confirm
            </pre>
          </div>
        )}

        <p className="mt-6 text-xs leading-5 text-zinc-500">
          After the claim succeeds, remove{" "}
          <code className="rounded bg-zinc-100 px-1">OWNER_SETUP_TOKEN</code> from the deployment
          and redeploy. This page then returns 404.
        </p>
      </div>
    </main>
  );
}
