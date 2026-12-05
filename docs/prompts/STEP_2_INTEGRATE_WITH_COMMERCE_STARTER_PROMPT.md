# Step 2: Integrate Commerce Screens with Commerce Starter Prompt

~~~text
You are an expert full-stack engineer.

GOAL:
Integrate the custom screens located in `./commerce-screens/` with the Commerce Starter monolith.

INSTRUCTIONS:
1. Validate the custom screens pack:
   npm run screens:import -- ./commerce-screens/index.ts

2. Register the screens pack server-side (a layout/server module that runs in the Next process).
   Registration in a Playwright spec will NOT mutate the server's in-memory registry.
   import { registerCommerceScreensPack } from "@/themes";
   import screensPack from "../../../commerce-screens";
   registerCommerceScreensPack(screensPack);
   All ten storefront routes render through `<CommerceScreen>` (ISS-104), so a registered pack is visible immediately.

3. Verify that:
   - Once ISS-104 is merged, the Storefront routes render your custom screens with the Commerce Starter
     engine powering state, cart, auth, booking, and checkout.
   - The verification suite passes: `bash scripts/verify.sh`
~~~


## Legal-content integration boundary (ISS-125)

- Keep legal documents DB-backed via the shared server `LegalDocumentPage`;
  never rebuild them from client environment variables or copied message text.
- A Privacy/Terms screen override receives safe rendered `children`; preserve
  the document, version and date. Do not use raw HTML for database content.
- Do not suppress the draft/review warning, which sits outside the override.
- Use `FooterSlotProps.legalIdentity` (public server-resolved strings) and retain
  the refunds/accessibility links. Never import the DB or server-only legal
  config from a client component. Mexico's statutory block is rendered outside
  the Footer override (ISS-126); never hide it.

- Checkout overrides must retain unchecked required terms/privacy controls with
  locale links. Reuse `components/consent/legal-consent.tsx` and submit through
  `checkoutAction` or `/api/v1/checkout`; never call order persistence directly.
  The API requires `acceptTerms: true` and `acceptPrivacy: true` (422 if missing).
  Versions/time are resolved on the server; do not send hardcoded IDs. Live
  unready/unknown legal state fails closed (503), demo records are marked `demo:`.
