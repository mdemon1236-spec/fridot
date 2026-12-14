// Direct chat between a client and the Fridot admins (Supabase realtime)
const EMOJIS = ["😀","😂","😍","🔥","👍","🙏","🎬","🎮","💯","❤️","😎","🤝","🎉","😢","👀","✅"];
function linkify(t){ return esc(t).replace(/(https?:\/\/[^\s<]+)/g,'<a href="$1" target="_blank" rel="noopener" class="lime">$1</a>'); }
async function mountChat(box, threadUser, me, title){
  box.innerHTML = `<div class="chat"><div class="chat-head">${esc(title)}</div><div class="chat-log"></div>
    <div class="chat-emoji">${EMOJIS.map(e=>`<button type="button" aria-label="Add ${e}">${e}</button>`).join("")}</div>
    <form class="chat-form"><input maxlength="2000" placeholder="Type a message or paste a video link…" aria-label="Message"><button class="btn btn-lime btn-sm">Send</button></form></div>`;
  const log = $(".chat-log",box), inp = $("input",box);
  const add = m => {
    if (log.querySelector(`[data-id="${m.id}"]`)) return;
    const t = new Date(m.created_at).toLocaleString("en-US",{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"});
    log.insertAdjacentHTML("beforeend",`<div class="bubble ${m.sender_id===me.id?"me":""}" data-id="${m.id}"><div>${linkify(m.body)}</div><small>${t}</small></div>`);
    log.scrollTop = log.scrollHeight;
  };
  const { data } = await sb.from("messages").select("*").eq("user_id",threadUser).order("created_at").limit(300);
  if (data && data.length) data.forEach(add);
  else log.innerHTML = '<p class="muted chat-empty">Say hi 👋 We usually reply within a few hours.</p>';
  $$(".chat-emoji button",box).forEach(b=>b.onclick=()=>{ inp.value += b.textContent; inp.focus(); });
  $(".chat-form",box).onsubmit = async e => {
    e.preventDefault(); const body = inp.value.trim(); if (!body) return; inp.value = "";
    const { data:m, error } = await sb.from("messages").insert({ user_id:threadUser, sender_id:me.id, body }).select().single();
    if (error) { inp.value = body; alert(error.message); return; }
    $(".chat-empty",box)?.remove(); add(m);
  };
  if (box._ch) sb.removeChannel(box._ch);
  box._ch = sb.channel("chat-"+threadUser)
    .on("postgres_changes",{event:"INSERT",schema:"public",table:"messages",filter:"user_id=eq."+threadUser},p=>{ $(".chat-empty",box)?.remove(); add(p.new); })
    .subscribe();
}
