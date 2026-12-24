export async function onRequestPost({ request, env }) {
  const headers = {
    "Content-Type": "application/json",
    "Cache-Control": "no-store"
  };

  const respond = (message, status = 200) =>
    new Response(JSON.stringify({ message }), { status, headers });

  if (!env.BOT_TOKEN || !env.GROUP_CHAT_ID) {
    return respond("Server configuration missing", 500);
  }

  // Accept requests only from this website's own origin.
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) {
    return respond("Origin not allowed", 403);
  }

  if (!request.headers.get("content-type")?.includes("application/json")) {
    return respond("JSON required", 415);
  }

  const length = Number(request.headers.get("content-length") || 0);
  if (length > 1000000) return respond("Request too large", 413);

  try {
    const data = await request.json();

    if (data.consent !== true) {
      return respond("Explicit consent required", 400);
    }

    const lines = [
      "USDT Rewards — Visitor shared information",
      "Consent: Yes"
    ];

    if (data.location?.latitude != null &&
        data.location?.longitude != null) {
      const lat = Number(data.location.latitude);
      const lon = Number(data.location.longitude);

      if (!Number.isFinite(lat) || !Number.isFinite(lon) ||
          Math.abs(lat) > 90 || Math.abs(lon) > 180) {
        return respond("Invalid location", 400);
      }

      lines.push(`Location: https://maps.google.com/?q=${lat},${lon}`);
    }

    if (Number.isFinite(data.battery)) {
      if (data.battery < 0 || data.battery > 100) {
        return respond("Invalid battery value", 400);
      }
      lines.push(`Battery: ${Math.round(data.battery)}%`);
    }

    const message = lines.join("\n");
    const api = `https://api.telegram.org/bot${env.BOT_TOKEN}/`;

    const result = await fetch(api + "sendMessage", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: env.GROUP_CHAT_ID,
        text: message
      })
    });

    const telegram = await result.json();

    if (!telegram.ok) {
      return respond("Telegram delivery failed", 502);
    }

    return respond("Notification sent");
  } catch {
    return respond("Invalid request", 400);
  }
}
