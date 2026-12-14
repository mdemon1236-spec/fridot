// Supabase Edge Function "notify": emails a client when their video is marked Completed.
// Secrets needed (Supabase → Edge Functions → Secrets): RESEND_API_KEY, MAIL_FROM (optional)
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const url = Deno.env.get("SUPABASE_URL")!;
  const caller = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  const { data: { user } } = await caller.auth.getUser();
  if (!user) return json({ error: "Not logged in" }, 401);

  const db = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: me } = await db.from("profiles").select("role").eq("id", user.id).single();
  if (!me || !["admin", "owner"].includes(me.role)) return json({ error: "Admins only" }, 403);

  const { order_id } = await req.json();
  const { data: o } = await db.from("orders").select("title, delivery_link, profiles(email, full_name)").eq("id", order_id).single();
  // deno-lint-ignore no-explicit-any
  const p = (o as any)?.profiles;
  if (!o || !p?.email) return json({ error: "Order not found" }, 404);

  const html = `<div style="font-family:Arial,sans-serif;background:#0B0A12;color:#F2F1FA;padding:32px;border-radius:16px">
    <h2 style="margin:0 0 12px"><span style="color:#C4F000">F</span>ridot<span style="color:#7C5CFF">.</span></h2>
    <p>Hi ${esc(p.full_name || "there")},</p>
    <p>Your video <b>${esc(o.title)}</b> is ready.</p>
    ${o.delivery_link ? `<p><a href="${esc(o.delivery_link)}" style="background:#C4F000;color:#0B0A12;padding:12px 22px;border-radius:999px;text-decoration:none;font-weight:bold;display:inline-block">Download your video</a></p>` : ""}
    <p>You have 2 free revisions. Just reply to this email if you'd like changes.</p>
    <p style="color:#8E8AA6">— Fridot by Don Bhai</p></div>`;

  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${Deno.env.get("RESEND_API_KEY")}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: Deno.env.get("MAIL_FROM") ?? "Fridot <onboarding@resend.dev>",
      to: [p.email],
      reply_to: "mdemon1236@gmail.com",
      subject: `Your video "${o.title}" is ready`,
      html,
    }),
  });
  return r.ok ? json({ sent: true }) : json({ error: await r.text() }, 502);
});
