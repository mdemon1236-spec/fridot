// Shared code for every page: logo animation, nav, Supabase client, helpers.
const C = window.FRIDOT;
const CONFIGURED = !C.SUPABASE_URL.includes("YOUR-PROJECT-ID");
const sb = CONFIGURED && window.supabase ? window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY) : null;

function esc(s){return String(s ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function $(s,el=document){return el.querySelector(s)}
function $$(s,el=document){return [...el.querySelectorAll(s)]}
function fmtDate(d){return d?new Date(d).toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"}):"—"}
function label(s){return String(s||"").replace(/_/g," ").replace(/\b\w/g,c=>c.toUpperCase())}

function renderLogos(){
  $$(".logo").forEach(l=>{
    l.innerHTML='<span class="F">F</span>'+"ridot".split("").map((c,i)=>`<span class="r" style="animation-delay:${.7+i*.07}s">${c}</span>`).join("")+'<span class="d"></span>';
    l.setAttribute("aria-label","Fridot");
    requestAnimationFrame(()=>l.classList.add("play"));
  });
}

function setupNav(){
  const b=$(".burger"),n=$(".nav nav");
  if(b) b.onclick=()=>n.classList.toggle("open");
  $$(".nav nav a").forEach(a=>a.onclick=()=>n.classList.remove("open"));
}

async function getSession(){ if(!sb) return null; const {data}=await sb.auth.getSession(); return data.session; }
async function getProfile(){
  const s=await getSession(); if(!s) return null;
  const {data}=await sb.from("profiles").select("*").eq("id",s.user.id).single();
  return data;
}
async function requireAuth(){
  if(!sb){ document.body.insertAdjacentHTML("afterbegin",'<div class="wrap"><div class="notice">Login is not set up yet. Add your Supabase keys in assets/js/config.js (see README).</div></div>'); return null; }
  const s=await getSession();
  if(!s){ location.href="login.html?next="+encodeURIComponent(location.pathname.split("/").pop()+location.search); return null; }
  return s;
}
async function updateAuthLinks(){
  const s=await getSession();
  $$("[data-auth-link]").forEach(a=>{ if(s){a.textContent="Dashboard";a.href="dashboard.html";} });
}
async function logout(){ if(sb) await sb.auth.signOut(); location.href="index.html"; }

function avatarHTML(p,size=64){
  const st=`width:${size}px;height:${size}px`;
  return p?.avatar_url ? `<img class="avatar" style="${st}" src="${esc(p.avatar_url)}" alt="">`
    : `<div class="avatar" style="${st}">${esc((p?.full_name||p?.email||"?")[0].toUpperCase())}</div>`;
}

document.addEventListener("DOMContentLoaded",()=>{ renderLogos(); setupNav(); updateAuthLinks(); });
