// modul/blackjack/index.js — blackjack lawan bandar, taruhan wallet. Pakai api.wager.
// Batal/nyerah hanya mengembalikan setengah taruhan; timeout dianggap kalah.
// Saat bot mati di tengah tangan, flush me-refund; kalau crash, hold dipulihkan dari taruhan.json.
const TURN_MS = 60 * 1000
const MIN_BET = 1000
const GAME = 'blackjack'
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']
const SUITS = ['S', 'H', 'D', 'C']

function handValue(cards) {
  let t = 0; let aces = 0
  for (const c of cards) {
    const r = c.slice(0, -1)
    if (r === 'A') { aces++; t += 11 }
    else if (r === 'J' || r === 'Q' || r === 'K') t += 10
    else t += Number(r)
  }
  while (t > 21 && aces) { t -= 10; aces-- }
  return t
}
const isBlackjack = (cards) => cards.length === 2 && handValue(cards) === 21
function payoutOf(bet, player, dealer) {
  const pv = handValue(player); const dv = handValue(dealer)
  const pb = isBlackjack(player); const db = isBlackjack(dealer)
  if (pb && db) return bet
  if (pb) return Math.floor(bet * 5 / 2)
  if (pv > 21) return 0
  if (dv > 21 || pv > dv) return bet * 2
  if (pv === dv) return bet
  return 0
}
function freshDeck() {
  const d = []
  for (const r of RANKS) for (const s of SUITS) d.push(r + s)
  for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [d[i], d[j]] = [d[j], d[i]] }
  return d
}
const face = (c) => {
  const r = c.slice(0, -1); const s = c.slice(-1)
  return r + ({ S: '♠', H: '♥', D: '♦', C: '♣' }[s] || s)
}
const show = (cards) => cards.map(face).join(' ')

module.exports = (api) => {
  const hands = new Map()

  function clearHand(h, refund) {
    clearTimeout(h.timer)
    if (refund && h.hold) api.wager.refund(h.hold)
    h.hold = null
    api.wager.leave(h.key, GAME)
    hands.delete(h.key)
  }
  function arm(h) {
    clearTimeout(h.timer)
    h.timer = setTimeout(() => {
      if (hands.get(h.key) !== h) return
      const bet = h.bet
      const hold = h.hold
      clearHand(h, false)
      if (hold) api.wager.pay(hold, 0) // timeout = kalah, taruhan tidak kembali
      api.log(`🃏 bj ${h.key} timeout, taruhan hangus`)
      const sock = api.getSock()
      if (sock && h.jid) sock.sendMessage(h.jid, { text: `⌛ Blackjack hangus karena tidak ada pilihan. Taruhan ${api.rp(bet)} hangus (dianggap kalah).` }).catch(() => {})
    }, TURN_MS)
    if (h.timer.unref) h.timer.unref()
  }
  function deal(h) { return h.deck.pop() }

  function finish(h) {
    h.done = true
    while (handValue(h.dealer) < 17) h.dealer.push(deal(h))
    const pay = payoutOf(h.bet, h.player, h.dealer)
    const res = api.wager.pay(h.hold, pay)
    h.hold = null
    api.wager.leave(h.key, GAME)
    clearTimeout(h.timer)
    hands.delete(h.key)
    const pv = handValue(h.player); const dv = handValue(h.dealer)
    const judul = pay > h.bet ? 'MENANG' : pay === h.bet ? 'SERI' : 'KALAH'
    return { judul, pay, got: res.got || 0, pv, dv, balance: res.balance }
  }

  function view(h, hideDealer) {
    const d = hideDealer ? `${face(h.dealer[0])} ??` : show(h.dealer)
    const dv = hideDealer ? '' : ` (${handValue(h.dealer)})`
    return `🃏 Kamu: ${show(h.player)} (${handValue(h.player)})\n🏦 Bandar: ${d}${dv}`
  }

  async function run(c) {
    const me = await api.playerSelf(c)
    if (!me.key) return c.reply(api.NEED_DAFTAR)
    api.pinjolSettle(me.key) // auto-debet pinjol sebelum taruhan baru dihitung
    const sub = c.arg.split(/\s+/)[0].toLowerCase()
    const h = hands.get(me.key)

    if (sub === 'batal' || sub === 'nyerah') {
      if (!h || h.done) return c.reply('ℹ️ Kamu tidak sedang blackjack.')
      const bet = h.bet
      const hold = h.hold
      clearHand(h, false)
      const r = hold ? api.wager.pay(hold, Math.floor(bet / 2)) : null
      const kembali = r?.got || 0
      return c.reply(`❎ Blackjack dibatalkan. Kamu kalah setengah: ${api.rp(bet - kembali)} hangus, ${api.rp(kembali)} dikembalikan.`)
    }
    if (sub === 'hit' || sub === 'stand') {
      if (!h || h.done) return c.reply('ℹ️ Kamu tidak sedang blackjack. Mulai dengan *.bj <taruhan>*.')
      if (api.judolGet(me.key)?.sudahmati) { clearHand(h, true); return c.reply(api.DEAD_TEXT.taruhan) }
      if (sub === 'hit') {
        h.player.push(deal(h))
        if (handValue(h.player) > 21) {
          const r = finish(h)
          api.log(`🃏 bj ${me.key} bust`)
          return c.reply(`🃏 *KALAH* (bust)\n${api.THIN}\n${view({ player: h.player, dealer: h.dealer }, false)}\n💰 Saldo: ${api.rp(r.balance)}`)
        }
        if (handValue(h.player) === 21) {
          const r = finish(h)
          api.log(`🃏 bj ${me.key} ${r.judul}`)
          return c.reply(`🃏 *${r.judul}*\n${api.THIN}\n${view({ player: h.player, dealer: h.dealer }, false)}\n${r.pay ? `Diterima ${api.rp(r.got)}` : `-${api.rp(h.bet)}`}\n💰 Saldo: ${api.rp(r.balance)}`)
        }
        arm(h)
        return c.reply(`${view(h, true)}\n*.bj hit* atau *.bj stand*`)
      }
      const r = finish(h)
      api.log(`🃏 bj ${me.key} ${r.judul} bayar ${r.pay}`)
      return c.reply(`🃏 *${r.judul}*\n${api.THIN}\n${view({ player: h.player, dealer: h.dealer }, false)}\n${r.judul === 'KALAH' ? `-${api.rp(h.bet)}` : `Diterima ${api.rp(r.got)}`}\n💰 Saldo: ${api.rp(r.balance)}`)
    }

    if (h) return c.reply(`${view(h, true)}\nMasih ada tangan. *.bj hit* / *.bj stand* / *.bj batal*`)
    const amount = api.parseAmount(sub)
    if (!amount) return c.reply(`🃏 *BLACKJACK*\n${api.THIN}\n*.bj <taruhan>* atau *.blackjack <taruhan>* (min ${api.rp(MIN_BET)})\n*.bj hit* ambil kartu, *.bj stand* berhenti, *.bj batal* hanya mengembalikan setengah taruhan.\nTimeout 60 detik dianggap kalah. Blackjack bayar 3:2. Bandar berhenti di 17.`)
    if (amount < MIN_BET) return c.reply(`❌ Taruhan minimal ${api.rp(MIN_BET)}.`)
    if (api.judolGet(me.key)?.sudahmati) return c.reply(api.DEAD_TEXT.taruhan)
    if (me.rec.wallet < amount) return c.reply(`❌ Saldo tidak cukup. Saldo kamu ${api.rp(me.rec.wallet)}.`)
    if (!(await api.warnJudi(c, me.key))) return
    if (me.rec.wallet < amount) return c.reply(`❌ Saldo tidak cukup. Saldo kamu ${api.rp(me.rec.wallet)}.`)
    const en = api.wager.enter(me.key, GAME)
    if (!en.ok) return c.reply(en.error === 'dead' ? api.DEAD_TEXT.taruhan : `❌ Kamu masih ada taruhan *${en.game}* yang belum selesai.`)
    const lock = api.wager.lock(me.key, amount, GAME)
    if (!lock.ok) { api.wager.leave(me.key, GAME); return c.reply(lock.error === 'saldo' ? `❌ Saldo tidak cukup. Saldo kamu ${api.rp(lock.balance)}.` : '❌ Taruhan tidak bisa dikunci.') }
    const hand = { key: me.key, bet: amount, hold: lock.id, deck: freshDeck(), player: [], dealer: [], done: false, jid: c.jid, timer: null }
    hand.player.push(deal(hand), deal(hand))
    hand.dealer.push(deal(hand), deal(hand))
    hands.set(me.key, hand)
    if (isBlackjack(hand.player) || isBlackjack(hand.dealer)) {
      const r = finish(hand)
      api.log(`🃏 bj ${me.key} langsung ${r.judul}`)
      return c.reply(`🃏 *${r.judul}*\n${api.THIN}\n${view({ player: hand.player, dealer: hand.dealer }, false)}\n${r.judul === 'KALAH' ? `-${api.rp(amount)}` : `Diterima ${api.rp(r.got)}`}\n💰 Saldo: ${api.rp(r.balance)}`)
    }
    arm(hand)
    api.log(`🃏 bj ${me.key} taruhan ${amount}`)
    return c.reply(`🃏 *BLACKJACK*\n${api.THIN}\n${view(hand, true)}\nTaruhan ${api.rp(amount)} dikunci.\n*.bj hit* / *.bj stand* / *.bj batal* (60 detik, timeout = kalah)`)
  }

  return {
    name: 'blackjack',
    menuOrder: 10,
    menus: {
      game: `▸ *.bj <taruhan>* (alias *.blackjack*) — blackjack lawan bandar, min Rp1.000 (perlu .daftar)
   *.bj hit/stand/batal* · bayar 3:2, batal = setengah, timeout = kalah`,
    },
    cmds: ['.bj', '.blackjack'],
    run,
    flush: () => { for (const h of [...hands.values()]) clearHand(h, true) },
    _sim: { handValue, isBlackjack, payoutOf, freshDeck },
  }
}
