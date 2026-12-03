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
