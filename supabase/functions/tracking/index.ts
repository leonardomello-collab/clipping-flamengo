import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, X-Client-Info, Apikey",
};

const ONE_PIXEL_GIF = new Uint8Array([
  0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00, 0x01, 0x00, 0x80, 0x00,
  0x00, 0x00, 0x00, 0x00, 0xff, 0xff, 0xff, 0x21, 0xf9, 0x04, 0x01, 0x00,
  0x00, 0x00, 0x00, 0x2c, 0x00, 0x00, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00,
  0x00, 0x02, 0x02, 0x44, 0x01, 0x00, 0x3b,
]);

const BOT_UA_KEYWORDS = [
  "googleimageproxy",
  "googlebot",
  "google-safety",
  "bingbot",
  "yahoo! slurp",
  "facebookexternalhit",
  "twitterbot",
  "linkedinbot",
  "slackbot",
  "whatsapp",
  "telegrambot",
  "applebot",
  "proximic",
  "prerender",
  "headlesschrome",
  "phantomjs",
  "safebrowsing",
  "barracuda",
  "mimecast",
  "proofpoint",
  "mailscanner",
  "antispam",
];

function isBot(userAgent: string): boolean {
  const ua = userAgent.toLowerCase();
  return BOT_UA_KEYWORDS.some((kw) => ua.includes(kw));
}

function createSupabase() {
  return createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );
}

async function recordOpenByToken(token: string, userAgent: string) {
  try {
    const supabase = createSupabase();

    const { data: tokenRow, error } = await supabase
      .from("email_open_tokens")
      .select("send_id, recipient, used")
      .eq("token", token)
      .maybeSingle();

    if (error || !tokenRow || tokenRow.used) return;

    const { error: updateError } = await supabase
      .from("email_open_tokens")
      .update({ used: true })
      .eq("token", token)
      .eq("used", false);

    if (updateError) return;

    await supabase.from("email_tracking_events").insert({
      send_id: tokenRow.send_id,
      recipient: tokenRow.recipient,
      event_type: "opened",
      link_url: "",
      user_agent: userAgent,
    });
  } catch {
  }
}

async function recordClick(
  sendId: string,
  recipient: string,
  linkUrl: string,
  userAgent: string
) {
  try {
    const supabase = createSupabase();
    await supabase.from("email_tracking_events").insert({
      send_id: sendId,
      recipient,
      event_type: "clicked",
      link_url: linkUrl,
      user_agent: userAgent,
    });
  } catch {
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const url = new URL(req.url);
    const path = url.pathname;
    const userAgent = req.headers.get("user-agent") ?? "";

    if (path.endsWith("/open")) {
      const token = url.searchParams.get("t") ?? "";

      if (token && !isBot(userAgent)) {
        EdgeRuntime.waitUntil(recordOpenByToken(token, userAgent));
      }

      return new Response(ONE_PIXEL_GIF, {
        status: 200,
        headers: {
          "Content-Type": "image/gif",
          "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
          "Pragma": "no-cache",
        },
      });
    }

    if (path.endsWith("/click")) {
      const sendId = url.searchParams.get("sid") ?? "";
      const recipient = decodeURIComponent(url.searchParams.get("r") ?? "");
      const rawUrl = url.searchParams.get("url") ?? "";
      const destUrl = decodeURIComponent(rawUrl);

      if (sendId && recipient && destUrl && !isBot(userAgent)) {
        EdgeRuntime.waitUntil(recordClick(sendId, recipient, destUrl, userAgent));
      }

      if (!destUrl) {
        return new Response("Missing destination URL", { status: 400 });
      }

      return new Response(null, {
        status: 302,
        headers: {
          Location: destUrl,
          "Cache-Control": "no-store",
        },
      });
    }

    return new Response("Not found", { status: 404 });
  } catch {
    return new Response(
      JSON.stringify({ error: "Internal error" }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});
