# Step 2: Integrate Commerce Screens with Commerce Starter Prompt

~~~text
You are an expert full-stack engineer integrating an existing `./commerce-screens/` pack into the
Commerce Starter monolith.

READ FIRST
- docs/specs/DESIGN-SYSTEM_SPEC.md (§4 components, §5 surfaces, §6 packs)
- src/themes/screen-registry.tsx, screen-contracts.ts, slot-registry.tsx
- docs/specs/THEMING_SPEC.md (registration and precedence)

STEPS
1. Validate the pack:
     npm run screens:import -- ./commerce-screens/index.ts
   Fix every error. Warnings are defects; do not suppress them.
2. Register the pack server-side, in a layout/server module that runs in the Next process.
   Registration inside a Playwright spec does NOT mutate the server registry.
     import { registerCommerceScreensPack } from "@/themes";
     import screensPack from "../../../commerce-screens";
     registerCommerceScreensPack(screensPack);
   All ten storefront routes render through <CommerceScreen>, so a registered pack is visible
   immediately. Do not add a per-page import.
3. Reconcile components before wiring screens. For every local `./commerce-screens/ui/*` atom, search
   `docs/specs/COMPONENT-CATALOG.md`: if an equivalent exists, delete the local copy and use the
   repository atom; if the local one is genuinely better, extend/replace the repository atom through
   a reviewed change. Never ship two vocabularies. Add/update the manifest entry and regenerate the
   catalog (`npm run catalog:build`).
4. Replace page-local fallbacks only where the pack provides a screen; leave the rest working.
   Do not delete a fallback that other routes still use.
5. If the pack needs a new region, add it as a real slot (closed union + props + default component
   + usage test), not as a direct render inside a page.

RUNTIME
- Themes: <html data-theme data-mode data-density> from cookies; build-time CSS; no inline <style>,
  no theme script.
- Components consume semantic tokens only. No palette classes, hex, dark:, or themeable inline styles.

MUST PRESERVE (reject a pack that breaks these)
- Legal: LegalConsent or equivalent unchecked terms/privacy, links outside labels + aria-describedby,
  server-resolved versions/time, draft/integrity warnings outside the override, MX statutory identity.
- Checkout: checkoutAction / /api/v1/checkout only; never call order persistence directly; API still
  requires acceptTerms/acceptPrivacy.
- Auth/authz and data scope stay in routes/services; a screen must not fetch or authorize.
- Collaborator revenue opacity.

VERIFY (paste results)
  npm run screens:import -- ./commerce-screens/index.ts
  npm run theme:css -- --check
  npm run verify
Then state status explicitly as Verified / Implemented (unverified) / Failed / Blocked. Do not mark
Done without captured evidence. Do not weaken tests/types/lint to pass.
~~~

## Admin list integration constraint (ISS-203)

Keep authorization, filters, server query windows and pagination footers in routes.
AdminDataTable and AdminStateRegion are presentation-only frozen surfaces. Keep
list loading local; detail authorization/existence must precede streaming for HTTP
404 correctness. Recovery must refresh server data and reset the boundary, not
replay a failed payload. Preserve complete weekly editors and bounded previews.

Resolve Users capability denial before rendering the list Suspense subtree; do
not reintroduce route loading that changes its HTTP redirect into streamed 200.

The same pre-stream capability rule applies to products, orders, customers,
inventory, jobs, newsletter, deliverables, sessions, contact and LLM costs. Their
route guard resolves before the page-local loading boundary; segment loading
must not wrap denial. Preserve existing redirect destinations (inventory: login;
other capability denials: admin), data queries, scoped pagination and frozen props.
