import { hasValidSession, isSameOrigin } from "../_utils/auth.js";

const response = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });

function validRelease(value) {
  if (
    !value ||
    !["PiSpud OS", "PiSpud Imager"].includes(value.product) ||
    typeof value.version !== "string" ||
    !/^[a-zA-Z0-9][a-zA-Z0-9.+_-]{0,39}$/.test(value.version) ||
    typeof value.notes !== "string" ||
    value.notes.length > 1500 ||
    typeof value.url !== "string" ||
    value.url.length > 500
  ) {
    return false;
  }
  if (!value.url) return true;
  try {
    return new URL(value.url).protocol === "https:";
  } catch {
    return false;
  }
}

export async function onRequest({ request, env }) {
  if (request.method === "GET") {
    if (!env.UPDATES) return response([]);
    try {
      return response((await env.UPDATES.get("releases", "json")) || []);
    } catch (error) {
      console.error("Could not read published releases.", error);
      return response({ error: "Could not load published releases." }, 503);
    }
  }
  if (request.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, POST" } });
  }
  if (!isSameOrigin(request)) return response({ error: "Request rejected." }, 403);
  if (!(await hasValidSession(request, env))) return response({ error: "Sign in to manage releases." }, 401);
  if (!env.UPDATES) return response({ error: "Create and bind the Cloudflare KV namespace named UPDATES first." }, 503);

  try {
    if (Number(request.headers.get("Content-Length") || 0) > 3000) {
      return response({ error: "Release information is too large." }, 413);
    }
    const release = await request.json();
    if (!validRelease(release)) {
      return response({ error: "Check the product, version, HTTPS download link, and release notes." }, 400);
    }
    const releases = (await env.UPDATES.get("releases", "json")) || [];
    if (!Array.isArray(releases)) throw new Error("The saved release list is invalid.");
    const updated = [
      { ...release, publishedAt: new Date().toISOString() },
      ...releases.filter((item) => item.product !== release.product || item.version !== release.version),
    ].slice(0, 50);
    await env.UPDATES.put("releases", JSON.stringify(updated));
    return response({ success: true, releases: updated });
  } catch (error) {
    console.error("Could not publish release information.", error);
    return response({ error: "Could not publish release information. Check the KV binding and try again." }, 503);
  }
}
