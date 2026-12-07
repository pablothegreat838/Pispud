import {
  createSession,
  expiredSessionCookie,
  hasValidSession,
  isSameOrigin,
  loginPage,
  passwordMatches,
  sessionCookie,
} from "./_utils/auth.js";

const json = (body, status, headers = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...headers },
  });

export async function onRequest(context) {
  const { request, env } = context;
  if (request.method === "GET") {
    if (await hasValidSession(request, env)) {
      const asset = await context.next();
      const headers = new Headers(asset.headers);
      headers.set("Cache-Control", "private, no-store");
      return new Response(asset.body, {
        status: asset.status,
        statusText: asset.statusText,
        headers,
      });
    }
    return new Response(loginPage, {
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
    });
  }

  if (request.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, POST" } });
  }
  if (!isSameOrigin(request)) return json({ error: "Request rejected." }, 403);
  if (Number(request.headers.get("Content-Length") || 0) > 1024) {
    return json({ error: "Request is too large." }, 413);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Enter the access password and try again." }, 400);
  }
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    typeof body.password !== "string" ||
    body.password.length > 200
  ) {
    return json({ error: "Enter the access password and try again." }, 400);
  }

  try {
    if (!(await passwordMatches(body.password, env))) {
      return json({ error: "That password didn't match. Try again." }, 401);
    }
    const token = await createSession(env);
    return json({ success: true }, 200, {
      "Cache-Control": "no-store",
      "Set-Cookie": sessionCookie(token),
    });
  } catch (error) {
    console.error("OS panel authentication configuration error.", error);
    return json({ error: "Panel authentication is not configured. Contact the site owner." }, 503);
  }
}

export async function onRequestDelete({ request }) {
  if (!isSameOrigin(request)) return new Response("Request rejected.", { status: 403 });
  return new Response(null, {
    status: 204,
    headers: { "Set-Cookie": expiredSessionCookie, "Cache-Control": "no-store" },
  });
}
