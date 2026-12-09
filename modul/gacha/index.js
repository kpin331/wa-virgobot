// modul/gacha/index.js — gacha fumo (Touhou). Tampilan teks + emoji + animasi edit pesan.
// .gacha = pilihan 1x / 10x (dengan peringatan harga) · .gacha 1 / .gacha 10 = langsung minta konfirmasi.
// Hasil & saldo ditentukan LEBIH DULU; animasi hanya menampilkan hasil yang sudah final (seperti .balap).
// Peluang: Biasa 75% · Rare 22% · Legendaris 3%. Pity: setelah 50 tarikan tanpa Legendaris, tarikan berikutnya pasti Legendaris.
// Data di fumo.json: { "<pemain>": { koleksi: { "<fumo>": jumlah }, pity, tarik, pajang: [nama|null x3] } }.
// Fumo ganda disimpan sebagai jumlah (×2, ×3). Pajangan 3 slot tampil sebagai satu baris di .profile (lewat expose.profileLine).
const PRICE_ONE = 5000
const PRICE_TEN = 45000
const PITY_MAX = 50
const SLOTS = 3
const GACHA_FRAME_DELAY_MIN = 700
const GACHA_FRAME_DELAY_MAX = 1100
const GACHA_ANIM_MAX_PARALLEL = 4 // animasi serentak maksimum; selebihnya langsung hasil akhir (identik) supaya WA tidak kebanjiran edit
const GACHA_SPIN = ['🥚', '🎁', '🧸', '✨', '💫', '🎀', '🔮']
const TIERS = {
  biasa: { label: 'Biasa', icon: '⚪', rate: 75 },
  rare: { label: 'Rare', icon: '🔵', rate: 22 },
  legend: { label: 'Legendaris', icon: '🌟', rate: 3 },
}
const POOL = {
  biasa: ['Rumia', 'Daiyousei', 'Wriggle', 'Mystia', 'Kogasa', 'Letty', 'Sunny', 'Luna', 'Star', 'Medicine', 'Kisume', 'Yamame', 'Tewi', 'Nazrin'],
  rare: ['Cirno', 'Meiling', 'Patchouli', 'Alice', 'Chen', 'Aya', 'Youmu', 'Reisen', 'Nitori', 'Orin'],
  legend: ['Reimu', 'Marisa', 'Sakuya', 'Remilia', 'Flandre', 'Yukari', 'Koishi'],
}
const TIER_OF = {}
for (const [t, list] of Object.entries(POOL)) for (const n of list) TIER_OF[n] = t
const ALL = Object.values(POOL).flat()
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v)
const pick = (arr, rnd = Math.random) => arr[Math.floor(rnd() * arr.length)]
const costOf = (count) => (count === 10 ? PRICE_TEN : PRICE_ONE)

// Satu tarikan. pity = jumlah tarikan beruntun tanpa Legendaris. minRare = paksa Rare+ (tarikan ke-10 paket 10x).
function rollOne(pity, minRare, rnd = Math.random) {
  let tier
  if (pity >= PITY_MAX) tier = 'legend'
  else {
    const x = rnd() * 100
    if (minRare) tier = x < (TIERS.legend.rate / (TIERS.legend.rate + TIERS.rare.rate)) * 100 ? 'legend' : 'rare'
    else tier = x < TIERS.legend.rate ? 'legend' : x < TIERS.legend.rate + TIERS.rare.rate ? 'rare' : 'biasa'
  }
  return { tier, name: pick(POOL[tier], rnd) }
}
// Banyak tarikan; pity diperbarui di tiap tarikan. Mengembalikan { pulls, pity }.
function rollMany(count, pity, rnd = Math.random) {
  const pulls = []
  let hasRare = false
  for (let i = 0; i < count; i++) {
    const need = count === 10 && i === count - 1 && !hasRare
    const p = rollOne(pity, need, rnd)
    pity = p.tier === 'legend' ? 0 : pity + 1
    if (p.tier !== 'biasa') hasRare = true
    pulls.push(p)
  }
  return { pulls, pity }
}

module.exports = (api) => {
  const store = api.makeJsonStore('./fumo.json', 'fumo.json')
  let data = null
  const load = () => {
    if (data) return data
    const raw = store.read()
    data = {}
    for (const [k, v] of Object.entries(raw)) {
      if (!isObj(v)) continue
      const koleksi = {}
      if (isObj(v.koleksi)) for (const [n, q] of Object.entries(v.koleksi)) { const qq = Math.floor(Number(q)); if (TIER_OF[n] && qq > 0) koleksi[n] = Math.min(qq, 1e9) }
      const pajang = Array.from({ length: SLOTS }, (_, i) => (Array.isArray(v.pajang) && koleksi[v.pajang[i]] ? v.pajang[i] : null))
      const pity = Math.floor(Number(v.pity))
      const tarik = Math.floor(Number(v.tarik))
      data[k] = { koleksi, pity: Number.isFinite(pity) && pity > 0 ? Math.min(pity, PITY_MAX) : 0, tarik: Number.isFinite(tarik) && tarik > 0 ? tarik : 0, pajang }
    }
    return data
  }
  const persist = () => store.save(data)
  const bagOf = (key) => { const d = load(); return d[key] || (d[key] = { koleksi: {}, pity: 0, tarik: 0, pajang: new Array(SLOTS).fill(null) }) }
  // .deluser: koleksi pemain ikut dibuang
  if (api.onUserDelete) api.onUserDelete((key) => { const d = load(); if (d[key]) { delete d[key]; persist() } })

  const DEAD = '💀 Kamu sudah meninggal dunia. Arwah tidak bisa menarik gacha, boneka pun tak bisa dibawa ke alam baka.'
  const fmtPull = (p, isNew, qty) => `${TIERS[p.tier].icon} ${p.name} _(${TIERS[p.tier].label})_${isNew ? ' ✨BARU' : qty > 1 ? ` ×${qty}` : ''}`
  const tailOf = (t) => (t ? `\n${t}` : '')

  // Pilihan 1x / 10x + peringatan harga. Pemain membalas pesan ini dengan angka 1 atau 2.
  function pilihanText(tail) {
    return `🧸 *GACHA FUMO*\n${api.THIN}\nBalas pesan ini dengan angka:\n1 — Gacha 1x · *${api.rp(PRICE_ONE)}*\n2 — Gacha 10x · *${api.rp(PRICE_TEN)}* _(hemat ${api.rp(PRICE_ONE * 10 - PRICE_TEN)}, min. 1 Rare+ dijamin)_\n\n⚠️ *PERINGATAN HARGA:* saldo langsung dipotong saat gacha dimulai dan *tidak bisa refund*.\nPeluang: Biasa ${TIERS.biasa.rate}% · Rare ${TIERS.rare.rate}% · Legendaris ${TIERS.legend.rate}%\nPity: ${PITY_MAX} tarikan tanpa Legendaris, tarikan berikutnya pasti Legendaris.\n(berlaku 1 menit)${tailOf(tail)}`
  }
  // Konfirmasi untuk .gacha 1 / .gacha 10: harga disebut ulang sebelum saldo dipotong.
  function konfirmasiText(count, tail) {
    return `🧸 *KONFIRMASI GACHA ${count}x*\n${api.THIN}\n⚠️ Harga *${api.rp(costOf(count))}* akan langsung dipotong dari saldo.\nGacha yang sudah dimulai *tidak bisa dibatalkan/refund*.\n\nBalas pesan ini dengan angka:\n1 — Lanjut gacha ${count}x\n2 — Batal\n(berlaku 1 menit)${tailOf(tail)}`
  }

  // Animasi kapsul (mirip .balap): 1 pesan dikirim + 3 edit progres + 1 edit hasil akhir.
  function gachaFrame(count, step) {
    const n = Math.min(count, 10)
    const cells = Array.from({ length: n }, (_, i) => (i < step ? '✨' : pick(GACHA_SPIN)))
    const phase = step <= 0 ? 'Mesin berputar...' : step === 1 ? 'Kapsul mulai terbuka...' : 'Sebentar lagi...'
    return `🧸 *GACHA FUMO* (${count}x)\n${api.THIN}\n[ ${cells.join(' ')} ]\n${api.THIN}\n🎁 ${phase}`
  }
  let gachaAnimating = 0
  const gachaBusy = new Set() // pemain yang gacha-nya sedang diproses: cegah saldo terpotong dua kali
  async function gachaPlay(c, count, finalText) {
    const sockNow = () => api.getSock() || c.sock
    const edit = (key, text) => sockNow().sendMessage(c.jid, { text, edit: key })
    const finish = async (key) => {
      if (key) {
        try { await edit(key, finalText); return } catch (e) { api.log(`⚠️ .gacha gagal edit hasil akhir: ${String(e.message).split('\n')[0]}`) }
      }
      await c.reply(finalText) // cadangan: hasil akhir tetap sampai walau edit gagal
    }
    if (gachaAnimating >= GACHA_ANIM_MAX_PARALLEL || api.isShuttingDown()) return c.reply(finalText)
    gachaAnimating++
    let key = null
    try {
      try {
        const sent = await c.send({ text: gachaFrame(count, 0) }, { quoted: c.msg })
        key = sent?.key || null
      } catch (e) { api.log(`⚠️ .gacha gagal kirim animasi: ${String(e.message).split('\n')[0]}`); return await finish(null) }
      for (let step = 1; step <= 3 && key; step++) {
        await api.sleep(api.rand(GACHA_FRAME_DELAY_MIN, GACHA_FRAME_DELAY_MAX))
        if (api.isShuttingDown()) break
        try { await edit(key, gachaFrame(count, step)) } catch (e) { api.log(`⚠️ .gacha gagal edit animasi: ${String(e.message).split('\n')[0]}`); break }
      }
      if (key && !api.isShuttingDown()) await api.sleep(api.rand(GACHA_FRAME_DELAY_MIN, GACHA_FRAME_DELAY_MAX)) // jangan tunda shutdown demi frame terakhir
      await finish(key)
    } finally { gachaAnimating-- }
  }

  // Inti transaksi. Dipanggil setelah pemain mengonfirmasi pilihan (lewat modul/_inti/balasan.js).
  // Dari cek saldo sampai saldo dipotong TIDAK ada await, jadi dua konfirmasi bersamaan tidak bisa lolos keduanya.
  async function gachaGo(c, d, count) {
    const key = d && d.userKey
    if (!key) return c.reply('❌ Data pemain tidak ditemukan.')
    if (gachaBusy.has(key)) return c.reply('⏳ Gacha sebelumnya masih berjalan. Tunggu sampai selesai.')
    const rec = api.userData[key]
    if (!rec) return c.reply('❌ Data pemain tidak ditemukan.')
    if (api.judolGet(key)?.sudahmati) return c.reply(DEAD)
    const tail = api.pinjolTail(api.pinjolSettle(key)) // auto-debet pinjol dulu, seperti .slot; kabar dan penagih ikut di balasan
    const reply = (t) => c.reply(t + tail)
    const cost = costOf(count)
    if (rec.wallet < cost) return reply(`❌ Saldo tidak cukup. Gacha ${count}x butuh ${api.rp(cost)}, saldo kamu ${api.rp(rec.wallet)}.`)
    gachaBusy.add(key)
    try {
      const bag = bagOf(key)
      const { pulls, pity } = rollMany(count, bag.pity)
      rec.wallet -= cost
      const lines = []
      for (const p of pulls) {
        const had = bag.koleksi[p.name] || 0
        bag.koleksi[p.name] = had + 1
        lines.push(fmtPull(p, had === 0, had + 1))
      }
      bag.pity = pity
      bag.tarik += count
      api.userSave()
      persist()
      api.log(`🧸 .gacha ${key} x${count}: ${pulls.map((p) => p.name).join(',')}`)
      const best = pulls.some((p) => p.tier === 'legend') ? '🎉 *LEGENDARIS!*\n' : ''
      const finalText = `🧸 *GACHA FUMO* (${count}x)\n${api.THIN}\n${best}${lines.join('\n')}\n${api.THIN}\n💸 Biaya: ${api.rp(cost)}\n🎯 Pity: ${bag.pity}/${PITY_MAX}${bag.pity >= PITY_MAX ? ' — tarikan berikutnya pasti Legendaris!' : ''}\n💰 Saldo: ${api.rp(rec.wallet)}` + tail
      return await gachaPlay(c, count, finalText)
    } finally { gachaBusy.delete(key) }
  }

  async function cmdGacha(c) {
    const me = await api.playerSelf(c)
    if (!me.key) return c.reply(api.NEED_DAFTAR)
    if (api.judolGet(me.key)?.sudahmati) return c.reply(DEAD)
    if (gachaBusy.has(me.key)) return c.reply('⏳ Gacha sebelumnya masih berjalan. Tunggu sampai selesai.')
    const tail = api.pinjolTail(api.pinjolSettle(me.key)) // auto-debet pinjol dulu, seperti .slot
    const tok = (c.arg.split(/\s+/)[0] || '').toLowerCase().replace(/^x/, '')
    if (!tok) return api.core.gameAsk(c, 'gacha', { userKey: me.key, count: 0 }, pilihanText(tail))
    if (tok !== '1' && tok !== '10') return c.reply(`🧸 *GACHA FUMO*\n${api.THIN}\nGunakan *.gacha* untuk memilih 1x atau 10x, atau *.gacha 1* / *.gacha 10* untuk langsung konfirmasi.\nPeluang: Biasa ${TIERS.biasa.rate}% · Rare ${TIERS.rare.rate}% · Legendaris ${TIERS.legend.rate}%\nPity: ${PITY_MAX} tarikan tanpa Legendaris, tarikan berikutnya pasti Legendaris.\nLihat koleksi: *.koleksi*${tailOf(tail)}`)
    return api.core.gameAsk(c, 'gacha', { userKey: me.key, count: tok === '10' ? 10 : 1 }, konfirmasiText(tok === '10' ? 10 : 1, tail))
  }

  function collectionText(rec, bag, own) {
    const owned = Object.keys(bag.koleksi).length
    const sections = Object.keys(TIERS).reverse().map((t) => {
      const items = POOL[t].filter((n) => bag.koleksi[n]).map((n) => `${n}${bag.koleksi[n] > 1 ? ` ×${bag.koleksi[n]}` : ''}`)
      const have = items.length
      return `${TIERS[t].icon} *${TIERS[t].label}* (${have}/${POOL[t].length})\n${items.length ? items.join(', ') : '_kosong_'}`
    })
    const slots = bag.pajang.map((n, i) => `${i + 1}. ${n || '_kosong_'}`).join('\n')
    return `🧸 *KOLEKSI FUMO — ${rec.nama || 'Pemain'}*\n${api.THIN}\n${sections.join('\n\n')}\n${api.THIN}\n📦 ${owned}/${ALL.length} jenis · ${bag.tarik} tarikan${own ? ` · 🎯 Pity ${bag.pity}/${PITY_MAX}` : ''}\n🪑 *Pajangan*\n${slots}` + (own ? '\n\nPajang: *.pajang <slot 1-3> <nama fumo>* · Lepas: *.copot <slot>*' : '')
  }

  async function cmdKoleksi(c) {
    const me = await api.playerSelf(c)
    const first = c.arg.split(/\s+/).filter(Boolean)[0] || ''
    const t = await api.findPlayerTarget(c, first.startsWith('@') ? '' : first)
    if (t.error) return c.reply(t.error)
    if (t.none) {
      if (!me.key) return c.reply(api.NEED_DAFTAR)
      return c.reply(collectionText(me.rec, bagOf(me.key), true))
    }
    if (!t.key) return c.reply('❌ Pengguna itu belum terdaftar.')
    const own = !!me.key && me.key === t.key
    return c.reply(collectionText(api.userData[t.key], bagOf(t.key), own))
  }

  // Cocokkan nama (tanpa peduli huruf besar/kecil): persis dulu, lalu awalan yang unik.
  function findFumo(bag, q) {
    const s = q.toLowerCase().trim()
    if (!s) return { error: 'kosong' }
    const owned = ALL.filter((n) => bag.koleksi[n])
    const exact = owned.find((n) => n.toLowerCase() === s)
    if (exact) return { name: exact }
    const pre = owned.filter((n) => n.toLowerCase().startsWith(s))
    if (pre.length === 1) return { name: pre[0] }
    if (pre.length > 1) return { error: 'ambigu', list: pre }
    const known = ALL.find((n) => n.toLowerCase() === s || n.toLowerCase().startsWith(s))
    return { error: known ? 'belum' : 'asing', name: known }
  }

  async function cmdPajang(c) {
    const me = await api.playerSelf(c)
    if (!me.key) return c.reply(api.NEED_DAFTAR)
    if (api.judolGet(me.key)?.sudahmati) return c.reply(DEAD)
    const m = c.arg.trim().match(/^(\d+)\s+(.+)$/)
    if (!m) return c.reply(`🪑 Gunakan: *.pajang <slot 1-${SLOTS}> <nama fumo>*\nContoh: .pajang 1 Reimu`)
    const slot = Number(m[1])
    if (slot < 1 || slot > SLOTS) return c.reply(`❌ Slot harus 1-${SLOTS}.`)
    const bag = bagOf(me.key)
    const f = findFumo(bag, m[2])
    if (f.error === 'ambigu') return c.reply(`❓ Nama kurang jelas, maksudmu: ${f.list.join(', ')}?`)
    if (f.error === 'belum') return c.reply(`❌ Kamu belum punya fumo *${f.name}*.`)
    if (f.error) return c.reply('❌ Fumo itu tidak dikenal. Cek *.koleksi* untuk daftarmu.')
    const dup = bag.pajang.findIndex((n, i) => n === f.name && i !== slot - 1)
    if (dup >= 0) return c.reply(`ℹ️ *${f.name}* sudah dipajang di slot ${dup + 1}. Copot dulu dengan *.copot ${dup + 1}*.`)
    const prev = bag.pajang[slot - 1]
    bag.pajang[slot - 1] = f.name
    persist()
    return c.reply(`✅ *${f.name}* dipajang di slot ${slot}${prev && prev !== f.name ? ` (menggantikan ${prev})` : ''}.\n${profileLine(me.key) || ''}`.trim())
  }

  async function cmdCopot(c) {
    const me = await api.playerSelf(c)
    if (!me.key) return c.reply(api.NEED_DAFTAR)
    const slot = Number((c.arg.split(/\s+/)[0] || '').trim())
    if (!Number.isInteger(slot) || slot < 1 || slot > SLOTS) return c.reply(`🪑 Gunakan: *.copot <slot 1-${SLOTS}>*`)
    const bag = bagOf(me.key)
    const cur = bag.pajang[slot - 1]
    if (!cur) return c.reply(`ℹ️ Slot ${slot} memang kosong.`)
    bag.pajang[slot - 1] = null
    persist()
    return c.reply(`✅ *${cur}* dicopot dari slot ${slot}. Fumo tetap ada di koleksimu.`)
  }

  // Satu baris untuk .profile: "🧸 Plushie: Reimu | Marisa | Cirno" (slot kosong dilewati; '' kalau tidak ada pajangan)
  function profileLine(key) {
    const bag = load()[key]
    const shown = bag ? bag.pajang.filter(Boolean) : []
    return shown.length ? `🧸 Plushie: ${shown.join(' | ')}` : ''
  }

  const HANDLERS = { '.gacha': cmdGacha, '.koleksi': cmdKoleksi, '.pajang': cmdPajang, '.copot': cmdCopot }

  return {
    name: 'gacha',
    menuOrder: 22,
    menus: {
      game: `▸ *.gacha* — pilih gacha 1x (${api.rp(PRICE_ONE)}) atau 10x (${api.rp(PRICE_TEN)}, min. 1 Rare+ dijamin) + peringatan harga (perlu .daftar)
▸ *.koleksi [@tag]* — lihat koleksi fumo
▸ *.pajang <slot 1-3> <nama fumo>* — pajang fumo di profil · *.copot <slot>* — lepas`,
    },
    cmds: Object.keys(HANDLERS),
    run: (c) => HANDLERS[c.cmd](c),
    expose: { profileLine, go: gachaGo },
    _sim: { rollOne, rollMany, POOL, TIERS, PITY_MAX, load, bagOf, findFumo, gachaGo, gachaFrame, pilihanText, konfirmasiText, costOf, gachaBusy },
  }
}
