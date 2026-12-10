// modul/fx/index.js — forex fiktif berleverage: BELI (long) atau JUAL (short), leverage x1-x20, stop loss (SL), take profit (TP).
// PASAR GLOBAL berkelanjutan: tiap pair punya satu jalur harga deterministik (seed + waktu perdagangan), jadi semua pair selalu punya
// harga, semua pemain melihat harga yang sama, dan tanpa timer harga tetap bisa dihitung ulang kapan pun. Pasar TUTUP Sabtu-Minggu (WIB):
// harga tidak bergerak, tidak bisa buka/tutup posisi (cek tetap bisa). Simulasi murni, bukan harga pasar sungguhan.
// Data di fx.json: { salt, pos: { "<pemain>": { "<pair>:<1|-1>": { dir, lev, modal, step0, m0, sl, tp, chat, who, notified } } } }
// step0 = menit perdagangan terakhir yang SUDAH diperiksa (saat dibuka, atau saat SL/TP terakhir diubah); pengecekan SL/TP/likuidasi mulai dari menit
// sesudahnya, jadi mengubah SL/TP tidak berlaku mundur ke harga yang sudah lewat. m0 = pengali harga saat masuk; sl/tp = pengali harga pemicu (atau null).
// Posisi yang kena SL/TP/likuidasi tetap tercatat sampai dicairkan dengan .tarikfx. Ditulis HANYA saat buka/ubah/tutup posisi, tandai notifikasi, atau pertama kali (salt).
// Uang margin keluar dari wallet dan disimpan terpisah (tidak ikut .topsultan).
const MIN_FX = 10000
const FEE = 0.02 // biaya admin saat tutup, dari NILAI posisi (bukan dari untung), dibulatkan ke bawah (sama seperti .inves)
const LEV_DEFAULT = 5
const LEV_MAX = 20 // nilai posisi = margin x (1 + arah x leverage x perubahan harga)
const RUIN = 0.02 // nilai posisi <= 2% margin = likuidasi total (jarak harga = (1-RUIN)/leverage)
const CAP_MULT = 50 // nilai maksimum 50x margin
const SLTP_MIN_PCT = 0.1 // jarak SL/TP minimal 0,1% dari harga masuk
const SLTP_MAX_PCT = 95
const MAX_NOTIFY_PER_TICK = 5
const NOTIFY_EVERY_MS = 60 * 1000
const NOTIFY = true // kirim pesan ke chat tempat posisi dibuka saat SL/TP/likuidasi kena

// ----- Waktu pasar (WIB = UTC+7, tanpa DST). Menit perdagangan tidak menghitung Sabtu-Minggu. -----
const WIB_MS = 7 * 3600 * 1000
const DAY_MS = 86400000
const MIN_PER_DAY = 1440
const EPOCH_DAY = 20794 // hari ke-N sejak 1970 (WIB) untuk Senin 2026-12-07; menit perdagangan 0 = Senin 00:00 WIB
const HARI = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab']

// ----- Model harga -----
// Jalan acak murni (tanpa tarikan ke harga dasar, supaya harga tidak bisa "dibaca"), nilai harapan 1x, plus lonjakan berita.
// vol = simpangan harian (per hari perdagangan), sekitar 3x forex asli supaya permainan terasa hidup. usd/rho = kepekaan terhadap
// faktor USD bersama (+1 = naik saat USD menguat, -1 = turun saat USD menguat), jadi EUR/USD, GBP/USD, dst. cenderung searah dan melawan USD/JPY.
const SPIKE_P = 0.0004 // peluang lonjakan per menit (sekitar 0,6x sehari)
const SIGMA_FACTOR = Math.sqrt(0.73 / MIN_PER_DAY) // 73% ragam harian dari gerak biasa, 27% dari lonjakan
const M_MIN = 0.25 // pagar kewarasan: harga dijaga antara 0,25x dan 4x harga dasar
const M_MAX = 4

// Pair fiktif (harga dasar hanya titik awal tampilan, bukan harga pasar sungguhan)
const PAIRS = {
  eurusd: { label: 'EUR/USD', base: 1.085, dec: 4, vol: 0.015, usd: -1, rho: 0.5 },
  gbpusd: { label: 'GBP/USD', base: 1.27, dec: 4, vol: 0.018, usd: -1, rho: 0.45 },
  usdjpy: { label: 'USD/JPY', base: 150, dec: 2, vol: 0.018, usd: 1, rho: 0.45 },
  audusd: { label: 'AUD/USD', base: 0.66, dec: 4, vol: 0.02, usd: -1, rho: 0.4 },
  usdidr: { label: 'USD/IDR', base: 16000, dec: 0, vol: 0.01, usd: 1, rho: 0.25 },
  xauusd: { label: 'XAU/USD (emas)', base: 2650, dec: 2, vol: 0.03, usd: -1, rho: 0.25 },
  btcusd: { label: 'BTC/USD', base: 95000, dec: 0, vol: 0.08, usd: 0, rho: 0 },
}
const ALIAS = { emas: 'xauusd', gold: 'xauusd', xau: 'xauusd', btc: 'btcusd', idr: 'usdidr', jpy: 'usdjpy', eur: 'eurusd', gbp: 'gbpusd', aud: 'audusd' }
const MAX_POS_PER_PLAYER = Object.keys(PAIRS).length * 2

function normPair(s) {
  const t = String(s || '').toLowerCase().replace(/[^a-z]/g, '')
  if (PAIRS[t]) return t
  return ALIAS[t] || ''
}
function parseDir(s) {
  const t = String(s || '').toLowerCase()
  if (['beli', 'buy', 'long', 'b'].includes(t)) return 1
  if (['jual', 'sell', 'short', 'j'].includes(t)) return -1
  return 0
}
const dirLabel = (d) => (d > 0 ? 'BELI' : 'JUAL')

// ----- Jam pasar -----
const wibDay = (ms) => Math.floor((ms + WIB_MS) / DAY_MS)
const wibMinuteOfDay = (ms) => Math.floor(((ms + WIB_MS) % DAY_MS) / 60000)
const weekdayOf = (dayNum) => (((dayNum + 4) % 7) + 7) % 7 // 0 = Minggu ... 6 = Sabtu (1 Jan 1970 hari Kamis)
const isWeekend = (ms) => { const w = weekdayOf(wibDay(ms)); return w === 0 || w === 6 }
// Indeks menit perdagangan: bertambah hanya Senin-Jumat, tetap selama Sabtu-Minggu.
function tradeIndex(ms) {
  const day = wibDay(ms)
  const n = day - EPOCH_DAY
  if (n < 0) return 0
  const tradingDays = Math.floor(n / 7) * 5 + Math.min(n % 7, 5)
  return tradingDays * MIN_PER_DAY + (isWeekend(ms) ? 0 : wibMinuteOfDay(ms))
}
// Kebalikannya: indeks menit perdagangan -> waktu nyata (ms)
function tradeIndexToMs(i) {
  i = Math.max(0, Math.floor(i))
  const td = Math.floor(i / MIN_PER_DAY)
  const dayNum = EPOCH_DAY + Math.floor(td / 5) * 7 + (td % 5)
  return dayNum * DAY_MS + (i % MIN_PER_DAY) * 60000 - WIB_MS
}
function nextOpenMs(now) { // Senin 00:00 WIB berikutnya (hanya bermakna saat akhir pekan)
  const day = wibDay(now); const w = weekdayOf(day)
  return (day + (w === 6 ? 2 : w === 0 ? 1 : 0)) * DAY_MS - WIB_MS
}
function nextCloseMs(now) { // Sabtu 00:00 WIB berikutnya
  const day = wibDay(now); const w = weekdayOf(day)
  return (day + (w >= 1 && w <= 5 ? 6 - w : 0)) * DAY_MS - WIB_MS
}
function fmtWIB(ms) {
  const d = new Date(ms + WIB_MS)
  const p = (n) => String(n).padStart(2, '0')
  return `${HARI[d.getUTCDay()]} ${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())} WIB`
}

// ----- PRNG berseed (mulberry32): hasil identik berapa kali pun dihitung ulang -----
function rngAt(seed, i) {
  let a = ((seed >>> 0) ^ Math.imul(i + 1, 0x9e3779b1)) >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
function normAt(seed, i) {
  const r = rngAt(seed, i)
  const u1 = Math.max(r(), 1e-12); const u2 = r()
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2)
}
function hashStr(s, salt) {
  let h = ((salt >>> 0) ^ 0x811c9dc5) >>> 0
  for (let k = 0; k < s.length; k++) { h ^= s.charCodeAt(k); h = Math.imul(h, 16777619) }
  return h >>> 0
}

// Pasar: priceAt(pair, i) = pengali harga (1 = harga dasar) pada menit perdagangan i. Disimpan bertahap di memori (dihitung sekali per menit).
function makeMarket(salt) {
  const usdSeed = hashStr('usd', salt)
  const seeds = {}
  for (const pair of Object.keys(PAIRS)) seeds[pair] = hashStr(pair, salt)
  const cache = {}
  for (const pair of Object.keys(PAIRS)) cache[pair] = [1]
  function stepFactor(pair, i) {
    const P = PAIRS[pair]
    const z = P.usd * P.rho * normAt(usdSeed, i) + Math.sqrt(1 - P.rho * P.rho) * normAt(seeds[pair], i)
    const s = P.vol * SIGMA_FACTOR
    let f = Math.exp(s * z - 0.5 * s * s)
    const r = rngAt(seeds[pair] ^ 0x5bd1e995, i)
    if (r() < SPIKE_P) {
      const mag = P.vol * (0.3 + 0.7 * r())
      f *= r() < 0.5 ? 1 - mag : 1 + mag
    }
    return f
  }
  function priceAt(pair, i) {
    const v = cache[pair]
    i = Math.max(0, Math.floor(i))
    while (v.length <= i) {
      const k = v.length
      v.push(Math.min(M_MAX, Math.max(M_MIN, v[k - 1] * stepFactor(pair, k))))
    }
    return v[i]
  }
  return { priceAt }
}

// Harga pemicu likuidasi (pengali harga) untuk posisi dengan harga masuk m0
const liqMult = (dir, lev, m0) => m0 * (1 - dir * (1 - RUIN) / lev)
const ratioAt = (dir, lev, m0, m) => Math.min(CAP_MULT, Math.max(0, 1 + dir * lev * (m / m0 - 1)))

// Hitung satu posisi dari menit setelah dibuka sampai menit perdagangan `ti`. Urutan cek tiap menit: SL, TP, likuidasi.
// SL tereksekusi di harga menit itu (bisa lebih buruk dari level SL kalau harga melompat), TP di level TP, likuidasi = nilai 0.
function evalPos(market, pair, pos, ti) {
  const { dir, lev, m0 } = pos
  let closed = null
  for (let i = pos.step0 + 1; i <= ti; i++) {
    const m = market.priceAt(pair, i)
    if (pos.sl != null && (dir > 0 ? m <= pos.sl : m >= pos.sl)) {
      closed = ratioAt(dir, lev, m0, m) <= RUIN ? { reason: 'liq', step: i, m } : { reason: 'sl', step: i, m }
      break
    }
    if (pos.tp != null && (dir > 0 ? m >= pos.tp : m <= pos.tp)) { closed = { reason: 'tp', step: i, m: pos.tp }; break }
    if (1 + dir * lev * (m / m0 - 1) <= RUIN) { closed = { reason: 'liq', step: i, m }; break }
  }
  const mNow = closed ? closed.m : market.priceAt(pair, ti)
  const ratio = closed && closed.reason === 'liq' ? 0 : ratioAt(dir, lev, m0, mNow)
  return { ti, m: mNow, m0, closed, ratio, value: Math.max(0, Math.floor(pos.modal * ratio + 1e-6)) } // +1e-6: buang galat floating-point (mis. 105999,9999 -> 106000)
}

const crypto32 = () => require('crypto').randomInt(0, 2 ** 32)
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x)

// Cari level pemicu (pengali harga) dari spesifikasi pemain: { pct } (persen dari harga masuk) atau { price } (harga mutlak).
// Hasil: { level } atau { error: 'side' | 'min' | 'far' | 'range' }.
function resolveLevel(spec, kind, dir, lev, m0, base) {
  let level; let dist
  if (spec.pct != null) {
    dist = spec.pct / 100
    if (!(spec.pct >= SLTP_MIN_PCT && spec.pct <= SLTP_MAX_PCT)) return { error: 'range' }
    level = kind === 'sl' ? m0 * (1 - dir * dist) : m0 * (1 + dir * dist)
  } else {
    level = spec.price / base
    if (!(level > 0)) return { error: 'range' }
    const below = level < m0
    if (kind === 'sl' ? (dir > 0 ? !below : below) : (dir > 0 ? below : !below)) return { error: 'side' }
    dist = Math.abs(level / m0 - 1)
  }
  if (dist < SLTP_MIN_PCT / 100) return { error: 'min' }
  if (kind === 'sl' && dist >= (1 - RUIN) / lev) return { error: 'far' } // SL harus lebih dekat dari titik likuidasi
  return { level }
}

// Buka posisi. Tidak menyentuh wallet. { error } tanpa mengubah data, atau { pos, pk }.
function openPos(d, market, key, pair, dir, amount, opt, now) {
  amount = Math.floor(Number(amount))
  if (!Number.isFinite(amount) || amount <= 0) return { error: 'amount' }
  const lev = opt.lev
  const pk = `${pair}:${dir}`
  const bag = d.pos[key]
  if (bag && bag[pk]) return { error: 'ada' }
  if (bag && Object.keys(bag).length >= MAX_POS_PER_PLAYER) return { error: 'posmax' }
  const step0 = tradeIndex(now)
  const m0 = market.priceAt(pair, step0)
  let sl = null; let tp = null
  if (opt.sl) { const r = resolveLevel(opt.sl, 'sl', dir, lev, m0, PAIRS[pair].base); if (r.error) return { error: `sl-${r.error}` }; sl = r.level }
  if (opt.tp) { const r = resolveLevel(opt.tp, 'tp', dir, lev, m0, PAIRS[pair].base); if (r.error) return { error: `tp-${r.error}` }; tp = r.level }
  const pos = { dir, lev, modal: amount, step0, m0, sl, tp, chat: opt.chat || '', who: opt.who || '', notified: false }
  if (!d.pos[key]) d.pos[key] = {}
  d.pos[key][pk] = pos
  return { pos, pk }
}
// Tutup posisi. Tidak menyentuh wallet.
function closePos(d, market, key, pk, ti) {
  const bag = d.pos[key]
  const pos = bag && bag[pk]
  if (!pos) return { error: 'none' }
  const pair = pk.split(':')[0]
  const v = evalPos(market, pair, pos, ti)
  const fee = Math.floor(v.value * FEE)
  delete bag[pk]
  if (!Object.keys(bag).length) delete d.pos[key]
  return { pk, pair, dir: pos.dir, lev: pos.lev, modal: pos.modal, value: v.value, fee, net: v.value - fee, closed: v.closed }
}
// Level baru SL/TP untuk posisi yang SUDAH berjalan. spec: { pct } (persen dari harga MASUK), { price } (harga mutlak) atau { entry } (tepat di harga masuk).
// Aturan realistis: level harus di sisi yang benar dari harga SEKARANG (SL di sisi rugi, TP di sisi untung) dan berjarak minimal SLTP_MIN_PCT dari harga sekarang;
// SL juga harus lebih dekat dari titik likuidasi. Hasil: { level } atau { error: 'range' | 'side' | 'min' | 'far' }.
function resolveEditLevel(spec, kind, pos, mNow, base) {
  const { dir, lev, m0 } = pos
  let level
  if (spec.entry) level = m0
  else if (spec.pct != null) {
    if (!(spec.pct >= SLTP_MIN_PCT && spec.pct <= SLTP_MAX_PCT)) return { error: 'range' }
    const dist = spec.pct / 100
    level = kind === 'sl' ? m0 * (1 - dir * dist) : m0 * (1 + dir * dist)
  } else {
    level = spec.price / base
    if (!(level > 0)) return { error: 'range' }
  }
  const wrongSide = kind === 'sl' ? (dir > 0 ? level >= mNow : level <= mNow) : (dir > 0 ? level <= mNow : level >= mNow)
  if (wrongSide) return { error: 'side' }
  if (Math.abs(level / mNow - 1) < SLTP_MIN_PCT / 100) return { error: 'min' }
  if (kind === 'sl') { const liq = liqMult(dir, lev, m0); if (dir > 0 ? level <= liq : level >= liq) return { error: 'far' } }
  return { level }
}
// Ubah SL/TP posisi berjalan. opt.sl / opt.tp: undefined = tidak disentuh, 'off' = hapus, atau spec. Tidak menyentuh wallet.
// Posisi yang sudah kena SL/TP/likuidasi tidak bisa diubah (tinggal dicairkan). Semua level divalidasi dulu; salah satu gagal = tidak ada yang berubah.
function editPos(d, market, key, pk, opt, ti) {
  const pos = d.pos[key] && d.pos[key][pk]
  if (!pos) return { error: 'none' }
  const pair = pk.split(':')[0]
  const v = evalPos(market, pair, pos, ti)
  if (v.closed) return { error: 'closed', closed: v.closed }
  let sl = pos.sl; let tp = pos.tp
  for (const kind of ['sl', 'tp']) {
    if (opt[kind] === undefined) continue
    let level = null
    if (opt[kind] !== 'off') {
      const r = resolveEditLevel(opt[kind], kind, pos, v.m, PAIRS[pair].base)
      if (r.error) return { error: `${kind}-${r.error}`, mNow: v.m }
      level = r.level
    }
    if (kind === 'sl') sl = level; else tp = level
  }
  pos.sl = sl; pos.tp = tp; pos.step0 = ti // pengecekan lanjut dari menit ini; harga yang sudah lewat tidak dihitung ulang dengan level baru
  return { pos, pk, pair, mNow: v.m }
}
// Buang semua posisi satu pemain (dipakai .deluser)
function purge(d, key) {
  const had = !!d.pos[key]
  delete d.pos[key]
  return had
}

// Opsi tambahan .fx: x5 / 5x (leverage), sl <nilai> / sl2% (stop loss), tp <nilai> / tp5% (take profit).
// Nilai berakhiran % = persen pergerakan harga dari harga masuk; tanpa % = harga mutlak (pakai titik/koma desimal, tanpa pemisah ribuan).
function parseSpec(s) {
  const t = String(s || '').trim().toLowerCase()
  if (!t) return null
  const pm = t.match(/^(\d+(?:[.,]\d+)?)%$/)
  if (pm) return { pct: Number(pm[1].replace(',', '.')) }
  const nm = t.match(/^(\d+(?:[.,]\d+)?)$/)
  if (nm) { const v = Number(nm[1].replace(',', '.')); return v > 0 ? { price: v } : null }
  return null
}
function parseOpts(toks) {
  const out = { lev: LEV_DEFAULT, sl: null, tp: null }
  for (let j = 0; j < toks.length; j++) {
    const t = toks[j].toLowerCase()
    let m
    if ((m = t.match(/^x(\d{1,3})$/) || t.match(/^(\d{1,3})x$/))) {
      const lev = Number(m[1])
      if (!(lev >= 1 && lev <= LEV_MAX)) return { error: `Leverage harus 1 sampai ${LEV_MAX} (contoh: x5).` }
      out.lev = lev
    } else if ((m = t.match(/^(sl|tp)(.*)$/))) {
      const raw = m[2] !== '' ? m[2] : (toks[++j] || '')
      const spec = parseSpec(raw)
      if (!spec) return { error: `Nilai ${m[1].toUpperCase()} tidak valid. Contoh: ${m[1]} 2% (persen dari harga masuk) atau ${m[1]} 1.0800 (harga).` }
      out[m[1]] = spec
    } else return { error: `Opsi "${toks[j]}" tidak dikenal.` }
  }
  return out
}

// Opsi .fx ubah: sl <nilai|masuk|off> dan/atau tp <nilai|masuk|off>. 'off' (atau hapus/0) menghapus level itu; 'masuk' = tepat di harga masuk.
function parseEditOpts(toks) {
  const out = { sl: undefined, tp: undefined }
  for (let j = 0; j < toks.length; j++) {
    const m = toks[j].toLowerCase().match(/^(sl|tp)(.*)$/)
    if (!m) return { error: `Opsi "${toks[j]}" tidak dikenal. Yang bisa diubah: sl dan tp.` }
    const raw = (m[2] !== '' ? m[2] : (toks[++j] || '')).toLowerCase()
    if (['off', 'hapus', 'none', '0'].includes(raw)) out[m[1]] = 'off'
    else if (['masuk', 'entry', 'be'].includes(raw)) out[m[1]] = { entry: true }
    else {
      const spec = parseSpec(raw)
      if (!spec) return { error: `Nilai ${m[1].toUpperCase()} tidak valid. Contoh: ${m[1]} 2% (persen dari harga masuk), ${m[1]} 1.0800 (harga), ${m[1]} masuk, atau ${m[1]} off (hapus).` }
      out[m[1]] = spec
    }
  }
  if (out.sl === undefined && out.tp === undefined) return { error: 'Sebutkan sl dan/atau tp yang mau diubah.' }
  return out
}

module.exports = (api) => {
  const store = api.makeJsonStore('./fx.json', 'fx.json')
  let data = null
  let market = null
  let lastTi = -1
  let scanNeeded = true
  const load = () => {
    if (data) return data
    const raw = store.read()
    const salt = Math.floor(Number(raw.salt))
    data = { salt: Number.isFinite(salt) && salt > 0 ? salt >>> 0 : 0, pos: isObj(raw.pos) ? raw.pos : {} }
    let fresh = false
    if (!data.salt) { data.salt = crypto32() || 1; fresh = true }
    market = makeMarket(data.salt)
    const nPos = Object.values(data.pos).reduce((n, b) => n + Object.keys(b).length, 0)
    api.log(`💱 fx.json dimuat: ${nPos} posisi`)
    if (fresh) store.save(data) // salt baru: simpan supaya pasar sama di restart berikutnya
    return data
  }
  const persist = () => store.save(data)
  if (api.onUserDelete) api.onUserDelete((key) => { if (purge(load(), key)) persist() })

  const price = (pair, m) => (PAIRS[pair].base * m).toFixed(PAIRS[pair].dec).replace('.', ',')
  const pct = (v, base) => {
    if (!base) return '0,0%'
    const p = ((v - base) / base) * 100
    return `${p >= 0 ? '+' : '-'}${Math.abs(p).toFixed(1).replace('.', ',')}%`
  }
  const pct2 = (r) => {
    const p = r * 100
    if (Math.abs(p) < 0.005) return '0,00%'
    return `${p >= 0 ? '+' : '-'}${Math.abs(p).toFixed(2).replace('.', ',')}%`
  }
  const REASON_TEXT = {
    sl: (v, pair) => `🛑 Stop loss kena ${fmtWIB(tradeIndexToMs(v.closed.step))} di ${price(pair, v.closed.m)}`,
    tp: (v, pair) => `🎯 Take profit tercapai ${fmtWIB(tradeIndexToMs(v.closed.step))} di ${price(pair, v.closed.m)}`,
    liq: (v) => `💥 Dilikuidasi ${fmtWIB(tradeIndexToMs(v.closed.step))}`,
  }
  const lineOf = (pk, pos, ti) => {
    const pair = pk.split(':')[0]
    const v = evalPos(market, pair, pos, ti)
    let l2 = `   masuk ${price(pair, pos.m0)} → ${v.closed ? 'keluar' : 'kini'} ${price(pair, v.m)}`
    if (!v.closed) l2 += ` · 💥 liq ${price(pair, liqMult(pos.dir, pos.lev, pos.m0))}`
    if (pos.sl != null) l2 += ` · 🛑 SL ${price(pair, pos.sl)}`
    if (pos.tp != null) l2 += ` · 🎯 TP ${price(pair, pos.tp)}`
    return `• *${PAIRS[pair].label}* ${dirLabel(pos.dir)} x${pos.lev} — margin ${api.rp(pos.modal)}, nilai *${api.rp(v.value)}* (${pct(v.value, pos.modal)})\n${l2}` +
      (v.closed ? `\n   ${REASON_TEXT[v.closed.reason](v, pair)} — cairkan dengan *.tarikfx ${pair} ${pos.dir > 0 ? 'beli' : 'jual'}*` : '')
  }
  const DEAD_SLTP = '💀 Kamu sudah meninggal dunia. Arwah tidak bisa mengubah stop loss atau take profit.'
  const pairList = () => Object.entries(PAIRS).map(([k, v]) => `${k} (${v.label})`).join(', ')
  const marketHead = (now) => (isWeekend(now) ? `🔴 Pasar tutup (Sabtu-Minggu), buka lagi ${fmtWIB(nextOpenMs(now))}` : `🟢 Pasar buka, tutup ${fmtWIB(nextCloseMs(now))}`)
  const changeOf = (pair, ti, back) => market.priceAt(pair, ti) / market.priceAt(pair, Math.max(0, ti - back)) - 1
  const arrow = (r) => (r > 0.00005 ? '▲' : r < -0.00005 ? '▼' : '▬')
  function marketText(now, only) {
    const ti = tradeIndex(now)
    const keys = only ? [only] : Object.keys(PAIRS)
    const rows = keys.map((pair) => {
      const r24 = changeOf(pair, ti, MIN_PER_DAY)
      if (only) return `${arrow(r24)} *${PAIRS[pair].label}* ${price(pair, market.priceAt(pair, ti))}\n   1 jam ${pct2(changeOf(pair, ti, 60))} · 24 jam ${pct2(r24)}`
      return `${arrow(r24)} *${PAIRS[pair].label}* ${price(pair, market.priceAt(pair, ti))} (${pct2(r24)})`
    })
    return `📊 *PASAR FOREX (fiktif)*\n${api.THIN}\n${marketHead(now)}\n${rows.join('\n')}\n${api.THIN}\n_Perubahan = 24 jam perdagangan terakhir (Sabtu-Minggu tidak dihitung)._`
  }
  const closedText = (now) => `🔒 *PASAR FOREX TUTUP*\n${api.THIN}\nForex tidak bisa dimainkan Sabtu-Minggu (WIB). Buka lagi ${fmtWIB(nextOpenMs(now))}.\n*.cekfx* tetap bisa dipakai untuk melihat posisi dan harga terakhir.`
  const usage = (pr) => `💱 *FOREX (FIKTIF)*\n${api.THIN}\nGunakan: *.fx <beli|jual> <pair> <jumlah|all> [x<leverage>] [sl <nilai>] [tp <nilai>]*\nContoh: .fx beli eurusd 50k\n.fx jual usdjpy 100k x10 sl 2% tp 5%\n• *beli* untung kalau harga naik, *jual* untung kalau harga turun\n• Leverage x1-x${LEV_MAX} (default x${LEV_DEFAULT}): harga bergerak 1% = margin berubah x%. Kalau harga melawan posisimu sekitar ${((1 - RUIN) * 100).toFixed(0)}% / leverage, margin habis (dilikuidasi)\n• *sl* (stop loss) dan *tp* (take profit) opsional. Nilai berakhiran % = persen dari harga masuk (contoh sl 2%), tanpa % = harga (contoh sl 1.0800). SL harus lebih dekat dari titik likuidasi\n• Pair: ${pairList()}\n• Satu posisi per pair per arah. Harga pair sama untuk semua pemain\n• *.fx ubah <pair> [beli|jual] [sl <nilai|masuk|off>] [tp <nilai|masuk|off>]* mengubah SL/TP posisi yang sudah berjalan (contoh: .fx ubah eurusd sl masuk)
• *.cekfx* lihat posisi + semua pair naik/turun, *.cekfx <pair>* detail satu pair, *.tarikfx <pair|all>* tutup posisi (biaya admin ${FEE * 100}%)\n• Pasar tutup Sabtu-Minggu (WIB): tidak bisa buka/tutup posisi` + api.pinjolTail(pr)

  // Notifikasi: posisi yang kena SL/TP/likuidasi dikabari ke chat tempat posisi dibuka (satu kali per posisi).
  const NOTIF_TITLE = { sl: '🛑 *STOP LOSS KENA*', tp: '🎯 *TAKE PROFIT TERCAPAI*', liq: '💥 *POSISI DILIKUIDASI*' }
  function tick() {
    try {
      if (!NOTIFY || (api.isShuttingDown && api.isShuttingDown())) return
      const sock = api.getSock && api.getSock()
      if (!sock) return
      const d = load()
      const ti = tradeIndex(Date.now())
      if (!scanNeeded && ti === lastTi) return
      let sent = 0; let changed = false; let more = false
      outer: for (const bag of Object.values(d.pos)) {
        for (const [pk, pos] of Object.entries(bag)) {
          if (pos.notified) continue
          const pair = pk.split(':')[0]
          const v = evalPos(market, pair, pos, ti)
          if (!v.closed) continue
          if (sent >= MAX_NOTIFY_PER_TICK) { more = true; break outer }
          pos.notified = true; changed = true; sent++
          if (!pos.chat) continue
          const text = `${NOTIF_TITLE[v.closed.reason]}\n${api.THIN}\n${pos.who ? `@${api.num(pos.who)} ` : ''}${PAIRS[pair].label} ${dirLabel(pos.dir)} x${pos.lev}\nMasuk ${price(pair, pos.m0)}${v.closed.reason === 'liq' ? '' : ` → keluar ${price(pair, v.closed.m)}`} (${fmtWIB(tradeIndexToMs(v.closed.step))})\nNilai posisi: ${api.rp(v.value)} dari margin ${api.rp(pos.modal)}\nCairkan dengan *.tarikfx ${pair} ${pos.dir > 0 ? 'beli' : 'jual'}*.`
          Promise.resolve(sock.sendMessage(pos.chat, pos.who ? { text, mentions: [pos.who] } : { text })).catch(() => {})
        }
      }
      lastTi = ti
      scanNeeded = more
      if (changed) persist()
    } catch (e) { api.log(`⚠️ fx notifikasi: ${String(e.message).split('\n')[0]}`) }
  }
  const timer = NOTIFY ? setInterval(tick, NOTIFY_EVERY_MS) : null
  if (timer && timer.unref) timer.unref()

  async function run(c) {
    const me = await api.playerSelf(c)
    if (!me.key) return c.reply(api.NEED_DAFTAR)
    const dead = !!api.judolGet(me.key)?.sudahmati
    const pr = api.pinjolSettle(me.key)
    const d = load()
    const tail = api.pinjolTail(pr)
    const bag = d.pos[me.key]
    const now = Date.now()
    const ti = tradeIndex(now)
    let toks = c.arg.split(/\s+/).filter(Boolean)
    let mode = 'open'
    if (['.cekfx', '.cekforex'].includes(c.cmd)) mode = 'cek'
    else if (['.tarikfx', '.tarikforex'].includes(c.cmd)) mode = 'tarik'
    else if (toks.length && ['cek', 'list', 'posisi'].includes(toks[0].toLowerCase())) { mode = 'cek'; toks = toks.slice(1) }
    else if (toks.length && ['tarik', 'tutup', 'close'].includes(toks[0].toLowerCase())) { mode = 'tarik'; toks = toks.slice(1) }
    else if (toks.length && ['ubah', 'edit', 'sltp'].includes(toks[0].toLowerCase())) { mode = 'ubah'; toks = toks.slice(1) }
    else if (toks.length === 1 && ['pasar', 'market', 'harga'].includes(toks[0].toLowerCase())) { mode = 'cek'; toks = [] }
    if (mode === 'cek' && toks[0] && ['pasar', 'market', 'harga'].includes(toks[0].toLowerCase())) toks = toks.slice(1)

    if (mode === 'cek') {
      const first = toks[0] || ''
      const want = first ? normPair(first) : ''
      if (first && !want) return c.reply(`❌ Pair tidak dikenal. Pair: ${pairList()}` + tail)
      const keys = bag ? Object.keys(bag).filter((pk) => !want || pk.startsWith(`${want}:`)) : []
      let body = ''
      if (keys.length) body += `💱 *POSISI FOREX*\n${api.THIN}\n${keys.map((pk) => lineOf(pk, bag[pk], ti)).join('\n')}\n${api.THIN}\n*.tarikfx <pair>* menutup posisi (biaya admin ${FEE * 100}%).\n\n`
      else body += (want ? `ℹ️ Kamu tidak punya posisi di ${PAIRS[want].label}.\n\n` : 'ℹ️ Kamu belum punya posisi forex. Mulai dengan *.fx beli eurusd 50k*.\n\n')
      return c.reply(body + marketText(now, want) + tail)
    }

    if (mode === 'ubah') {
      const FMT = '\nFormat: *.fx ubah <pair> [beli|jual] [sl <nilai|masuk|off>] [tp <nilai|masuk|off>]*\nContoh: .fx ubah eurusd sl masuk tp 5%'
      if (dead) return c.reply(DEAD_SLTP + tail)
      if (isWeekend(now)) return c.reply(closedText(now) + tail)
      if (!toks.length) return c.reply('✏️ *UBAH SL/TP*\n' + api.THIN + FMT + '\n• Persen dihitung dari harga masuk, tanpa % = harga. *masuk* = tepat di harga masuk, *off* = hapus.\n• SL harus di sisi rugi dan TP di sisi untung dari harga sekarang. Perubahan hanya berlaku ke depan.' + tail)
      if (!bag || !Object.keys(bag).length) return c.reply('💱 Kamu tidak punya posisi forex untuk diubah.' + tail)
      const pair = normPair(toks[0])
      if (!pair) return c.reply(`❌ Pair tidak dikenal. Pair: ${pairList()}` + tail)
      let rest = toks.slice(1); let dir = 0
      if (rest.length && parseDir(rest[0])) { dir = parseDir(rest[0]); rest = rest.slice(1) }
      const keys = Object.keys(bag).filter((pk) => pk.startsWith(`${pair}:`) && (!dir || pk.endsWith(`:${dir}`)))
      if (!keys.length) return c.reply('❌ Kamu tidak punya posisi di pair itu. Ketik *.cekfx*.' + tail)
      if (keys.length > 1) return c.reply(`❌ Kamu punya posisi BELI dan JUAL di ${PAIRS[pair].label}. Sebutkan arahnya.${FMT}` + tail)
      const opt = parseEditOpts(rest)
      if (opt.error) return c.reply(`❌ ${opt.error}${FMT}` + tail)
      // ----- bagian sinkron: validasi dan ubah tanpa await di antaranya -----
      const r = editPos(d, market, me.key, keys[0], opt, ti)
      const cur = r.mNow != null ? price(pair, r.mNow) : ''
      const E = {
        none: '❌ Posisi tidak ditemukan.',
        closed: `❌ Posisi itu sudah ${r.closed ? { sl: 'kena stop loss', tp: 'mencapai take profit', liq: 'dilikuidasi' }[r.closed.reason] : 'tertutup'}, tidak bisa diubah. Cairkan dengan *.tarikfx ${pair} ${keys[0].endsWith(':1') ? 'beli' : 'jual'}*.`,
        'sl-range': `❌ SL tidak valid. Persen harus ${SLTP_MIN_PCT}-${SLTP_MAX_PCT}%, atau pakai harga.`,
        'tp-range': `❌ TP tidak valid. Persen harus ${SLTP_MIN_PCT}-${SLTP_MAX_PCT}%, atau pakai harga.`,
        'sl-side': `❌ SL harus di sisi rugi dari harga sekarang (${cur}): ${keys[0].endsWith(':1') ? 'di bawah' : 'di atas'} harga itu.`,
        'tp-side': `❌ TP harus di sisi untung dari harga sekarang (${cur}): ${keys[0].endsWith(':1') ? 'di atas' : 'di bawah'} harga itu.`,
        'sl-min': `❌ SL terlalu dekat dengan harga sekarang (${cur}). Minimal ${SLTP_MIN_PCT}%.`,
        'tp-min': `❌ TP terlalu dekat dengan harga sekarang (${cur}). Minimal ${SLTP_MIN_PCT}%.`,
        'sl-far': '❌ SL terlalu jauh: harus lebih dekat dari titik likuidasi posisimu. Pakai SL yang lebih dekat.',
      }
      if (r.error) return c.reply((E[r.error] || '❌ SL/TP tidak bisa diubah.') + tail)
      persist()
      scanNeeded = true
      // -----
      api.log(`💱 .fx ubah ${me.key} ${r.pk} sl=${r.pos.sl} tp=${r.pos.tp}`)
      const p = r.pos
      return c.reply(
        `✏️ *SL/TP DIUBAH*\n${api.THIN}\n📌 ${PAIRS[pair].label} ${dirLabel(p.dir)} x${p.lev}\n🎯 Harga masuk: ${price(pair, p.m0)} · harga sekarang: ${cur}\n💥 Likuidasi di: ${price(pair, liqMult(p.dir, p.lev, p.m0))}\n` +
        `🛑 Stop loss: ${p.sl != null ? price(pair, p.sl) : 'tidak ada'}\n🎯 Take profit: ${p.tp != null ? price(pair, p.tp) : 'tidak ada'}\nPerubahan berlaku mulai sekarang (harga yang sudah lewat tidak dihitung ulang).` + tail)
    }

    if (mode === 'tarik') {
      if (isWeekend(now)) return c.reply(closedText(now) + tail)
      if (!bag || !Object.keys(bag).length) return c.reply('💱 Kamu tidak punya posisi forex untuk ditutup.' + tail)
      const first = (toks[0] || '').toLowerCase()
      let keys
      if (!first) {
        keys = Object.keys(bag)
        if (keys.length !== 1) return c.reply(`💱 Kamu punya ${keys.length} posisi. Tutup dengan *.tarikfx <pair> [beli|jual]* atau *.tarikfx all*.\n${api.THIN}\n` + keys.map((pk) => lineOf(pk, bag[pk], ti)).join('\n') + tail)
      } else if (first === 'all') keys = Object.keys(bag)
      else {
        const pair = normPair(first)
        if (!pair) return c.reply(`❌ Pair tidak dikenal. Pair: ${pairList()}` + tail)
        const dir = toks[1] ? parseDir(toks[1]) : 0
        if (toks[1] && !dir) return c.reply('❌ Arah harus *beli* atau *jual*.' + tail)
        keys = Object.keys(bag).filter((pk) => pk.startsWith(`${pair}:`) && (!dir || pk.endsWith(`:${dir}`)))
        if (!keys.length) return c.reply('❌ Kamu tidak punya posisi di pair itu. Ketik *.cekfx*.' + tail)
      }
      // ----- bagian sinkron: hapus posisi dan kredit wallet tanpa await di antaranya -----
      let fee = 0; let gross = 0; let modal = 0
      const pulled = []
      for (const pk of keys) {
        const r = closePos(d, market, me.key, pk, ti)
        if (r.error) continue
        fee += r.fee; gross += r.value; modal += r.modal
        pulled.push(r)
      }
      if (!pulled.length) return c.reply('❌ Posisi tidak ditemukan.' + tail)
      const before = me.rec.wallet
      me.rec.wallet = Math.min(api.WALLET_MAX, before + gross - fee)
      const got = me.rec.wallet - before
      persist()
      api.userSave()
      // -----
      const names = pulled.map((r) => `${PAIRS[r.pair].label} ${dirLabel(r.dir)} x${r.lev}`)
      api.log(`💱 .tarikfx ${me.key} ${names.join(',')} nilai ${gross} diterima ${got}`)
      const trig = pulled.filter((r) => r.closed).map((r) => `${PAIRS[r.pair].label} ${dirLabel(r.dir)}: ${{ sl: '🛑 kena stop loss', tp: '🎯 take profit tercapai', liq: '💥 dilikuidasi' }[r.closed.reason]}`)
      return c.reply(
        `💸 *TUTUP POSISI FOREX*\n${api.THIN}\nPosisi: ${names.join(', ')}\n💼 Margin: ${api.rp(modal)}\n📊 Nilai saat ditutup: ${api.rp(gross)}\n` +
        `🧾 Biaya admin ${FEE * 100}%: ${api.rp(fee)}\n✅ Masuk ke wallet: *${api.rp(got)}*\n💰 Saldo: ${api.rp(me.rec.wallet)}` +
        (trig.length ? `\n${trig.join('\n')}` : '') +
        (pulled.every((r) => r.closed && r.closed.reason === 'liq') ? '\n💥 Posisi sudah dilikuidasi, tidak ada yang bisa ditarik.' : '') + tail)
    }

    // .fx <beli|jual> <pair> <jumlah|all> [x<lev>] [sl <nilai>] [tp <nilai>]
    if (dead) return c.reply(api.DEAD_TEXT.fx)
    if (!toks.length) return c.reply(usage(pr))
    if (toks.length < 3) return c.reply('❌ Format: *.fx <beli|jual> <pair> <jumlah|all> [x<leverage>] [sl <nilai>] [tp <nilai>]*\nContoh: .fx beli eurusd 50k x5 sl 2%\n' + `Pair: ${pairList()}` + tail)
    const dir = parseDir(toks[0])
    if (!dir) return c.reply('❌ Arah harus *beli* atau *jual*. Contoh: .fx jual usdjpy 50k' + tail)
    const pair = normPair(toks[1])
    if (!pair) return c.reply(`❌ Pair tidak dikenal. Pair: ${pairList()}` + tail)
    const amount = toks[2].toLowerCase() === 'all' ? Math.floor(me.rec.wallet) : api.parseAmount(toks[2])
    if (!amount) return c.reply(`❌ Jumlah tidak valid. Contoh: *.fx beli eurusd 50k* atau *.fx beli eurusd all* (minimal ${api.rp(MIN_FX)}).` + tail)
    const opt = parseOpts(toks.slice(3))
    if (opt.error) return c.reply(`❌ ${opt.error}\nFormat: *.fx <beli|jual> <pair> <jumlah|all> [x<leverage>] [sl <nilai>] [tp <nilai>]*` + tail)
    if (isWeekend(now)) return c.reply(closedText(now) + tail)
    if (amount < MIN_FX) return c.reply(`❌ Minimal margin ${api.rp(MIN_FX)}.` + tail)
    // Sama seperti .inves: uang di posisi tidak bisa disita auto-debet, jadi pemain berutang tidak boleh membuka posisi
    if (api.pinjolAktif(me.key)) return c.reply('❌ Kamu masih punya utang pinjol aktif. Lunasi dulu dengan *.bayarpinjol* sebelum trading forex.' + tail)
    if (me.rec.wallet < amount) return c.reply(`❌ Saldo tidak cukup. Saldo kamu ${api.rp(me.rec.wallet)}.` + tail)
    // ----- bagian sinkron: cek ulang, buka posisi, potong wallet -----
    opt.chat = c.jid
    opt.who = c.msg?.key?.participant || c.msg?.key?.remoteJid || ''
    const r = openPos(d, market, me.key, pair, dir, amount, opt, now)
    const liqPct = (((1 - RUIN) * 100) / opt.lev).toFixed(1).replace('.', ',')
    const E = {
      ada: `❌ Kamu sudah punya posisi ${dirLabel(dir)} ${PAIRS[pair].label}. Tutup dulu dengan *.tarikfx ${pair} ${dir > 0 ? 'beli' : 'jual'}*.`,
      posmax: `❌ Batas ${MAX_POS_PER_PLAYER} posisi sekaligus sudah tercapai. Tutup salah satu dulu.`,
      'sl-side': `❌ Harga SL salah sisi. Untuk ${dirLabel(dir)}, SL harus ${dir > 0 ? 'di bawah' : 'di atas'} harga masuk.`,
      'tp-side': `❌ Harga TP salah sisi. Untuk ${dirLabel(dir)}, TP harus ${dir > 0 ? 'di atas' : 'di bawah'} harga masuk.`,
      'sl-min': `❌ SL terlalu dekat. Minimal ${SLTP_MIN_PCT}% dari harga masuk.`,
      'tp-min': `❌ TP terlalu dekat. Minimal ${SLTP_MIN_PCT}% dari harga masuk.`,
      'sl-far': `❌ SL terlalu jauh: dengan leverage x${opt.lev} posisimu dilikuidasi di sekitar ${liqPct}% sebelum SL kena. Pakai SL yang lebih dekat atau leverage lebih kecil.`,
      'sl-range': `❌ SL tidak valid. Persen harus ${SLTP_MIN_PCT}-${SLTP_MAX_PCT}%.`,
      'tp-range': `❌ TP tidak valid. Persen harus ${SLTP_MIN_PCT}-${SLTP_MAX_PCT}%.`,
    }
    if (r.error) return c.reply((E[r.error] || '❌ Posisi tidak bisa dibuka.') + tail)
    me.rec.wallet -= amount
    api.userSave() // wallet dipotong dulu, baru posisi disimpan: crash di antaranya paling jauh uang hilang, bukan tergandakan
    persist()
    scanNeeded = true
    // -----
    api.log(`💱 .fx ${me.key} ${dirLabel(dir)} ${pair} x${opt.lev} ${amount}`)
    const p = r.pos
    return c.reply(
      `💱 *POSISI ${dirLabel(dir)} DIBUKA*\n${api.THIN}\n📌 Pair: *${PAIRS[pair].label}*\n💼 Margin: ${api.rp(amount)} (leverage x${p.lev})\n` +
      `🎯 Harga masuk: ${price(pair, p.m0)}\n💥 Likuidasi di: ${price(pair, liqMult(dir, p.lev, p.m0))}\n` +
      (p.sl != null ? `🛑 Stop loss: ${price(pair, p.sl)}\n` : '') + (p.tp != null ? `🎯 Take profit: ${price(pair, p.tp)}\n` : '') +
      `💰 Sisa saldo: ${api.rp(me.rec.wallet)}\n` +
      (p.sl == null ? 'Tanpa stop loss. Tambahkan lain kali dengan: sl 2%\n' : '') +
      `Pantau dengan *.cekfx*, tutup dengan *.tarikfx ${pair} ${dir > 0 ? 'beli' : 'jual'}* (biaya admin ${FEE * 100}%).` + tail)
  }

  return {
    name: 'fx',
    menuOrder: 50,
    menus: {
      ekonomi: `_Forex fiktif_ (perlu .daftar, tutup Sabtu-Minggu WIB)
▸ *.fx <beli/jual> <pair> <jumlah/all> [x<lev>] [sl <..>] [tp <..>]* — leverage x1-x${LEV_MAX} (default x${LEV_DEFAULT}), min Rp10.000 (alias *.forex*)
▸ *.fx ubah <pair> [beli/jual] [sl <..>] [tp <..>]* — ubah SL/TP posisi berjalan
▸ *.cekfx [pair]* — posisi + semua pair naik/turun (alias *.cekforex*)
▸ *.tarikfx <pair/all>* — tutup posisi (admin ${FEE * 100}%, alias *.tarikforex*)`,
    },
    cmds: ['.fx', '.forex', '.cekfx', '.cekforex', '.tarikfx', '.tarikforex'],
    run,
    flush: () => { if (timer) clearInterval(timer) },
    _sim: { evalPos, openPos, closePos, editPos, resolveEditLevel, parseEditOpts, purge, makeMarket, resolveLevel, parseOpts, normPair, parseDir, liqMult, tradeIndex, tradeIndexToMs, isWeekend, nextOpenMs, nextCloseMs, fmtWIB, tick, PAIRS, LEV_MAX, FEE, RUIN, get: () => data },
  }
}
