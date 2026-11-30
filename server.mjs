import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const root = fileURLToPath(new URL(".", import.meta.url));
const port = Number(process.env.PORT || 8000);
const paymentMethods = new Set(["gcash", "paymaya", "grab_pay", "shopeepay", "qrph", "card"]);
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

async function readJson(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 16_384) throw new Error("Request is too large.");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function getPaymentMethods() {
  const configured = (process.env.PAYMONGO_PAYMENT_METHODS || "qrph")
    .split(",")
    .map(method => method.trim())
    .filter(Boolean);
  if (!configured.length || configured.some(method => !paymentMethods.has(method))) {
    throw new Error("PAYMONGO_PAYMENT_METHODS contains an unsupported method.");
  }
  return [...new Set(configured)];
}

async function createCheckout(request, response) {
  let body;
  try {
    body = await readJson(request);
  } catch (error) {
    sendJson(response, 400, { error: error instanceof SyntaxError ? "Invalid JSON request." : error.message });
    return;
  }

  if (!body || !Array.isArray(body.items) || body.items.length === 0 || body.items.length > products.size) {
    sendJson(response, 400, { error: "Your cart is empty or invalid." });
    return;
  }

  const quantities = new Map();
  for (const item of body.items) {
    if (!item || typeof item.name !== "string" || !products.has(item.name)
      || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 99) {
      sendJson(response, 400, { error: "Your cart contains an invalid item or quantity." });
      return;
    }
    const quantity = (quantities.get(item.name) || 0) + item.quantity;
    if (quantity > 99) {
      sendJson(response, 400, { error: "Item quantities cannot exceed 99." });
      return;
    }
    quantities.set(item.name, quantity);
  }

  const secretKey = process.env.PAYMONGO_SECRET_KEY;
  if (!secretKey || !/^(sk_test_|sk_live_)/.test(secretKey)) {
    sendJson(response, 503, { error: "Checkout is not configured. Set a PayMongo secret key on the server." });
    return;
  }

  let methods;
  let siteUrl;
  try {
    methods = getPaymentMethods();
    siteUrl = new URL(process.env.SITE_URL || `http://localhost:${port}`);
    if (!["http:", "https:"].includes(siteUrl.protocol)) throw new Error("SITE_URL must use HTTP or HTTPS.");
  } catch (error) {
    sendJson(response, 500, { error: error.message });
    return;
  }

  const referenceNumber = `PAMANA-${randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase()}`;
  const lineItems = [...quantities].map(([name, quantity]) => ({
    name,
    amount: products.get(name) * 100,
    currency: "PHP",
    quantity
  }));
  let providerResponse;
  try {
    providerResponse = await fetch("https://api.paymongo.com/v2/checkout_sessions", {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${secretKey}:`).toString("base64")}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        data: {
          attributes: {
            line_items: lineItems,
            payment_method_types: methods,
            success_url: new URL(`/?checkout=returned&reference=${encodeURIComponent(referenceNumber)}`, siteUrl).href,
            cancel_url: new URL("/?checkout=cancelled", siteUrl).href,
            reference_number: referenceNumber,
            send_email_receipt: true
          }
        }
      }),
      signal: AbortSignal.timeout(15000)
    });
  } catch (error) {
    console.error("PayMongo request failed:", error.message);
    sendJson(response, 502, { error: "Could not reach PayMongo. Please try again." });
    return;
  }

  let result;
  try {
    result = await providerResponse.json();
  } catch {
    result = null;
  }
  const checkoutUrl = result?.data?.attributes?.checkout_url;
  if (!providerResponse.ok || typeof checkoutUrl !== "string") {
    const details = result?.errors?.map(item => item.detail || item.code).filter(Boolean).join("; ");
    console.error(`PayMongo rejected checkout (${providerResponse.status}):`, details || "No details returned");
    sendJson(response, 502, {
      error: `PayMongo could not create checkout (${providerResponse.status}). Check your account and activated payment methods.`
    });
    return;
  }

  let parsedCheckoutUrl;
  try {
    parsedCheckoutUrl = new URL(checkoutUrl);
  } catch {
    parsedCheckoutUrl = null;
  }
  if (!parsedCheckoutUrl || parsedCheckoutUrl.protocol !== "https:" || parsedCheckoutUrl.hostname !== "checkout.paymongo.com") {
    sendJson(response, 502, { error: "PayMongo returned an invalid checkout address." });
    return;
  }

  sendJson(response, 200, { checkoutUrl, referenceNumber });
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

createServer(async (request, response) => {
  const url = new URL(request.url, `http://${request.headers.host || "localhost"}`);
  if (request.method === "POST" && url.pathname === "/api/checkout-sessions") {
    if (!request.headers["content-type"]?.includes("application/json")) {
      sendJson(response, 415, { error: "Expected an application/json request." });
      return;
    }
    await createCheckout(request, response);
    return;
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { Allow: "GET, HEAD, POST" }).end("Method not allowed");
    return;
  }
  await serveFile(request, response, url.pathname);
}).listen(port, () => {
  console.log(`Pamana is available at http://localhost:${port}`);
});
