// =====================================================================
//  Edge Function: check-website
//  Mengecek HTTP publik + sertifikat SSL website, lalu menyimpan hasilnya
//  ke tabel "monitoring". Dipanggil dari dua sumber:
//    1. Halaman Monitoring (tombol ⟳, 📷, Cek Semua) → header Authorization: Bearer <JWT user login>
//    2. Jadwal pg_cron                              → header x-cron-secret: <CRON_SECRET>
//
//  Body JSON:
//    { "aplikasi_id": "<uuid>", "mode": "check" }       cek satu aplikasi
//    { "aplikasi_id": "<uuid>", "mode": "screenshot" }  perbarui tangkapan layar (opsional)
//    { "mode": "all" }                                  cek semua aplikasi berstatus Aktif
//
//  Domain SELALU diambil dari database, bukan dari request, sehingga fungsi
//  ini tidak bisa dipakai untuk menyuruh server mengakses alamat sembarang.
//
//  Env (otomatis dari Supabase): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
//  Secret yang perlu Anda atur:
//    CRON_SECRET             kata sandi acak untuk jadwal otomatis (wajib bila memakai pg_cron)
//    SCREENSHOT_URL_TEMPLATE (opsional) mis. https://image.thum.io/get/width/640/crop/400/https://{domain}
//    ALLOWED_ORIGIN          (opsional) mis. https://monster.vercel.app ; bawaan "*"
// =====================================================================
import { createClient } from "npm:@supabase/supabase-js@2";
import tls from "node:tls";

const UA = "MONSTER-Monitor/1.0 (+pengecekan ketersediaan website)";
const HTTP_TIMEOUT_MS = 10_000;
const TLS_TIMEOUT_MS = 8_000;
const CONCURRENCY = 8;
const BATCH_DEADLINE_MS = 120_000; // berhenti memulai pengecekan baru setelah 2 menit
const MAX_APPS = 500;

function corsHeaders(): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": Deno.env.get("ALLOWED_ORIGIN") ?? "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
}
function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders(), "Content-Type": "application/json" } });
}

/* ---------------- Keamanan ---------------- */

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/** Hanya host publik yang boleh dicek. Menolak localhost, IP privat, IPv6, port, dan path. */
export function isSafeHost(h: string): boolean {
  if (!/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/.test(h) || !h.includes(".")) return false;
  if (h === "localhost" || /\.(local|internal|lan|localhost|intranet)$/.test(h)) return false;
  const m = h.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (m) {
    const a = +m[1], b = +m[2];
    if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
  }
  return true;
}

/* ---------------- Pengecekan ---------------- */

export function detectCdn(h: Headers): string | null {
  const server = (h.get("server") ?? "").toLowerCase();
  const via = (h.get("via") ?? "").toLowerCase();
  if (h.get("cf-ray") || server.includes("cloudflare")) return "Cloudflare";
  if (h.get("x-amz-cf-id") || via.includes("cloudfront")) return "CloudFront";
  if (h.get("x-akamai-transformed") || server.includes("akamai")) return "Akamai";
  if (h.get("x-sucuri-id") || server.includes("sucuri")) return "Sucuri";
  if (h.get("x-fastly-request-id") || via.includes("varnish") && h.get("x-served-by")) return "Fastly";
  if (server.includes("ddos-guard")) return "DDoS-Guard";
  return null;
}

export async function probeHttp(url: string, timeoutMs = HTTP_TIMEOUT_MS) {
  const t0 = performance.now();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { method: "GET", redirect: "follow", signal: ctrl.signal, headers: { "User-Agent": UA, Accept: "text/html,*/*;q=0.8" } });
    const ms = Math.round(performance.now() - t0);
    try { await res.body?.cancel(); } catch { /* abaikan */ }
    return { status: res.status, ms, cdn: detectCdn(res.headers), error: null as string | null };
  } catch (e) {
    return { status: 0, ms: null as number | null, cdn: null as string | null, error: String((e as Error)?.message ?? e) };
  } finally {
    clearTimeout(timer);
  }
}

type Ssl = { valid: boolean | null; days: number | null; issuer: string | null };

/** Baca sertifikat TLS: valid/tidak, sisa hari, dan penerbit. valid=null berarti tidak dapat ditentukan. */
export function sslInfo(host: string, port = 443, timeoutMs = TLS_TIMEOUT_MS): Promise<Ssl> {
  const unknown: Ssl = { valid: null, days: null, issuer: null };
  return new Promise((resolve) => {
    let done = false;
    let sock: tls.TLSSocket | undefined;
    const finish = (v: Ssl) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { sock?.destroy(); } catch { /* abaikan */ }
      resolve(v);
    };
    const timer = setTimeout(() => finish(unknown), timeoutMs);
    try {
      // rejectUnauthorized:false supaya sertifikat yang bermasalah tetap bisa dibaca; keabsahan dinilai lewat sock.authorized
      // SNI tidak boleh berupa alamat IP, jadi hanya diisi untuk nama domain
      const servername = /^[\d.]+$/.test(host) ? undefined : host;
      sock = tls.connect({ host, port, servername, rejectUnauthorized: false }, () => {
        try {
          const c = sock!.getPeerCertificate();
          const to = c && c.valid_to ? Date.parse(c.valid_to) : NaN;
          const days = Number.isFinite(to) ? Math.floor((to - Date.now()) / 86_400_000) : null;
          const issuer = (c?.issuer?.O as string) || (c?.issuer?.CN as string) || null;
          finish({ valid: sock!.authorized === true && (days === null || days >= 0), days, issuer });
        } catch {
          finish(unknown);
        }
      });
      sock.on("error", () => finish(unknown));
    } catch {
      finish(unknown);
    }
  });
}

export type Row = {
  aplikasi_id: string;
  http_public_status: number | null;
  http_public_ms: number | null;
  cdn: string | null;
  ssl_valid: boolean | null;
  ssl_days: number | null;
  ssl_issuer: string | null;
  checked_at: string;
};

/** Cek satu website. Mengembalikan null bila host tidak aman/publik (dilewati). */
export async function checkSite(app: { id: string; domain: string }): Promise<Row | null> {
  const host = String(app.domain ?? "").trim().toLowerCase();
  if (!isSafeHost(host)) return null;

  const [http, ssl] = await Promise.all([probeHttp(`https://${host}`), sslInfo(host)]);
  let { status, ms, cdn } = http;
  let valid = ssl.valid;
  const httpsOk = http.status > 0;

  // HTTPS gagal karena sertifikat bermasalah → sertifikat tidak valid; ambil status lewat HTTP biasa
  if (!httpsOk && /cert|ssl|tls|handshake|unknown ?issuer|expired/i.test(http.error ?? "")) {
    valid = false;
    const plain = await probeHttp(`http://${host}`);
    status = plain.status; ms = plain.ms; cdn = plain.cdn;
  }
  // Pembacaan sertifikat tidak tersedia, tapi HTTPS berhasil → sertifikat tepercaya (sisa hari tidak diketahui)
  if (valid === null && httpsOk) valid = true;

  return {
    aplikasi_id: app.id,
    http_public_status: status,
    http_public_ms: ms,
    cdn,
    ssl_valid: valid,
    ssl_days: ssl.days,
    ssl_issuer: ssl.issuer,
    checked_at: new Date().toISOString(),
  };
}

/** Jalankan fn untuk banyak item dengan batas paralel dan tenggat waktu. */
async function pool<T, R>(items: T[], size: number, deadline: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  let i = 0;
  async function worker() {
    while (i < items.length) {
      if (Date.now() > deadline) return;
      out.push(await fn(items[i++]));
    }
  }
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, worker));
  return out;
}

/* ---------------- Handler ---------------- */

export async function handler(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders() });
  if (req.method !== "POST") return json({ error: "Metode tidak diizinkan." }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) return json({ error: "Konfigurasi server Supabase tidak lengkap." }, 500);
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  // --- Autentikasi: jadwal (CRON_SECRET) atau user yang sedang login ---
  const cronSecret = Deno.env.get("CRON_SECRET");
  const isCron = !!cronSecret && safeEqual(req.headers.get("x-cron-secret") ?? "", cronSecret);
  if (!isCron) {
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data, error } = token ? await admin.auth.getUser(token) : { data: null, error: new Error("no token") };
    if (error || !data?.user) return json({ error: "Tidak terautentikasi. Silakan masuk kembali." }, 401);
  }

  let body: { aplikasi_id?: string; mode?: string } = {};
  try { body = await req.json(); } catch { /* body kosong → mode all */ }
  const mode = body.mode ?? (body.aplikasi_id ? "check" : "all");
  const id = body.aplikasi_id;

  try {
    /* ----- Tangkapan layar (opsional) ----- */
    if (mode === "screenshot") {
      if (!id) return json({ error: "aplikasi_id wajib diisi." }, 400);
      const tpl = Deno.env.get("SCREENSHOT_URL_TEMPLATE");
      if (!tpl) return json({ error: "Tangkapan layar belum dikonfigurasi (secret SCREENSHOT_URL_TEMPLATE belum diatur)." }, 501);
      const { data: apps, error } = await admin.from("aplikasi").select("id,domain").eq("id", id).limit(1);
      if (error) throw error;
      const app = apps?.[0];
      if (!app) return json({ error: "Aplikasi tidak ditemukan." }, 404);
      const host = String(app.domain).trim().toLowerCase();
      if (!isSafeHost(host)) return json({ error: "Domain ini tidak dapat diambil tangkapan layarnya dari internet." }, 422);
      const shot = tpl.replace("{domain}", host);
      if (!/^https:\/\//.test(shot)) return json({ error: "SCREENSHOT_URL_TEMPLATE harus diawali https://" }, 500);
      const patch = { screenshot_url: shot, screenshot_at: new Date().toISOString() };
      const { data: upd, error: e1 } = await admin.from("monitoring").update(patch).eq("aplikasi_id", id).select("aplikasi_id");
      if (e1) throw e1;
      if (!upd || upd.length === 0) {
        const { error: e2 } = await admin.from("monitoring").insert({ aplikasi_id: id, ...patch, checked_at: null });
        if (e2) throw e2;
      }
      return json({ ok: true, screenshot_url: shot });
    }

    /* ----- Cek satu aplikasi ----- */
    if (mode === "check" && id) {
      const { data: apps, error } = await admin.from("aplikasi").select("id,domain").eq("id", id).limit(1);
      if (error) throw error;
      const app = apps?.[0];
      if (!app) return json({ error: "Aplikasi tidak ditemukan." }, 404);
      const row = await checkSite(app);
      if (!row) return json({ error: "Domain ini bukan host publik (IP privat, localhost, atau format tidak valid), sehingga tidak dapat dicek dari internet." }, 422);
      const { error: e } = await admin.from("monitoring").upsert(row, { onConflict: "aplikasi_id" });
      if (e) throw e;
      return json({ ok: true, checked: 1, skipped: 0, remaining: 0, result: { domain: app.domain, ...row } });
    }

    /* ----- Cek semua aplikasi Aktif ----- */
    if (mode === "all") {
      const { data: apps, error } = await admin.from("aplikasi").select("id,domain").eq("status", "Aktif").limit(MAX_APPS);
      if (error) throw error;
      const list = apps ?? [];
      const results = await pool(list, CONCURRENCY, Date.now() + BATCH_DEADLINE_MS, (a) => checkSite(a));
      const rows = results.filter((r): r is Row => r !== null);
      if (rows.length) {
        const { error: e } = await admin.from("monitoring").upsert(rows, { onConflict: "aplikasi_id" });
        if (e) throw e;
      }
      return json({ ok: true, checked: rows.length, skipped: results.length - rows.length, remaining: list.length - results.length });
    }

    return json({ error: "Mode tidak dikenal. Gunakan check, screenshot, atau all." }, 400);
  } catch (e) {
    const msg = (e as { message?: string })?.message ?? String(e);
    console.error("check-website gagal:", msg);
    return json({ error: "Gagal memproses: " + msg }, 500);
  }
}

Deno.serve(handler);
