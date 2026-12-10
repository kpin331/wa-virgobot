// modul/math/index.js — soal hitung singkat, hanya di grup aktif. State di memori.
const TIME_MS = 60 * 1000
const REWARD_WALLET = 2000
const REWARD_XP = 10
const REWARD_PER_HOUR = 20
const HOUR_MS = 60 * 60 * 1000

function makeQuestion(rand) {
  const op = rand(0, 2)
  if (op === 0) {
    const a = rand(2, 40); const b = rand(2, 40)
    return { text: `${a} + ${b}`, answer: a + b }
  }
  if (op === 1) {
    const a = rand(2, 40); const b = rand(2, 40)
    const hi = Math.max(a, b); const lo = Math.min(a, b)
    return { text: `${hi} - ${lo}`, answer: hi - lo }
  }
  const a = rand(2, 12); const b = rand(2, 12)
  return { text: `${a} × ${b}`, answer: a * b }
}
function parseAns(s) {
  const t = String(s || '').trim()
  if (!/^-?\d{1,6}$/.test(t)) return null
  return Number(t)
}

module.exports = (api) => {
  const games = new Map()
  const hourly = new Map() // kunci pemain -> [waktu hadiah]
  const rand = (a, b) => a + Math.floor(Math.random() * (b - a + 1))

  function clearGame(jid) {
    const g = games.get(jid)
    if (!g) return null
    clearTimeout(g.timer)
    games.delete(jid)
    if (api.quiz) api.quiz.end(jid, 'math')
    return g
  }
  function give(key) {
    if (!key) return { note: '📝 Belum terdaftar, jadi tanpa hadiah. Ketik *.daftar* dulu.' }
    const rec = api.userData[key]
    if (!rec) return { note: '📝 Belum terdaftar, jadi tanpa hadiah. Ketik *.daftar* dulu.' }
    if (api.judolGet(key)?.sudahmati) return { note: '👻 Arwah tidak menerima hadiah.' }
    const now = Date.now()
    const list = (hourly.get(key) || []).filter((t) => now - t < HOUR_MS)
    if (list.length >= REWARD_PER_HOUR) { hourly.set(key, list); return { note: `⏳ Batas hadiah ${REWARD_PER_HOUR}x per jam tercapai, kali ini tanpa hadiah.` } }
    list.push(now); hourly.set(key, list)
    const before = rec.wallet
    rec.wallet = Math.min(api.WALLET_MAX, before + REWARD_WALLET)
    const r = api.level?.addXp(key, REWARD_XP)
    api.userSave()
    return { wallet: rec.wallet - before, xp: r ? REWARD_XP : 0, levelUp: r?.levelUp || null, rec }
  }

  async function run(c) {
    if (!c.isGroup) return c.reply('❌ *.math* hanya bisa dimainkan di grup.')
    const sub = c.arg.split(/\s+/)[0].toLowerCase()
    if (sub === 'nyerah' || sub === 'skip') {
      const g = clearGame(c.jid)
      if (!g) return c.reply('ℹ️ Tidak ada soal math yang sedang berjalan.')
      return c.reply(`🏳️ Jawabannya: *${g.q.answer}*\nKetik *.math* untuk soal baru.`)
    }
    if (games.has(c.jid)) {
      const g = games.get(c.jid)
      const sisa = Math.max(1, Math.ceil((TIME_MS - (Date.now() - g.started)) / 1000))
      return c.reply(`🔢 Soal masih berjalan: *${g.q.text}* = ?\n⏱️ Sisa ${sisa} detik. Jawab langsung di chat.`)
    }
    if (api.quiz) {
      const q = api.quiz.tryStart(c.jid, 'math')
      if (!q.ok) return c.reply(`⏳ Grup ini masih bermain *${q.game}*. Selesaikan dulu.`)
    }
    const qq = makeQuestion(rand)
    const g = { q: qq, started: Date.now(), timer: null }
    g.timer = setTimeout(() => {
      if (games.get(c.jid) !== g) return
      clearGame(c.jid)
      const sock = api.getSock()
      if (sock) sock.sendMessage(c.jid, { text: `⌛ *WAKTU HABIS*\n${api.THIN}\n${qq.text} = *${qq.answer}*\nKetik *.math* untuk soal baru.` }).catch(() => {})
    }, TIME_MS)
    if (g.timer.unref) g.timer.unref()
    games.set(c.jid, g)
    api.log(`🔢 math dimulai di ${c.jid}: ${qq.text}`)
    return c.reply(`🔢 *MATH*\n${api.THIN}\n${qq.text} = ?\n⏱️ ${TIME_MS / 1000} detik. Jawab langsung di chat.\n🎁 Hadiah: ${api.rp(REWARD_WALLET)} + ${REWARD_XP} XP (maks ${REWARD_PER_HOUR}x/jam)`)
  }

  async function onText(c) {
    if (!c.isGroup) return false
    const g = games.get(c.jid)
    if (!g) return false
    const n = parseAns(c.text)
    if (n === null || n !== g.q.answer) return false
    if (!clearGame(c.jid)) return false
    let key = null
    try { key = (await api.playerSelf(c)).key } catch {}
    const rw = give(key)
    const winner = c.msg.key.participant || c.msg.key.remoteJid
    let t = `✅ *BENAR!* ${g.q.text} = *${g.q.answer}*\n@${api.num(winner)}`
    if (rw.wallet) t += `\n💰 +${api.rp(rw.wallet)}${rw.xp ? `  ✨ +${rw.xp} XP` : ''}`
    else if (rw.note) t += `\n${rw.note}`
    if (rw.levelUp) t += `\n\n${api.level.levelUpText(rw.rec, rw.levelUp)}`
    await c.send({ text: t, mentions: [winner] }, { quoted: c.msg })
    return true
  }

  return {
    name: 'math',
    menuOrder: 50,
    menus: {
      game: `▸ *.math* — 60 dtk, Rp2.000 + 10 XP (maks. 20x/jam)`,
    },
    cmds: ['.math'],
    run, onText,
    flush: () => { for (const jid of [...games.keys()]) clearGame(jid) },
    _sim: { makeQuestion, parseAns, games },
  }
}
