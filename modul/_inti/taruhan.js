// modul/_inti/taruhan.js — mesin inti, di-require langsung oleh virgobot8.js (bukan modul perintah).
// core.X = fungsi/variabel milik file lain, dibaca saat dipakai.

module.exports = (core) => {
// WAGER_BEGIN
// Taruhan sinkron untuk modul: wallet tidak boleh negatif, kredit dipotong di WALLET_MAX.
// lock memotong saldo dan menyimpan hold. pay/refund mengembalikan uang (refund = batal/timeout).
// busy: 1 pemain = 1 game taruhan. Pemain sudahmati ditolak di enter dan lock.
function createWager({ getUser, saveUser, isDead, WALLET_MAX, store }) {
  const busy = new Map()
  const holds = new Map()
  let seq = 1
  const balOf = (rec) => {
    const n = Math.floor(Number(rec.wallet))
    return Number.isFinite(n) && n > 0 ? n : 0
  }
  function credit(key, amount) {
    const rec = getUser(key)
    if (!rec) return { error: 'none' }
    amount = Math.floor(Number(amount))
    if (!Number.isFinite(amount) || amount < 0) return { error: 'amount' }
    const before = balOf(rec)
    rec.wallet = Math.min(WALLET_MAX, before + amount)
    if (rec.wallet < 0) rec.wallet = 0
    saveUser()
    return { ok: true, got: rec.wallet - before, balance: rec.wallet }
  }
  // Hold disimpan di file kecil supaya taruhan yang sedang berjalan bisa direfund setelah bot crash.
  // Perubahan file dilakukan SEBELUM kredit supaya crash di antaranya tidak membuat refund ganda.
  function persist() {
    if (!store) return
    const out = {}
    for (const [id, h] of holds) out[id] = { key: h.key, amount: h.amount, game: h.game }
    store.save({ holds: out })
  }
  function recover() {
    if (!store) return { count: 0, total: 0 }
    const raw = store.read()
    const list = raw && raw.holds && typeof raw.holds === 'object' && !Array.isArray(raw.holds) ? Object.entries(raw.holds) : []
    if (!list.length) return { count: 0, total: 0 }
    // Kosongkan file DULU, baru kredit satu per satu. Kalau crash di tengah pemulihan,
    // sisa hold hilang (pemain tidak dapat refund) tetapi refund ganda tidak mungkin terjadi.
    store.save({ holds: {} })
    let count = 0; let total = 0
    for (const [, h] of list) {
      if (!h || typeof h !== 'object') continue
      const key = String(h.key || '')
      const amount = Math.floor(Number(h.amount))
      if (!key || !Number.isSafeInteger(amount) || amount <= 0) continue
      const r = credit(key, amount)
      if (!r.ok) continue
      count++; total += amount
    }
    holds.clear()
    return { count, total }
  }
  return {
    recover,
    status(key) { return busy.get(key) || null },
    enter(key, game) {
      if (!getUser(key)) return { error: 'none' }
      if (isDead(key)) return { error: 'dead' }
      const cur = busy.get(key)
      if (cur) return { error: 'busy', game: cur.game }
      busy.set(key, { game, since: Date.now() })
      return { ok: true }
    },
    leave(key, game) {
      const cur = busy.get(key)
      if (!cur || (game && cur.game !== game)) return
      busy.delete(key)
    },
    lock(key, amount, game) {
      const rec = getUser(key)
      if (!rec) return { error: 'none' }
      if (isDead(key)) return { error: 'dead' }
      amount = Math.floor(Number(amount))
      if (!Number.isSafeInteger(amount) || amount <= 0 || amount > WALLET_MAX) return { error: 'amount' }
      for (const h of holds.values()) if (h.key === key) return { error: 'hold' }
      const bal = balOf(rec)
      rec.wallet = bal
      if (bal < amount) return { error: 'saldo', balance: bal }
      rec.wallet = bal - amount
      if (rec.wallet < 0) { rec.wallet = bal; return { error: 'saldo', balance: bal } }
      const id = `${game || 'wager'}:${seq++}`
      holds.set(id, { key, amount, game: game || '' })
      saveUser()
      persist()
      return { ok: true, id, amount, balance: rec.wallet }
    },
    pay(id, payout) {
      const h = holds.get(id)
      if (!h) return { error: 'none' }
      if (!getUser(h.key)) return { error: 'none' }
      holds.delete(id)
      persist()
      return credit(h.key, payout)
    },
    refund(id) {
      const h = holds.get(id)
      if (!h) return { error: 'none' }
      if (!getUser(h.key)) return { error: 'none' }
      holds.delete(id)
      persist()
      return credit(h.key, h.amount)
    },
    refundGame(game) {
      const out = []
      for (const [id, h] of [...holds]) if (h.game === game) out.push(this.refund(id))
      return out
    },
    holdCount: () => holds.size,
  }
}
function createQuiz() {
  const m = new Map()
  return {
    tryStart(jid, name) {
      const cur = m.get(jid)
      if (cur && cur !== name) return { error: 'busy', game: cur }
      m.set(jid, name)
      return { ok: true }
    },
    end(jid, name) { if (m.get(jid) === name) m.delete(jid) },
    current(jid) { return m.get(jid) || null },
  }
}
const TOBAT_COOLDOWN_MS = 24 * 60 * 60 * 1000
function judiNeedsWarn(j) { return !j || j.bansos !== true }
// Hapus flag bansos (database judol). Pintu selalu bisa diketik; berhasil hanya kalau sedang tercatat dan jeda 24 jam sudah lewat.
function tobatApply(j, now) {
  now = Math.floor(now)
  if (!j) return { error: 'none' }
  if (j.bansos !== true) return { error: 'bersih' }
  const last = Number.isFinite(j.tobat) && j.tobat > 0 ? Math.min(Math.floor(j.tobat), now) : 0
  const wait = last ? TOBAT_COOLDOWN_MS - (now - last) : 0
  if (wait > 0) return { error: 'tunggu', wait }
  j.bansos = false
  j.tobat = now
  return { ok: true }
}
// WAGER_END
const wager = createWager({
  getUser: (k) => core.userLoad()[k] || null,
  saveUser: () => core.userSave(),
  isDead: (k) => !!core.judolGet(k)?.sudahmati,
  WALLET_MAX: core.WALLET_MAX,
  store: core.makeJsonStore(core.WAGER_FILE, 'taruhan.json'),
})
const wagerRecovered = wager.recover() // refund taruhan yang tertinggal setelah crash/mati paksa
if (wagerRecovered.count) core.log(`♻️ Taruhan crash dipulihkan: ${wagerRecovered.count} hold, ${core.rp(wagerRecovered.total)} dikembalikan`)
const quiz = createQuiz()
async function warnJudi(c, key, onResult) {
  if (!judiNeedsWarn(core.judolGet(key))) return true
  await core.gameAsk(c, 'bansosflag', { userKey: key, onResult: typeof onResult === 'function' ? onResult : null }, core.BANSOS_TEXT)
  return false
}

return { createWager, createQuiz, TOBAT_COOLDOWN_MS, judiNeedsWarn, tobatApply, wager, wagerRecovered, quiz, warnJudi }
}
