import { hasValidSession, isSameOrigin } from "../_utils/auth.js";

const defaults = {
  title: "Documentation",
  intro: "A straightforward guide to getting started with PiSpud OS.",
  installIntro:
    "The current Imager image is a design preview. Use these steps to prepare your setup; a bootable PiSpud OS release will be announced here when it's ready.",
  steps: [
    "Gather your gear|You'll need a Raspberry Pi 5, a compatible power supply, and a microSD card or other supported storage.",
    "Check release availability|Confirm that a bootable PiSpud OS image has been published before writing an image to your device.",
    "Choose your image|When a release is available, download the official image and verify its version and any published checksums.",
    "Write and boot|Use a trusted imaging tool to write the release image to your storage, insert it into the Pi, and power it on.",
  ],
};

const response = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });

function validDocumentation(value) {
  return (
    value &&
    typeof value.title === "string" &&
    value.title.length > 0 &&
    value.title.length <= 100 &&
    typeof value.intro === "string" &&
    value.intro.length <= 500 &&
    typeof value.installIntro === "string" &&
    value.installIntro.length <= 500 &&
    Array.isArray(value.steps) &&
    value.steps.length > 0 &&
    value.steps.length <= 20 &&
    value.steps.every(
      (step) => typeof step === "string" && step.length > 0 && step.length <= 500 && step.includes("|"),
    )
  );
}

export async function onRequest({ request, env }) {
  if (request.method === "GET") {
    if (!env.DOCS) return response(defaults);
    try {
      const saved = await env.DOCS.get("public-documentation", "json");
      return response(saved || defaults);
    } catch (error) {
      console.error("Could not read published documentation.", error);
      return response({ error: "Could not load published documentation." }, 503);
    }
  }

  if (request.method !== "POST" && request.method !== "DELETE") {
    return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, POST, DELETE" } });
  }
  if (!isSameOrigin(request)) return response({ error: "Request rejected." }, 403);
  if (!(await hasValidSession(request, env))) return response({ error: "Sign in to manage documentation." }, 401);
  if (!env.DOCS) return response({ error: "Create and bind the Cloudflare KV namespace named DOCS first." }, 503);

  try {
    if (request.method === "DELETE") {
      await env.DOCS.delete("public-documentation");
      return response({ success: true, reset: true });
    }
    if (Number(request.headers.get("Content-Length") || 0) > 12000) {
      return response({ error: "Documentation is too large." }, 413);
    }
    const data = await request.json();
    if (!validDocumentation(data)) return response({ error: "Check the title, text, and installation steps." }, 400);
    await env.DOCS.put("public-documentation", JSON.stringify(data));
    return response({ success: true });
  } catch (error) {
    console.error("Could not save published documentation.", error);
    return response({ error: "Could not save documentation. Check the KV binding and try again." }, 503);
  }
}
