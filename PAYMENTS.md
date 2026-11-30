# PayMongo checkout setup

The site uses PayMongo Hosted Checkout. Payment details and the secret API key stay on the server; the browser receives only PayMongo's hosted checkout URL.

## Before accepting live payments

1. Create and verify a PayMongo account, then confirm with PayMongo that your sword products are eligible for processing.
2. Activate the payment methods you intend to offer in the PayMongo Dashboard. PayMongo uses `gcash` for GCash, `paymaya` for Maya, `grab_pay` for GrabPay, `shopeepay` for ShopeePay, `qrph` for QR Ph, and `card` for cards. Availability depends on account approval.
3. Use a test secret key first. Do not put secret keys in `Pamana.js`, HTML, or any publicly served file.

## Run locally

In PowerShell, set the test key and start the Node server from this folder:

```powershell
$env:PAYMONGO_SECRET_KEY = "sk_test_your_key"
$env:PAYMONGO_PAYMENT_METHODS = "qrph,gcash,paymaya"
$env:SITE_URL = "http://localhost:8000"
node server.mjs
```

Open `http://localhost:8000`. Change `PAYMONGO_PAYMENT_METHODS` to include only methods that are active on your account. The default is `qrph`.

The server calculates prices from its own product list rather than trusting prices sent by the browser. Product prices must be kept in sync with the amounts shown on the site.

## Production

Deploy `server.mjs` to a Node.js host with HTTPS and configure `PAYMONGO_SECRET_KEY`, `PAYMONGO_PAYMENT_METHODS`, `SITE_URL`, and `PORT` as server environment variables. Do not use Python's static file server or VS Code Live Server for checkout; neither can handle the secure payment endpoint.

This starter creates hosted checkout sessions but does not yet record orders or process PayMongo webhooks. Verify payments in the PayMongo Dashboard before fulfilling orders. Add a persistent order store and a signature-verified webhook handler before automating fulfillment or treating the return redirect as proof of payment.
