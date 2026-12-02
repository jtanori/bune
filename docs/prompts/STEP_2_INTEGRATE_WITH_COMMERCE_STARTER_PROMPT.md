# Step 2: Integrate Commerce Screens with Commerce Starter Prompt

~~~text
You are an expert full-stack engineer.

GOAL:
Integrate the custom screens located in `./commerce-screens/` with the Commerce Starter monolith.

INSTRUCTIONS:
1. Validate the custom screens pack:
   npm run screens:import -- ./commerce-screens/index.ts

2. Register the custom screens pack in the application startup / provider tree:
   In `src/app/[locale]/layout.tsx` (or an initialization client module):
   import { registerCommerceScreensPack } from "@/themes";
   import screensPack from "../../../commerce-screens";
   registerCommerceScreensPack(screensPack);

3. Verify that:
   - The Storefront routes (`/[locale]`, `/[locale]/catalog`, `/[locale]/products/[slug]`, `/[locale]/checkout`) render your custom screens with the Commerce Starter engine powering state, cart, auth, booking, and checkout.
   - The verification suite passes: `bash scripts/verify.sh`
~~~
