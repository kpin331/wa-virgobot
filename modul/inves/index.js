// modul/inves/index.js — investasi koin, harga deterministik per KOIN (seed + waktu), tanpa timer. v2: bergerak terus, tanpa batas 24 jam.
// Data di inves.json: { coins: { "<koin>": { seed, start, v: 2 } }, pos: { "<pemain>": { "<koin>": { shares, modal } } } }.
// Koin yang sama dipakai bersama: semua pemain mengikuti satu jalur harga. "umum" hanyalah nama koin biasa, sama seperti "jocoin".
// Ditulis HANYA saat invest/tarik (dan sekali saat migrasi dari model lama).
// Uang yang diinvestasikan keluar dari wallet dan disimpan terpisah, jadi tidak ikut .topsultan/.topwallet.
const MIN_INVEST = 10000
const FEE = 0.02 // biaya admin saat tarik, dari NILAI posisi (bukan dari untung), dibulatkan ke bawah
const STEP_MS = 60 * 1000 // 1 langkah harga per menit, 24 jam sehari, tanpa henti
const MAX_COINS = 2000 // pagar supaya inves.json tidak digelembungkan nama koin
const MAX_POS_PER_PLAYER = 50
const HIST_STEPS = 1440 // jendela riwayat untuk perubahan 1 jam / 24 jam, high/low, dan grafik mini

// ===== Parameter model harga (v2) =====
// Harga = FLOOR + (1-FLOOR) * S, dengan S jalan acak geometrik yang martingale (nilai harapan tepat 1x, adil, tanpa bias).
// Karena transformasinya linear, harga juga martingale: TIDAK ada tarikan ke rata-rata (harga tidak bisa "dibaca") dan lantai 10% tidak
// pernah "menyentuh" lalu memantul (pantulan akan menciptakan untung gratis). Harga tidak pernah di bawah FLOOR_MULT, jadi tidak pernah Rp0.
// Realisme:
//  - tiap koin punya sifat sendiri: ada yang kalem, ada yang liar (dari seed)
//  - volatilitas berkelompok: "rezim" tiap jam (tenang/ramai) yang berubah halus
//  - koin baru lahir lebih liar, lalu makin tenang seiring umur (supaya tidak mati menempel di lantai karena volatility drag, tapi tetap bergerak)
//  - lonjakan berita mendadak (naik/turun), dengan peluang yang sama
// Efek jangka panjang yang wajar: median koin cenderung melorot dan sedikit yang meroket (nilai harapan tetap 1x).
const BASE_SD_MIN = 0.0025 // sd log-return per menit untuk koin paling kalem
const BASE_SD_MAX = 0.01 // untuk koin paling liar
const LISTING_BOOST = 1.5 // koin baru lahir: volatilitas sampai 2x lipat dari koin dewasa...
const LISTING_TAU = 720 // ...lalu meluruh dengan konstanta waktu 720 menit (12 jam)
const MATURE = 0.5 // faktor volatilitas koin dewasa terhadap sifat dasarnya
const T_SD = 20160 // koin makin tenang pelan-pelan: sd dibagi sqrt(1 + umur/2 minggu), jadi gerak tetap ada tapi tidak mati
const T_SPIKE = 10080 // peluang lonjakan juga menurun: dibagi (1 + umur/1 minggu)
const SPIKE_P = 0.003 // peluang lonjakan per menit untuk koin baru (sekitar 4x sehari)
const SPIKE_MIN = 0.04 // lonjakan +-4% sampai +-15%, simetris
const SPIKE_MAX = 0.15
const FLOOR_MULT = 0.1 // nilai posisi tidak pernah di bawah 10% harga awal koin (rugi maksimal ~90%)
const CAP_MULT = 100 // nilai maksimum 100x
const S_CAP = (CAP_MULT - FLOOR_MULT) / (1 - FLOOR_MULT)
const WINDOW = 1500 // jumlah langkah terakhir yang disimpan di memori per koin

// PRNG berseed (mulberry32), disemai dari seed koin + indeks menit => hasil identik berapa kali pun dihitung ulang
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

const mOf = (s) => FLOOR_MULT + (1 - FLOOR_MULT) * s // S -> pengali harga

// Sifat koin dari seed: volatilitas dasar
function coinBase(seed) {
  const u = rngAt(seed ^ 0x2545f491, 0)()
  return BASE_SD_MIN + (BASE_SD_MAX - BASE_SD_MIN) * u
}
// Rezim volatilitas per jam (0,55x sampai 1,8x), diinterpolasi halus antar jam
function regimeAt(seed, h) {
  const u = rngAt(seed ^ 0x7f4a7c15, h)()
  return Math.exp((u - 0.5) * 1.2)
}
// Faktor pengali S pada langkah ke-i (i >= 1). Rata-rata tepat 1.
function stepFactor(seed, base, i) {
  const h = Math.floor((i - 1) / 60)
  const frac = ((i - 1) % 60) / 60
  const reg = regimeAt(seed, h) * (1 - frac) + regimeAt(seed, h + 1) * frac
  const sd = (base * reg * (MATURE + LISTING_BOOST * Math.exp(-i / LISTING_TAU))) / Math.sqrt(1 + i / T_SD)
  const r = rngAt(seed, i)
  const u1 = Math.max(r(), 1e-12); const u2 = r()
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2)
  let f = Math.exp(sd * z - 0.5 * sd * sd)
  if (r() < SPIKE_P / (1 + i / T_SPIKE)) {
    const scale = 0.5 + 0.5 * (base / BASE_SD_MAX) // koin liar: lonjakan lebih besar
    const mag = (SPIKE_MIN + (SPIKE_MAX - SPIKE_MIN) * r()) * scale
    f *= r() < 0.5 ? 1 - mag : 1 + mag // simetris: rata-rata 1
  }
  return f
}

// ----- Pelacak per koin (hanya di memori; bisa dibangun ulang kapan saja dari seed) -----
// Menyimpan S terakhir + jendela WINDOW langkah terakhir, jadi harga sekarang cukup maju beberapa langkah dari yang terakhir dihitung.
const cache = new Map()
function newTracker(seed, start) { return { seed: seed >>> 0, start, base: coinBase(seed), step: 0, s: 1, win: [1], winStart: 0 } }
function track(id, coin) {
  let t = cache.get(id)
  if (!t || t.seed !== (coin.seed >>> 0) || t.start !== coin.start) { t = newTracker(coin.seed, coin.start); cache.set(id, t) }
  return t
}
function advance(t, target) {
  while (t.step < target) {
    t.step++
    let s = t.s * stepFactor(t.seed, t.base, t.step)
    if (s > S_CAP) s = S_CAP
    t.s = s
    t.win.push(s)
    if (t.win.length > 2 * WINDOW) { t.win.splice(0, t.win.length - WINDOW); t.winStart = t.step - (t.win.length - 1) }
  }
}
// Pengali harga koin pada langkah `step` (tanpa cache, untuk simulasi/tes dan jam yang mundur jauh)
function multAt(seed, steps) {
  const t = newTracker(seed, 0)
  advance(t, Math.max(0, Math.floor(steps)))
  return mOf(t.s)
}
function multAtStep(id, coin, step) {
  step = Math.max(0, Math.floor(step))
  const t = track(id, coin)
  if (step > t.step) advance(t, step)
  if (step < t.winStart) return multAt(coin.seed, step)
  return mOf(t.win[step - t.winStart])
}

const crypto32 = () => require('crypto').randomInt(0, 2 ** 32)

function normCoin(s) {
  const t = String(s || '').toLowerCase()
  if (!/^[a-z][a-z0-9]{1,11}$/.test(t)) return ''
  if (t === 'all') return '' // "all" dipakai sebagai kata kunci .tarikinves all
  return t
}

const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x)

function priceOf(id, coin, now) {
  const steps = Math.floor(Math.max(0, now - coin.start) / STEP_MS)
  return { steps, mult: multAtStep(id, coin, steps) }
}
function posValue(pos, id, coin, now) {
  const p = priceOf(id, coin, now)
  return { ...p, value: Math.max(0, Math.floor(pos.shares * p.mult)) }
}
// Perubahan harga (rasio) dalam `back` menit terakhir; koin yang lebih muda dari itu dibandingkan dengan harga lahirnya
function changeOf(id, coin, now, back) {
  const { steps, mult } = priceOf(id, coin, now)
  const before = multAtStep(id, coin, Math.max(0, steps - back))
  return mult / before - 1
}
function rangeOf(id, coin, now, back) {
  const { steps } = priceOf(id, coin, now)
  let lo = Infinity; let hi = -Infinity
  for (let i = Math.max(0, steps - back); i <= steps; i++) { const m = multAtStep(id, coin, i); if (m < lo) lo = m; if (m > hi) hi = m }
  return { lo, hi }
}
const BARS = '▁▂▃▄▅▆▇█'
function spark(id, coin, now) { // grafik mini 24 titik, 1 titik per jam, 24 jam terakhir
  const { steps } = priceOf(id, coin, now)
  const vals = []
  for (let k = 23; k >= 0; k--) vals.push(multAtStep(id, coin, Math.max(0, steps - 60 * k)))
  const lo = Math.min(...vals); const hi = Math.max(...vals)
  if (hi - lo < 1e-9) return BARS[3].repeat(vals.length)
  return vals.map((v) => BARS[Math.min(7, Math.floor(((v - lo) / (hi - lo)) * 8))]).join('')
}

// ----- Migrasi dari model lama (v1: berhenti setelah 24 jam) -----
// Koin lama di-rebase: pengali lama saat ini dilipat ke shares semua pemegang, lalu koin mulai lagi dari 1x di jalur v2.
// Nilai posisi tepat sama sebelum dan sesudah migrasi.
function legacyMultAt(seed, steps) {
  steps = Math.max(0, Math.min(1440, Math.floor(steps)))
  let m = 1
  for (let i = 1; i <= steps; i++) {
    const r = rngAt(seed, i)
    const u1 = Math.max(r(), 1e-12); const u2 = r()
    const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2)
    let f = Math.exp(0.01 * z - 0.5 * 0.01 * 0.01)
    if (r() < 0.004) { const mag = 0.05 + 0.1 * r(); f *= r() < 0.5 ? 1 - mag : 1 + mag }
    m *= f
    if (m < 0.1) m = 0.1
    if (m > 50) m = 50
  }
  return m
}
function migrate(data, now) {
  let n = 0
  for (const [id, c] of Object.entries(data.coins)) {
    if (!isObj(c) || !Number.isFinite(Number(c.seed)) || !Number.isFinite(Number(c.start))) { delete data.coins[id]; n++; continue }
    if (c.v === 2) continue
    const mOld = legacyMultAt(c.seed, Math.floor(Math.max(0, now - c.start) / STEP_MS))
    for (const bag of Object.values(data.pos)) if (isObj(bag) && isObj(bag[id])) bag[id].shares *= mOld
    c.v = 2; c.start = now; n++
  }
  // posisi yatim (koinnya hilang): hidupkan lagi koinnya di 1x supaya posisi tidak hilang dan tidak membuat error
  for (const bag of Object.values(data.pos)) {
    if (!isObj(bag)) continue
    for (const id of Object.keys(bag)) if (!data.coins[id]) { data.coins[id] = { seed: crypto32(), start: now, v: 2 }; n++ }
  }
  // koin tanpa pemegang dibuang (aturan yang sama seperti saat tarik), supaya tidak jadi koin hantu di .cekkoin
  for (const id of Object.keys(data.coins)) {
    if (!Object.values(data.pos).some((b) => isObj(b) && b[id])) { delete data.coins[id]; n++ }
  }
  return n
}

// Beli / tambah di koin. Tidak menyentuh wallet. Mengembalikan { error } tanpa mengubah data, atau { coin, added }.
function buy(data, key, coin, amount, now, opt = {}) {
  amount = Math.floor(Number(amount))
  if (!Number.isFinite(amount) || amount <= 0) return { error: 'amount' }
  let c = data.coins[coin]
  const bagNow = data.pos[key]
  if (!(bagNow && bagNow[coin]) && bagNow && Object.keys(bagNow).length >= MAX_POS_PER_PLAYER) return { error: 'posmax' }
  if (!c) {
    if (Object.keys(data.coins).length >= MAX_COINS) return { error: 'coinmax' }
    const seed = Math.floor(Number(opt.seed))
    c = { seed: (Number.isFinite(seed) ? seed : crypto32()) >>> 0, start: now, v: 2 }
    data.coins[coin] = c
  }
  const p = priceOf(coin, c, now)
  if (!(p.mult > 0)) return { error: 'bangkrut' }
  if (!data.pos[key]) data.pos[key] = {}
  const cur = data.pos[key][coin] || { shares: 0, modal: 0 }
  cur.shares += amount / p.mult
  cur.modal += amount
  data.pos[key][coin] = cur
  return { coin, added: amount, price: p }
}

// Lepas satu posisi. Tidak menyentuh wallet.
function sell(data, key, coin, now) {
  const bag = data.pos[key]
  const pos = bag && bag[coin]
  const c = data.coins[coin]
  if (!pos || !c) return { error: 'none' }
  const v = posValue(pos, coin, c, now)
  const fee = Math.floor(v.value * FEE)
  const net = v.value - fee
  delete bag[coin]
  if (!Object.keys(bag).length) delete data.pos[key]
  // Koin yang sudah tidak dipegang siapa pun ikut dihapus supaya inves.json tidak menumpuk.
  if (!Object.values(data.pos).some((b) => b && b[coin])) { delete data.coins[coin]; cache.delete(coin) }
  return { coin, modal: pos.modal, value: v.value, fee, net, bangkrut: false, mult: v.mult }
}

module.exports = (api) => {
  const store = api.makeJsonStore('./inves.json', 'inves.json')
  let data = null
  let saves = 0
  const load = () => {
    if (data) return data
    const raw = store.read()
    data = { coins: isObj(raw.coins) ? raw.coins : {}, pos: isObj(raw.pos) ? raw.pos : {} }
    const migrated = migrate(data, Date.now())
    const nPos = Object.values(data.pos).reduce((n, b) => n + Object.keys(b).length, 0)
    api.log(`📈 inves.json dimuat: ${nPos} posisi, ${Object.keys(data.coins).length} koin${migrated ? `, ${migrated} koin dimigrasi ke model v2` : ''}`)
    if (migrated) { saves++; store.save(data) }
    return data
  }
  const persist = () => { saves++; store.save(data) }
  // Pemain dihapus lewat .deluser: posisi investasinya ikut dibuang (koin yang tak dipegang siapa pun dihapus juga)
  if (api.onUserDelete) api.onUserDelete((key) => {
    const d = load()
    const bag = d.pos[key]
    if (!bag) return
    delete d.pos[key]
    for (const coin of Object.keys(bag)) if (!Object.values(d.pos).some((b) => b && b[coin])) { delete d.coins[coin]; cache.delete(coin) }
    persist()
  })

  const pct = (v, base) => {
    if (!base) return '0,0%'
    const p = ((v - base) / base) * 100
    return `${p >= 0 ? '+' : '-'}${Math.abs(p).toFixed(1).replace('.', ',')}%`
  }
  const pctR = (r) => pct(1 + r, 1) // dari rasio perubahan
  const arrow = (r) => (r > 0.0005 ? '▲' : r < -0.0005 ? '▼' : '▬')
  const fmtMult = (m) => `${m.toFixed(2).replace('.', ',')}x`
  const fmtAge = (steps) => {
    if (steps < 60) return `${steps} menit`
    if (steps < 1440) return `${Math.floor(steps / 60)} jam`
    return `${Math.floor(steps / 1440)} hari ${Math.floor((steps % 1440) / 60)} jam`
  }
  const lineOf = (id, pos, now) => {
    const c = data.coins[id]
    const v = posValue(pos, id, c, now)
    const d24 = changeOf(id, c, now, 1440)
    return `• *${id}* — modal ${api.rp(pos.modal)}, nilai *${api.rp(v.value)}* (${fmtMult(v.mult)}, ${pct(v.value, pos.modal)}) ${arrow(d24)} 24j ${pctR(d24)}`
  }
  const holdersOf = (d, id) => Object.values(d.pos).filter((b) => b && b[id]).length

  function resolveId(bag, name) {
    if (!bag) return ''
    const n = String(name || '').toLowerCase()
    return bag[n] ? n : ''
  }

  async function run(c) {
    const cmd = c.cmd
    const me = await api.playerSelf(c)
    if (!me.key) return c.reply(api.NEED_DAFTAR)
    const dead = !!api.judolGet(me.key)?.sudahmati
    const pr = api.pinjolSettle(me.key)
    const d = load()
    const bag = d.pos[me.key]
    const now = Date.now()

    // .cekkoin [koin] — lihat pasar koin (harga, perubahan, grafik mini). Tidak membocorkan arah: harga adil, tanpa bias.
    if (cmd === '.cekkoin') {
      const want = c.arg.split(/\s+/)[0].toLowerCase()
      if (want) {
        const id = normCoin(want)
        const coin = id && d.coins[id]
        if (!coin) return c.reply('❌ Koin itu belum ada. Koin dibuat otomatis saat pertama kali ada yang menaruh dana lewat *.inves <koin> <jumlah>*.' + api.pinjolTail(pr))
        const p = priceOf(id, coin, now)
        const d1 = changeOf(id, coin, now, 60); const d24 = changeOf(id, coin, now, 1440)
        const rg = rangeOf(id, coin, now, HIST_STEPS)
        const mine = bag && bag[id] ? `\n💼 Posisimu: nilai ${api.rp(posValue(bag[id], id, coin, now).value)} dari modal ${api.rp(bag[id].modal)}` : ''
        return c.reply(`🪙 *KOIN ${id.toUpperCase()}*\n${api.THIN}\n${arrow(d24)} Harga: *${fmtMult(p.mult)}* (1x = harga saat koin lahir)\n🕒 Umur: ${fmtAge(p.steps)} · 👥 Pemegang: ${holdersOf(d, id)}\n` +
          `📊 1 jam ${pctR(d1)} · 24 jam ${pctR(d24)}\n⬆️ Tertinggi ${fmtMult(rg.hi)} · ⬇️ Terendah ${fmtMult(rg.lo)} (24 jam)\n📉 ${spark(id, coin, now)}${mine}\n${api.THIN}\nHarga bergerak terus, 24 jam sehari. Naik turunnya adil (tanpa bias), tapi bisa rugi besar.` + api.pinjolTail(pr))
      }
      const cnt = {} // hitung pemegang sekali jalan (bukan di dalam comparator sort)
      for (const b of Object.values(d.pos)) if (b) for (const id of Object.keys(b)) cnt[id] = (cnt[id] || 0) + 1
      const ids = Object.keys(d.coins).sort((a, b) => (cnt[b] || 0) - (cnt[a] || 0)).slice(0, 10)
      if (!ids.length) return c.reply('🪙 Belum ada koin. Buat yang pertama dengan *.inves <koin> <jumlah>*.' + api.pinjolTail(pr))
      const rows = ids.map((id) => {
        const coin = d.coins[id]
        const p = priceOf(id, coin, now); const d24 = changeOf(id, coin, now, 1440)
        return `${arrow(d24)} *${id}* ${fmtMult(p.mult)} (24j ${pctR(d24)}) · 👥 ${cnt[id] || 0}`
      })
      return c.reply(`🪙 *PASAR KOIN* (10 teratas menurut pemegang)\n${api.THIN}\n${rows.join('\n')}\n${api.THIN}\nDetail: *.cekkoin <koin>*` + api.pinjolTail(pr))
    }

    if (cmd === '.cekinves') {
      const want = c.arg.split(/\s+/)[0].toLowerCase()
      if (!bag || !Object.keys(bag).length) return c.reply('📈 Kamu tidak punya posisi investasi. Mulai dengan *.inves <koin> <jumlah>* (contoh: .inves jocoin 50k).' + api.pinjolTail(pr))
      const ids = want ? [resolveId(bag, want)].filter((id) => id && bag[id]) : Object.keys(bag)
      if (want && !ids.length) return c.reply('❌ Koin itu tidak ada di posisimu. Ketik *.cekinves* untuk daftarnya.' + api.pinjolTail(pr))
      const body = ids.map((id) => lineOf(id, bag[id], now)).join('\n')
      return c.reply(`📈 *POSISI INVESTASI*\n${api.THIN}\n${body}\n${api.THIN}\nHarga koin yang sama sama untuk semua pemain dan bergerak terus. *.cekkoin <koin>* lihat grafik, *.tarikinves <koin>* menarik (biaya admin ${FEE * 100}%).` + api.pinjolTail(pr))
    }

    if (cmd === '.tarikinves') {
      if (!bag || !Object.keys(bag).length) return c.reply('📈 Kamu tidak punya posisi investasi untuk ditarik.' + api.pinjolTail(pr))
      const want = c.arg.split(/\s+/)[0].toLowerCase()
      let ids
      if (!want) {
        ids = Object.keys(bag)
        if (ids.length !== 1) return c.reply(`📈 Kamu punya ${ids.length} posisi. Tarik dengan *.tarikinves <koin>* atau *.tarikinves all*.\n${api.THIN}\n` + ids.map((id) => lineOf(id, bag[id], now)).join('\n') + api.pinjolTail(pr))
      } else if (want === 'all') ids = Object.keys(bag)
      else {
        const id = resolveId(bag, want)
        if (!id) return c.reply('❌ Koin itu tidak ada di posisimu. Ketik *.cekinves*.' + api.pinjolTail(pr))
        ids = [id]
      }
      // ----- bagian sinkron: hapus posisi dan kredit wallet tanpa await di antaranya -----
      let fee = 0; let gross = 0; let modal = 0; const names = []
      for (const id of ids) {
        const r = sell(d, me.key, id, now)
        if (r.error) continue
        fee += r.fee; gross += r.value; modal += r.modal
        names.push(id)
      }
      const before = me.rec.wallet
      const net = gross - fee
      me.rec.wallet = Math.min(api.WALLET_MAX, before + net)
      const got = me.rec.wallet - before
      persist()
      api.userSave()
      // -----
      api.log(`📈 .tarikinves ${me.key} ${names.join(',')} nilai ${gross} diterima ${got}`)
      return c.reply(
        `💸 *TARIK INVESTASI*\n${api.THIN}\nKoin: ${names.join(', ')}\n💼 Modal: ${api.rp(modal)}\n📊 Nilai saat ditarik: ${api.rp(gross)} (${pct(gross, modal)})\n` +
        `🧾 Biaya admin ${FEE * 100}%: ${api.rp(fee)}\n✅ Masuk ke wallet: *${api.rp(got)}*\n💰 Saldo: ${api.rp(me.rec.wallet)}` + api.pinjolTail(pr))
    }

    // .inves <koin> <jumlah|all>  (satu kata saja ditolak di bawah)
    if (dead) return c.reply(api.DEAD_TEXT.inves)
    const toks = c.arg.split(/\s+/).filter(Boolean)
    if (!toks.length) {
      return c.reply(`📈 *INVESTASI*\n${api.THIN}\nGunakan: *.inves <koin> <jumlah|all>* (minimal ${api.rp(MIN_INVEST)})\nContoh: .inves jocoin 50k atau .inves jocoin all\n• Nama koin bebas (2-12 huruf/angka, diawali huruf). Koin dibuat otomatis saat pertama kali ada yang menaruh dana\n• Boleh pegang lebih dari satu koin. Harga satu nama koin sama untuk semua pemain\n• Harga bergerak terus, 24 jam sehari. Tiap koin punya karakter sendiri (kalem atau liar), koin baru lebih liar\n• Naik turunnya adil (tanpa bias), tapi bisa rugi besar. Nilai tidak pernah jatuh di bawah ${FLOOR_MULT * 100}% harga awal. Dalam jangka panjang median koin cenderung melorot, sedikit yang meroket\n• *.cekkoin <koin>* lihat harga dan grafik, *.cekinves* lihat posisi, *.tarikinves <koin>* tarik (biaya admin ${FEE * 100}%)` + api.pinjolTail(pr))
    }
    // Hanya jumlah (atau hanya nama koin) tanpa pasangan: tolak dan beri panduan.
    if (toks.length === 1) {
      return c.reply(`❌ Pilih koinnya dulu.\n${api.THIN}\nFormat: *.inves <koin> <jumlah|all>*\nContoh: *.inves jocoin 50k* atau *.inves jocoin all*\n• Nama koin bebas (2-12 huruf/angka, diawali huruf), koin dibuat otomatis saat pertama kali ada yang menaruh dana\n• Lihat posisimu dengan *.cekinves*` + api.pinjolTail(pr))
    }
    // "all" = seluruh saldo wallet saat ini
    const amt = (t) => (String(t).toLowerCase() === 'all' ? Math.floor(me.rec.wallet) : api.parseAmount(t))
    const coin = normCoin(toks[0]); const amount = amt(toks[1])
    if (!coin) return c.reply('❌ Nama koin: 2-12 huruf/angka, diawali huruf. "all" tidak boleh dipakai sebagai nama koin.' + api.pinjolTail(pr))
    if (!amount) return c.reply(`❌ Jumlah tidak valid. Contoh: *.inves jocoin 50k* atau *.inves jocoin all* (minimal ${api.rp(MIN_INVEST)}).` + api.pinjolTail(pr))
    if (amount < MIN_INVEST) return c.reply(`❌ Minimal investasi ${api.rp(MIN_INVEST)}.` + api.pinjolTail(pr))
    // Celah pinjol: uang di inves tidak bisa disita auto-debet, jadi pemain berutang tidak boleh membuka/menambah posisi
    if (api.pinjolAktif(me.key)) return c.reply('❌ Kamu masih punya utang pinjol aktif. Lunasi dulu dengan *.bayarpinjol* sebelum berinvestasi.' + api.pinjolTail(pr))
    if (me.rec.wallet < amount) return c.reply(`❌ Saldo tidak cukup. Saldo kamu ${api.rp(me.rec.wallet)}.` + api.pinjolTail(pr))
    // ----- bagian sinkron: cek ulang, potong wallet, buat/tambah posisi -----
    if (me.rec.wallet < amount) return c.reply(`❌ Saldo tidak cukup. Saldo kamu ${api.rp(me.rec.wallet)}.` + api.pinjolTail(pr))
    const r = buy(d, me.key, coin, amount, now)
    if (r.error === 'coinmax') return c.reply(`❌ Batas ${MAX_COINS} nama koin di server sudah tercapai. Pakai koin yang sudah ada.` + api.pinjolTail(pr))
    if (r.error === 'posmax') return c.reply(`❌ Kamu sudah memegang ${MAX_POS_PER_PLAYER} koin sekaligus. Tarik salah satu dulu dengan *.tarikinves <koin>*.` + api.pinjolTail(pr))
    if (r.error) return c.reply('❌ Investasi tidak bisa diproses.' + api.pinjolTail(pr))
    me.rec.wallet -= amount
    api.userSave() // wallet dipotong dulu, baru posisi: crash di antaranya paling jauh uang hilang, bukan tergandakan
    persist()
    // -----
    api.log(`📈 .inves ${me.key} ${coin} ${amount}`)
    const fresh = !bag || !bag[coin] || bag[coin].modal === amount
    return c.reply(`📈 *INVESTASI ${fresh ? 'DIMULAI' : 'DITAMBAH'}*\n${api.THIN}\n🪙 Koin: *${coin}* (harga ${fmtMult(r.price.mult)})\n💼 Masuk: ${api.rp(amount)}\n💰 Sisa saldo: ${api.rp(me.rec.wallet)}\nHarga koin ini sama untuk semua pemegangnya, bergerak terus dan bisa naik turun tajam. Pantau dengan *.cekinves* atau *.cekkoin ${coin}*, tarik dengan *.tarikinves ${coin}*.` + api.pinjolTail(pr))
  }

  return {
    name: 'inves',
    menuOrder: 40,
    menus: {
      ekonomi: `_Investasi koin_ (perlu .daftar)
▸ *.inves <koin> <jumlah/all>* — min Rp10.000, contoh .inves jocoin 50k
▸ *.cekinves* — cek posisi
▸ *.cekkoin [koin]* — harga, perubahan, dan grafik koin
▸ *.tarikinves <koin/all>* — tarik (admin ${FEE * 100}%)`,
    },
    cmds: ['.inves', '.cekinves', '.cekkoin', '.tarikinves'],
    run,
    _sim: { multAt, multAtStep, priceOf, posValue, changeOf, rangeOf, spark, buy, sell, migrate, legacyMultAt, normCoin, MIN_INVEST, FEE, STEP_MS, MAX_COINS, MAX_POS_PER_PLAYER, FLOOR_MULT, CAP_MULT, get: () => data, saveCount: () => saves },
  }
}
