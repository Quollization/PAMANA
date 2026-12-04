import { createServer } from "node:http";
import { randomInt } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { extname, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import Stripe from "stripe";

const root = fileURLToPath(new URL(".", import.meta.url));
const port = Number(process.env.PORT || 8000);
const products = new Map([
  ["Kampilan", 12500],
  ["Barong", 3800],
  ["Panabas", 8500],
  ["Ginunting", 4500],
  ["Talibong", 5200],
  ["Sundang", 2800],
  ["Pinuti", 3500],
  ["Bolo", 1500],
  ["Dahong Palay", 6500],
  ["Balisong", 2500],
  ["Katana", 18500],
  ["Wakizashi", 14500],
  ["Tachi", 22000],
  ["Tanto", 7500],
  ["Medieval Longsword", 16500],
  ["Arming Sword", 12500],
  ["Saber", 15500],
  ["Talwar", 14000],
  ["Shamshir", 13500],
  ["Jian", 12000],
  ["Dao", 11500]
]);
const contentTypes = new Map([
  [".html", "text/html; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".jpg", "image/jpeg"],
  [".jpeg", "image/jpeg"],
  [".png", "image/png"],
  [".webp", "image/webp"],
  [".mp4", "video/mp4"]
]);

function sendJson(response, status, data) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(data));
}

async function readRequestBody(request, maxSize) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxSize) throw new Error("Request is too large.");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function readJson(request) {
  const body = await readRequestBody(request, 16_384);
  return JSON.parse(body.toString("utf8"));
}

function getQuantities(items) {
  if (!Array.isArray(items) || items.length === 0 || items.length > products.size) {
    throw new Error("Your cart is empty or invalid.");
  }
  const quantities = new Map();
  for (const item of items) {
    if (!item || typeof item.name !== "string" || !products.has(item.name)
      || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 99) {
      throw new Error("Your cart contains an invalid item or quantity.");
    }
    const quantity = (quantities.get(item.name) || 0) + item.quantity;
    if (quantity > 99) throw new Error("Item quantities cannot exceed 99.");
    quantities.set(item.name, quantity);
  }
  return quantities;
}

function getShippingCountries() {
  const countries = (process.env.STRIPE_SHIPPING_COUNTRIES || "PH")
    .split(",")
    .map(country => country.trim().toUpperCase())
    .filter(Boolean);
  if (!countries.length || countries.some(country => !/^[A-Z]{2}$/.test(country))) {
    throw new Error("STRIPE_SHIPPING_COUNTRIES must be a comma-separated list of ISO country codes.");
  }
  return [...new Set(countries)];
}

function getSiteUrl() {
  const siteUrl = new URL(process.env.SITE_URL || `http://localhost:${port}`);
  if (!["http:", "https:"].includes(siteUrl.protocol) || siteUrl.username || siteUrl.password) {
    throw new Error("SITE_URL must be an HTTP or HTTPS URL without embedded credentials.");
  }
  return siteUrl;
}

function getIntegrationIdentifier() {
  const suffix = Array.from({ length: 8 }, () => String.fromCharCode(65 + randomInt(26))).join("");
  return `pamana_store_${suffix}`;
}

function getStripeClient(response, stripeClientFactory) {
  const apiKey = process.env.STRIPE_SECRET_KEY;
  if (!apiKey || !/^(sk|rk)_test_/.test(apiKey)) {
    sendJson(response, 503, {
      error: "Sandbox checkout requires a Stripe test API key (rk_test_... recommended) on the server."
    });
    return null;
  }
  try {
    return stripeClientFactory(apiKey);
  } catch (error) {
    console.error("Stripe client configuration failed:", error.message);
    sendJson(response, 503, { error: "Stripe sandbox checkout is not configured correctly." });
    return null;
  }
}

async function createCheckoutSession(request, response, stripeClientFactory) {
  let body;
  try {
    body = await readJson(request);
  } catch (error) {
    sendJson(response, 400, {
      error: error instanceof SyntaxError ? "Invalid JSON request." : error.message
    });
    return;
  }

  let quantities;
  try {
    quantities = getQuantities(body?.items);
  } catch (error) {
    sendJson(response, 400, { error: error.message });
    return;
  }

  const stripe = getStripeClient(response, stripeClientFactory);
  if (!stripe) return;

  let siteUrl;
  let shippingCountries;
  try {
    siteUrl = getSiteUrl();
    shippingCountries = getShippingCountries();
  } catch (error) {
    sendJson(response, 500, { error: error.message });
    return;
  }

  let session;
  try {
    session = await stripe.checkout.sessions.create({
      integration_identifier: getIntegrationIdentifier(),
      mode: "payment",
      line_items: [...quantities].map(([name, quantity]) => ({
        price_data: {
          currency: "php",
          product_data: { name },
          unit_amount: products.get(name) * 100
        },
        quantity
      })),
      shipping_address_collection: { allowed_countries: shippingCountries },
      success_url: new URL("/?checkout=stripe-success&session_id={CHECKOUT_SESSION_ID}", siteUrl).href,
      cancel_url: new URL("/?checkout=stripe-cancelled", siteUrl).href
    });
  } catch (error) {
    console.error("Stripe Checkout Session creation failed:", error.message);
    sendJson(response, 502, { error: "Stripe could not create checkout. Check the sandbox configuration and try again." });
    return;
  }

  let checkoutUrl;
  try {
    checkoutUrl = new URL(session?.url);
  } catch {
    checkoutUrl = null;
  }
  if (!checkoutUrl || checkoutUrl.protocol !== "https:" || checkoutUrl.hostname !== "checkout.stripe.com") {
    sendJson(response, 502, { error: "Stripe returned an invalid checkout address." });
    return;
  }
  if (typeof session.id !== "string" || !/^cs_test_[A-Za-z0-9]+$/.test(session.id)) {
    sendJson(response, 502, { error: "Stripe returned an invalid checkout reference." });
    return;
  }
  sendJson(response, 200, {
    checkoutUrl: checkoutUrl.href,
    sessionId: session.id,
    items: [...quantities].map(([name, quantity]) => ({
      name,
      quantity,
      unitAmount: products.get(name) * 100
    }))
  });
}

async function getCheckoutSession(request, response, sessionId, stripeClientFactory) {
  if (!/^cs_test_[A-Za-z0-9]+$/.test(sessionId)) {
    sendJson(response, 400, { error: "Stripe returned an invalid checkout reference." });
    return;
  }
  const stripe = getStripeClient(response, stripeClientFactory);
  if (!stripe) return;
  try {
    const session = await stripe.checkout.sessions.retrieve(sessionId);
    sendJson(response, 200, {
      status: session.status,
      paymentStatus: session.payment_status
    });
  } catch (error) {
    console.error("Stripe Checkout Session verification failed:", error.message);
    sendJson(response, 502, { error: "Could not verify the Stripe payment. Please try again." });
  }
}

async function handleStripeWebhook(request, response, stripeClientFactory) {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  const signature = request.headers["stripe-signature"];
  if (!webhookSecret || !webhookSecret.startsWith("whsec_")) {
    sendJson(response, 503, { error: "Stripe webhook verification is not configured." });
    return;
  }
  if (typeof signature !== "string") {
    sendJson(response, 400, { error: "Missing Stripe signature." });
    return;
  }
  const stripe = getStripeClient(response, stripeClientFactory);
  if (!stripe) return;

  let payload;
  try {
    payload = await readRequestBody(request, 1_048_576);
  } catch (error) {
    sendJson(response, 413, { error: error.message });
    return;
  }

  let event;
  try {
    event = stripe.webhooks.constructEvent(payload, signature, webhookSecret);
  } catch (error) {
    console.error("Stripe webhook signature verification failed:", error.message);
    sendJson(response, 400, { error: "Stripe webhook signature verification failed." });
    return;
  }

  if (event.type === "checkout.session.completed"
    || event.type === "checkout.session.async_payment_succeeded") {
    const session = event.data.object;
    if (session.payment_status === "paid") {
      console.info(`Stripe checkout payment confirmed: ${session.id}`);
    }
  }
  sendJson(response, 200, { received: true });
}

async function serveFile(request, response, pathname) {
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    response.writeHead(400).end("Bad request");
    return;
  }
  const requestedPath = decodedPath === "/" ? "index.html" : decodedPath.slice(1);
  const filePath = resolve(root, requestedPath);
  const relativePath = relative(root, filePath);
  if (relativePath.startsWith(`..${sep}`) || relativePath === ".." || !contentTypes.has(extname(filePath).toLowerCase())) {
    response.writeHead(404).end("Not found");
    return;
  }
  try {
    const fileInfo = await stat(filePath);
    if (!fileInfo.isFile()) throw new Error("Not a file");
    response.writeHead(200, { "Content-Type": contentTypes.get(extname(filePath).toLowerCase()) });
    if (request.method === "HEAD") response.end();
    else response.end(await readFile(filePath));
  } catch {
    response.writeHead(404).end("Not found");
  }
}

function createStripeClient(apiKey) {
  return new Stripe(apiKey, { maxNetworkRetries: 2, timeout: 15_000 });
}

export function createAppServer({ stripeClientFactory = createStripeClient } = {}) {
  return createServer(async (request, response) => {
    const url = new URL(request.url, `http://${request.headers.host || "localhost"}`);
    if (request.method === "POST" && url.pathname === "/api/stripe/webhook") {
      await handleStripeWebhook(request, response, stripeClientFactory);
      return;
    }
    if (request.method === "POST" && url.pathname === "/api/checkout-sessions") {
      if (!request.headers["content-type"]?.includes("application/json")) {
        sendJson(response, 415, { error: "Expected an application/json request." });
        return;
      }
      await createCheckoutSession(request, response, stripeClientFactory);
      return;
    }
    const sessionMatch = url.pathname.match(/^\/api\/checkout-sessions\/([^/]+)$/);
    if (request.method === "GET" && sessionMatch) {
      let sessionId;
      try {
        sessionId = decodeURIComponent(sessionMatch[1]);
      } catch {
        sendJson(response, 400, { error: "Stripe returned an invalid checkout reference." });
        return;
      }
      await getCheckoutSession(request, response, sessionId, stripeClientFactory);
      return;
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      response.writeHead(405, { Allow: "GET, HEAD, POST" }).end("Method not allowed");
      return;
    }
    await serveFile(request, response, url.pathname);
  });
}

const currentFile = fileURLToPath(import.meta.url);
if (process.argv[1] && resolve(process.argv[1]) === currentFile) {
  createAppServer().listen(port, () => {
    console.log(`Pamana is available at http://localhost:${port}`);
  });
}
