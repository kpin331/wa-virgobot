// modul/_inti/pinjol.js — mesin inti, di-require langsung oleh virgobot8.js (bukan modul perintah).
// core.X = fungsi/variabel milik file lain, dibaca saat dipakai.

module.exports = (core) => {
// Pinjol: satu utang aktif per pemain (j.pinjol di dataplayerjudol.json). Tidak ada timer, bunga dihitung dari waktu pinjam setiap pemain memakai perintah.
const PINJOL_ADMIN = 0.15 // biaya admin, dipotong di muka dari jumlah pinjaman
const PINJOL_BUNGA = 0.2 // per hari, flat dari pokok
const PINJOL_DAY_MS = 24 * 60 * 60 * 1000 // 1 hari = batas jatuh tempo
const PINJOL_MAX_DAYS = 5 // bunga berhenti naik di hari ke-5 (maks 100% dari pokok), setelah itu blacklist
const PINJOL_LIMITS = [50000, 100000, 250000, 500000, 1000000] // limit per level; saat menunggak limit dipotong 50%
const PINJOL_MIN = 10000
const PINJOL_TOTAL_MAX = 5000000 // batas pokok setelah utang lama digabung (gali lubang tutup lubang)
// ----- Pinjol -----
// Satu catatan utang per pemain di j.pinjol. Tidak ada timer: bunga dan jatuh tempo dihitung dari j.pinjol.sejak setiap kali pemain
// memakai perintah game, jadi aman kalau bot restart. Semua fungsi logika di bawah sinkron (tanpa await).
function pinjolOf(j) {
  if (!j.pinjol || typeof j.pinjol !== 'object') j.pinjol = core.pinjolClean(null)
  return j.pinjol
}
// hari = hari berjalan (min 1, maks PINJOL_MAX_DAYS); bunga = 20% x pokok x hari; tagihan = pokok + bunga - dibayar.
// telat = lewat 24 jam; macet = sudah masuk hari ke-5 (bunga mentok).
function pinjolState(pj, now = Date.now()) {
  if (!pj.aktif) return { aktif: false, pokok: 0, bunga: 0, tagihan: 0, hari: 0, jatuhTempo: 0, telat: false, macet: false }
  const elapsed = Math.max(0, now - pj.sejak)
  const raw = Math.ceil(elapsed / PINJOL_DAY_MS)
  const hari = Math.min(PINJOL_MAX_DAYS, Math.max(1, raw))
  const bunga = Math.round(pj.pokok * PINJOL_BUNGA * hari)
  return { aktif: true, pokok: pj.pokok, bunga, tagihan: Math.max(0, pj.pokok + bunga - pj.dibayar), hari, jatuhTempo: pj.sejak + PINJOL_DAY_MS, telat: elapsed > PINJOL_DAY_MS, macet: raw >= PINJOL_MAX_DAYS }
}
// Utang lunas: tepat waktu = level naik, telat = level turun (min 1), blacklist = kembali ke level 1.
function pinjolLunas(pj, telat) {
  const lama = pj.level
  const macet = pj.blacklist
  pj.level = macet ? 1 : telat ? Math.max(1, pj.level - 1) : Math.min(PINJOL_LIMITS.length, pj.level + 1)
  pj.aktif = false; pj.pokok = 0; pj.dibayar = 0; pj.sejak = 0; pj.sita = false; pj.blacklist = false
  return { lama, baru: pj.level, macet, telat }
}
// Dipanggil di awal perintah game pemain. Setelah jatuh tempo: auto-debet SATU kali (ambil min(saldo, tagihan)), lalu blacklist kalau bunga sudah mentok.
// Pemain yang sudah meninggal dilewati (utangnya dibekukan). Hasil: null | { sita, baruTelat, lunas, st }.
function pinjolSettle(key, now = Date.now()) {
  const rec = core.userData[key]; const j = core.judolGet(key)
  if (!rec || !j || j.sudahmati) return null
  const pj = pinjolOf(j)
  if (!pj.aktif) return null
  let st = pinjolState(pj, now)
  let sita = 0; let baruTelat = false; let lunas = null; let changed = false
  if (st.tagihan <= 0) { lunas = pinjolLunas(pj, false); changed = true }
  else {
    if (st.telat && !pj.sita) {
      sita = Math.min(rec.wallet, st.tagihan)
      rec.wallet -= sita; pj.dibayar += sita; pj.sita = true; baruTelat = true; changed = true
      st = pinjolState(pj, now)
      if (st.tagihan <= 0) lunas = pinjolLunas(pj, true)
    }
    if (!lunas && st.macet && !pj.blacklist) { pj.blacklist = true; changed = true }
  }
  if (changed) { core.userSave(); core.judolSave(); core.log(`💳 pinjol ${key}: auto-debet ${sita}${lunas ? ' (lunas)' : ''}`) }
  return { sita, baruTelat, lunas, st: pinjolState(pj, now) }
}
// Simulasi pinjaman tanpa mengubah data. Pinjam lagi hanya boleh saat lunas, atau setelah jatuh tempo (limit 50%, utang lama digabung ke pokok baru).
function pinjolQuote(key, amount, now = Date.now()) {
  const pj = pinjolOf(core.judolEnsure(key))
  const st = pinjolState(pj, now)
  if (st.aktif && (pj.blacklist || st.macet)) return { error: 'blacklist', st }
  if (st.aktif && !st.telat) return { error: 'aktif', st }
  const base = PINJOL_LIMITS[pj.level - 1]
  const limit = st.aktif ? Math.floor(base / 2) : base
  const lama = st.aktif ? st.tagihan : 0
  if (amount < PINJOL_MIN) return { error: 'min', limit, st }
  if (amount > limit) return { error: 'limit', limit, st }
  const pokokBaru = lama + amount
  if (pokokBaru > PINJOL_TOTAL_MAX) return { error: 'total', limit, st }
  const admin = Math.floor(amount * PINJOL_ADMIN)
  return { limit, lama, pokokBaru, admin, cair: amount - admin, tagihanBesok: Math.round(pokokBaru * (1 + PINJOL_BUNGA)), st }
}
function pinjolAmbil(key, amount, now = Date.now()) {
  const rec = core.userData[key]
  if (!rec) return { error: 'none' }
  const j = core.judolEnsure(key)
  if (j.sudahmati) return { error: 'dead' }
  const pr = pinjolSettle(key, now)
  const q = pinjolQuote(key, amount, now)
  if (q.error) return { error: q.error, q, pr }
  const pj = pinjolOf(j)
  rec.wallet = Math.min(core.WALLET_MAX, rec.wallet + q.cair)
  pj.aktif = true; pj.pokok = q.pokokBaru; pj.dibayar = 0; pj.sejak = now; pj.sita = false; pj.blacklist = false
  if (pr) pr.st = pinjolState(pj, now) // ekor balasan memakai keadaan sesudah pinjaman baru, bukan utang lama
  core.userSave(); core.judolSave()
  return { ...q, pr, balance: rec.wallet }
}
// req = jumlah atau 'all'. Jumlah melebihi tagihan dibayar sebesar tagihan saja.
function pinjolBayar(key, req, now = Date.now()) {
  const rec = core.userData[key]
  if (!rec) return { error: 'none' }
  const j = core.judolEnsure(key)
  if (j.sudahmati) return { error: 'dead' }
  const pr = pinjolSettle(key, now)
  const pj = pinjolOf(j)
  const st = pinjolState(pj, now)
  if (!st.aktif) return { error: 'kosong', pr }
  const pay = Math.min(req === 'all' ? rec.wallet : req, st.tagihan)
  if (pay <= 0) return { error: 'saldo0', st, pr }
  if (pay > rec.wallet) return { error: 'saldo', balance: rec.wallet, st, pr }
  rec.wallet -= pay; pj.dibayar += pay
  const sisa = pinjolState(pj, now)
  const lunas = sisa.tagihan <= 0 ? pinjolLunas(pj, st.telat) : null
  if (pr) pr.st = pinjolState(pj, now) // ekor balasan (penagih, tagihan) memakai keadaan SESUDAH pembayaran, bukan sebelumnya
  core.userSave(); core.judolSave()
  return { pay, sisa: lunas ? 0 : sisa.tagihan, st: lunas ? st : sisa, lunas, balance: rec.wallet, pr }
}
const pinjolDur = (ms) => {
  const m = Math.max(0, Math.floor(ms / 60000)); const h = Math.floor(m / 60)
  return h ? `${h} jam ${m % 60} menit` : `${m} menit`
}
const PINJOL_NAG = [
  '📞 Penagih: "Kak, utangnya jangan lupa ya. Kami tahu kamu online."',
  '📞 Penagih: "Kami cuma mengingatkan dengan sopan. Sopan itu gratis, bunganya tidak."',
  '📞 Penagih: "Kak, kami bisa menunggu. Bunganya juga bisa."',
  '📞 Penagih: "Selamat siang. Ini bukan teror, ini layanan pengingat pelanggan."',
  '📞 Penagih: "Utang itu amanah, Kak. Amanah yang berbunga 20% per hari."',
]
const pinjolLevelText = (l) => l.macet ? `Blacklist dicabut, limit kembali ke ${core.rp(PINJOL_LIMITS[0])}.`
  : l.baru > l.lama ? `Tepat waktu! Limit naik ke ${core.rp(PINJOL_LIMITS[l.baru - 1])}.`
  : l.baru < l.lama ? `Telat bayar, limit turun ke ${core.rp(PINJOL_LIMITS[l.baru - 1])}.`
  : `Limit pinjolmu tetap ${core.rp(PINJOL_LIMITS[l.baru - 1])}.`
// Ekor balasan: kabar auto-debet (kalau baru terjadi) dan penagih (kalau menunggak). Kosong kalau tidak ada urusan pinjol.
function pinjolTail(pr) {
  if (!pr) return ''
  let t = ''
  if (pr.lunas && pr.baruTelat) t += `\n\n🏦 *AUTO-DEBET PINJOL*\nLewat jatuh tempo, ${core.rp(pr.sita)} disita dari walletmu dan utangmu lunas. ${pinjolLevelText(pr.lunas)}`
  else if (pr.baruTelat) t += `\n\n🏦 *AUTO-DEBET PINJOL*\n${pr.sita > 0 ? `Lewat jatuh tempo, ${core.rp(pr.sita)} disita dari walletmu.` : 'Lewat jatuh tempo, tapi walletmu kosong: tidak ada yang bisa disita.'}`
  if (pr.st.aktif && pr.st.telat) t += `\n\n${PINJOL_NAG[Math.floor(Math.random() * PINJOL_NAG.length)]}\n💳 Tagihan pinjol: ${core.rp(pr.st.tagihan)}${pr.st.macet ? ' (blacklist)' : ''}`
  return t
}
function pinjolStatusText(st, now = Date.now()) {
  return `Pokok: ${core.rp(st.pokok)}\nTagihan sekarang: *${core.rp(st.tagihan)}*\n` +
    (st.macet ? '🚫 Bunga sudah mentok dan kamu masuk blacklist SLIK. Lunasi dulu.'
      : st.telat ? `⏰ Sudah lewat jatuh tempo. Bunga hari ke-${st.hari} dari ${PINJOL_MAX_DAYS}.`
      : `⏰ Jatuh tempo: ${pinjolDur(st.jatuhTempo - now)} lagi`)
}
// Blok tambahan di bawah .wallet: hanya muncul kalau pemain punya utang.
function pinjolWalletBlock(key, pr) {
  const j = core.judolGet(key)
  if (!j || j.sudahmati) return ''
  const st = pinjolState(pinjolOf(j))
  return (st.aktif ? `\n${core.THIN}\n💳 *PINJOL*\n${pinjolStatusText(st)}` : '') + pinjolTail(pr)
}
function pinjolInfoText(key) {
  const pj = pinjolOf(core.judolEnsure(key)); const st = pinjolState(pj)
  let t = `💳 *PINJOL KILAT*\n${core.THIN}\nPinjam uang instan, cair 1 menit, tanpa jaminan, tanpa ampun.\n\n` +
    `• Gunakan: *.pinjol <jumlah>* (contoh: .pinjol 50000) atau *.pinjol all* untuk pinjaman sebesar limit maksimalmu\n` +
    `• Minimal ${core.rp(PINJOL_MIN)}. Biaya admin ${Math.round(PINJOL_ADMIN * 100)}% dipotong di muka\n` +
    `• Bunga ${Math.round(PINJOL_BUNGA * 100)}% per hari dari pokok (maksimal ${PINJOL_MAX_DAYS} hari), jatuh tempo 24 jam\n` +
    `• Telat bayar: saldo disita otomatis (sekali), penagih datang, transfer diblokir\n` +
    `• Bayar dengan *.bayarpinjol <jumlah/all>*\n${core.THIN}\n` +
    `Limit kamu: *${core.rp(PINJOL_LIMITS[pj.level - 1])}* (level ${pj.level}/${PINJOL_LIMITS.length})`
  if (st.aktif) t += `\n${core.THIN}\n${pinjolStatusText(st)}`
  return t
}
function pinjolErrorText(q) {
  if (q.error === 'blacklist') return `🚫 Kamu masuk blacklist SLIK. Lunasi utangmu (${core.rp(q.st.tagihan)}) dengan *.bayarpinjol* dulu.`
  if (q.error === 'aktif') return `❌ Utangmu masih berjalan (tagihan ${core.rp(q.st.tagihan)}). Pinjaman baru hanya bisa setelah lunas, atau setelah lewat jatuh tempo (itu pun limitnya dipotong 50%). Bayar dengan *.bayarpinjol <jumlah/all>*.`
  if (q.error === 'min') return `❌ Pinjaman minimal ${core.rp(PINJOL_MIN)}.`
  if (q.error === 'limit') return `❌ Melebihi limit. Limit kamu sekarang ${core.rp(q.limit)}${q.st.aktif ? ' (dipotong 50% karena menunggak)' : ''}.`
  if (q.error === 'total') return `❌ Total utang setelah digabung melebihi batas ${core.rp(PINJOL_TOTAL_MAX)}. Bayar sebagian dulu dengan *.bayarpinjol*.`
  return '❌ Pinjaman tidak bisa diproses.'
}
function pinjolTermsText(amount, q) {
  return `💳 *PINJOL KILAT*\nPersetujuan kilat: cair 1 menit, tanpa jaminan, tanpa mikir.\n\n` +
    `Pinjaman: ${core.rp(amount)}\nBiaya admin ${Math.round(PINJOL_ADMIN * 100)}%: -${core.rp(q.admin)}\nMasuk wallet: *${core.rp(q.cair)}*\n` +
    (q.lama > 0 ? `🔁 Utang lama ${core.rp(q.lama)} digabung ke pinjaman baru. Pokok baru: ${core.rp(q.pokokBaru)}\n` : '') +
    `Bunga: ${Math.round(PINJOL_BUNGA * 100)}% per hari dari pokok (maksimal ${PINJOL_MAX_DAYS} hari)\n` +
    `Jatuh tempo: 24 jam. Tagihan kalau lunas besok: *${core.rp(q.tagihanBesok)}*\n\n` +
    `⚠️ Telat bayar: saldo disita otomatis, penagih datang, transfer diblokir.\n\n` +
    `Balas pesan ini dengan angka:\n1 — Ajukan, aku pasrah\n2 — Batal, aku masih waras\n(berlaku 1 menit)`
}
function pinjolCairText(r) {
  return `💳 *PINJOL CAIR*\n${core.THIN}\nPinjaman: ${core.rp(r.cair + r.admin)}\nBiaya admin ${Math.round(PINJOL_ADMIN * 100)}%: -${core.rp(r.admin)}\nMasuk wallet: *${core.rp(r.cair)}*\n` +
    (r.lama > 0 ? `🔁 Utang lama ${core.rp(r.lama)} digabung. Pokok baru: ${core.rp(r.pokokBaru)}\n` : '') +
    `⏰ Jatuh tempo: 24 jam lagi. Tagihan kalau lunas besok: *${core.rp(r.tagihanBesok)}*\n💰 Saldo: ${core.rp(r.balance)}\n${core.THIN}\nBayar dengan *.bayarpinjol <jumlah/all>*`
}

return { PINJOL_ADMIN, PINJOL_BUNGA, PINJOL_DAY_MS, PINJOL_MAX_DAYS, PINJOL_LIMITS, PINJOL_MIN, PINJOL_TOTAL_MAX, pinjolOf, pinjolState, pinjolLunas, pinjolSettle, pinjolQuote, pinjolAmbil, pinjolBayar, pinjolDur, PINJOL_NAG, pinjolLevelText, pinjolTail, pinjolStatusText, pinjolWalletBlock, pinjolInfoText, pinjolErrorText, pinjolTermsText, pinjolCairText }
}
