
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
  if (request.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  try {
    const origin = request.headers.get("Origin");

    if (origin && new URL(origin).host !== new URL(request.url).host) {
      return json({ error: "Invalid request origin" }, 403);
    }

    const BOT_TOKEN = env.BOT_TOKEN;
    const GROUP_CHAT_ID = env.GROUP_CHAT_ID;

    if (!BOT_TOKEN || !GROUP_CHAT_ID) {
      return json({ error: "Bot configuration missing" }, 500);
    }

    const body = await request.json();

    if (body.consent !== true || typeof body.photo !== "string") {
      return json({ error: "Send confirmation required" }, 400);
    }

    const match = body.photo.match(
      /^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/
    );

    if (!match) {
      return json({ error: "Invalid JPEG photo data" }, 400);
    }

    const binary = atob(match[1]);
    const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));

    if (
      bytes.length < 3 ||
      bytes[0] !== 0xFF ||
      bytes[1] !== 0xD8 ||
      bytes[2] !== 0xFF
    ) {
      return json({ error: "Photo is not a valid JPEG" }, 400);
    }

    if (bytes.length > 1600000) {
      return json({ error: "Photo too large" }, 413);
    }

    const caption =
      "PayEarn visitor submission\n" +
      "Location: " + String(body.location || "Not shared").slice(0, 120) +
      "\nBattery: " + String(body.battery || "Unavailable").slice(0, 60);

    const form = new FormData();

    form.set("chat_id", String(GROUP_CHAT_ID));
    form.set("caption", caption);

    const photoBlob = new Blob(
      [bytes],
      { type: "image/jpeg" }
    );

    form.set("photo", photoBlob, "visitor-photo.jpg");

    const response = await fetch(
      "https://api.telegram.org/bot" + BOT_TOKEN + "/sendPhoto",
      {
        method: "POST",
        body: form
      }
    );

    const result = await response.json();

    if (!response.ok || result.ok !== true) {
      return json({
        error: "Telegram upload failed",
        telegram_description: result.description || "Unknown error",
        telegram_error_code: result.error_code || response.status,
        photo_bytes: bytes.length
      }, 502);
    }

    return json({
      ok: true,
      message: "Photo sent successfully"
    });

  } catch (error) {
    return json({
      error: "Server upload error",
      details: String(error.message || error)
    }, 502);
  }
}
