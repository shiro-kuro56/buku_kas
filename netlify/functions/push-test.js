// Helper bersama untuk fungsi push Kaskit
const webpush = require("web-push");
const U = process.env.SUPABASE_URL, K = process.env.SUPABASE_SERVICE_KEY;
const H = { apikey: K, Authorization: "Bearer " + K, "Content-Type": "application/json" };
let siap = false;
function setup() {
  if (siap) return true;
  const pub = process.env.VAPID_PUBLIC_KEY, priv = process.env.VAPID_PRIVATE_KEY;
  if (!U || !K || !pub || !priv) return false;
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:admin@kaskit.app", pub, priv);
  siap = true; return true;
}
async function kirim(sub, payload) {
  try {
    await webpush.sendNotification(
      { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      JSON.stringify(payload), { TTL: 3600 }
    );
    return { ok: true };
  } catch (e) {
    return { ok: false, gone: e.statusCode === 404 || e.statusCode === 410 };
  }
}
async function hapusSub(id) {
  await fetch(U + "/rest/v1/push_subs?id=eq." + encodeURIComponent(id), { method: "DELETE", headers: H });
}

const res = (s, b) => ({ statusCode: s, headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) });
exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return res(405, { error: "Method not allowed" });
  if (!setup()) return res(500, { error: "Server notifikasi belum dikonfigurasi" });
  const token = (event.headers.authorization || "").replace(/^Bearer /i, "");
  if (!token) return res(401, { error: "Sesi tidak valid" });
  const me = await fetch(U + "/auth/v1/user", { headers: { apikey: K, Authorization: "Bearer " + token } });
  if (!me.ok) return res(401, { error: "Sesi tidak valid" });
  const uid = (await me.json()).id;
  const r = await fetch(U + "/rest/v1/push_subs?select=*&user_id=eq." + encodeURIComponent(uid), { headers: H });
  const subs = r.ok ? await r.json() : [];
  if (!subs.length) return res(404, { error: "Perangkat ini belum terdaftar" });
  let sent = 0;
  for (const s of subs) {
    const o = await kirim(s, { title: "Kaskit", body: "Notifikasi tes berhasil. Pengingat akan muncul seperti ini.", tag: "tes", url: "./" });
    if (o.ok) sent++; else if (o.gone) await hapusSub(s.id);
  }
  return res(200, { sent });
};
  
