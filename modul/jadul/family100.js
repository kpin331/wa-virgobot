// modul/jadul/family100.js — survey jawaban banyak, hanya grup. State di memori.
const TIME_MS = 90 * 1000
const REWARD_EACH = 1000
const REWARD_XP = 8
const REWARD_PER_HOUR = 20
const HOUR_MS = 60 * 60 * 1000

const SURVEY = [
  { q: 'Sesuatu yang biasanya ada di kamar mandi', a: ['sabun', 'gayung', 'handuk', 'sikat', 'cermin', 'ember', 'shampoo', 'pasta'] },
  { q: 'Makanan yang sering jadi lauk', a: ['ayam', 'ikan', 'telur', 'tempe', 'tahu', 'rendang', 'soto', 'bakso'] },
  { q: 'Kendaraan yang melintas di jalan', a: ['motor', 'mobil', 'bus', 'truk', 'sepeda', 'becak', 'angkot', 'kereta'] },
  { q: 'Benda di meja sekolah', a: ['buku', 'pensil', 'penghapus', 'pulpen', 'penggaris', 'tas', 'kertas', 'spidol'] },
  { q: 'Gejala kalau kehujanan', a: ['basah', 'dingin', 'becek', 'banjir', 'flu', 'payung', 'petir', 'mendung'] },
  { q: 'Tempat orang belanja', a: ['pasar', 'warung', 'mall', 'supermarket', 'toko', 'kios', 'online', 'swalayan'] },
  { q: 'Binatang peliharaan', a: ['kucing', 'anjing', 'ikan', 'burung', 'kelinci', 'hamster', 'kura', 'ayam'] },
  { q: 'Yang dipakai saat tidur', a: ['bantal', 'selimut', 'kasur', 'guling', 'piyama', 'lampu', 'kipas', 'kelambu'] },
]

const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '')
// Varian ejaan yang tetap dianggap cocok dengan jawaban resmi.
const ALIASES = {
  kura: ['kurakura'],
  shampoo: ['sampo'],
}

module.exports = (api) => {
  const games = new Map()
  const hourly = new Map() // kunci pemain -> [waktu hadiah]
  const lastSurvey = new Map() // jid grup -> indeks soal terakhir
  const matches = (word, guess) => norm(word) === guess || (ALIASES[norm(word)] || []).includes(guess)

  function clearGame(jid) {
    const g = games.get(jid)
    if (!g) return null
    clearTimeout(g.timer)
    games.delete(jid)
    if (api.quiz) api.quiz.end(jid, 'family100')
    return g
  }
  function give(key) {
    if (!key) return { note: ' (tanpa hadiah, belum .daftar)' }
    const rec = api.userData[key]
    if (!rec) return { note: ' (tanpa hadiah, belum .daftar)' }
    if (api.judolGet(key)?.sudahmati) return { note: ' (arwah tanpa hadiah)' }
    const now = Date.now()
    const list = (hourly.get(key) || []).filter((t) => now - t < HOUR_MS)
    if (list.length >= REWARD_PER_HOUR) { hourly.set(key, list); return { note: ` (batas hadiah ${REWARD_PER_HOUR}x per jam tercapai, tanpa hadiah)` } }
    list.push(now); hourly.set(key, list)
    const before = rec.wallet
    rec.wallet = Math.min(api.WALLET_MAX, before + REWARD_EACH)
    const r = api.level?.addXp(key, REWARD_XP)
    api.userSave()
    return { wallet: rec.wallet - before, xp: r ? REWARD_XP : 0, levelUp: r?.levelUp || null, rec }
  }
  const say = (jid, text) => {
    const sock = api.getSock()
    if (sock) sock.sendMessage(jid, { text }).catch(() => {})
  }
  function board(g) {
    return g.left.map((w, i) => `${i + 1}. ${w}`).join('\n')
  }

  async function run(c) {
    if (!c.isGroup) return c.reply('❌ *.family100* hanya bisa dimainkan di grup.')
    const sub = c.arg.split(/\s+/)[0].toLowerCase()
    if (sub === 'nyerah' || sub === 'skip') {
      const g = clearGame(c.jid)
      if (!g) return c.reply('ℹ️ Tidak ada family 100 yang sedang berjalan.')
      return c.reply(`🏳️ Sisa jawaban:\n${board(g) || '(semua sudah terjawab)'}\nKetik *.family100* untuk soal baru.`)
    }
    if (games.has(c.jid)) {
      const g = games.get(c.jid)
      const sisa = Math.max(1, Math.ceil((TIME_MS - (Date.now() - g.started)) / 1000))
      return c.reply(`👨‍👩‍👧‍👦 Masih berjalan (${g.left.length} jawaban tersisa, ${sisa} dtk):\n${g.survey.q}`)
    }
    if (api.quiz) {
      const qz = api.quiz.tryStart(c.jid, 'family100')
      if (!qz.ok) return c.reply(`⏳ Grup ini masih bermain *${qz.game}*. Selesaikan dulu.`)
    }
    let idx = Math.floor(Math.random() * SURVEY.length)
    if (SURVEY.length > 1 && idx === lastSurvey.get(c.jid)) idx = (idx + 1 + Math.floor(Math.random() * (SURVEY.length - 1))) % SURVEY.length
    lastSurvey.set(c.jid, idx)
    const survey = SURVEY[idx]
    const g = { survey, left: survey.a.slice(), started: Date.now(), timer: null, jid: c.jid }
    g.timer = setTimeout(() => {
      if (games.get(c.jid) !== g) return
      clearGame(c.jid)
      say(c.jid, `⌛ *WAKTU HABIS*\n${api.THIN}\n${survey.q}\nJawaban yang belum:\n${g.left.join(', ') || '-'}\nKetik *.family100* untuk soal baru.`)
    }, TIME_MS)
    if (g.timer.unref) g.timer.unref()
    games.set(c.jid, g)
    api.log(`👨‍👩‍👧‍👦 family100 dimulai di ${c.jid}: ${survey.q}`)
    return c.reply(`👨‍👩‍👧‍👦 *FAMILY 100*\n${api.THIN}\n${survey.q}\nAda ${survey.a.length} jawaban. Ketik langsung di chat.\n⏱️ ${TIME_MS / 1000} detik. Setiap jawaban benar ${api.rp(REWARD_EACH)} + ${REWARD_XP} XP (maks ${REWARD_PER_HOUR}x/jam).`)
  }

  async function onText(c) {
    if (!c.isGroup) return false
    const g = games.get(c.jid)
    if (!g) return false
    if (c.text.length > 40) return false
    const n = norm(c.text)
    if (!n) return false
    const idx = g.left.findIndex((w) => matches(w, n))
    if (idx < 0) return false
    const word = g.left[idx]
    g.left.splice(idx, 1)
    const done = g.left.length === 0
    if (done) clearGame(c.jid)
    let key = null
    try { key = (await api.playerSelf(c)).key } catch {}
    const rw = give(key)
    const who = c.msg.key.participant || c.msg.key.remoteJid
    let t = `✅ *${word}* (${g.survey.a.length - g.left.length}/${g.survey.a.length})\n@${api.num(who)}`
    if (rw.wallet) t += `\n💰 +${api.rp(rw.wallet)}${rw.xp ? `  ✨ +${rw.xp} XP` : ''}`
    else if (rw.note) t += rw.note
    if (rw.levelUp) t += `\n\n${api.level.levelUpText(rw.rec, rw.levelUp)}`
    if (done) t += '\n\n🏆 Semua jawaban ketemu! Ketik *.family100* untuk soal baru.'
    api.log(`👨‍👩‍👧‍👦 family100 ${c.jid}: ${word}`)
    await c.send({ text: t, mentions: [who] }, { quoted: c.msg })
    return true
  }

  return {
    name: 'family100',
    menuOrder: 70,
    menus: {
      game: `▸ *.family100* — 90 dtk, Rp1.000 + 8 XP per jawaban (maks. 20x/jam)`,
    },
    cmds: ['.family100'],
    run, onText,
    flush: () => { for (const jid of [...games.keys()]) clearGame(jid) },
    _sim: { norm, SURVEY, games },
  }
}
