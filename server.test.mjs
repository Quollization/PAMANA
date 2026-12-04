import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { createAppServer } from "./server.mjs";

let server;
let baseUrl;
let stripeMock;
let checkoutParameters;
let retrievedSessionId;
let webhookArguments;
let factoryCalls;

beforeEach(() => {
  process.env.STRIPE_SECRET_KEY = "sk_test_placeholder";
  process.env.STRIPE_WEBHOOK_SECRET = "whsec_placeholder";
  process.env.STRIPE_SHIPPING_COUNTRIES = "PH";
  process.env.SITE_URL = "http://localhost:8000";
  checkoutParameters = null;
  retrievedSessionId = null;
  webhookArguments = null;
  factoryCalls = 0;
  stripeMock = {
    checkout: {
      sessions: {
        create: async parameters => {
          checkoutParameters = parameters;
          return {
            id: "cs_test_example",
            url: "https://checkout.stripe.com/c/pay/cs_test_example"
          };
        },
        retrieve: async sessionId => {
          retrievedSessionId = sessionId;
          return { status: "complete", payment_status: "paid" };
        }
      }
    },
    webhooks: {
      constructEvent: (payload, signature, secret) => {
        webhookArguments = { payload, signature, secret };
        return {
          type: "checkout.session.completed",
          data: { object: { id: "cs_test_example", payment_status: "paid" } }
        };
      }
    }
  };
});

afterEach(async () => {
  if (server?.listening) {
    await new Promise((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve());
    });
  }
  server = null;
});

async function startServer() {
  server = createAppServer({
    stripeClientFactory: () => {
      factoryCalls += 1;
      return stripeMock;
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
}

test("creates a Stripe Checkout Session from server-owned prices", async () => {
  await startServer();
  const response = await fetch(`${baseUrl}/api/checkout-sessions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      items: [{ name: "Kampilan", quantity: 2, price: 1 }]
    })
  });
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.checkoutUrl, "https://checkout.stripe.com/c/pay/cs_test_example");
  assert.equal(result.sessionId, "cs_test_example");
  assert.deepEqual(result.items, [{ name: "Kampilan", quantity: 2, unitAmount: 1_250_000 }]);
  assert.match(checkoutParameters.integration_identifier, /^pamana_store_[A-Z]{8}$/);
  assert.deepEqual(checkoutParameters.line_items, [{
    price_data: {
      currency: "php",
      product_data: { name: "Kampilan" },
      unit_amount: 1_250_000
    },
    quantity: 2
  }]);
  assert.deepEqual(checkoutParameters.shipping_address_collection, { allowed_countries: ["PH"] });
  assert.match(checkoutParameters.success_url, /checkout=stripe-success&session_id=\{CHECKOUT_SESSION_ID\}/);
  assert.match(checkoutParameters.cancel_url, /checkout=stripe-cancelled/);
});

test("rejects invalid cart items before calling Stripe", async () => {
  await startServer();
  const response = await fetch(`${baseUrl}/api/checkout-sessions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ items: [{ name: "Unknown", quantity: 1 }] })
  });

  assert.equal(response.status, 400);
  assert.equal(factoryCalls, 0);
});

test("rejects a Checkout Session without a valid sandbox reference", async () => {
  await startServer();
  stripeMock.checkout.sessions.create = async () => ({
    id: "cs_live_not_allowed",
    url: "https://checkout.stripe.com/c/pay/cs_live_not_allowed"
  });
  const response = await fetch(`${baseUrl}/api/checkout-sessions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ items: [{ name: "Barong", quantity: 1 }] })
  });
  const result = await response.json();

  assert.equal(response.status, 502);
  assert.match(result.error, /invalid checkout reference/i);
});

test("reports the missing sandbox API key clearly", async () => {
  await startServer();
  delete process.env.STRIPE_SECRET_KEY;
  const response = await fetch(`${baseUrl}/api/checkout-sessions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ items: [{ name: "Barong", quantity: 1 }] })
  });
  const result = await response.json();

  assert.equal(response.status, 503);
  assert.match(result.error, /Stripe test API key/);
});

test("refuses live keys in the sandbox-only checkout", async () => {
  await startServer();
  for (const liveKey of ["sk_live_not_allowed", "rk_live_not_allowed"]) {
    process.env.STRIPE_SECRET_KEY = liveKey;
    const response = await fetch(`${baseUrl}/api/checkout-sessions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: [{ name: "Barong", quantity: 1 }] })
    });
    assert.equal(response.status, 503);
  }
  assert.equal(factoryCalls, 0);
});

test("accepts a sandbox restricted API key", async () => {
  await startServer();
  process.env.STRIPE_SECRET_KEY = "rk_test_placeholder";
  const response = await fetch(`${baseUrl}/api/checkout-sessions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ items: [{ name: "Barong", quantity: 1 }] })
  });

  assert.equal(response.status, 200);
  assert.equal(factoryCalls, 1);
});

test("verifies returned Checkout Session status server-side", async () => {
  await startServer();
  const response = await fetch(`${baseUrl}/api/checkout-sessions/cs_test_example`);
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(retrievedSessionId, "cs_test_example");
  assert.deepEqual(result, { status: "complete", paymentStatus: "paid" });
});

test("verifies Stripe webhook signatures before acknowledging events", async () => {
  await startServer();
  const response = await fetch(`${baseUrl}/api/stripe/webhook`, {
    method: "POST",
    headers: { "Stripe-Signature": "t=1,v1=test-signature" },
    body: '{"type":"checkout.session.completed"}'
  });

  assert.equal(response.status, 200);
  assert.equal(webhookArguments.signature, "t=1,v1=test-signature");
  assert.equal(webhookArguments.secret, "whsec_placeholder");
  assert.equal(webhookArguments.payload.toString(), '{"type":"checkout.session.completed"}');
});

test("rejects webhook events with an invalid Stripe signature", async () => {
  await startServer();
  stripeMock.webhooks.constructEvent = () => {
    throw new Error("signature mismatch");
  };
  const response = await fetch(`${baseUrl}/api/stripe/webhook`, {
    method: "POST",
    headers: { "Stripe-Signature": "invalid" },
    body: '{"type":"checkout.session.completed"}'
  });

  assert.equal(response.status, 400);
});
