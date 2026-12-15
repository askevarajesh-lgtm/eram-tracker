// SendPulse REST API client (https://api.sendpulse.com).
// Uses OAuth2 client_credentials + POST /smtp/emails with zero extra dependencies.

const SENDPULSE_API_BASE = "https://api.sendpulse.com";
const TOKEN_REFRESH_BUFFER_MS = 5 * 60 * 1000; // Refresh 5 minutes before expiry

type CachedToken = {
  accessToken: string;
  expiresAt: number;
};

const globalForSendPulse = globalThis as typeof globalThis & {
  __sendPulseToken?: CachedToken | null;
};

export type SendPulseConfigStatus = {
  envEnabled: boolean;
  hasClientId: boolean;
  hasClientSecret: boolean;
  hasFromEmail: boolean;
  fromEmail: string;
  fromName: string;
  configured: boolean;
  ready: boolean;
  missing: string[];
};

export type SendPulseEmailInput = {
  to: { email: string; name?: string }[];
  subject: string;
  html: string;
  text: string;
  replyTo?: { email: string; name?: string };
};

export type SendPulseResult =
  | { ok: true; providerId?: string }
  | { ok: false; skipped?: boolean; error: string };

export function getSendPulseStatus(): SendPulseConfigStatus {
  const clientId = (process.env.SENDPULSE_CLIENT_ID ?? "").trim();
  const clientSecret = (process.env.SENDPULSE_CLIENT_SECRET ?? "").trim();
  const fromEmail = (process.env.SENDPULSE_FROM_EMAIL ?? "").trim();
  const fromName = (process.env.SENDPULSE_FROM_NAME ?? "ERAM HCM Tracker").trim() || "ERAM HCM Tracker";
  const envEnabled = process.env.SENDPULSE_ENABLED === "true";

  const missing: string[] = [];
  if (!clientId) missing.push("SENDPULSE_CLIENT_ID");
  if (!clientSecret) missing.push("SENDPULSE_CLIENT_SECRET");
  if (!fromEmail) missing.push("SENDPULSE_FROM_EMAIL");

  const configured = missing.length === 0;
  return {
    envEnabled,
    hasClientId: Boolean(clientId),
    hasClientSecret: Boolean(clientSecret),
    hasFromEmail: Boolean(fromEmail),
    fromEmail,
    fromName,
    configured,
    ready: envEnabled && configured,
    missing,
  };
}

async function fetchAccessToken(forceRefresh = false): Promise<string> {
  const cached = globalForSendPulse.__sendPulseToken;
  if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
    return cached.accessToken;
  }

  const clientId = (process.env.SENDPULSE_CLIENT_ID ?? "").trim();
  const clientSecret = (process.env.SENDPULSE_CLIENT_SECRET ?? "").trim();
  if (!clientId || !clientSecret) {
    throw new Error("SendPulse credentials (SENDPULSE_CLIENT_ID / SENDPULSE_CLIENT_SECRET) are missing.");
  }

  const res = await fetch(`${SENDPULSE_API_BASE}/oauth/access_token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      grant_type: "client_credentials",
      client_id: clientId,
      client_secret: clientSecret,
    }),
    cache: "no-store",
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`SendPulse auth failed (${res.status}): ${body.slice(0, 200)}`);
  }

  const data = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) {
    throw new Error("SendPulse auth response missing access_token.");
  }

  const expiresInMs = Math.max((data.expires_in ?? 3600) * 1000 - TOKEN_REFRESH_BUFFER_MS, 60_000);
  globalForSendPulse.__sendPulseToken = {
    accessToken: data.access_token,
    expiresAt: Date.now() + expiresInMs,
  };
  return data.access_token;
}

function buildPayload(input: SendPulseEmailInput, fromEmail: string, fromName: string) {
  const emailPayload: Record<string, unknown> = {
    html: Buffer.from(input.html, "utf-8").toString("base64"),
    text: input.text,
    subject: input.subject,
    from: {
      name: fromName,
      email: fromEmail,
    },
    to: input.to.map((r) => ({
      name: r.name || r.email,
      email: r.email,
    })),
  };

  if (input.replyTo?.email) {
    emailPayload.headers = {
      "Reply-To": input.replyTo.name
        ? `"${input.replyTo.name.replace(/"/g, "")}" <${input.replyTo.email}>`
        : input.replyTo.email,
    };
  }

  return { email: emailPayload };
}

/**
 * Send a transactional email via SendPulse REST API.
 * Retries once on 401 by refreshing the cached OAuth2 token.
 * Never throws unhandled exceptions.
 */
export async function sendViaSendPulse(input: SendPulseEmailInput): Promise<SendPulseResult> {
  const status = getSendPulseStatus();
  if (!status.configured) {
    return {
      ok: false,
      skipped: true,
      error: `Missing env vars: ${status.missing.join(", ")}`,
    };
  }

  if (!input.to.length) {
    return { ok: false, skipped: true, error: "No recipients provided." };
  }

  const payload = JSON.stringify(buildPayload(input, status.fromEmail, status.fromName));

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const token = await fetchAccessToken(attempt > 0);
      const res = await fetch(`${SENDPULSE_API_BASE}/smtp/emails`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: payload,
        cache: "no-store",
      });

      if (res.status === 401 && attempt === 0) {
        globalForSendPulse.__sendPulseToken = null;
        continue;
      }

      const rawText = await res.text().catch(() => "");
      let parsed: Record<string, unknown> | null = null;
      try {
        parsed = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : null;
      } catch {
        parsed = null;
      }

      if (!res.ok) {
        const msg =
          (parsed && typeof parsed.message === "string" && parsed.message) ||
          rawText.slice(0, 240) ||
          `HTTP ${res.status}`;
        return { ok: false, error: `SendPulse API error (${res.status}): ${msg}` };
      }

      if (parsed && parsed.result === false) {
        const msg = typeof parsed.message === "string" ? parsed.message : "SendPulse rejected email.";
        return { ok: false, error: msg };
      }

      const providerId =
        parsed && typeof parsed.id === "string"
          ? parsed.id
          : parsed && typeof parsed.message_id === "string"
            ? parsed.message_id
            : undefined;

      return { ok: true, providerId };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (attempt === 0) {
        globalForSendPulse.__sendPulseToken = null;
        continue;
      }
      return { ok: false, error: msg.slice(0, 300) };
    }
  }

  return { ok: false, error: "SendPulse request failed after retry." };
}
