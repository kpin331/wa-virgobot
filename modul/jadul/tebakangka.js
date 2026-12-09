// modul/jadul/tebakangka.js — tebak angka 1-100, petunjuk JARAK (sangat dekat ... sangat jauh), tanpa arah. Hanya grup. State di memori.
// Batas 12 tebakan per game. Lima tebakan salah pertama bebas; mulai salah ke-6 hadiah menyusut dan pemain yang salah kena jeda.
const TIME_MS = 90 * 1000
const LO = 1
const HI = 100
const REWARD_WALLET = 2500
const REWARD_XP = 12
const REWARD_PER_HOUR = 20
const HOUR_MS = 60 * 60 * 1000
const MAX_GUESSES = 12 // total tebakan (semua pemain) per game, termasuk tebakan yang benar
const FREE_WRONG = 5 // salah sebanyak ini tanpa penalti
const SHRINK_PER_WRONG = 0.1 // tiap salah setelah FREE_WRONG: hadiah berkurang 10% dari hadiah penuh
const MIN_REWARD_FACTOR = 0.2 // hadiah tidak pernah di bawah 20%
const BASE_DELAY_MS = 3000 // jeda dasar antar tebakan satu pemain (anti banjir balasan, sama seperti sebelumnya)
const PENALTY_DELAY_START_MS = 5000 // jeda pada salah ke-(FREE_WRONG+1), lalu +2 detik tiap salah berikutnya
const PENALTY_DELAY_STEP_MS = 2000
const PENALTY_DELAY_MAX_MS = 15000

// Petunjuk jarak. Selisih dibandingkan dengan rentang 1-100.
const BANDS = [
  [2, '🔥 sangat dekat'],
  [5, '♨️ dekat'],
  [15, '🙂 lumayan dekat'],
  [30, '🧊 jauh'],
]
const FAR = '❄️ sangat jauh'

function hint(secret, guess) {
  if (guess === secret) return 'tepat'
  const d = Math.abs(guess - secret)
  for (const [max, label] of BANDS) if (d <= max) return label
  return FAR
}
// Faktor hadiah setelah `wrongs` tebakan salah dalam satu game.
function rewardFactor(wrongs) {
  const over = Math.max(0, wrongs - FREE_WRONG)
  return Math.max(MIN_REWARD_FACTOR, 1 - SHRINK_PER_WRONG * over)
}
// Jeda untuk pemain yang baru saja salah, ketika game sudah mencatat `wrongs` salah.
function delayAfterWrong(wrongs) {
  if (wrongs <= FREE_WRONG) return BASE_DELAY_MS
  return Math.min(PENALTY_DELAY_MAX_MS, PENALTY_DELAY_START_MS + PENALTY_DELAY_STEP_MS * (wrongs - FREE_WRONG - 1))
}

module.exports = (api) => {
  const games = new Map()
  const hourly = new Map() // kunci pemain -> [waktu hadiah]

  function clearGame(jid) {
    const g = games.get(jid)
    if (!g) return null
    clearTimeout(g.timer)
    games.delete(jid)
    if (api.quiz) api.quiz.end(jid, 'tebakangka')
    return g
  }
  function give(key, factor) {
    if (!key) return { note: '📝 Belum terdaftar, jadi tanpa hadiah. Ketik *.daftar* dulu.' }
    const rec = api.userData[key]
    if (!rec) return { note: '📝 Belum terdaftar, jadi tanpa hadiah. Ketik *.daftar* dulu.' }
    if (api.judolGet(key)?.sudahmati) return { note: '👻 Arwah tidak menerima hadiah.' }
    const now = Date.now()
    const list = (hourly.get(key) || []).filter((t) => now - t < HOUR_MS)
    if (list.length >= REWARD_PER_HOUR) { hourly.set(key, list); return { note: `⏳ Batas hadiah ${REWARD_PER_HOUR}x per jam tercapai, kali ini tanpa hadiah.` } }
    list.push(now); hourly.set(key, list)
    const wallet = Math.max(1, Math.floor(REWARD_WALLET * factor))
    const xpGain = Math.max(1, Math.floor(REWARD_XP * factor))
    const before = rec.wallet
    rec.wallet = Math.min(api.WALLET_MAX, before + wallet)
    const r = api.level?.addXp(key, xpGain)
    api.userSave()
    return { wallet: rec.wallet - before, xp: r ? xpGain : 0, levelUp: r?.levelUp || null, rec }
  }
  const say = (jid, text) => {
    const sock = api.getSock()
    if (sock) sock.sendMessage(jid, { text }).catch(() => {})
  }

  async function run(c) {
    if (!c.isGroup) return c.reply('❌ *.tebakangka* hanya bisa dimainkan di grup.')
    const sub = c.arg.split(/\s+/)[0].toLowerCase()
    if (sub === 'nyerah' || sub === 'skip') {
      const g = clearGame(c.jid)
      if (!g) return c.reply('ℹ️ Tidak ada tebak angka yang sedang berjalan.')
      return c.reply(`🏳️ Angkanya: *${g.secret}*\nKetik *.tebakangka* untuk main lagi.`)
    }
    if (games.has(c.jid)) {
      const g = games.get(c.jid)
      const sisa = Math.max(1, Math.ceil((TIME_MS - (Date.now() - g.started)) / 1000))
      return c.reply(`🎯 Masih berjalan. Tebakan: ${g.guesses}/${MAX_GUESSES}. Terakhir: ${g.last || '-'}.\n⏱️ Sisa ${sisa} detik.`)
    }
    if (api.quiz) {
      const q = api.quiz.tryStart(c.jid, 'tebakangka')
      if (!q.ok) return c.reply(`⏳ Grup ini masih bermain *${q.game}*. Selesaikan dulu.`)
    }
    const secret = LO + Math.floor(Math.random() * (HI - LO + 1))
    const g = { secret, started: Date.now(), guesses: 0, wrongs: 0, last: '', timer: null, cool: new Map() }
    g.timer = setTimeout(() => {
      if (games.get(c.jid) !== g) return
      clearGame(c.jid)
      say(c.jid, `⌛ *WAKTU HABIS*\n${api.THIN}\nAngkanya *${secret}*.\nKetik *.tebakangka* untuk main lagi.`)
    }, TIME_MS)
    if (g.timer.unref) g.timer.unref()
    games.set(c.jid, g)
    api.log(`🎯 tebakangka dimulai di ${c.jid}: ${secret}`)
    return c.reply(`🎯 *TEBAK ANGKA*\n${api.THIN}\nAku memikirkan angka *${LO}-${HI}*.\nKetik angkanya langsung di chat. Aku beri tahu seberapa dekat tebakanmu (🔥 sangat dekat ... ❄️ sangat jauh), tanpa menyebut lebih besar atau lebih kecil.\n⏱️ ${TIME_MS / 1000} detik, maksimal ${MAX_GUESSES} tebakan.\n⚠️ Setelah ${FREE_WRONG} tebakan salah, tiap salah memangkas hadiah ${Math.round(SHRINK_PER_WRONG * 100)}% dan pemain yang salah kena jeda.\n🎁 Hadiah: ${api.rp(REWARD_WALLET)} + ${REWARD_XP} XP (maks ${REWARD_PER_HOUR}x/jam)`)
  }

  async function onText(c) {
    if (!c.isGroup) return false
    const g = games.get(c.jid)
    if (!g) return false
    if (!/^\d{1,3}$/.test(String(c.text || '').trim())) return false
    const n = Number(c.text.trim())
    if (n < LO || n > HI) return false
    const winner = c.msg.key.participant || c.msg.key.remoteJid
    const now = Date.now()
    // Jeda per pemain: semua tebakan saat jeda diabaikan (tidak dihitung, tidak dibalas), supaya tidak bisa menyapu semua angka.
    const until = g.cool.get(winner) || 0
    if (now < until) return true
    const h = hint(g.secret, n)
    g.guesses++
    if (h === 'tepat') {
      g.last = `${n} (tepat)`
      if (!clearGame(c.jid)) return false
      let key = null
      try { key = (await api.playerSelf(c)).key } catch {}
      const factor = rewardFactor(g.wrongs)
      const rw = give(key, factor)
      let t = `🎉 *TEPAT!* Angkanya *${n}* (${g.guesses} tebakan)\n@${api.num(winner)}`
      if (rw.wallet) t += `\n💰 +${api.rp(rw.wallet)}${rw.xp ? `  ✨ +${rw.xp} XP` : ''}${factor < 1 ? `  (hadiah ${Math.round(factor * 100)}% karena ${g.wrongs} tebakan salah)` : ''}`
      else if (rw.note) t += `\n${rw.note}`
      if (rw.levelUp) t += `\n\n${api.level.levelUpText(rw.rec, rw.levelUp)}`
      await c.send({ text: t, mentions: [winner] }, { quoted: c.msg })
      return true
    }
    g.wrongs++
    g.last = `${n} (${h.replace(/^\S+\s/, '')})`
    const delay = delayAfterWrong(g.wrongs)
    g.cool.set(winner, now + delay)
    if (g.cool.size > 500) for (const [k, t] of g.cool) if (t < now) g.cool.delete(k)
    if (g.guesses >= MAX_GUESSES) {
      // Kesempatan habis: game berakhir tanpa hadiah. Dihapus dulu (sinkron) supaya pesan berikutnya tidak lolos.
      clearGame(c.jid)
      await c.reply(`${n}: ${h}\n\n💀 *KESEMPATAN HABIS* (${MAX_GUESSES} tebakan)\n${api.THIN}\nAngkanya *${g.secret}*.\nKetik *.tebakangka* untuk main lagi.`)
      return true
    }
    let t = `${n}: ${h}\nTebakan ${g.guesses}/${MAX_GUESSES}, sisa ${MAX_GUESSES - g.guesses}.`
    if (g.wrongs > FREE_WRONG) t += `\n⚠️ Hadiah menyusut jadi ${Math.round(rewardFactor(g.wrongs) * 100)}%. Kamu kena jeda ${Math.round(delay / 1000)} detik.`
    else if (g.wrongs === FREE_WRONG) t += `\n⚠️ Mulai tebakan salah berikutnya hadiah menyusut ${Math.round(SHRINK_PER_WRONG * 100)}% per salah dan ada jeda.`
    await c.reply(t)
    return true
  }

  return {
    name: 'tebakangka',
    menuOrder: 60,
    menus: {
      game: `▸ *.tebakangka* — angka 1-100, petunjuk dekat/jauh, maks ${MAX_GUESSES} tebakan, 90 dtk, Rp2.500 + 12 XP (maks. 20x/jam)`,
    },
    cmds: ['.tebakangka'],
    run, onText,
    flush: () => { for (const jid of [...games.keys()]) clearGame(jid) },
    _sim: { hint, rewardFactor, delayAfterWrong, LO, HI, MAX_GUESSES, games },
  }
}
