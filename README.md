# Fridot website: setup guide

এটা পুরো static সাইট (HTML/CSS/JS)। GitHub Pages, Netlify, Vercel বা যেকোনো হোস্টিংয়ে ফোল্ডারটা কপি করলেই চলবে। লগইন, ডাটাবেস আর ছবি সব চলে Supabase-এ (ফ্রি)।

## ফাইলগুলো
- `index.html`: হোম পেজ (Editor/Mentor কার্ড, প্রাইসিং, মেন্টরশিপ, FAQ)
- `login.html`: Google লগইন + ইমেইল কোড লগইন
- `dashboard.html`: ক্লায়েন্ট ড্যাশবোর্ড (প্ল্যান, বাকি মিনিট, ভিডিও জমা, স্ট্যাটাস, প্রোফাইল পিক)
- `admin.html`: অ্যাডমিন (প্ল্যান অ্যাক্টিভেট, মিনিট সেট, ভিডিও স্ট্যাটাস, অ্যাডমিন যোগ)
- `policies.html`: Terms, Revision, Privacy, Refund
- `assets/js/config.js`: **শুধু এই ফাইলে** কী, ইমেইল, লিংক আর দাম বদলাবে
- `supabase/`: ডাটাবেস আর ইমেইল ফাংশন

---

## ধাপ ১: Supabase (১০ মিনিট)
1. supabase.com → Sign up → **New project** (Region: Singapore বা US East)।
2. **SQL Editor** → `supabase/schema.sql` এর পুরো লেখা পেস্ট করে **Run**।
3. **Project Settings → API** → `Project URL` আর `anon public` key কপি করে `assets/js/config.js`-এ বসাও।
4. **Authentication → URL Configuration**:
   - Site URL: তোমার সাইটের লিংক (যেমন `https://USERNAME.github.io/fridot/`)
   - Redirect URLs: একই লিংক + `**` যোগ করো (যেমন `https://USERNAME.github.io/fridot/**`)
5. **Authentication → Email Templates → Magic Link**: টেমপ্লেটে `{{ .Token }}` লাইনটা রাখো, যেমন: `Your Fridot login code: {{ .Token }}`। এতে লিংকের বদলে ৬ সংখ্যার কোড যাবে।

## ধাপ ২: Google লগইন
1. console.cloud.google.com → New project "Fridot"।
2. **APIs & Services → OAuth consent screen**: App name **Fridot**, লোগো, support email দাও। এতে লগইনের সময় "Fridot" নাম দেখাবে, ফ্রড মনে হবে না।
3. **Credentials → Create OAuth client ID → Web application**।
   Authorized redirect URI: `https://YOUR-PROJECT-ID.supabase.co/auth/v1/callback`
4. Client ID আর Secret কপি করে Supabase → **Authentication → Providers → Google**-এ বসিয়ে Enable।

## ধাপ ৩: GitHub-এ হোস্ট
1. github.com → New repository → নাম `fridot` → Public।
2. **Add file → Upload files** → এই `website` ফোল্ডারের **ভেতরের সব** ফাইল-ফোল্ডার টেনে দাও → Commit।
3. **Settings → Pages** → Source: `Deploy from a branch` → `main` / `root` → Save।
4. ১-২ মিনিট পর সাইট চালু হবে: `https://USERNAME.github.io/fridot/`
5. Supabase যাতে ঘুমিয়ে না পড়ে: রিপোতে **Add file → Create new file** → নাম লিখো `.github/workflows/keepalive.yml` → `supabase/keepalive.yml` এর লেখা পেস্ট করে Commit। তারপর **Settings → Secrets and variables → Actions**-এ দুইটা secret যোগ করো: `SUPABASE_URL` আর `SUPABASE_ANON_KEY`।

## ধাপ ৪: কাজ শেষ হলে অটো ইমেইল (Resend, ফ্রি)
1. resend.com → Sign up → API key তৈরি করো।
2. Supabase → **Edge Functions → Deploy new function** → নাম `notify` → `supabase/functions/notify/index.ts` পেস্ট করে Deploy।
3. Edge Functions → **Secrets**: `RESEND_API_KEY` = তোমার key।
4. ⚠️ নিজের ডোমেইন যোগ না করা পর্যন্ত Resend শুধু তোমার নিজের ইমেইলে মেইল পাঠাতে পারে। ডোমেইন কিনে Resend-এ verify করার পর `MAIL_FROM` secret দাও (যেমন `Fridot <hello@fridot.com>`), তখন সব ক্লায়েন্ট মেইল পাবে।

## প্রথমবার ব্যবহার
- `mdemon1236@gmail.com` দিয়ে লগইন করলে তুমি অটো **Owner** (মেইন অ্যাডমিন)। ড্যাশবোর্ডের উপরে **Admin** লিংক আসবে।
- কেউ প্ল্যান নিলে Admin → Plans-এ **Pending payment** দেখাবে। পেমেন্ট পেলে Status → Active → Save করো। মেয়াদ অটো সেট হবে।
- ভিডিও এডিট হলে Plans-এ "Minutes used" হাতে বসাও (যেমন 25 এর মধ্যে 15)।
- Videos ট্যাবে স্ট্যাটাস দাও: Submitted → In progress → In review → Completed। Completed করলে ক্লায়েন্টকে মেইল যাবে।

## পরে যা যা করা যাবে
- **নিজের ডোমেইন:** রিপোতে `CNAME` ফাইল + ডোমেইনের DNS, তারপর Supabase-এর Site URL বদলাও।
- **অন্য হোস্টিং:** পুরো ফোল্ডার Netlify/Vercel-এ ড্র্যাগ করো, শুধু Supabase-এর Site URL আর Redirect URL বদলাতে হবে।
- **চ্যাটবট:** `index.html`-এর শেষে `#chatbot-slot` আছে, ওখানে চ্যাটবটের স্ক্রিপ্ট বসাতে হবে।
- **পেমেন্ট গেটওয়ে:** চেকআউটে `dashboard.html`-এর `co-go` বাটনে যোগ করতে হবে।
