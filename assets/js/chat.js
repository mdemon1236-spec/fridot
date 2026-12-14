// Fridot chat: Messenger-style popup for clients, the payment page chat, and admin thread view (Supabase realtime)
const EMOJIS = ["😀","😂","😍","🔥","👍","🙏","🎬","🎮","💯","❤️","😎","🤝","🎉","😢","👀","✅"]; // message content only (picker)
function linkify(t){ return esc(t).replace(/(https?:\/\/[^\s<]+)/g,'<a href="$1" target="_blank" rel="noopener" class="lime">$1</a>')
  .replace(/(\$\d+(?:[.,]\d+)*(?:\s?\/\s?(?:mo|month|yr|year))?)/g,'<b class="hl">$1</b>')
  .replace(/\b((?:Standard|Pro|Max|Mentor)(?: plan)?)\b/g,'<b class="hl">$1</b>').replace(/\n/g,"<br>"); }
function bdHoursLocal(){
  const f = h => { const d = new Date(); d.setUTCHours(h - 6, 0, 0, 0); return d.toLocaleTimeString([], { hour:"numeric", minute:"2-digit" }); };
  return `${f(C.WORK_HOURS_BD.start)}–${f(C.WORK_HOURS_BD.end)}`;
}
async function adminOnline(){
  const { data } = await sb.from("site_status").select("admin_last_seen").eq("id",1).maybeSingle();
  return !!(data?.admin_last_seen && Date.now() - new Date(data.admin_last_seen) < 3*60e3);
}
async function statusNote(){
  const on = await adminOnline();
  return `<span class="st ${on?"on":""}">${icon("dot",10)} ${on?"Online":"Offline"}</span> · We work ${bdHoursLocal()} your time (Bangladesh working hours), so allow for that when you send work. Need something urgently? Tap ${icon("alert",13)} and tell us in advance.`;
}
async function mountChat(box, threadUser, me, title, opts = {}){
  box.innerHTML = `<div class="chat ${opts.tall?"tall":""}"><div class="chat-head"><span>${esc(title)}</span>${opts.headExtra||""}</div>
    ${opts.note ? `<div class="chat-note">${opts.note}</div>` : ""}<div class="chat-log"></div>
    <div class="chat-emoji hidden">${EMOJIS.map(e=>`<button type="button" aria-label="Add ${e}">${e}</button>`).join("")}</div>
    <form class="chat-form"><button type="button" class="ib em-t" aria-label="Emojis">${icon("smile",20)}</button>
      ${opts.admin ? "" : `<label class="ib urgent" title="Mark as urgent"><input type="checkbox" aria-label="Mark as urgent">${icon("alert",20)}</label>`}
      <input class="chat-in" maxlength="2000" placeholder="Type a message or paste a link…" aria-label="Message"><button class="btn btn-lime btn-sm" aria-label="Send">${icon("send",16)}</button></form></div>`;
  const log = $(".chat-log",box), inp = $(".chat-in",box), urg = $(".urgent input",box);
  const add = m => {
    if (log.querySelector(`[data-id="${m.id}"]`)) return;
    const t = new Date(m.created_at).toLocaleString("en-US",{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"});
    log.insertAdjacentHTML("beforeend",`<div class="bubble ${m.sender_id===me.id?"me":""}" data-id="${m.id}"><div>${m.urgent?'<span class="u-tag">URGENT</span>':""}${m.auto?`<span class="a-tag">${icon("bot",11)} Auto</span>`:""}${linkify(m.body)}</div><small>${t}</small></div>`);
    log.scrollTop = log.scrollHeight;
  };
  const { data } = await sb.from("messages").select("*").eq("user_id",threadUser).order("created_at").limit(300);
  if (data && data.length) data.forEach(add);
  else log.innerHTML = '<p class="muted chat-empty">Say hi. We will reply here.</p>';
  $(".em-t",box).onclick = () => $(".chat-emoji",box).classList.toggle("hidden");
  $$(".chat-emoji button",box).forEach(b=>b.onclick=()=>{ inp.value += b.textContent; inp.focus(); });
  if (urg) urg.onchange = () => urg.parentElement.classList.toggle("on",urg.checked);
  $(".chat-form",box).onsubmit = async e => {
    e.preventDefault(); const body = inp.value.trim(); if (!body) return; inp.value = "";
    const urgent = !!urg?.checked;
    const { data:m, error } = await sb.from("messages").insert({ user_id:threadUser, sender_id:me.id, body, urgent }).select().single();
    if (error) { inp.value = body; alert("Couldn't send. Your chat may be closed. Pick a plan or email us."); return; }
    if (urg) { urg.checked = false; urg.parentElement.classList.remove("on"); }
    $(".chat-empty",box)?.remove(); add(m);
  };
  if (box._ch) sb.removeChannel(box._ch);
  box._ch = sb.channel("chat-"+threadUser+"-"+Math.random().toString(36).slice(2))
    .on("postgres_changes",{event:"INSERT",schema:"public",table:"messages",filter:"user_id=eq."+threadUser},p=>{ $(".chat-empty",box)?.remove(); add(p.new); })
    .subscribe();
}
// Client popup: only for people with an active plan, or a plan request in the last 24h
async function initChatPopup(){
  if (!sb || $(".chat-bubble") || document.body.dataset.noPopup) return;
  const s = await getSession(); if (!s) return;
  const me = await getProfile(); if (!me || ["admin","owner"].includes(me.role)) return;
  const { data:ok } = await sb.rpc("can_chat",{ uid:me.id }); if (!ok) return;
  const { data:subs } = await sb.from("subscriptions").select("id,status,created_at").order("created_at",{ascending:false});
  let note = "";
  if (!(subs||[]).some(x=>x.status==="active")) {
    const p = subs.find(x=>x.status==="pending_payment");
    note = `${icon("card",13)} <b>Payment pending.</b> <a class="lime" href="pay.html?sub=${p.id}">Open your payment page</a><br>`;
  }
  note += await statusNote();
  document.body.insertAdjacentHTML("beforeend",`<button class="chat-bubble" aria-label="Open chat">${icon("chat",26)}<i class="dot hidden"></i></button><div class="chat-pop hidden"></div>`);
  const bub = $(".chat-bubble"), pop = $(".chat-pop"); let mounted = false;
  const toggle = async open => {
    const show = open ?? pop.classList.contains("hidden");
    pop.classList.toggle("hidden",!show);
    if (!show) return;
    $(".dot",bub).classList.add("hidden");
    if (!mounted) { mounted = true;
      await mountChat(pop, me.id, me, "Fridot support", { note, headExtra:`<button class="ib x" aria-label="Close chat">${icon("x",18)}</button>` });
      $(".x",pop).onclick = () => toggle(false); }
  };
  bub.onclick = () => toggle();
  $$("[data-chat-link]").forEach(a=>{ a.classList.remove("hidden"); a.onclick = e => { e.preventDefault(); toggle(true); }; });
  sb.channel("dot-"+me.id).on("postgres_changes",{event:"INSERT",schema:"public",table:"messages",filter:"user_id=eq."+me.id},
    p => { if (p.new.sender_id !== me.id && pop.classList.contains("hidden")) $(".dot",bub).classList.remove("hidden"); }).subscribe();
  if (location.hash === "#chat") toggle(true);
}
document.addEventListener("DOMContentLoaded", () => initChatPopup());

// Profile reminder: clients with a plan who have no real name or photo get asked again every 3 days
async function profileNudge(){
  if (!sb || $("#nudge")) return;
  const s = await getSession(); if (!s) return;
  const me = await getProfile(); if (!me || ["admin","owner"].includes(me.role)) return;
  const needName = !me.full_name || me.full_name === me.email.split("@")[0], needPic = !me.avatar_url;
  if (!needName && !needPic) return;
  try { if (Date.now() < +(localStorage.getItem("fridot_nudge") || 0)) return; } catch(e) {}
  const { count } = await sb.from("subscriptions").select("id",{ count:"exact", head:true }); if (!count) return;
  const snooze = () => { try { localStorage.setItem("fridot_nudge", Date.now() + 3*864e5); } catch(e) {} };
  document.body.insertAdjacentHTML("beforeend",`<div class="modal-bg" id="nudge"><div class="modal" role="dialog" aria-modal="true" aria-labelledby="ng-t">
    <h3 id="ng-t">${icon("shield",20)} Complete your profile</h3>
    <p class="muted">Please add your name and a profile photo so we know who we're working with.</p>
    <div class="ng-av"><span id="ng-av">${avatarHTML(me,72)}</span><label class="btn btn-dark btn-sm">${needPic?"Upload photo":"Change photo"}<input type="file" id="ng-file" accept="image/*" hidden></label></div>
    <div class="field"><label for="ng-name">Your name</label><input id="ng-name" value="${esc(needName?"":me.full_name)}" placeholder="Your full name or channel name" maxlength="60"></div>
    <p class="msg" id="ng-msg"></p>
    <div class="row"><button class="btn btn-lime" id="ng-save">Save</button><button class="btn btn-dark" id="ng-later">Remind me later</button></div></div></div>`);
  let pic = me.avatar_url; const err = t => Object.assign($("#ng-msg"),{ textContent:t, className:"msg err" });
  $("#ng-file").onchange = async e => {
    const f = e.target.files[0]; if (!f) return; if (f.size > 2*1024*1024) return err("Choose an image under 2 MB.");
    const path = `${me.id}/avatar-${Date.now()}.${(f.name.split(".").pop()||"jpg").toLowerCase()}`;
    const up = await sb.storage.from("avatars").upload(path,f,{ upsert:true }); if (up.error) return err(up.error.message);
    pic = sb.storage.from("avatars").getPublicUrl(path).data.publicUrl; $("#ng-av").innerHTML = avatarHTML({ ...me, avatar_url:pic },72);
  };
  $("#ng-later").onclick = () => { snooze(); $("#nudge").remove(); };
  $("#ng-save").onclick = async () => {
    const name = $("#ng-name").value.trim(); if (!name) return err("Enter your name.");
    const { error } = await sb.from("profiles").update({ full_name:name, avatar_url:pic }).eq("id",me.id); if (error) return err(error.message);
    if (!pic) snooze(); $("#nudge").remove(); if ($("#hello")) location.reload();
  };
}
document.addEventListener("DOMContentLoaded", () => profileNudge());
