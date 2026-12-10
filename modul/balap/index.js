// modul/balap/index.js — balap kuda (hanya grup). Pakai api.wager seperti suit/blackjack.
// Alur: .balap membuka balapan + jendela taruhan 60 dtk; .balap <nominal> <no kuda> memasang taruhan (min Rp1.000).
// Saat jendela habis: kurang dari 2 pemain atau tidak ada yang menebak pemenang = semua taruhan kembali penuh.
// Selain itu pot dipotong 5% (sink saldo), sisanya dibagi ke penebak benar sesuai proporsi taruhan.
// Hasil ditentukan dan dibayar LEBIH DULU, animasi (edit satu pesan, 5 frame) hanya menampilkan hasil yang sudah final.
// State di memori. flush() me-refund semua taruhan yang masih terbuka saat shutdown (crash dipulihkan wager.recover()).
const GAME = 'balapkuda'
const WINDOW_MS = 60 * 1000
const MIN_BET = 1000
const HOUSE_PCT = 5 // potongan rumah (persen dari pot)
const HARU_WIN_PCT = 1 // peluang Cahaya Musim Semi menang; sisanya dibagi rata ke kuda lain
const LANE_COUNT = 6
const TRACK = 12 // panjang lintasan (sel)
const FRAME_DELAY_MIN = 900
const FRAME_DELAY_MAX = 1400
const FRAC = [0.15, 0.4, 0.7, 0.92] // kemajuan frame 1-4; frame 5 = hasil akhir
const NUM = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣']
const HORSE_POOL = [
  { name: 'Hujan Nasi', note: 'doyan makan nasi' },
  { name: 'Cahaya Musim Semi', note: 'langganan juru kunci', haru: true },
  { name: 'Kapal Emas', note: 'larinya sesuka hati' },
  { name: 'Kaisar Laut Timur', note: 'gurih dan renyah' },
  { name: 'Topi Oguri', note: 'makannya banyak' },
  { name: 'McQueen Mata Putih', note: 'sultan drive-thru' },
  { name: 'Pekan Istimewa', note: 'anak desa penuh semangat' },
  { name: 'Suzuka yang Sunyi', note: 'pelari senyap terdepan' },
  { name: 'Keajaiban Rumput', note: 'elegan di atas rumput' },
  { name: 'Burung Kondor Lewat', note: 'bertarung dengan topeng' },
  { name: 'Anak Sungai Super', note: 'penuh kasih sayang' },
  { name: 'Turbo Ganda', note: 'gas pol tanpa rem' },
  { name: 'Alam yang Baik', note: 'langganan peringkat tiga' },
  { name: 'Lingkaran Cahaya Raja', note: 'kebanggaan kelas satu' },
  { name: 'Elang Pintar', note: 'idola lintasan tanah' },
  { name: 'Tiket Kemenangan', note: 'penuh air mata haru' },
  { name: 'Alur Udara', note: 'sang permaisuri tegas' },
  { name: 'Saku Hutan', note: 'teriakan menggelegar' },
  { name: 'Kafe Manhattan', note: 'pecinta kopi hitam' },
  { name: 'Raja Opera T.M.', note: 'raja panggung nan narsis' },
  { name: 'Hitam Gunung Utara', note: 'semangat membara festival' },
  { name: 'Berlian Desa', note: 'anggun bagai permata' },
  { name: 'Merah Menyala Harmoni Agung', note: 'merah menyala penuh gaya' },
  { name: 'Rudolf Simbolis', note: 'sang kaisar berwibawa' },
  { name: 'Persimpangan Tamamo', note: 'petir putih dari barat' },
  { name: 'Penerbang Terbaik Mayano', note: 'pilot cilik penuh pesona' },
  { name: 'Gelombang Mengamuk Meisho', note: 'ceroboh tapi pantang menyerah' },
  { name: 'Hayahide Kecapi', note: 'kepala besar penuh strategi' },
  { name: 'Langit Awan Biru', note: 'santai tapi licin' },
  { name: 'Raja Lari Cepat Sakura', note: 'lari lurus tanpa ragu' },
  { name: 'Tunggu Keberuntungan Datang', note: 'percaya ramalan dan jimat' },
  { name: 'Sapu Tosho', note: 'penyihir cilik keras kepala' },
  { name: 'Amazon Berlian', note: 'kakak galak berhati hangat' },
]

// Pilih 6 kuda secara acak untuk satu balapan.
function pickRaceHorses(rnd = Math.random) {
  const pool = HORSE_POOL.slice()
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  return pool.slice(0, LANE_COUNT)
}
const haruIdxOf = (horses) => horses.findIndex((h) => h.haru)

// Pemenang: jika Cahaya Musim Semi ikut, peluangnya HARU_WIN_PCT% dan sisanya rata di antara 5 kuda lain.
function pickWinner(horses, rnd = Math.random) {
  const haru = haruIdxOf(horses)
  if (haru >= 0 && rnd() * 100 < HARU_WIN_PCT) return haru
  const others = horses.map((_, i) => i).filter((i) => i !== haru)
  return others[Math.floor(rnd() * others.length)]
}
// Urutan finis: pemenang dulu, sisanya acak; Cahaya Musim Semi selalu juru kunci kalau ikut dan tidak menang.
function finishOrder(winner, horses, rnd = Math.random) {
  const haru = haruIdxOf(horses)
  const rest = horses.map((_, i) => i).filter((i) => i !== winner && i !== haru)
  for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]] }
  if (haru >= 0 && winner !== haru) return [winner, ...rest, haru]
  return [winner, ...rest]
}
// Posisi tiap kuda per frame (frame 1-4 = progres, frame 5 = finis). Progres tidak pernah melewati posisi akhir
// kuda itu sendiri (dulu jitter bisa membuat kuda "mundur" di frame finis), dan tidak ada yang finis sebelum frame 5.
function raceFrames(order, rnd = Math.random) {
  const finalPos = new Array(order.length).fill(0)
  order.forEach((h, rank) => { finalPos[h] = TRACK - rank })
  const frames = []
  let prev = new Array(order.length).fill(0)
  for (const f of FRAC) {
    const cur = finalPos.map((fp, h) => {
      const jitter = Math.floor(rnd() * 5) - 2
      const v = Math.round(fp * f) + jitter
      return Math.max(prev[h], Math.min(fp, TRACK - 1, Math.max(0, v)))
    })
    frames.push(cur); prev = cur
  }
  frames.push(finalPos)
  return frames
}
const trackLine = (i, pos) => `${NUM[i]} ${'·'.repeat(pos)}🐎${'·'.repeat(TRACK - pos)}🏁`
const frameText = (pos, tail) => `🏇 *BALAP KUDA*\n──────────\n${pos.map((p, i) => trackLine(i, p)).join('\n')}\n──────────\n${tail}`

// Pembagian pot. bets: [{ key, amount, horse }]. Hasil: { refund, reason } atau { pot, house, net, winners:[{key, payout, amount}] }.
function settleRace(bets, winner) {
  if (bets.length < 2) return { refund: true, reason: 'sedikit' }
  const winBets = bets.filter((b) => b.horse === winner)
  if (!winBets.length) return { refund: true, reason: 'tebakan' }
  const pot = bets.reduce((s, b) => s + b.amount, 0)
  const net = Math.floor((pot * (100 - HOUSE_PCT)) / 100)
  const house = pot - net
  const winTotal = winBets.reduce((s, b) => s + b.amount, 0)
  const winners = winBets.map((b) => ({ key: b.key, amount: b.amount, payout: Math.floor((net * b.amount) / winTotal) }))
  const left = net - winners.reduce((s, w) => s + w.payout, 0)
  if (left > 0) winners.slice().sort((a, b) => b.amount - a.amount)[0].payout += left // sisa pembulatan ke taruhan terbesar; house = pot - net (5% dibulatkan ke atas)
  return { pot, house, net, winners }
}

module.exports = (api) => {
  const races = new Map() // jid grup -> { jid, phase: 'open'|'run', horses, bets: Map(key -> bet), timer, endAt }

  const horseList = (horses) => horses.map((h, i) => `${NUM[i]} ${h.name}${h.note ? ` _(${h.note})_` : ''}`).join('\n')
  const potOf = (r) => [...r.bets.values()].reduce((s, b) => s + b.amount, 0)
  const sock = () => api.getSock()

  function usage(r) {
    const list = r ? horseList(r.horses) : `🎲 Setiap balapan memilih *${LANE_COUNT} kuda secara acak* dari ${HORSE_POOL.length} kuda.`
    return `🏇 *BALAP KUDA* (hanya grup)\n${api.THIN}\n▸ *.balap* — buka balapan (taruhan dibuka ${WINDOW_MS / 1000} detik)\n▸ *.balap <nominal> <no kuda>* — pasang taruhan, contoh: *.balap 10k 3*\nTaruhan minimal ${api.rp(MIN_BET)}, satu taruhan per pemain.\nPemenang membagi pot sesuai proporsi taruhan setelah potongan rumah ${HOUSE_PCT}%.\nKurang dari 2 pemain, atau tidak ada yang menebak kuda pemenang = semua taruhan kembali penuh.\n\n${list}`
  }
  function statusText(r) {
    const left = Math.max(0, Math.ceil((r.endAt - Date.now()) / 1000))
    return `🏇 *BALAP KUDA SEDANG DIBUKA*\n${api.THIN}\n${horseList(r.horses)}\n${api.THIN}\n👥 ${r.bets.size} pemain · 💰 Pot ${api.rp(potOf(r))}\n⏳ Sisa ${left} detik\nPasang: *.balap <nominal> <no kuda>* (contoh: .balap 10k 3)`
  }

  // Kembalikan semua taruhan penuh dan bebaskan pemain.
  function refundAll(r) {
    for (const b of r.bets.values()) {
      if (b.hold) { api.wager.refund(b.hold); b.hold = null }
      api.wager.leave(b.key, GAME)
    }
  }
  function drop(r) {
    clearTimeout(r.timer)
    if (races.get(r.jid) === r) races.delete(r.jid)
  }

  async function playAnimation(r, frames, finalText) {
    const edit = (key, text) => sock().sendMessage(r.jid, { text, edit: key })
    const fallback = () => sock()?.sendMessage(r.jid, { text: finalText }).catch((e) => api.log(`⚠️ balap kirim hasil gagal: ${String(e.message).split('\n')[0]}`))
    if (!sock() || api.isShuttingDown()) return fallback()
    let key = null
    try {
      const sent = await sock().sendMessage(r.jid, { text: frameText(frames[0], '🚦 Gerbang dibuka, mereka berlari!') })
      key = sent?.key || null
    } catch (e) { api.log(`⚠️ balap kirim animasi gagal: ${String(e.message).split('\n')[0]}`); return fallback() }
    const notes = ['🐎 Tikungan pertama...', '🔥 Memasuki lintasan akhir!', '🏁 Garis finis sudah dekat...']
    for (let i = 1; i <= 3 && key; i++) {
      await api.sleep(api.rand(FRAME_DELAY_MIN, FRAME_DELAY_MAX))
      if (api.isShuttingDown()) break
      try { await edit(key, frameText(frames[i], notes[i - 1])) } catch (e) { api.log(`⚠️ balap gagal edit animasi: ${String(e.message).split('\n')[0]}`); key = null }
    }
    if (api.isShuttingDown()) return fallback() // jangan tunda shutdown demi sisa animasi
    if (key) await api.sleep(api.rand(FRAME_DELAY_MIN, FRAME_DELAY_MAX))
    if (key && !api.isShuttingDown()) { try { await edit(key, finalText); return } catch (e) { api.log(`⚠️ balap gagal edit hasil akhir: ${String(e.message).split('\n')[0]}`) } }
    return fallback()
  }

  async function closeRace(r) {
    if (races.get(r.jid) !== r || r.phase !== 'open') return
    r.phase = 'run'
    clearTimeout(r.timer)
    const bets = [...r.bets.values()]
    const send = (text) => sock()?.sendMessage(r.jid, { text }).catch((e) => api.log(`⚠️ balap kirim gagal: ${String(e.message).split('\n')[0]}`))
    try {
      if (bets.length < 2) {
        refundAll(r)
        api.log(`🏇 balap ${r.jid} batal (${bets.length} pemain)`)
        return await send(bets.length ? '🏇 *BALAP DIBATALKAN*\nHanya 1 pemain yang pasang, minimal 2. Taruhan dikembalikan penuh.' : '🏇 *BALAP DITUTUP*\nTidak ada yang memasang taruhan.')
      }
      const winner = pickWinner(r.horses)
      const res = settleRace(bets, winner)
      const order = finishOrder(winner, r.horses)
      if (res.refund) refundAll(r)
      else {
        const win = new Map(res.winners.map((w) => [w.key, w]))
        for (const b of bets) {
          const w = win.get(b.key)
          api.wager.pay(b.hold, w ? w.payout : 0)
          b.hold = null
          api.wager.leave(b.key, GAME)
        }
      }
      api.log(`🏇 balap ${r.jid}: menang ${r.horses[winner].name}, ${bets.length} pemain${res.refund ? ' (refund)' : `, pot ${res.pot}, potongan ${res.house}`}`)
      const medals = ['🥇', '🥈', '🥉']
      const rank = order.map((h, i) => `${medals[i] || `${i + 1}.`} ${NUM[h]} ${r.horses[h].name}`).join('\n')
      let tail = `🏆 *Juara: ${NUM[winner]} ${r.horses[winner].name}*\n${rank}\n──────────\n`
      if (res.refund) tail += res.reason === 'tebakan' ? '😶 Tidak ada yang menebak kuda pemenang. Semua taruhan dikembalikan penuh.' : '↩️ Taruhan dikembalikan penuh.'
      else {
        const lines = res.winners.slice(0, 10).map((w) => `🎉 ${r.bets.get(w.key).name}: ${api.rp(w.amount)} → *${api.rp(w.payout)}*`)
        if (res.winners.length > 10) lines.push(`…dan ${res.winners.length - 10} pemenang lain`)
        tail += `${lines.join('\n')}\n💰 Pot ${api.rp(res.pot)} · potongan rumah ${HOUSE_PCT}% (${api.rp(res.house)})\n👥 ${bets.length} pemain, ${res.winners.length} menang`
      }
      const frames = raceFrames(order)
      await playAnimation(r, frames, frameText(frames[4], tail))
    } catch (e) {
      api.log(`❌ balap ${r.jid} gagal: ${String(e.message).split('\n')[0]}`)
      refundAll(r) // hold yang belum dibayar/dikembalikan (b.hold masih terisi) ikut dikembalikan
    } finally { drop(r) }
  }

  function openRace(c) {
    const horses = pickRaceHorses()
    const r = { jid: c.jid, phase: 'open', horses, bets: new Map(), timer: null, endAt: Date.now() + WINDOW_MS }
    races.set(r.jid, r)
    r.timer = setTimeout(() => { closeRace(r) }, WINDOW_MS)
    if (r.timer.unref) r.timer.unref()
    api.log(`🏇 balap dibuka di ${r.jid}`)
    return c.reply(`🏇 *BALAP KUDA DIBUKA!*\n${api.THIN}\n${horseList(r.horses)}\n${api.THIN}\n💸 Pasang: *.balap <nominal> <no kuda>*\nContoh: *.balap 10k 3* (min ${api.rp(MIN_BET)})\n⏳ Taruhan dibuka ${WINDOW_MS / 1000} detik.\nMinimal 2 pemain. Pot dipotong ${HOUSE_PCT}%, penebak benar membagi sisanya sesuai proporsi taruhan.`)
  }

  async function placeBet(c, amount, horse) {
    const r = races.get(c.jid)
    if (!r || r.phase !== 'open') return c.reply('❌ Belum ada balapan yang dibuka. Ketik *.balap* untuk membukanya.')
    const me = await api.playerSelf(c)
    if (!me.key) return c.reply(api.NEED_DAFTAR)
    if (api.judolGet(me.key)?.sudahmati) return c.reply(api.DEAD_TEXT.taruhan)
    const tail = api.pinjolTail(api.pinjolSettle(me.key)) // auto-debet pinjol sebelum saldo dicek; kabar & penagih ikut di balasan
    const reply = (t) => c.reply(t + tail)
    if (r.bets.has(me.key)) return reply(`ℹ️ Kamu sudah memasang ${api.rp(r.bets.get(me.key).amount)} di ${NUM[r.bets.get(me.key).horse]} ${r.horses[r.bets.get(me.key).horse].name}. Satu taruhan per pemain.`)
    if (me.rec.wallet < amount) return reply(`❌ Saldo tidak cukup. Saldo kamu ${api.rp(me.rec.wallet)}.`)
    if (!(await api.warnJudi(c, me.key, (ok) => {
      if (!ok) return c.reply('❎ Taruhan balap dibatalkan.')
      return placeBet(c, amount, horse) // lanjutkan otomatis setelah peringatan bansos disetujui
    }))) return
    // Dari sini tanpa await sampai taruhan tercatat, supaya dua pesan bersamaan tidak lolos dua-duanya.
    if (races.get(c.jid) !== r || r.phase !== 'open') return reply('⌛ Jendela taruhan sudah ditutup.')
    if (r.bets.has(me.key)) return reply('ℹ️ Kamu sudah memasang taruhan di balapan ini.')
    const en = api.wager.enter(me.key, GAME)
    if (!en.ok) return reply(en.error === 'dead' ? api.DEAD_TEXT.taruhan : `❌ Kamu masih ada taruhan *${en.game}* yang belum selesai.`)
    const lock = api.wager.lock(me.key, amount, GAME)
    if (!lock.ok) {
      api.wager.leave(me.key, GAME)
      return reply(lock.error === 'saldo' ? `❌ Saldo tidak cukup. Saldo kamu ${api.rp(lock.balance)}.` : '❌ Taruhan tidak bisa dikunci, coba lagi.')
    }
    const name = String(me.rec.nama || 'Pemain').slice(0, 40)
    r.bets.set(me.key, { key: me.key, name, amount, horse, hold: lock.id })
    api.log(`🏇 balap taruhan ${me.key} ${amount} kuda ${horse + 1}`)
    const left = Math.max(0, Math.ceil((r.endAt - Date.now()) / 1000))
    return reply(`✅ *${name}* memasang *${api.rp(amount)}* di ${NUM[horse]} *${r.horses[horse].name}*.\n👥 ${r.bets.size} pemain · 💰 Pot ${api.rp(potOf(r))} · ⏳ ${left} dtk`)
  }

  async function run(c) {
    if (!c.isGroup) return c.reply('❌ *.balap* hanya bisa dimainkan di grup.')
    const toks = c.arg.split(/\s+/).filter(Boolean)
    const r = races.get(c.jid)
    if (!toks.length) {
      if (!r) return openRace(c)
      if (r.phase === 'run') return c.reply('🏇 Balapan sedang berlangsung. Tunggu hasilnya dulu.')
      return c.reply(statusText(r))
    }
    if (['bantuan', 'help', 'info'].includes(toks[0].toLowerCase())) return c.reply(usage(r))
    const amount = api.parseAmount(toks[0])
    const horse = /^\d$/.test(toks[1] || '') ? Number(toks[1]) - 1 : -1
    if (!amount || horse < 0 || horse >= LANE_COUNT || toks.length > 2) return c.reply(usage(r))
    if (amount < MIN_BET) return c.reply(`❌ Taruhan minimal ${api.rp(MIN_BET)}. Contoh: .balap ${MIN_BET} 3`)
    return placeBet(c, amount, horse)
  }

  return {
    name: 'balap',
    menuOrder: 21,
    menus: {
      game: `▸ *.balap* — buka balapan kuda (grup saja), taruhan dibuka 60 detik. Alias *.balapkuda* / *.balapuma*
▸ *.balap <nominal> <no kuda>* — pasang taruhan, mis. *.balap 10k 3* (min Rp1.000, perlu .daftar)`,
    },
    cmds: ['.balap', '.balapkuda', '.balapuma'],
    run,
    flush: () => { for (const r of [...races.values()]) { if (r.phase === 'open') refundAll(r); drop(r) } },
    _sim: { races, pickRaceHorses, pickWinner, finishOrder, raceFrames, settleRace, closeRace, HORSE_POOL },
  }
}
