// ===== Fridot settings — edit only this file for keys, emails, links and prices =====
window.FRIDOT = {
  // From Supabase → Settings → API Keys (the publishable key is safe to be public)
  SUPABASE_URL: "https://uzpriockwnriovjeanjt.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_-1QMqUPHPx3tlD6fHM_z0g_jwO62cSt",

  OWNER_EMAIL: "mdemon1236@gmail.com",   // main admin (also set in supabase/schema.sql)
  CONTACT_EMAIL: "mdemon1236@gmail.com",
  WHATSAPP: "",                          // e.g. "https://wa.me/8801XXXXXXXXX" (empty = hidden)
  CALENDLY: "",                          // e.g. "https://calendly.com/donbhai/30min" (empty = hidden)

  SOCIAL: {
    youtube: "https://www.youtube.com/donbhai",
    facebook: "https://www.facebook.com/donbhai.fb",
    tiktok: "https://www.tiktok.com/@donbhai_gaming",
    instagram: "https://instagram.com/donbhai_bd",
    discord: "https://discord.gg/cjtcXuK6f2",
    links: "https://donbhai.bio.link"
  },

  // Prices in USD per month. yearly = per-month price when billed yearly.
  PLANS: {
    standard: { name: "Standard", minutes: 15, monthly: 79, yearly: 67, rawX: 2,
      features: ["Clean cuts and pacing", "Light on-screen text", "Light background music", "Basic sound effects"] },
    pro: { name: "Pro", minutes: 20, monthly: 199, yearly: 169, rawX: 3, badge: "Most popular",
      features: ["Everything in Standard", "Full SFX and music sync", "Smooth transitions and zooms", "Captions"] },
    max: { name: "Max", minutes: 20, monthly: 399, yearly: 339, rawX: 5, badge: "Best value",
      features: ["Everything in Pro", "Sequence-by-sequence heavy edit", "Story pacing, motion text, sound design", "Color correction and priority delivery"] }
  },
  MENTOR: { name: "1-on-1 Mentorship", price: 30, minutes: 30 },
  FREE_REVISIONS: 2,
  WORK_HOURS_BD: { start: 10, end: 19 }   // working hours in Bangladesh time (24h). Shown to clients in their local time
};
