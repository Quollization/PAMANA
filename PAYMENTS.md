# Pamana payments

The cart uses Stripe Checkout in sandbox mode only. The server builds each Checkout Session from its own product catalogue and prices; it does not trust prices sent by the browser. The browser redirects to Stripe-hosted checkout and verifies the returned session status with the server.

The shopping cart is saved in the current browser. Stripe Checkout collects customer contact and shipping details; Pamana does not store those details. Order history is also kept only in the current browser and each saved payment status is rechecked with Stripe. This is a single-store checkout, not a seller marketplace: there are no customer accounts, cross-device history, shipping-rate calculations, or automated fulfillment.

## Important eligibility limits

Do not use a live Stripe key with this integration. The current server explicitly rejects live keys.

- Stripe's [global availability list](https://stripe.com/global) does not currently list the Philippines as a supported merchant country. A sandbox account does not make a Philippines-based business eligible to accept live payments.
- Stripe classifies swords that are not replicas as a restricted business with limited availability and requires contacting Stripe Sales. Obtain Stripe's approval and confirm the seller's supported-country eligibility before considering a live integration.
- Stripe payment methods, PHP presentment, shipping destinations, and shipping charges depend on the approved merchant account and its configuration. This starter does not calculate shipping costs or automate order fulfillment.

## Sandbox setup

Use the Pamana sandbox selected during Stripe CLI authorization. CLI browser authorization does not configure the Node server. Create a restricted API key in the sandbox with only the permissions needed for Checkout Sessions (recommended), then set it in the same PowerShell window where you start the server:

```powershell
$env:STRIPE_SECRET_KEY = "rk_test_your_restricted_sandbox_key"
$env:STRIPE_WEBHOOK_SECRET = "whsec_your_webhook_signing_secret"
$env:STRIPE_SHIPPING_COUNTRIES = "PH"
$env:SITE_URL = "http://localhost:8000"
$env:PORT = "8000"
npm install
npm start
```

Never paste API keys into chat or commit them to source control. The server accepts sandbox `rk_test_` or `sk_test_` keys and rejects live keys. Restart the server after setting environment variables. `STRIPE_WEBHOOK_SECRET` is required for webhook delivery; the checkout-session creation route only needs `STRIPE_SECRET_KEY`.

The default shipping-address country is `PH`; change `STRIPE_SHIPPING_COUNTRIES` to a comma-separated list of ISO country codes only after confirming the destinations you can serve. Checkout collects the shipping address and customer contact details on Stripe's hosted page. Checkout payment methods are controlled by Stripe account settings and availability, rather than a hard-coded list.

For local webhook testing, run `stripe listen --forward-to localhost:8000/api/stripe/webhook` in another terminal and set `STRIPE_WEBHOOK_SECRET` to the signing secret printed by the CLI. The webhook endpoint verifies Stripe's signature. Checkout return pages also retrieve the session from Stripe before displaying a paid status.

## Invoices

For the currently requested manual invoices, use Stripe Dashboard invoicing: create or select the customer, add the product and amount, choose payment terms, and send the invoice. Customers pay through Stripe's hosted invoice page. Set up Pamana branding and invoice reminders in the Dashboard. No invoice API endpoint is included in this starter.

## Verification and fulfillment

Run `npm test` for the focused server tests. Browser-local order history is not a durable order system and is not shared across devices. This starter does not fulfill orders automatically; verify paid sessions and webhook events in the Stripe Dashboard before fulfilling any sandbox test order. Add durable order storage, shipping-price calculation, and an approved live account before using payments in production.
