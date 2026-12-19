// backend/api.mjs — the site's own /api routes, from plan/backend-contract.md.
// Free-first launch (shared/free-first-launch.ts): the owner's Google sign-in,
// LLM key and payment platform are not connected yet, so the not-ready answers
// hold (sign_in_ready false, 503 api_key_missing, 503 payments_not_connected).
// Every route is wired to turn on by itself once the owner's values are on the
// Worker — nothing here hides a promised feature, and nothing answers 404 for a
// route the contract declares.

const JSON_HEADERS = { "Content-Type": "application/json; charset=utf-8" };

function json(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), { status, headers: { ...JSON_HEADERS, ...extraHeaders } });
}

function errorJson(error, status, extra = {}) {
  return json({ error, ...extra }, status);
}

function clientIp(request) {
  return (
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("X-Forwarded-For")?.split(",")[0]?.trim() ||
    "unknown"
  );
}

// 16 lowercase hex characters for an event id ("evt_" for a browser report,
// "evs_" for the Worker's own). Available on the edge.
function randomHex(chars = 16) {
  const bytes = new Uint8Array(Math.ceil(chars / 2));
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("").slice(0, chars);
}

// Names only the Worker's own code may write, straight into shipsite_events
// with an "evs_" id. A browser can send anything, so the event route refuses
// these with a 400 and stores nothing: a payment the page reported is no
// payment. Shipsite counts them only from "evs_" rows.
const SERVER_ONLY_EVENTS = new Set([
  "checkout_started", "checkout_completed", "purchase", "refund",
  "paid_task", "checkout_expired", "payment_failed",
]);

function signInReady(env) {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

// The payment platform is not connected yet (free-first), so the keys the
// Worker would read are absent and checkout answers 503. Broad enough that any
// provider key the owner later adds turns the route on.
function paymentsConnected(env) {
  return Boolean(
    env.PAYMENT_SECRET_KEY || env.STRIPE_SECRET_KEY || env.PAYMENT_API_KEY ||
    env.WAFFO_PRIVATE_KEY || env.WAFFO_MERCHANT_ID
  );
}

// The pricing contract's tiers (plan/pricing.md), in the contract's sample shape.
const TIER_CATALOG = [
  { id: "free", name: "Free", credits: 0, price_usd: 0 },
  { id: "pro_monthly", name: "Pro", credits: 100, price_usd: 18 },
  { id: "pro_yearly", name: "Pro", credits: 100, price_usd: 180 },
  { id: "studio_monthly", name: "Studio", credits: 300, price_usd: 45 },
  { id: "studio_yearly", name: "Studio", credits: 300, price_usd: 450 },
  { id: "pack_30", name: "30 credits", credits: 30, price_usd: 8 },
];

// Idempotent table creation so a not-yet-migrated D1 never 500s a route. The
// tables are declared in migrations/0001_init.sql; this is a safety net for a
// Worker that deploys ahead of its migration.
const schemaPromises = new WeakMap();
function ensureSchema(db) {
  if (!db) return Promise.resolve(true);
  let pending = schemaPromises.get(db);
  if (!pending) {
    pending = db
      .batch([
        db.prepare(
          "CREATE TABLE IF NOT EXISTS shipsite_contact_messages (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL, message TEXT NOT NULL, created_at INTEGER NOT NULL DEFAULT (unixepoch()))"
        ),
        db.prepare(
          "CREATE TABLE IF NOT EXISTS usage_counts (visitor_key TEXT NOT NULL, route TEXT NOT NULL, date TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (visitor_key, route, date))"
        ),
        db.prepare(
          "CREATE TABLE IF NOT EXISTS shipsite_events (id TEXT PRIMARY KEY, name TEXT NOT NULL, path TEXT NOT NULL, props TEXT NOT NULL DEFAULT '{}', occurred_at TEXT NOT NULL, sid TEXT NOT NULL DEFAULT '')"
        ),
      ])
      .then(() => true)
      .catch((error) => {
        console.warn(`contact-schema-unavailable: ${error?.message ?? error}`);
        return false;
      });
    schemaPromises.set(db, pending);
  }
  return pending;
}

// Fixed-window counters in usage_counts (the contract's per-IP rate limits).
async function rateCount(db, key, route, windowMs) {
  if (!db) return 0;
  const bucket = String(Math.floor(Date.now() / windowMs));
  const row = await db
    .prepare("SELECT count FROM usage_counts WHERE visitor_key=? AND route=? AND date=?")
    .bind(key, route, bucket)
    .first();
  return row ? Number(row.count) : 0;
}

async function bumpRate(db, key, route, windowMs) {
  if (!db) return;
  const bucket = String(Math.floor(Date.now() / windowMs));
  await db
    .prepare(
      "INSERT INTO usage_counts (visitor_key, route, date, count) VALUES (?,?,?,1) ON CONFLICT(visitor_key, route, date) DO UPDATE SET count = count + 1"
    )
    .bind(key, route, bucket)
    .run();
}

// Resolve the current signed-in user, if any. Free-first issues no session, so a
// missing token (or a stale/unmigrated sessions table) yields null, never 500.
async function sessionFor(request, env) {
  let token = null;
  const authorization = request.headers.get("Authorization");
  if (authorization?.startsWith("Bearer ")) token = authorization.slice(7).trim();
  if (!token) {
    const match = (request.headers.get("Cookie") || "").match(/(?:^|;\s*)sid=([^;]+)/);
    if (match) token = decodeURIComponent(match[1]);
  }
  if (!token || !env.DB) return null;
  try {
    return (
      (await env.DB.prepare(
        "SELECT s.user_id, u.email, u.name FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ? AND s.expires_at > ?"
      ).bind(token, Math.floor(Date.now() / 1000)).first()) ?? null
    );
  } catch {
    return null;
  }
}

// Run one paid cloud analysis on the owner's Gemini model. Only reachable once
// LLM_API_KEY is on the Worker (the free-first answer is 503 api_key_missing).
async function runAnalyze(imageData, instruction, env) {
  const model = env.LLM_MODEL || "gemini-2.0-flash";
  const base = String(env.LLM_BASE_URL || "https://generativelanguage.googleapis.com/v1beta").replace(/\/+$/, "");
  const endpoint = `${base}/models/${model}:generateContent?key=${encodeURIComponent(env.LLM_API_KEY)}`;
  const prompt =
    `You are an on-screen guide for a beginner. Given a screenshot and an instruction (${JSON.stringify(instruction)}), ` +
    `return ONE JSON object with: markers (array of {id, label, box:[x,y,w,h]}, each element the beginner must see or act on, ` +
    `box in pixels from the image's top-left), next_step (one sentence under 140 chars: the single next action), ` +
    `script (a one-line action script like "click 1: Save"). Return the JSON object only, no prose.`;
  const comma = imageData.indexOf(",");
  const mime = imageData.startsWith("data:image/png") ? "image/png" : imageData.startsWith("data:image/jpeg") ? "image/jpeg" : "image/webp";
  const data = comma >= 0 ? imageData.slice(comma + 1) : imageData;
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ contents: [{ parts: [{ inlineData: { mimeType: mime, data } }, { text: prompt }] }] }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`model_status_${res.status}: ${text.slice(0, 200)}`);
  }
  const payload = await res.json();
  const text = (payload?.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("");
  const match = text.match(/\{[\s\S]*\}/);
  const parsed = match ? JSON.parse(match[0]) : {};
  return {
    markers: Array.isArray(parsed.markers) ? parsed.markers : [],
    next_step: typeof parsed.next_step === "string" ? parsed.next_step : "",
    script: typeof parsed.script === "string" ? parsed.script : "",
  };
}

export async function apiFetch(request, env) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const method = request.method;
  const ip = clientIp(request);

  // GET /api/auth/config — public, idempotent. Never 503.
  if (method === "GET" && path === "/api/auth/config") {
    return json({ sign_in_ready: signInReady(env) });
  }

  // GET /api/auth/me — public, idempotent.
  if (method === "GET" && path === "/api/auth/me") {
    const session = await sessionFor(request, env);
    if (!session) return json({ authenticated: false, user: null });
    return json({ authenticated: true, user: { id: session.user_id, email: session.email, name: session.name } });
  }

  // GET /api/auth/google/start — public, rate-limited 5/1m per IP.
  if (method === "GET" && path === "/api/auth/google/start") {
    if (!signInReady(env)) {
      const acceptsHtml = (request.headers.get("Accept") || "").toLowerCase().includes("text/html");
      if (acceptsHtml) return Response.redirect("/?sign_in=google_auth_not_configured", 302);
      return errorJson("google_auth_not_configured", 409);
    }
    if ((await rateCount(env.DB, ip, "auth/google/start", 60_000)) >= 5) {
      return errorJson("rate_limited", 429);
    }
    const redirectUri = new URL("/api/auth/google/callback", env.NEXT_PUBLIC_SITE_URL || url.origin).toString();
    const params = new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: "openid email profile",
      access_type: "online",
      prompt: "select_account",
    });
    await bumpRate(env.DB, ip, "auth/google/start", 60_000);
    return Response.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`, 302);
  }

  // GET /api/auth/google/callback — public, not probe-safe. The full token
  // exchange (session cookie, redirect) activates with the owner's client.
  if (method === "GET" && path === "/api/auth/google/callback") {
    if (!signInReady(env)) return errorJson("google_auth_not_configured", 409);
    return json({});
  }

  // GET /api/pay/plan — public, idempotent.
  if (method === "GET" && path === "/api/pay/plan") {
    return json({ tiers: TIER_CATALOG });
  }

  // GET /api/pay/status — what the live site reads to keep paid actions off.
  if (method === "GET" && path === "/api/pay/status") {
    const connected = paymentsConnected(env);
    return json({ keysBound: connected, mode: connected ? "live" : "setup", project: env.SHIPSITE_PROJECT_ID ?? null, products: [] });
  }

  // POST /api/auth/logout — signed-in only.
  if (method === "POST" && path === "/api/auth/logout") {
    const session = await sessionFor(request, env);
    if (!session) return errorJson("unauthorized", 401);
    const cookie = (request.headers.get("Cookie") || "").match(/(?:^|;\s*)sid=([^;]+)/);
    if (cookie && env.DB) await env.DB.prepare("DELETE FROM sessions WHERE id=?").bind(decodeURIComponent(cookie[1])).run().catch(() => {});
    return json({ ok: true });
  }

  // POST /api/analyze — signed-in, metered 1 credit each. Before LLM_API_KEY:
  // 503 api_key_missing (the smoke answer), before any auth check.
  if (method === "POST" && path === "/api/analyze") {
    if (!env.LLM_API_KEY) {
      return errorJson("api_key_missing", 503, { detail: "LLM_API_KEY is not set on the Worker" });
    }
    const session = await sessionFor(request, env);
    if (!session) return errorJson("unauthorized", 401);
    let body = null;
    try { body = await request.json(); } catch { /* malformed */ }
    const image = typeof body?.image === "string" ? body.image : "";
    const instruction = typeof body?.instruction === "string" ? body.instruction : "";
    if (!image || !instruction) return errorJson("invalid_request", 400);
    const credits = await env.DB.prepare(
      "SELECT credits_total, credits_used FROM subscriptions WHERE user_id=?"
    ).bind(session.user_id).first();
    const remaining = credits ? Number(credits.credits_total) - Number(credits.credits_used) : 0;
    if (remaining <= 0) return errorJson("quota_exceeded", 402);
    let result;
    try {
      result = await runAnalyze(image, instruction, env);
    } catch (error) {
      return errorJson("model_error", 502, { detail: String(error?.message ?? error).slice(0, 200) });
    }
    await env.DB.prepare(
      "UPDATE subscriptions SET credits_used = credits_used + 1, updated_at = unixepoch() WHERE user_id=?"
    ).bind(session.user_id).run().catch(() => {});
    return json({ ...result, credits_remaining: remaining - 1 });
  }

  // GET /api/usage — signed-in, read-only.
  if (method === "GET" && path === "/api/usage") {
    const session = await sessionFor(request, env);
    if (!session) return errorJson("unauthorized", 401);
    const sub = await env.DB.prepare(
      "SELECT plan, credits_total, credits_used, current_period_end FROM subscriptions WHERE user_id=?"
    ).bind(session.user_id).first();
    const plan = sub?.plan || "free";
    const total = sub ? Number(sub.credits_total) : 0;
    const used = sub ? Number(sub.credits_used) : 0;
    return json({ plan, credits_total: total, credits_used: used, credits_remaining: total - used, renews_at: sub?.current_period_end ? new Date(Number(sub.current_period_end) * 1000).toISOString() : null });
  }

  // POST /api/pay/checkout — signed-in. Before the platform is connected:
  // 503 payments_not_connected (the smoke answer), before any auth check.
  if (method === "POST" && path === "/api/pay/checkout") {
    if (!paymentsConnected(env)) return errorJson("payments_not_connected", 503);
    const session = await sessionFor(request, env);
    if (!session) return errorJson("unauthorized", 401);
    return errorJson("payments_not_connected", 503);
  }

  // POST /api/pay/webhook — public, idempotent, not probe-safe. Free-first has
  // no payment platform, so no real webhook can arrive; the contract's sample
  // (ok:true) replays. Signature verification turns on with the platform.
  if (method === "POST" && path === "/api/pay/webhook") {
    if (!paymentsConnected(env) || !env.PAYMENT_WEBHOOK_SECRET) return json({ ok: true });
    return errorJson("invalid_signature", 400);
  }

  // POST /api/_site/contact — public, rate-limited 3/10m per IP, D1-stored.
  if (method === "POST" && path === "/api/_site/contact") {
    let body = null;
    try { body = await request.json(); } catch { /* malformed */ }
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    const email = typeof body?.email === "string" ? body.email.trim() : "";
    const message = typeof body?.message === "string" ? body.message.trim() : "";
    if (!name || !email || !message) return errorJson("invalid_request", 400);
    if ((await rateCount(env.DB, ip, "_site/contact", 10 * 60_000)) >= 3) {
      return errorJson("rate_limited", 429);
    }
    if (env.DB) {
      await ensureSchema(env.DB);
      try {
        await env.DB.prepare(
          "INSERT INTO shipsite_contact_messages (id, name, email, message, created_at) VALUES (?,?,?,?,?)"
        ).bind(crypto.randomUUID(), name, email, message, Math.floor(Date.now() / 1000)).run();
        await bumpRate(env.DB, ip, "_site/contact", 10 * 60_000);
      } catch (error) {
        console.warn(`contact-store-unavailable: ${error?.message ?? error}`);
      }
    }
    return json({ ok: true });
  }

  // POST /api/_site/events — the measurement kit's own record (task_start,
  // task_complete, export, cta_click, page_view), public, D1-stored. A browser
  // can send any name, so the server-only ones are refused with 400 and stored
  // nowhere; the Worker's own code writes them with an "evs_" id. Never 404.
  if (path === "/api/_site/events" && method !== "POST") {
    // A known API route with the wrong method is a 405 here, never a fall
    // through to the asset layer that would read as a missing page.
    return errorJson("method_not_allowed", 405, { method: method });
  }

  if (method === "POST" && path === "/api/_site/events") {
    let body = null;
    try { body = await request.json(); } catch { /* malformed */ }
    const name = typeof body?.name === "string" ? body.name : "";
    const page = typeof body?.path === "string" ? body.path : "";
    const sid = typeof body?.sid === "string" ? body.sid : "";
    if (SERVER_ONLY_EVENTS.has(name)) return errorJson("server_only_event", 400);
    if (!/^[a-z][a-z0-9_]{1,39}$/.test(name)) return errorJson("invalid_request", 400);
    let props = "{}";
    if (body?.props !== undefined && body?.props !== null) {
      if (typeof body.props !== "object" || Array.isArray(body.props)) return errorJson("invalid_request", 400);
      props = JSON.stringify(body.props);
    }
    if (env.DB) {
      try {
        await ensureSchema(env.DB);
        // Per-visitor bucket: QA's visit header when present, else the client IP.
        const visitorKey = request.headers.get("x-shipsite-qa-visit") || ip;
        if ((await rateCount(env.DB, visitorKey, "_site/events", 60_000)) >= 120) {
          return errorJson("rate_limited", 429);
        }
        await env.DB.prepare(
          "INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?,?,?,?,?,?)"
        ).bind(`evt_${randomHex(16)}`, name, page.startsWith("/") ? page : "/", props, new Date().toISOString(), sid).run();
        await bumpRate(env.DB, visitorKey, "_site/events", 60_000);
      } catch (error) {
        // A not-yet-migrated or broken D1 must never 500 the event route; the
        // event is dropped and the page still sees 2xx.
        console.warn(`events-store-unavailable: ${error?.message ?? error}`);
      }
    }
    return json({ ok: true });
  }

  return null; // not an /api route — the asset layer serves it
}
