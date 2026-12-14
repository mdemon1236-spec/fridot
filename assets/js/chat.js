// Fridot chat: Messenger-style popup for clients + shared thread view for admins (Supabase realtime)
const EMOJIS = ["😀","😂","😍","🔥","👍","🙏","🎬","🎮","💯","❤️","😎","🤝","🎉","😢","👀","✅"];
function linkify(t){ return esc(t).replace(/(https?:\/\/[^\s<]+)/g,'<a href="$1" target="_blank" rel="noopener" class="lime">$1</a>'); }
function bdHoursLocal(){
  const f = h => { const d = new Date(); d.setUTCHours(h - 6, 0, 0, 0); return d.toLocaleTimeString([], { hour:"numeric", minute:"2-digit" }); };
  return `${f(C.WORK_HOURS_BD.start)}–${f(C.WORK_HOURS_BD.end)}`;
}
async function adminOnline(){
  const { data } = await sb.from("site_status").select("admin_last_seen").eq("id",1).maybeSingle();
  return !!(data?.admin_last_seen && Date.now() - new Date(data.admin_last_seen) < 3*60e3);
}
async function mountChat(box, threadUser, me, title, opts = {}){
  box.innerHTML = `<div class="chat"><div class="chat-head"><span>${esc(title)}</span>${opts.headExtra||""}</div>
    ${opts.note ? `<div class="chat-note">${opts.note}</div>` : ""}<div class="chat-log"></div>
    <div class="chat-emoji">${EMOJIS.map(e=>`<button type="button" aria-label="Add ${e}">${e}</button>`).join("")}</div>
    <form class="chat-form">${opts.admin ? "" : '<label class="urgent" title="Mark as urgent"><input type="checkbox"> 🚨</label>'}
      <input class="chat-in" maxlength="2000" placeholder="Type a message or paste a video link…" aria-label="Message"><button class="btn btn-lime btn-sm">Send</button></form></div>`;
  const log = $(".chat-log",box), inp = $(".chat-in",box), urg = $(".urgent input",box);
  const add = m => {
    if (log.querySelector(`[data-id="${m.id}"]`)) return;
    const t = new Date(m.created_at).toLocaleString("en-US",{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"});
    log.insertAdjacentHTML("beforeend",`<div class="bubble ${m.sender_id===me.id?"me":""}" data-id="${m.id}"><div>${m.urgent?'<span class="u-tag">URGENT</span>':""}${linkify(m.body)}</div><small>${t}</small></div>`);
    log.scrollTop = log.scrollHeight;
  };
  const { data } = await sb.from("messages").select("*").eq("user_id",threadUser).order("created_at").limit(300);
  if (data && data.length) data.forEach(add);
  else log.innerHTML = '<p class="muted chat-empty">Say hi 👋</p>';
  $$(".chat-emoji button",box).forEach(b=>b.onclick=()=>{ inp.value += b.textContent; inp.focus(); });
  $(".chat-form",box).onsubmit = async e => {
    e.preventDefault(); const body = inp.value.trim(); if (!body) return; inp.value = "";
    const urgent = !!urg?.checked;
    const { data:m, error } = await sb.from("messages").insert({ user_id:threadUser, sender_id:me.id, body, urgent }).select().single();
    if (error) { inp.value = body; alert("Couldn't send. Your chat may be closed. Pick a plan or email us."); return; }
    if (urg) urg.checked = false; $(".chat-empty",box)?.remove(); add(m);
  };
  if (box._ch) sb.removeChannel(box._ch);
  box._ch = sb.channel("chat-"+threadUser)
    .on("postgres_changes",{event:"INSERT",schema:"public",table:"messages",filter:"user_id=eq."+threadUser},p=>{ $(".chat-empty",box)?.remove(); add(p.new); })
    .subscribe();
}
// Client popup: only for people with an active plan, or a plan request in the last 24h
async function initChatPopup(){
  if (!sb || $(".chat-bubble")) return;
  const s = await getSession(); if (!s) return;
  const me = await getProfile(); if (!me || ["admin","owner"].includes(me.role)) return;
  const { data:ok } = await sb.rpc("can_chat",{ uid:me.id }); if (!ok) return;
  const { data:subs } = await sb.from("subscriptions").select("status,created_at").order("created_at",{ascending:false});
  let note = "";
  if (!(subs||[]).some(x=>x.status==="active")) {
    const p = subs.find(x=>x.status==="pending_payment"), left = new Date(p.created_at).getTime() + 864e5 - Date.now();
    note = `💳 <b>Payment chat</b>: tell us how you'd like to pay. Closes in ${Math.floor(left/36e5)}h ${Math.floor(left%36e5/6e4)}m.<br>`;
  }
  const online = await adminOnline();
  note += `${online ? '<b class="lime">● Online</b>' : '<b>● Offline</b>'} · We work ${bdHoursLocal()} your time (Bangladesh working hours), so allow for that when you send work. Need something urgently? Tick 🚨 and tell us in advance.`;
  document.body.insertAdjacentHTML("beforeend",'<button class="chat-bubble" aria-label="Open chat">💬<i class="dot hidden"></i></button><div class="chat-pop hidden"></div>');
  const bub = $(".chat-bubble"), pop = $(".chat-pop"); let mounted = false;
  const toggle = async open => {
    const show = open ?? pop.classList.contains("hidden");
    pop.classList.toggle("hidden",!show);
    if (!show) return;
    $(".dot",bub).classList.add("hidden");
    if (!mounted) { mounted = true;
      await mountChat(pop, me.id, me, "Fridot support", { note, headExtra:'<button class="x" aria-label="Close chat">✕</button>' });
      $(".x",pop).onclick = () => toggle(false); }
  };
  bub.onclick = () => toggle();
  $$("[data-chat-link]").forEach(a=>{ a.classList.remove("hidden"); a.onclick = e => { e.preventDefault(); toggle(true); }; });
  sb.channel("dot-"+me.id).on("postgres_changes",{event:"INSERT",schema:"public",table:"messages",filter:"user_id=eq."+me.id},
    p => { if (p.new.sender_id !== me.id && pop.classList.contains("hidden")) $(".dot",bub).classList.remove("hidden"); }).subscribe();
  if (location.hash === "#chat") toggle(true);
}
document.addEventListener("DOMContentLoaded", () => initChatPopup());
