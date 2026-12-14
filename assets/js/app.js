// Shared code for every page: loader, logo animation, icons, nav, Supabase client, helpers.
const C = window.FRIDOT;
const CONFIGURED = !C.SUPABASE_URL.includes("YOUR-PROJECT-ID");
const sb = CONFIGURED && window.supabase ? window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY) : null;
const LOAD_T0 = performance.now();

function esc(s){return String(s ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function $(s,el=document){return el.querySelector(s)}
function $$(s,el=document){return [...el.querySelectorAll(s)]}
function fmtDate(d){return d?new Date(d).toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"}):"—"}
function label(s){return String(s||"").replace(/_/g," ").replace(/\b\w/g,c=>c.toUpperCase())}

// SVG icon set (stroke icons, inherit text color)
const ICONS = {
  chat:'<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  alert:'<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
  card:'<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>',
  ban:'<circle cx="12" cy="12" r="10"/><path d="m4.9 4.9 14.2 14.2"/>',
  x:'<path d="M18 6 6 18M6 6l12 12"/>',
  play:'<path d="M7 4v16l13-8z" fill="currentColor"/>',
  pause:'<path d="M7 4h4v16H7zM13 4h4v16h-4z" fill="currentColor"/>',
  vol:'<path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/>',
  mute:'<path d="M11 5 6 9H2v6h4l5 4z"/><path d="m22 9-6 6M16 9l6 6"/>',
  expand:'<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>',
  smile:'<circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01"/>',
  send:'<path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/>',
  check:'<path d="M20 6 9 17l-5-5"/>',
  clock:'<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  shield:'<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  bot:'<rect x="3" y="8" width="18" height="12" rx="3"/><path d="M12 8V4M8 14h.01M16 14h.01"/>',
  menu:'<path d="M3 6h18M3 12h18M3 18h18"/>',
  dot:'<circle cx="12" cy="12" r="6" fill="currentColor" stroke="none"/>',
  trash:'<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>',
  plus:'<path d="M12 5v14M5 12h14"/>'
};
function icon(n,s=18){return `<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n]||""}</svg>`}
function renderIcons(root=document){ $$("[data-icon]",root).forEach(e=>{ if(!e.firstChild) e.innerHTML=icon(e.dataset.icon,+e.dataset.size||18); }); }

function renderLogos(){
  $$(".logo").forEach(l=>{
    l.innerHTML='<span class="F">F</span>'+"ridot".split("").map((c,i)=>`<span class="r" style="animation-delay:${.7+i*.07}s">${c}</span>`).join("")+'<span class="d"></span>';
    l.setAttribute("aria-label","Fridot");
    requestAnimationFrame(()=>l.classList.add("play"));
  });
}
// Loading screen (home page, first visit only): shows the logo animation, then fades out (at least 1.4s so the animation finishes)
let loaderDone=false;
function hideLoader(){
  if(loaderDone) return; loaderDone=true;
  const l=$("#loader"), wait=l?Math.max(0,1400-(performance.now()-LOAD_T0)):0;
  setTimeout(()=>{ if(l){ l.classList.add("done"); setTimeout(()=>l.remove(),450); } document.dispatchEvent(new Event("fridot:ready")); },wait);
}
window.addEventListener("load",hideLoader); setTimeout(hideLoader,4000);

function setupNav(){
  const b=$(".burger"),n=$(".nav nav");
  if(b){ b.innerHTML=icon("menu",24); b.onclick=()=>n.classList.toggle("open"); }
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

document.addEventListener("DOMContentLoaded",()=>{ renderLogos(); renderIcons(); setupNav(); updateAuthLinks(); });
