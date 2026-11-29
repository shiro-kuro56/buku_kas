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

// Dijalankan tiap 5 menit (lihat netlify.toml). Mengirim pengingat yang jatuh tempo.

function lokal(tz, now) {
  let f;
  try { f = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }); }
  catch (e) { f = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }); }
  const o = {}; f.formatToParts(now).forEach(p => { o[p.type] = p.value; });
  return { date: o.year + "-" + o.month + "-" + o.day, ym: o.year + "-" + o.month, day: +o.day, min: (+o.hour) * 60 + (+o.minute), dim: new Date(+o.year, +o.month, 0).getDate() };
}
const mnt = (s) => { const p = String(s || "").split(":"); return (+p[0]) * 60 + (+p[1] || 0); };
const rp = (n) => "Rp " + Math.round(n || 0).toLocaleString("id-ID");
const jam = (s) => String(s).replace(":", ".");

function rencana(row, L) {
  const pf = row.prefs || {}, sm = row.summary || {}, sent = row.sent || {}, out = [];
  const jendela = (target) => L.min >= target && L.min < target + 120;
  const add = (key, title, body) => { if (!sent[key]) out.push({ key, title, body }); };

  if (pf.catat && pf.catat.on && jendela(mnt(pf.catat.jam || "18:00")) && sm.lastSale !== L.date) {
    add("catat:" + L.date, "Sudah catat penjualan hari ini?", "Belum ada penjualan tercatat hari ini. Catat sekarang supaya laba tidak terlewat.");
  }
  if (pf.tutup && pf.tutup.on && sm.jamTutup) {
    const mm = +pf.tutup.menit || 30, t = mnt(sm.jamTutup) - mm;
    if (t >= 0 && jendela(t) && L.min < mnt(sm.jamTutup)) {
      add("tutup:" + L.date, "Laporan segera ditutup", "Laporan hari ini ditutup jam " + jam(sm.jamTutup) + " (" + mm + " menit lagi). Pastikan semua catatan sudah masuk.");
    }
  }
  if (pf.selesai && pf.selesai.on && sm.jamTutup && jendela(mnt(sm.jamTutup)) && sm.hari === L.date && sm.nyata) {
    add("selesai:" + L.date, "Laporan hari ini siap ditutup",
      "Laba bersih usaha " + rp(sm.bersih) + " dari omzet " + rp(sm.omzet) + (sm.qty ? " (" + sm.qty + " porsi)" : "") + ". " + (sm.dompet && sm.bersih > 0 ? "Laba akan masuk ke dompet " + sm.dompet + " saat laporan ditutup. " : "") + "Buka Kaskit supaya laporan tersimpan ke riwayat.");
  }
  if (pf.anggaran && pf.anggaran.on && L.min >= 7 * 60 && L.min < 21 * 60) {
    const batas = +pf.anggaran.persen || 80;
    (sm.anggaran || []).forEach(a => {
      if (a.p < batas) return;
      const lv = a.p >= 100 ? 100 : batas;
      add("ang:" + a.k + ":" + L.ym + ":" + lv, a.p >= 100 ? "Anggaran " + a.k + " terlampaui" : "Anggaran " + a.k + " hampir habis",
        "Pengeluaran " + a.k + " bulan ini sudah " + a.p + "% dari anggaran.");
    });
  }
  if (pf.tagihan && pf.tagihan.on && L.min >= 8 * 60 && L.min < 12 * 60) {
    const lead = +pf.tagihan.hari || 0;
    (sm.tagihan || []).forEach(b => {
      const due = Math.min(+b.t || 1, L.dim);
      if (due - lead !== L.day) return;
      const kapan = lead === 0 ? "hari ini" : lead === 1 ? "besok" : lead + " hari lagi";
      add("tg:" + b.n + ":" + L.ym + ":" + lead, "Tagihan " + b.n + " jatuh tempo " + kapan, (b.j ? rp(b.j) + " " : "") + "jatuh tempo tanggal " + due + ".");
    });
  }
  return out;
}

exports.handler = async () => {
  if (!setup()) return { statusCode: 500, body: "Belum dikonfigurasi" };
  const r = await fetch(U + "/rest/v1/push_subs?select=*", { headers: H });
  if (!r.ok) return { statusCode: 502, body: "Gagal membaca data" };
  const rows = await r.json(), now = new Date();
  let terkirim = 0;
  for (const row of rows) {
    const L = lokal(row.tz || "Asia/Jakarta", now), list = rencana(row, L);
    if (!list.length) continue;
    const sent = Object.assign({}, row.sent || {});
    let gone = false;
    for (const n of list) {
      const o = await kirim(row, { title: n.title, body: n.body, tag: n.key, url: "./" });
      if (o.ok) { sent[n.key] = L.date; terkirim++; }
      else if (o.gone) { gone = true; break; }
    }
    if (gone) { await hapusSub(row.id); continue; }
    const batas = new Date(now.getTime() - 40 * 864e5).toISOString().slice(0, 10);
    Object.keys(sent).forEach(k => { if (sent[k] < batas) delete sent[k]; });
    await fetch(U + "/rest/v1/push_subs?id=eq." + encodeURIComponent(row.id), { method: "PATCH", headers: H, body: JSON.stringify({ sent }) });
  }
  return { statusCode: 200, body: "Terkirim: " + terkirim };
};
  
