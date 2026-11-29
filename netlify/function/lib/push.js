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
module.exports = { U, K, H, setup, kirim, hapusSub };
