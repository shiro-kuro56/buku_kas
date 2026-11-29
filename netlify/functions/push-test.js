const { U, K, H, setup, kirim, hapusSub } = require("./lib/push");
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
  
