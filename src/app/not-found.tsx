import { headers } from "next/headers";
import Link from "next/link";
import { ErrorTemplate } from "@/components/surfaces/error-template";
import { buttonVariants } from "@/components/ui/button";

/**
 * Global 404. Nonce-based CSP (ISS-161) requires this boundary to render per
 * request; a build-time `/_not-found` ships inline bootstrap scripts without a
 * nonce and the browser blocks them. `headers()` opts it into dynamic rendering.
 */
export default async function NotFound() {
  await headers();

  return (
    <ErrorTemplate
      title="Page not found"
      description="The page you requested does not exist or has moved."
      actions={
        <Link href="/" className={buttonVariants({ variant: "outline" })}>
          Back to home
        </Link>
      }
    />
  );
}
