function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store"
    }
  });
}

export async function onRequestPost({ request, env }) {

  // POST only
  if (request.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  // Same-origin check
  const origin = request.headers.get("Origin");

  if (!origin || new URL(origin).host !== new URL(request.url).host) {
    return json({ error: "Invalid request origin" }, 403);
  }

  // Environment variables
  const BOT_TOKEN = env.BOT_TOKEN;
  const GROUP_CHAT_ID = env.GROUP_CHAT_ID;

  if (!BOT_TOKEN || !GROUP_CHAT_ID) {
    return json({ error: "Bot configuration missing" }, 500);
  }

  // Request size limit
  const contentLength = Number(
    request.headers.get("Content-Length") || 0
  );

  if (contentLength > 2500000) {
    return json({ error: "Request too large" }, 413);
  }

  let body;

  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }

  // Explicit send confirmation required
  if (
    body.consent !== true ||
    typeof body.photo !== "string"
  ) {
    return json({ error: "Send confirmation required" }, 400);
  }

  // JPEG validation
  const match = body.photo.match(
    /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/
  );

  if (!match) {
    return json({ error: "Invalid JPEG photo" }, 400);
  }

  if (match[1].length > 2200000) {
    return json({ error: "Photo too large" }, 413);
  }

  const location =
    typeof body.location === "string"
      ? body.location.slice(0, 120)
      : "Not shared";

  const battery =
    typeof body.battery === "string"
      ? body.battery.slice(0, 60)
      : "Unavailable";

  const caption =
    "PayEarn visitor submission\n" +
    "Location: " + location + "\n" +
    "Battery: " + battery;

  try {

    // Convert Base64 to image
    const binary = atob(match[1]);

    const bytes = new Uint8Array(binary.length);

    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }

    // Telegram form
    const form = new FormData();

    form.append("chat_id", GROUP_CHAT_ID);
    form.append("caption", caption);

    form.append(
      "photo",
      new Blob([bytes], { type: "image/jpeg" }),
      "visitor-photo.jpg"
    );

    // Send to Telegram
    const telegramResponse = await fetch(
      `https://api.telegram.org/bot${BOT_TOKEN}/sendPhoto`,
      {
        method: "POST",
        body: form
      }
    );

    const telegramResult = await telegramResponse.json();

    if (!telegramResponse.ok || telegramResult.ok !== true) {
      return json({ error: "Telegram upload failed" }, 502);
    }

    return json({ ok: true });

  } catch (error) {
    return json({ error: "Unable to send photo" }, 502);
  }
}
