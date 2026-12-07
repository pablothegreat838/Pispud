const encoder = new TextEncoder();
const cookieName = "pispud_panel";
const sessionDuration = 8 * 60 * 60;

function bytesToBase64Url(bytes) {
  let binary = "";
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function base64UrlToBytes(value) {
  const base64 = value.replaceAll("-", "+").replaceAll("_", "/");
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
  const binary = atob(padded);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function sign(value, secret) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(value)));
}

function safeEqual(left, right) {
  const leftBytes = encoder.encode(left);
  const rightBytes = encoder.encode(right);
  let difference = leftBytes.length ^ rightBytes.length;
  const length = Math.max(leftBytes.length, rightBytes.length);
  for (let index = 0; index < length; index += 1) {
    difference |= (leftBytes[index] || 0) ^ (rightBytes[index] || 0);
  }
  return difference === 0;
}

export async function passwordMatches(input, env) {
  if (typeof env.OS_PANEL_PASSWORD !== "string" || !env.OS_PANEL_PASSWORD) {
    throw new Error("The OS_PANEL_PASSWORD secret is not configured.");
  }
  return safeEqual(input, env.OS_PANEL_PASSWORD);
}

export async function createSession(env) {
  if (typeof env.SESSION_SECRET !== "string" || env.SESSION_SECRET.length < 32) {
    throw new Error("SESSION_SECRET must be configured with at least 32 characters.");
  }
  const expiresAt = Math.floor(Date.now() / 1000) + sessionDuration;
  const payload = String(expiresAt);
  const signature = bytesToBase64Url(await sign(payload, env.SESSION_SECRET));
  return `${payload}.${signature}`;
}

export async function hasValidSession(request, env) {
  const cookieHeader = request.headers.get("Cookie") || "";
  const cookie = cookieHeader
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${cookieName}=`));
  if (!cookie || typeof env.SESSION_SECRET !== "string" || env.SESSION_SECRET.length < 32) {
    return false;
  }

  const [expiresAt, signature, extra] = cookie.slice(cookieName.length + 1).split(".");
  if (!expiresAt || !signature || extra || !/^\d+$/.test(expiresAt)) return false;
  if (Number(expiresAt) <= Math.floor(Date.now() / 1000)) return false;

  try {
    const expected = await sign(expiresAt, env.SESSION_SECRET);
    return safeEqual(bytesToBase64Url(base64UrlToBytes(signature)), bytesToBase64Url(expected));
  } catch {
    return false;
  }
}

export async function servePanelPage(context) {
  const { request, env } = context;
  if (request.method !== "GET") {
    return new Response("Method not allowed", { status: 405, headers: { Allow: "GET" } });
  }
  if (!(await hasValidSession(request, env))) {
    return new Response(loginPage, {
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
  const asset = await context.next();
  const headers = new Headers(asset.headers);
  headers.set("Cache-Control", "private, no-store");
  return new Response(asset.body, {
    status: asset.status,
    statusText: asset.statusText,
    headers,
  });
}

export const sessionCookie = (value) =>
  `${cookieName}=${value}; Path=/; Max-Age=${sessionDuration}; HttpOnly; Secure; SameSite=Strict`;

export const expiredSessionCookie =
  `${cookieName}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict`;

export function isSameOrigin(request) {
  const origin = request.headers.get("Origin");
  if (!origin) return true;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

export const loginPage = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#111511"><link rel="icon" type="image/svg+xml" href="./potato-icon.svg"><link rel="stylesheet" href="./styles.css"><title>Sign in — PiSpud</title></head>
<body class="login-page"><main class="login-card"><a class="login-brand" href="./"><img src="./potato-icon.svg" alt="">PiSpud OS</a><p class="eyebrow">PRIVATE WORKSPACE</p><h1>Welcome back.</h1><p>Enter your access password to open the PiSpud control panel.</p><form id="login-form"><label for="password">Password<input id="password" name="password" type="password" autocomplete="current-password" required autofocus></label><button class="button button-primary" type="submit">Unlock control panel <span aria-hidden="true">→</span></button><p id="login-error" class="login-error" aria-live="polite"></p></form></main>
<script>
document.querySelector("#login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = event.currentTarget.querySelector("button");
  const error = document.querySelector("#login-error");
  button.disabled = true;
  error.textContent = "";
  try {
    const response = await fetch("./os-panel.html", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: document.querySelector("#password").value }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Sign in failed.");
    location.reload();
  } catch (cause) {
    error.textContent = cause.message || "Unable to sign in. Please try again.";
  } finally {
    button.disabled = false;
  }
});
</script></body></html>`;
