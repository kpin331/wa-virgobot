// modul/level/index.js — sistem XP & level
// XP/level disimpan di user.json (userData[key].xp / .level). Tidak menyimpan tiap pesan: ditandai dirty,
// disimpan tiap 60 detik kalau ada perubahan, saat shutdown (flush), dan ikut tersimpan saat userSave() lain terpanggil.
const XP_MIN = 5
const XP_MAX = 15
const XP_COOLDOWN_MS = 60 * 1000
const FLUSH_EVERY_MS = 60 * 1000
const XP_CAP = 1e12 // pagar pengaman
// Hadiah level diturunkan supaya tidak jauh melebihi .daily dan tidak bisa dipakai farming XP game.
const REWARD_BASE = 25000
const REWARD_STEP = 10000

// XP kumulatif untuk mencapai level n
const xpFor = (n) => 50 * n * (n + 1)
// Level dari XP (pembulatan aman terhadap error floating point)
function levelOf(xp) {
  xp = Math.max(0, Math.floor(Number(xp) || 0))
  let n = Math.max(0, Math.floor((-50 + Math.sqrt(2500 + 200 * xp)) / 100))
  while (xpFor(n + 1) <= xp) n++
  while (n > 0 && xpFor(n) > xp) n--
  return n
}
// Hadiah wallet saat mencapai level n (n >= 1): level 1 = 25.000, level n = 25.000 + (n-1) x 10.000
const rewardFor = (n) => (n >= 1 ? REWARD_BASE + (n - 1) * REWARD_STEP : 0)

module.exports = (api) => {
  const lastXp = new Map() // kunci pemain -> waktu XP terakhir (cooldown chat)
  const missCache = new Map() // c.from -> waktu terakhir gagal dikenali (supaya fallback playerSelf tidak dipanggil terus)
  let dirty = false
  let timer = null

  api.onUserSave(() => { dirty = false }) // userSave() lain sudah menulis semuanya

  const flush = () => {
    if (!dirty) return
    dirty = false
    try { api.userSave() } catch (e) { api.log(`⚠️ level: gagal menyimpan (${String(e.message).split('\n')[0]})`) }
  }
  timer = setInterval(flush, FLUSH_EVERY_MS)
  if (timer.unref) timer.unref()

  // Tambah XP ke satu pemain. Mengembalikan null (tidak ada pemain / sudah mati) atau { gained, xp, level, levelUp: null | { dari, ke, hadiah } }.
  // Pemain sudahmati TIDAK mendapat XP sama sekali.
  function addXp(key, amount) {
    const ud = api.userData
    const rec = key && ud[key]
    if (!rec) return null
    if (api.judolGet(key)?.sudahmati) return null
    amount = Math.floor(Number(amount))
    if (!Number.isFinite(amount) || amount <= 0) return null
    const oldLevel = Number.isFinite(rec.level) && rec.level > 0 ? Math.floor(rec.level) : 0
    const oldXp = Number.isFinite(rec.xp) && rec.xp > 0 ? Math.floor(rec.xp) : 0
    rec.xp = Math.min(XP_CAP, oldXp + amount)
    const newLevel = levelOf(rec.xp)
    let levelUp = null
    if (newLevel > oldLevel) {
      let hadiah = 0
      for (let n = oldLevel + 1; n <= newLevel; n++) hadiah += rewardFor(n)
      const before = rec.wallet
      rec.wallet = Math.min(api.WALLET_MAX, rec.wallet + hadiah)
      levelUp = { dari: oldLevel, ke: newLevel, hadiah: rec.wallet - before }
    }
    rec.level = Math.max(oldLevel, newLevel)
    dirty = true
    return { gained: amount, xp: rec.xp, level: rec.level, levelUp }
  }

  const levelUpText = (rec, lu) =>
    `🎉 *LEVEL UP!*\n${api.THIN}\n*${rec.nama || 'Pengguna'}* naik ${lu.ke - lu.dari > 1 ? `dari level ${lu.dari} ` : ''}ke *level ${lu.ke}*!\n🎁 Hadiah level-up: ${api.rp(lu.hadiah)} masuk ke wallet.`

  async function identify(c) {
    const { msg } = c
    const isCmd = c.cmd.startsWith('.')
    if (!msg.key.fromMe) {
      const k = api.userFind(api.senderNums(msg))
      if (k) return k
    }
    // Fallback (butuh data grup, jadi hanya untuk perintah dan dibatasi): pengirim yang ID-nya belum tercatat
    if (!isCmd) return null
    const now = Date.now()
    const miss = missCache.get(c.from)
    if (miss && now - miss < 5 * 60 * 1000) return null
    const me = await api.playerSelf(c)
    if (!me.key) { missCache.set(c.from, now); if (missCache.size > 2000) missCache.clear() }
    return me.key
  }

  // Dipanggil untuk SETIAP pesan yang lolos cek grup aktif (pesan biasa dan perintah)
  async function onAny(c) {
    const isCmd = c.cmd.startsWith('.')
    if (!c.isGroup && !isCmd) return // chat pribadi: hanya perintah yang dihitung
    const key = await identify(c)
    if (!key) return
    const rec = api.userData[key]
    if (!rec || api.judolGet(key)?.sudahmati) return
    const now = Date.now()
    if (now - (lastXp.get(key) || 0) < XP_COOLDOWN_MS) return
    lastXp.set(key, now)
    if (lastXp.size > 5000) for (const [k, t] of lastXp) if (now - t > XP_COOLDOWN_MS) lastXp.delete(k)
    const r = addXp(key, XP_MIN + Math.floor(Math.random() * (XP_MAX - XP_MIN + 1)))
    if (r?.levelUp) {
      api.log(`⭐ level up ${key}: ${r.levelUp.dari} -> ${r.levelUp.ke} (+${r.levelUp.hadiah})`)
      c.reply(levelUpText(rec, r.levelUp)).catch((e) => api.log(`⚠️ level: notifikasi gagal (${String(e.message).split('\n')[0]})`))
    }
  }

  async function cmdTop(c) {
    const list = Object.values(api.userLoad()).sort((a, b) => (b.level | 0) - (a.level | 0) || (b.xp | 0) - (a.xp | 0) || (a.daftar || 0) - (b.daftar || 0)).slice(0, 10)
    if (!list.length) return c.reply('🏅 Belum ada pemain terdaftar.')
    const medal = ['🥇', '🥈', '🥉']
    let t = `🏅 *TOP LEVEL*\n${api.THIN}\n` + list.map((r, i) => `${medal[i] || `${i + 1}.`} ${r.nama || 'Pengguna'} — level ${r.level | 0} (${(r.xp | 0).toLocaleString('id-ID')} XP)`).join('\n')
    const me = await api.playerSelf(c)
    if (me.key) t += `\n${api.THIN}\nKamu: level ${me.rec.level | 0} · ${(me.rec.xp | 0).toLocaleString('id-ID')} XP`
    return c.reply(t)
  }

  async function run(c) {
    if (c.cmd === '.toplevel') return cmdTop(c)
    const me = await api.playerSelf(c)
    if (!me.key) return c.reply(api.NEED_DAFTAR)
    if (api.judolGet(me.key)?.sudahmati) return c.reply('💀 Kamu sudah meninggal dunia. Arwah tidak punya level.')
    const rec = me.rec
    const xp = Number.isFinite(rec.xp) && rec.xp > 0 ? Math.floor(rec.xp) : 0
    const lv = levelOf(xp)
    const base = xpFor(lv)
    const next = xpFor(lv + 1)
    const span = next - base
    const prog = xp - base
    const filled = Math.max(0, Math.min(10, Math.floor((prog / span) * 10)))
    const bar = '█'.repeat(filled) + '░'.repeat(10 - filled)
    return c.reply(
      `📈 *LEVEL*\n${api.THIN}\n🏅 Level: *${lv}*\n✨ XP: ${xp.toLocaleString('id-ID')}\n` +
      `${bar} ${prog.toLocaleString('id-ID')}/${span.toLocaleString('id-ID')}\n` +
      `⏭️ ${(next - xp).toLocaleString('id-ID')} XP lagi menuju level ${lv + 1}\n` +
      `🎁 Hadiah level ${lv + 1}: ${api.rp(rewardFor(lv + 1))}\n` +
      `${api.THIN}\nXP didapat dari chat di grup aktif dan perintah bot (5-15 XP, jeda 1 menit).\nHadiah game dibatasi 20x per jam per game.`)
  }

  return {
    name: 'level',
    menuOrder: 20,
    menus: {
      akun: `▸ *.level* — level, XP, dan hadiah (perlu .daftar)
▸ *.toplevel* — 10 level tertinggi`,
    },
    cmds: ['.level', '.toplevel'],
    run,
    onAny,
    flush,
    expose: { addXp, levelOf, xpFor, rewardFor, levelUpText },
    _sim: { levelOf, xpFor, rewardFor },
  }
}
