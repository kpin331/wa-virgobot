// modul/pinjol/index.js — dipindahkan dari virgobot8.js. Data & mesin permainan tetap di file utama (api.core).
module.exports = (api) => {
const core = api.core

async function cmdPinjol(c) {
  const { DEAD_TEXT, NEED_DAFTAR, PINJOL_LIMITS, PINJOL_MIN, PINJOL_TOTAL_MAX, gameAsk, judolEnsure, judolGet, parseAmount, pinjolErrorText, pinjolInfoText, pinjolOf, pinjolQuote, pinjolSettle, pinjolState, pinjolTail, pinjolTermsText, playerSelf } = core
  const { arg, reply } = c
  const me = await playerSelf(c)
  if (!me.key) return reply(NEED_DAFTAR)
  if (judolGet(me.key)?.sudahmati) return reply(DEAD_TEXT.pinjol)
  const pr = pinjolSettle(me.key)
  const tok0 = arg.split(/\s+/)[0]
  let amount
  if (tok0.toLowerCase() === 'all') {
    // "all" = pinjaman sebesar limit maksimal yang masih boleh diambil (limit level, dipotong 50% kalau menunggak, dan tidak melewati batas total utang)
    const pj = pinjolOf(judolEnsure(me.key)); const st = pinjolState(pj)
    const limit = st.aktif ? Math.floor(PINJOL_LIMITS[pj.level - 1] / 2) : PINJOL_LIMITS[pj.level - 1]
    const room = PINJOL_TOTAL_MAX - (st.aktif ? st.tagihan : 0)
    amount = Math.min(limit, room) >= PINJOL_MIN ? Math.min(limit, room) : limit // terlalu kecil: biarkan pinjolQuote yang menolak dengan alasannya
  } else amount = parseAmount(tok0)
  if (!amount) return reply(pinjolInfoText(me.key) + pinjolTail(pr))
  const q = pinjolQuote(me.key, amount)
  if (q.error) return reply(pinjolErrorText(q) + pinjolTail(pr))
  return gameAsk(c, 'pinjol', { userKey: me.key, amount }, pinjolTermsText(amount, q))
}

async function cmdBayarPinjol(c) {
  const { DEAD_TEXT, NEED_DAFTAR, THIN, judolEnsure, judolGet, log, parseAmount, pinjolBayar, pinjolDur, pinjolLevelText, pinjolOf, pinjolSettle, pinjolState, pinjolStatusText, pinjolTail, playerSelf, rp } = core
  const { arg, reply } = c
  const me = await playerSelf(c)
  if (!me.key) return reply(NEED_DAFTAR)
  if (judolGet(me.key)?.sudahmati) return reply(DEAD_TEXT.pinjol)
  const tok = arg.split(/\s+/)[0].toLowerCase()
  const req = tok === 'all' ? 'all' : parseAmount(tok)
  if (!req) {
    const pr = pinjolSettle(me.key)
    const st = pinjolState(pinjolOf(judolEnsure(me.key)))
    return reply(`💵 Gunakan: *.bayarpinjol <jumlah>* atau *.bayarpinjol all*\nContoh: .bayarpinjol 50000\n${THIN}\n` + (st.aktif ? pinjolStatusText(st) : 'Kamu tidak punya utang pinjol.') + pinjolTail(pr))
  }
  const r = pinjolBayar(me.key, req)
  if (r.error === 'none') return reply(NEED_DAFTAR)
  if (r.error === 'dead') return reply(DEAD_TEXT.pinjol)
  if (r.error === 'kosong') return reply('✅ Kamu tidak punya utang pinjol.' + pinjolTail(r.pr))
  if (r.error === 'saldo0') return reply(`❌ Walletmu kosong, tidak ada yang bisa dibayarkan. Tagihan ${rp(r.st.tagihan)}.` + pinjolTail(r.pr))
  if (r.error === 'saldo') return reply(`❌ Saldo tidak cukup. Saldo kamu ${rp(r.balance)}, tagihan ${rp(r.st.tagihan)}.` + pinjolTail(r.pr))
  log(`💵 .bayarpinjol ${me.key} ${r.pay}${r.lunas ? ' (lunas)' : ''}`)
  if (r.lunas) return reply(`✅ *PINJOL LUNAS*\n${THIN}\nDibayar: ${rp(r.pay)}\n${pinjolLevelText(r.lunas)}\n💰 Saldo: ${rp(r.balance)}` + pinjolTail(r.pr))
  return reply(`✅ *PEMBAYARAN PINJOL*\n${THIN}\nDibayar: ${rp(r.pay)}\nSisa tagihan: *${rp(r.sisa)}*\n${r.st.telat ? '⏰ Masih menunggak, bunga tetap jalan.' : `⏰ Jatuh tempo: ${pinjolDur(r.st.jatuhTempo - Date.now())} lagi`}\n💰 Saldo: ${rp(r.balance)}` + pinjolTail(r.pr))
}

const HANDLERS = {
  '.pinjol': cmdPinjol,
  '.bayarpinjol': cmdBayarPinjol,
}

return {
  name: 'pinjol',
  menuOrder: 3,
  menus: {
    ekonomi: (cf) => `_Utang_ (perlu .daftar)
▸ *.pinjol <jumlah/all>* — cair 85%, bunga 20%/hari, tempo 24 jam
▸ *.bayarpinjol <jumlah/all>* — bayar utang`,
  },
  cmds: Object.keys(HANDLERS),
  run: (c) => HANDLERS[c.cmd](c),
}
}
