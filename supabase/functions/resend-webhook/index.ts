import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, X-Client-Info, Apikey",
};

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 200,
      headers: corsHeaders,
    });
  }

  try {
    const payload = await req.json();

    const eventType = payload.type;
    const data = payload.data;

    if (!eventType || !data) {
      return new Response(
        JSON.stringify({ error: "Invalid webhook payload" }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const resendEmailId = data.email_id || data.id || "";
    const recipient = Array.isArray(data.to) ? data.to[0] : data.to || "";
    const clickUrl = data.click?.link || "";

    const mappedType =
      eventType === "email.delivered"
        ? "delivered"
        : eventType === "email.opened"
          ? "opened"
          : eventType === "email.clicked"
            ? "clicked"
            : eventType === "email.bounced"
              ? "bounced"
              : eventType === "email.complained"
                ? "complained"
                : eventType;

    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    let sendId: string | null = null;

    if (resendEmailId) {
      const { data: sends } = await supabase
        .from("clipping_sends")
        .select("id, resend_email_ids")
        .not("resend_email_ids", "is", null);

      if (sends) {
        for (const send of sends) {
          const ids = send.resend_email_ids || [];
          if (
            Array.isArray(ids) &&
            ids.some(
              (entry: { id: string }) => entry.id === resendEmailId
            )
          ) {
            sendId = send.id;
            break;
          }
        }
      }
    }

    const { error: insertError } = await supabase
      .from("email_tracking_events")
      .insert({
        send_id: sendId,
        resend_email_id: resendEmailId,
        recipient,
        event_type: mappedType,
        link_url: clickUrl,
        user_agent: req.headers.get("user-agent") || "",
      });

    if (insertError) {
      console.error("Failed to insert tracking event:", insertError);
    }

    return new Response(JSON.stringify({ received: true, event: mappedType }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("Webhook error:", error);
    return new Response(
      JSON.stringify({
        error: "Webhook processing failed",
        details: error instanceof Error ? error.message : "Unknown error",
      }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});
