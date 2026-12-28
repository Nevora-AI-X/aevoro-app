// Online payment for aevoroscience.com, with Stripe's own payment page.
// - The website posts the cart. This checks it, opens an order and answers with the address of Stripe's payment page.
// - Stripe posts to the same address (a webhook) when a payment succeeds, fails or is abandoned. Only that marks an order as
//   paid and emails AEVORO, because a customer may pay and never come back to the website.
// Prices are decided here, never by the browser. When a price changes, change CATALOG here and P in the website's index.html.
// Deployed with "Verify JWT" off. Secrets to set: STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET; also
// ENQUIRY_SMTP_PASSWORD, which the "enquiry" function already uses.
import nodemailer from "npm:nodemailer@7.0.11";
import Stripe from "npm:stripe@23.4.0";

const env = (name: string, fallback = "") => Deno.env.get(name) || fallback;
const MAILBOX = env("ENQUIRY_MAILBOX", "info@aevoroscience.com");
const HOST = env("ENQUIRY_SMTP_HOST", "mail.spacemail.com");
const PORT = Number(env("ENQUIRY_SMTP_PORT", "465")); // Supabase blocks ports 25 and 587
const ORIGINS = env("ENQUIRY_ORIGINS", "https://aevoroscience.com,https://www.aevoroscience.com").split(",");
const SITE = "https://aevoroscience.com";
// Delivery: one flat fee in ringgit within Malaysia, and one for the countries in SHOP_ABROAD_TO (two-letter codes, "SG,BN").
// Delivery abroad stays closed until both its fee and its countries are set. The fees are also in SHIP in the website's index.html.
const FEE = env("SHOP_SHIPPING_RM", "12"), ABROAD_FEE = env("SHOP_ABROAD_RM"), ABROAD_TO = env("SHOP_ABROAD_TO");
type Country = Stripe.Checkout.SessionCreateParams.ShippingAddressCollection.AllowedCountry;

type Product = { name: string; price: number; bulk?: { from: number; price: number }; codeRate?: number };
// Prices in sen.
const CATALOG: Record<string, Product> = {
  v1: { name: "VYRA", price: 198000, codeRate: 0.06 },
  v2: { name: "VYRA Cartridge", price: 2500, bulk: { from: 20, price: 1500 } },
};
const MAX = 9999; // of one product, as on the website
const MOST = 99_999_999; // sen: the most Stripe takes in one payment

type Item = { id: string; name: string; quantity: number; unit: number };

/** The cart as order lines at our prices, or null if it isn't a cart we can sell. */
function priced(cart: unknown, withCode: boolean): Item[] | null {
  if (!cart || typeof cart !== "object" || Array.isArray(cart)) return null;
  const items: Item[] = [];
  for (const [id, quantity] of Object.entries(cart)) {
    const p = Object.hasOwn(CATALOG, id) ? CATALOG[id] : undefined;
    if (!p || !Number.isInteger(quantity) || quantity < 1 || quantity > MAX) return null;
    const each = p.bulk && quantity >= p.bulk.from ? p.bulk.price : p.price;
    items.push({ id, name: p.name, quantity, unit: withCode && p.codeRate ? Math.round(each * (1 - p.codeRate)) : each });
  }
  return items.length ? items : null;
}

const rm = (sen: number) => `RM${(sen / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}`;

/** Calls a database function that only the server may run. */
async function rpc(name: string, args: Record<string, unknown> = {}) {
  const keys = JSON.parse(env("SUPABASE_SECRET_KEYS", "{}"));
  const key = keys.default ?? env("SUPABASE_SERVICE_ROLE_KEY");
  const headers: Record<string, string> = { apikey: key, "content-type": "application/json" };
  if (key.startsWith("ey")) headers.authorization = `Bearer ${key}`; // older keys are sent both ways
  const r = await fetch(`${env("SUPABASE_URL")}/rest/v1/rpc/${name}`, { method: "POST", headers, body: JSON.stringify(args) });
  if (!r.ok) throw new Error(`${name} failed: ${r.status}`);
  const text = await r.text();
  return text ? JSON.parse(text) : null;
}

const stripe = () => new Stripe(env("STRIPE_SECRET_KEY"), { apiVersion: "2026-12-16.endive", httpClient: Stripe.createFetchHttpClient() });

/** What went wrong, without anything about the customer. */
const reason = (e: unknown) => (e instanceof Error ? e.message.replace(/\S+@\S+/g, "[address]") : "unknown error");

async function pay(req: Request): Promise<Response> {
  const origin = req.headers.get("origin") ?? "";
  const headers: Record<string, string> = { "content-type": "application/json", vary: "Origin" };
  if (ORIGINS.includes(origin)) {
    headers["access-control-allow-origin"] = origin;
    headers["access-control-allow-headers"] = "content-type";
    headers["access-control-allow-methods"] = "POST";
  }
  const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers });

  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return answer(405, { error: "method" });
  if (!ORIGINS.includes(origin)) return answer(403, { error: "origin" });

  const raw = await req.text();
  if (raw.length > 5_000) return answer(413, { error: "too_long" });
  let input: { items?: unknown; code?: unknown; abroad?: unknown };
  try {
    input = JSON.parse(raw);
    if (!input || typeof input !== "object") throw 0;
  } catch {
    return answer(400, { error: "format" });
  }
  let code = typeof input.code === "string" ? input.code.trim().toUpperCase() : "";
  if (code && !/^[A-Z0-9-]{4,20}$/.test(code)) return answer(409, { error: "code_unknown" });
  // A code only lowers the price of some products. Without one of those in the cart it isn't used up.
  if (code && input.items && typeof input.items === "object" && !Object.keys(input.items).some((id) => Object.hasOwn(CATALOG, id) && CATALOG[id].codeRate)) code = "";

  const items = priced(input.items, !!code);
  if (!items) return answer(400, { error: "items" });
  const goods = items.reduce((sum, i) => sum + i.unit * i.quantity, 0);

  const abroad = input.abroad === true;
  if (abroad && (!ABROAD_FEE || !ABROAD_TO)) return answer(400, { error: "abroad" });
  const shipping = Math.round(Number(abroad ? ABROAD_FEE : FEE) * 100);
  if (!(shipping >= 0) || !env("STRIPE_SECRET_KEY")) {
    console.error("Checkout: STRIPE_SECRET_KEY is not set, or a delivery fee is not a number");
    return answer(503, { error: "closed" });
  }
  if (goods + shipping > MOST) return answer(400, { error: "too_much" });

  let order: { id: string; number: number } | undefined;
  try {
    const start = () => rpc("shop_order_start", { p_items: items, p_goods: goods, p_shipping: shipping, p_code: code || null });
    let opened = await start();
    if (opened.problem === "code_open") {
      // They went back from the payment page and are trying again. Close the earlier page, so that the code can't be used twice.
      if (!opened.session) return answer(429, { error: "busy" });
      try {
        await stripe().checkout.sessions.expire(opened.session);
      } catch {
        const earlier = await stripe().checkout.sessions.retrieve(opened.session);
        if (earlier.status !== "expired") return answer(409, { error: "code_used" }); // paid, or being paid
      }
      await rpc("shop_order_close", { p_id: opened.id });
      opened = await start();
    }
    if (opened.problem === "busy" || opened.problem === "code_open") return answer(429, { error: "busy" });
    if (opened.problem) return answer(409, { error: opened.problem });
    order = opened as { id: string; number: number };

    const session = await stripe().checkout.sessions.create({
      mode: "payment",
      ui_mode: "hosted_page",
      origin_context: "web",
      line_items: items.map((i) => ({
        quantity: i.quantity,
        price_data: {
          currency: "myr",
          unit_amount: i.unit,
          product_data: { name: i.name, ...(code && CATALOG[i.id].codeRate ? { description: "Newsletter price, 6% off" } : {}) },
        },
      })),
      shipping_address_collection: { allowed_countries: (abroad ? ABROAD_TO.split(",") : ["MY"]) as Country[] },
      ...(abroad ? { custom_text: { shipping_address: { message: "We do not provide customs clearance. Clearing customs, and any duties or import taxes in your country, are for you to arrange and pay." } } } : {}),
      shipping_options: [{ shipping_rate_data: { type: "fixed_amount", display_name: abroad ? "Delivery outside Malaysia" : "Delivery in Malaysia", fixed_amount: { amount: shipping, currency: "myr" } } }],
      phone_number_collection: { enabled: true }, // for the courier
      adaptive_pricing: { enabled: false }, // always charge the ringgit price shown on the website
      client_reference_id: String(order.number),
      metadata: { order_id: order.id },
      payment_intent_data: { description: `AEVORO order ${order.number}`, metadata: { order_id: order.id } },
      integration_identifier: "aevoro_website_cart_qhvmtzkr",
      expires_at: Math.floor(Date.now() / 1000) + 31 * 60, // Stripe's shortest is 30 minutes
      success_url: `${SITE}/#paid`,
      cancel_url: `${SITE}/#cart`,
    }, { idempotencyKey: order.id });
    await rpc("shop_order_session", { p_id: order.id, p_session: session.id });
    return answer(200, { url: session.url });
  } catch (e) {
    console.error("Checkout:", reason(e));
    if (order) await rpc("shop_order_close", { p_id: order.id }).catch(() => {});
    return answer(502, { error: "not_opened" });
  }
}

async function tellMailbox(paid: { number: number; items: Item[]; goods: number; shipping: number; code: string | null; earlier: string | null }, session: Stripe.Checkout.Session) {
  const payment = typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id;
  const expected = paid.goods + paid.shipping;
  const text = [
    `${session.livemode ? "" : "TEST ORDER: no real money was paid. Do not send anything.\n\n"}Order ${paid.number} is paid.`,
    "",
    ...paid.items.map((i) => `${i.quantity} x ${i.name} at ${rm(i.unit)} each: ${rm(i.unit * i.quantity)}`),
    `Delivery: ${rm(paid.shipping)}`,
    `Total paid: ${rm(session.amount_total ?? 0)}`,
    ...(session.amount_total === expected ? [] : [`CHECK THIS ORDER: we expected ${rm(expected)}.`]),
    ...(paid.code ? ["", `Newsletter code ${paid.code} was used.${paid.earlier ? " It also came with an earlier order list by email. The discount is for a first order only, so check that list." : ""}`] : []),
    "",
    "The customer's name, address, phone and email are in Stripe:",
    `https://dashboard.stripe.com/${session.livemode ? "" : "test/"}payments/${payment}`,
  ].join("\n");
  await nodemailer.createTransport({
    host: HOST,
    port: PORT,
    secure: PORT === 465,
    auth: env("ENQUIRY_SMTP_PASSWORD") ? { user: MAILBOX, pass: env("ENQUIRY_SMTP_PASSWORD") } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  }).sendMail({ from: { name: "AEVORO website", address: MAILBOX }, to: MAILBOX, subject: `${session.livemode ? "" : "TEST "}Order ${paid.number} paid: ${rm(session.amount_total ?? 0)}`, text });
}

async function fromStripe(req: Request, signature: string): Promise<Response> {
  const done = (status: number) => new Response(null, { status });
  let event: Stripe.Event;
  try {
    if (!env("STRIPE_WEBHOOK_SECRET")) throw new Error("STRIPE_WEBHOOK_SECRET is not set");
    event = await stripe().webhooks.constructEventAsync(await req.text(), signature, env("STRIPE_WEBHOOK_SECRET"), undefined, Stripe.createSubtleCryptoProvider());
  } catch (e) {
    console.error("Webhook refused:", reason(e));
    return done(400);
  }
  try {
    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded": {
        const session = event.data.object, id = session.metadata?.order_id;
        if (!id || session.payment_status === "unpaid") break; // not from here, or the bank hasn't confirmed yet
        const paid = await rpc("shop_order_paid", { p_id: id, p_session: session.id });
        if (!paid) throw new Error(`a payment came for order ${id}, which doesn't match`); // Stripe shows it as failed and tries again
        if (paid.notify) {
          await tellMailbox(paid, session);
          await rpc("shop_order_notified", { p_id: id });
        }
        break;
      }
      case "checkout.session.async_payment_failed":
      case "checkout.session.expired": {
        const id = event.data.object.metadata?.order_id;
        if (id) await rpc("shop_order_close", { p_id: id });
        break;
      }
    }
    return done(200);
  } catch (e) {
    // Stripe sends it again later.
    console.error("Webhook:", reason(e));
    return done(500);
  }
}

Deno.serve((req) => {
  const signature = req.headers.get("stripe-signature");
  return req.method === "POST" && signature ? fromStripe(req, signature) : pay(req);
});
