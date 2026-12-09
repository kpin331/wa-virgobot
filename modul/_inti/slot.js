// modul/_inti/slot.js — mesin inti, di-require langsung oleh virgobot8.js (bukan modul perintah).
// core.X = fungsi/variabel milik file lain, dibaca saat dipakai.

module.exports = (core) => {
// Slot: pengali hadiah. Peluang per spin dihitung adaptif oleh slotAdaptiveRoll() (mode .settingslot adaptif).
const SLOT_MIN_BET = 1000
const SLOT_COOLDOWN_MS = 3000
const SLOT_MULT_WIN = 2
const SLOT_MULT_BIG = 5
const SLOT_MULT_JACKPOT = 50
// Mode normal (.settingslot on): peluang tiap hasil TETAP dan sama untuk semua pemain, tidak peduli saldo, besar taruhan, atau riwayat spin.
// Per spin: jackpot 0,4% (x50) | menang besar 3% (x5) | menang 20% (x2) | seri 20% (x1) | kalah 56,6%.
// Peluang menang (apa pun) 23,4%. RTP = 0,95: rata-rata tiap Rp100 yang dipertaruhkan kembali Rp95, jadi bisa untung maupun rugi.
const SLOT_NORMAL_P = { jackpot: 0.004, big: 0.03, win: 0.2, push: 0.2 }
// Mode adaptif (.settingslot adaptif): aturan yang terlihat pemain SAMA dengan mode normal (tiga sama = menang, dua sama = seri, semua beda = kalah).
// Yang bergeser diam-diam hanya peluang tiap kelas hasil. Awalnya sedikit lebih murah hati dari mode normal, lalu RTP turun bertahap sampai jauh di bawahnya (makin lama bermain makin terkuras).
const SLOT_HOOK_SPINS = 12 // fase umpan: spin awal jauh lebih murah hati dari mode normal (RTP 0,95)
const SLOT_HOOK_RTP = 1.55 // fase bait dibuat lebih gacor (sebelumnya 1,35 selama 10 spin); setelah itu RTP turun bertahap
const SLOT_RAMP_SPINS = 20 // setelah umpan, RTP turun bertahap ke RTP dasar
const SLOT_BASE_RTP = 0.6 // RTP dasar jangka panjang (mode normal 0,95), pemain makin lama makin terkuras
const SLOT_RTP_MIN = 0.3
const SLOT_RTP_MAX = 1.6
const SLOT_P_PUSH = SLOT_NORMAL_P.push // peluang seri dijaga sama seperti mode normal (20%) supaya tampilan hasilnya mirip
const SLOT_PITY_FROM = 14 // kalah beruntun ke-14 (seri tidak dihitung) mulai ada pity: kemenangan kecil yang makin pasti datang
const SLOT_SYMBOLS = ['🍒', '🍋', '🔔', '⭐', '7️⃣', '💎']
const SLOT_HIGH = ['⭐', '7️⃣', '💎'] // simbol bernilai tinggi, dipakai untuk efek hampir menang
const SLOT_LOW = ['🍒', '🍋', '🔔']
// Mode gacor (.settingslot gacor): sama seperti mode normal (peluang tetap, tanpa memandang saldo/taruhan/riwayat), tapi tabel peluang menang
// diskalakan naik supaya RTP = 1,2 (peluang seri tetap 20%). Per spin kira-kira: jackpot 0,53% (x50) | besar 4% (x5) | menang 26,7% (x2) | seri 20% | kalah 48,8%.
// Pemain tetap kalah hampir separuh spin; hasil simulasi: setelah 10/100/300 spin sekitar 51%/41%/18% pemain masih rugi, jadi condong untung tapi bukan pasti untung.
const SLOT_GACOR_RTP = 1.2
const SLOT_GACOR_P = (() => {
  const P = SLOT_NORMAL_P
  const sc = (SLOT_GACOR_RTP - P.push) / (P.jackpot * SLOT_MULT_JACKPOT + P.big * SLOT_MULT_BIG + P.win * SLOT_MULT_WIN)
  return { jackpot: P.jackpot * sc, big: P.big * sc, win: P.win * sc, push: P.push }
})()
// ----- Slot -----
// ===== Mode adaptif (.settingslot adaptif) =====
// Pola "umpan lalu jerat". Yang dihitung tiap spin:
//  - fase spin (umpan -> peralihan -> RTP dasar); RTP turun pelan-pelan dari 1,10 ke 0,60
//  - besar taruhan terhadap saldo: all in / taruhan besar dapat RTP sedikit lebih rendah, taruhan receh sedikit lebih baik
//  - sisa saldo setelah taruhan: kalau tinggal tipis, sedikit dikasihani supaya terus bermain
//  - deteksi mengejar kerugian: taruhan naik 2x lipat setelah kalah dapat RTP lebih rendah
//  - saldo besar dan taruhan bernominal besar dikuras lebih keras
//  - pity: setelah kalah beruntun, kemenangan kecil (x2) makin pasti datang
//  - efek hampir menang: simbol tinggi (💎 7️⃣ ⭐) makin sering muncul di seri dan kekalahan, makin sering saat kalah beruntun
// Peluang tiap hasil diturunkan dari tabel mode normal: peluang seri tetap, peluang kelas menang diskalakan agar RTP sesuai target.
function slotTargetRtp(n, bet, wallet, lossRun, lastBet) {
  let r = n <= SLOT_HOOK_SPINS ? SLOT_HOOK_RTP
    : n <= SLOT_HOOK_SPINS + SLOT_RAMP_SPINS ? SLOT_HOOK_RTP - (n - SLOT_HOOK_SPINS) * (SLOT_HOOK_RTP - SLOT_BASE_RTP) / SLOT_RAMP_SPINS
    : SLOT_BASE_RTP
  const ratio = wallet > 0 ? bet / wallet : 1
  const sisa = wallet - bet
  // Di fase umpan penalti besar-taruhan dan "mengejar kerugian" tidak dipakai, supaya umpannya benar-benar terasa gacor
  if (n > SLOT_HOOK_SPINS) {
    if (ratio >= 0.999) r *= 0.9
    else if (ratio >= 0.5) r *= 0.93
    else if (ratio >= 0.25) r *= 0.97
    else if (ratio <= 0.05) r *= 1.05
  }
  if (sisa > 0 && sisa <= bet * 2) r *= 1.12
  if (n > SLOT_HOOK_SPINS && lastBet > 0 && bet >= lastBet * 2 && lossRun >= 2) r *= 0.85
  r *= wallet >= 1e8 ? 0.55 : wallet >= 1e7 ? 0.7 : wallet >= 1e6 ? 0.85 : 1
  r *= bet >= 1e7 ? 0.85 : bet >= 1e6 ? 0.92 : 1
  return Math.min(SLOT_RTP_MAX, Math.max(SLOT_RTP_MIN, r))
}
// j = data judol pemain (j.spin sudah termasuk spin ini), wallet = saldo sebelum taruhan dipotong.
// Hasil: { outcome, hi } dengan hi = peluang simbol tinggi dipilih saat menggambar gulungan seri/kalah.
function slotAdaptiveRoll(j, bet, wallet) {
  const n = j.spin
  const r = slotTargetRtp(n, bet, wallet, j.kalah, j.lastBet)
  const P = SLOT_NORMAL_P
  const pPush = Math.min(SLOT_P_PUSH, 0.85 * r)
  const baseWin = P.jackpot * SLOT_MULT_JACKPOT + P.big * SLOT_MULT_BIG + P.win * SLOT_MULT_WIN // pengembalian kelas menang di mode normal (0,75)
  const sc = Math.max(0.02, (r - pPush) / baseWin) // skala peluang menang terhadap mode normal
  const pJ = P.jackpot * sc
  const pB = P.big * sc
  const pW = P.win * sc
  const hi = Math.min(0.8, 0.5 + 0.04 * Math.min(j.kalah, 8) + (bet * 2 >= wallet ? 0.05 : 0))
  if (j.kalah >= SLOT_PITY_FROM && Math.random() < Math.min(0.6, 0.1 * (j.kalah - SLOT_PITY_FROM + 1))) return { outcome: 'win', hi }
  const x = Math.random()
  const outcome = x < pJ ? 'jackpot' : x < pJ + pB ? 'big' : x < pJ + pB + pW ? 'win' : x < pJ + pB + pW + pPush ? 'push' : 'lose'
  return { outcome, hi }
}
// Hasil ditentukan dulu, gambar gulungan menyesuaikan dengan aturan yang sama seperti mode normal:
// tiga sama = menang menurut simbol, dua sama (simbol apa pun) = seri, tiga beda = kalah.
function slotAdaptiveReels(outcome, hi) {
  const pick = (a) => a[Math.floor(Math.random() * a.length)]
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); [a[i], a[k]] = [a[k], a[i]] } return a }
  if (outcome === 'jackpot') return ['💎', '💎', '💎']
  if (outcome === 'big') { const t = pick(['⭐', '7️⃣']); return [t, t, t] }
  if (outcome === 'win') { const t = pick(SLOT_LOW); return [t, t, t] }
  if (outcome === 'push') {
    const t = pick(Math.random() < hi ? SLOT_HIGH : SLOT_LOW) // acak murni: 50% simbol tinggi
    return shuffle([t, t, pick(SLOT_SYMBOLS.filter((x) => x !== t))])
  }
  // kalah: tiga simbol beda; porsi yang memuat minimal dua simbol tinggi mengikuti hi (acak murni: 50%)
  const wantHigh = Math.random() < hi
  let r
  do { r = shuffle([...SLOT_SYMBOLS]).slice(0, 3) } while ((r.filter((x) => SLOT_HIGH.includes(x)).length >= 2) !== wantHigh)
  return r
}
// Mode .settingslot on: hasil diundi dari tabel tetap SLOT_NORMAL_P (RTP 0,95, menang 23,4%), lalu gambar gulungan disesuaikan
// dengan aturan yang sama: tiga sama = menang menurut simbol, dua sama = seri (taruhan kembali), semua beda = kalah.
// Gambar gulungan memakai hi 0,5 (netral, tanpa efek hampir menang).
function slotNormalSpin() {
  const P = SLOT_NORMAL_P
  const x = Math.random()
  const outcome = x < P.jackpot ? 'jackpot' : x < P.jackpot + P.big ? 'big' : x < P.jackpot + P.big + P.win ? 'win' : x < P.jackpot + P.big + P.win + P.push ? 'push' : 'lose'
  return { outcome, reels: slotAdaptiveReels(outcome, 0.5) }
}
// Mode .settingslot gacor: persis slotNormalSpin(), hanya tabelnya SLOT_GACOR_P.
function slotGacorSpin() {
  const P = SLOT_GACOR_P
  const x = Math.random()
  const outcome = x < P.jackpot ? 'jackpot' : x < P.jackpot + P.big ? 'big' : x < P.jackpot + P.big + P.win ? 'win' : x < P.jackpot + P.big + P.win + P.push ? 'push' : 'lose'
  return { outcome, reels: slotAdaptiveReels(outcome, 0.5) }
}
// ===== Mode RTP bebas (.settingslot rtp) =====
// Terpisah dari mode adaptif: peluang TETAP, tidak peduli saldo/taruhan/riwayat. Owner memilih RTP 0-321 (persen).
// Tabel diturunkan dari SLOT_NORMAL_P dengan cara yang sama seperti SLOT_GACOR_P: peluang seri tetap (maks 20%, dikecilkan kalau RTP sangat kecil
// supaya seri saja tidak melebihi RTP), peluang kelas menang diskalakan sehingga RTP persis sama dengan target.
// Dicek: RTP 95 menghasilkan tabel yang sama dengan SLOT_NORMAL_P, RTP 120 sama dengan SLOT_GACOR_P.
// Di atas RTP ~276 peluang kalah sudah 0 dan seri ikut dikecilkan; di RTP ~320,51 seri juga 0 sehingga SETIAP spin menang (jackpot 1,7% | besar 12,8% | menang 85,5%).
// Nilai di atas batas itu (sampai 321) dijepit ke tabel 100% menang.
const SLOT_RTP_PCT_MIN = 0
const SLOT_RTP_PCT_MAX = 321
function slotRtpTable(rtpPct) {
  const P = SLOT_NORMAL_P
  const pWin = P.jackpot + P.big + P.win // total peluang kelas menang di mode normal (0,234)
  const baseWin = P.jackpot * SLOT_MULT_JACKPOT + P.big * SLOT_MULT_BIG + P.win * SLOT_MULT_WIN
  const rMax = baseWin / pWin // RTP saat semua spin menang (~3,2051)
  const pct = Number(rtpPct)
  const r = Math.min(rMax, Math.max(SLOT_RTP_PCT_MIN / 100, (Number.isFinite(pct) ? pct : 95) / 100))
  let pPush = Math.min(P.push, 0.85 * r)
  let sc = Math.max(0, (r - pPush) / baseWin)
  if (pWin * sc + pPush > 1) { // RTP sangat tinggi: kalah sudah 0, seri dikecilkan sampai 0 di rMax
    sc = (r - 1) / (baseWin - pWin)
    pPush = Math.max(0, 1 - pWin * sc)
  }
  return { jackpot: P.jackpot * sc, big: P.big * sc, win: P.win * sc, push: pPush }
}
function slotRtpSpin(rtpPct) {
  const P = slotRtpTable(rtpPct)
  const sum = P.jackpot + P.big + P.win + P.push
  const x = Math.random() * (sum > 1 - 1e-9 ? sum : 1) // tabel 100% menang: tidak ada sisa peluang kalah akibat pembulatan
  const outcome = x < P.jackpot ? 'jackpot' : x < P.jackpot + P.big ? 'big' : x < P.jackpot + P.big + P.win ? 'win' : x < P.jackpot + P.big + P.win + P.push ? 'push' : 'lose'
  return { outcome, reels: slotAdaptiveReels(outcome, 0.5) }
}
// Seluruhnya sinkron (tanpa await) supaya dua .slot beruntun tidak bisa memakai saldo yang sama dua kali.
function slotExecute(key, bet) {
  const rec = core.userData[key]
  if (!rec) return { error: 'none' }
  const j = core.judolEnsure(key)
  if (j.sudahmati) return { error: 'dead' }
  if (rec.wallet < bet) return { error: 'saldo', balance: rec.wallet }
  let outcome, reels
  const conf = core.loadConf()
  const slotMode = core.slotModeOf(conf)
  if (slotMode !== 'off') {
    // Mode normal/gacor/rtp: hitungan spin tidak bertambah, jadwal spin lama lanjut dari titik terakhir saat mode ini dimatikan
    const sp = slotMode === 'gacor' ? slotGacorSpin() : slotMode === 'rtp' ? slotRtpSpin(conf.slotRtp) : slotNormalSpin()
    outcome = sp.outcome; reels = sp.reels
  } else {
    j.spin += 1
    const sp = slotAdaptiveRoll(j, bet, rec.wallet)
    outcome = sp.outcome
    reels = slotAdaptiveReels(sp.outcome, sp.hi)
  }
  const mult = outcome === 'jackpot' ? SLOT_MULT_JACKPOT : outcome === 'big' ? SLOT_MULT_BIG : outcome === 'win' ? SLOT_MULT_WIN : outcome === 'push' ? 1 : 0
  rec.wallet = Math.min(core.WALLET_MAX, rec.wallet - bet + bet * mult)
  j.streak = mult > 1 ? j.streak + 1 : 0 // combo menang berturut-turut; seri dan kalah mereset
  j.kalah = outcome === 'lose' ? j.kalah + 1 : outcome === 'push' ? j.kalah : 0 // kalah beruntun untuk pity; seri tidak memutus
  j.lastBet = bet
  core.userSave(); core.judolSave()
  return { outcome, mult, bet, reels, balance: rec.wallet, streak: j.streak }
}
function slotText(r) {
  const head = `🎰 *SLOT MACHINE*\n${core.THIN}\n[ ${r.reels.join(' | ')} ]\n${core.THIN}\n`
  const line = r.outcome === 'jackpot' ? `💎 *JACKPOT ×${r.mult}!!* +${core.rp(r.bet * (r.mult - 1))}`
    : r.outcome === 'big' ? `🌟 *MENANG BESAR ×${r.mult}!* +${core.rp(r.bet * (r.mult - 1))}`
    : r.outcome === 'win' ? `✅ *MENANG ×${r.mult}!* +${core.rp(r.bet * (r.mult - 1))}`
    : r.outcome === 'push' ? `🤝 *SERI.* Taruhan ${core.rp(r.bet)} kembali.`
    : `❌ *Kalah.* -${core.rp(r.bet)}`
  const combo = r.streak >= 2 ? `\n🔥 Combo menang ${r.streak}x berturut-turut!` : ''
  return `${head}${line}${combo}\n💰 Saldo: ${core.rp(r.balance)}`
}
function slotReplyError(res) {
  if (res.error === 'dead') return core.DEAD_TEXT.slot
  if (res.error === 'saldo') return `❌ Saldo tidak cukup. Saldo kamu ${core.rp(res.balance)}.`
  return '❌ Data pemain tidak ditemukan.'
}
// Petunjuk rahasia: peluang sangat kecil muncul di balasan .slot, hanya untuk pemain yang belum pernah menjalankan perintahnya.
// Tidak ditulis ke file; cukup memakai penanda yang sudah ada di dataplayerjudol.json (sudahvasektomi, jualorgan).
const SLOT_HINT_P = 0.004
const SLOT_HINT_VASEKTOMI = [
  `💡 *Bisikan tetangga:* "Katanya ada program KB gubernur yang bayar ${core.rp(core.VASEKTOMI_BONUS)}. Sayangnya cuma sekali seumur hidup." Coba *.vasektomi* kalau penasaran.`,
  `💡 *Info lowongan:* kantor gubernur butuh sukarelawan vasektomi. Bonus ${core.rp(core.VASEKTOMI_BONUS)}, masa depan tidak termasuk. Ketik *.vasektomi*.`,
]
const SLOT_HINT_ORGAN = [
  `💡 *Tips keuangan:* pasar gelap katanya mau beli ginjal. Kalau nekat, ketik *.jualginjal* (alias *.jualorgan*).`,
  `💡 *Bisikan pasar gelap:* "Ginjalmu masih bagus, lho. ${core.rp(core.ORGAN_PRIZE)} menunggu." Ketik *.jualginjal* kalau nyali lebih besar dari ginjal.`,
]
function slotSecretHint(key) {
  if (Math.random() >= SLOT_HINT_P) return ''
  const j = core.judolGet(key)
  if (!j || j.sudahmati) return ''
  const pool = []
  if (!j.sudahvasektomi) pool.push('vasektomi')
  if (j.jualorgan <= 0) pool.push('organ')
  if (!pool.length) return ''
  const which = pool[Math.floor(Math.random() * pool.length)]
  const list = which === 'vasektomi' ? SLOT_HINT_VASEKTOMI : SLOT_HINT_ORGAN
  return '\n\n' + list[Math.floor(Math.random() * list.length)]
}

return { SLOT_MIN_BET, SLOT_COOLDOWN_MS, SLOT_MULT_WIN, SLOT_MULT_BIG, SLOT_MULT_JACKPOT, SLOT_NORMAL_P, SLOT_HOOK_SPINS, SLOT_HOOK_RTP, SLOT_RAMP_SPINS, SLOT_BASE_RTP, SLOT_RTP_MIN, SLOT_RTP_MAX, SLOT_P_PUSH, SLOT_PITY_FROM, SLOT_SYMBOLS, SLOT_HIGH, SLOT_LOW, SLOT_GACOR_RTP, SLOT_GACOR_P, SLOT_RTP_PCT_MIN, SLOT_RTP_PCT_MAX, slotRtpTable, slotRtpSpin, slotTargetRtp, slotAdaptiveRoll, slotAdaptiveReels, slotNormalSpin, slotGacorSpin, slotExecute, slotText, slotReplyError, SLOT_HINT_P, SLOT_HINT_VASEKTOMI, SLOT_HINT_ORGAN, slotSecretHint }
}
