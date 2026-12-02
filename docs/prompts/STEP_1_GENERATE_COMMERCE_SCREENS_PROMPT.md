# Step 1: Generate Custom Commerce Screens Prompt

~~~text
You are an expert frontend and design systems engineer working in this repository.

GOAL:
We want to integrate e-commerce capabilities powered by Commerce Starter into this project.
Your task in this first step is to create a self-contained `./commerce-screens/` directory containing customized React screens and theme tokens matching this project's exact aesthetic, colors, typography, buttons, and navigation patterns.

INSTRUCTIONS:
1. Analyze this project's current design system (Tailwind config, global CSS variables, typography, component styles, buttons, and layouts).
2. Create a folder named `./commerce-screens/` with the following structure:
   - `./commerce-screens/tokens.ts`: Export a ThemePreset matching this project's colors and fonts.
   - `./commerce-screens/screens/LandingScreen.tsx`: Custom landing page matching this project's style.
   - `./commerce-screens/screens/CatalogScreen.tsx`: Filterable catalog view.
   - `./commerce-screens/screens/ProductDetailScreen.tsx`: Rich PDP matching this project's aesthetic.
   - `./commerce-screens/screens/CheckoutScreen.tsx`: Checkout layout.
   - `./commerce-screens/screens/OrderConfirmationScreen.tsx`: Order confirmation receipt layout.
   - `./commerce-screens/index.ts`: Export a `CommerceScreensPack` adhering to Commerce Starter screen contracts:
     {
       name: "<project-name>-screens",
       version: "1.0.0",
       description: "Tailored commerce screens for this project",
       screens: { LandingScreen, CatalogScreen, ProductDetailScreen, CheckoutScreen, OrderConfirmationScreen }
     }

3. Ensure every screen component accepts props conforming to the contracts in `CommerceScreenPropsMap`:
   - LandingScreenProps: { locale, heroBadge, featuredProducts, categories }
   - CatalogScreenProps: { locale, products, searchQuery, selectedCategory, totalCount }
   - ProductDetailScreenProps: { locale, product }
   - CheckoutScreenProps: { locale, items, subtotalInCents, currency, stripePublicKey, conektaPublicKey }
   - OrderConfirmationScreenProps: { locale, orderNumber, totalInCents, currency, status, items }

Do not implement payment gateway backend logic; focus on pixel-perfect presentation and clean component contracts ready for Step 2 integration.
~~~
