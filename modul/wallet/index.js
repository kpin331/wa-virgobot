// modul/wallet/index.js — dipindahkan dari virgobot8.js. Data & mesin permainan tetap di file utama (api.core).
module.exports = (api) => {
const core = api.core

async function cmdWallet(c) {
  const { NEED_DAFTAR, THIN, pinjolSettle, pinjolWalletBlock, playerSelf, rp } = core
  const me = await playerSelf(c)
  if (!me.key) return c.reply(NEED_DAFTAR)
  const pr = pinjolSettle(me.key)
  return c.reply(`💰 *WALLET*\n${THIN}\nSaldo: *${rp(me.rec.wallet)}*\n${THIN}\n🏛️ Pemerintah bisa mengirim bansos ke walletmu kapan saja tanpa pemberitahuan.\n⚠️ Uang di minigame ini hanya angka dalam game dan tidak bernilai di dunia nyata. Dilarang keras menjual-belikan uang game dengan uang asli.` + pinjolWalletBlock(me.key, pr))
}

async function cmdTransfer(c) {
  const { DEAD_TAX, NEED_DAFTAR, THIN, TRANSFER_MIN, WALLET_MAX, findPlayerTarget, judolGet, log, parseTargetAmount, pinjolOf, pinjolSettle, pinjolState, pinjolTail, playerMention, playerSelf, rp, userData, userSave } = core
  const { m, arg, msg, send, reply } = c
  const me = await playerSelf(c)
  if (!me.key) return reply(NEED_DAFTAR)
  const prT = pinjolSettle(me.key)
  const jT = judolGet(me.key)
  if (jT && pinjolState(pinjolOf(jT)).aktif) {
    if (jT.sudahmati) return reply('☠️ Utang pinjolmu ikut terbawa ke alam baka. Transfer diblokir, arwah pun tidak bisa kabur dari penagih.')
    return reply(`🚫 Transfer diblokir: kamu masih punya utang pinjol ${rp(pinjolState(pinjolOf(jT)).tagihan)}. Lunasi dulu dengan *.bayarpinjol*.` + pinjolTail(prT))
  }
  const usage = '💸 Gunakan: *.transferwallet <nomor> <jumlah|all>*\nAtau tag/reply orangnya: *.transferwallet @user <jumlah|all>*\nContoh: .transferwallet 628123456789 10000 atau .transferwallet 628123456789 all (kirim seluruh saldo)'
  const p = parseTargetAmount(arg, m.extendedTextMessage?.contextInfo, true)
  if (!p) return reply(usage)
  const t = await findPlayerTarget(c, p.firstTok)
  if (t.error) return reply(t.error)
  if (t.none) return reply(usage)
  if (!t.key) return reply('❌ Penerima belum terdaftar. Suruh dia ketik *.daftar* dulu.')
  if (t.key === me.key) return reply('❌ Tidak bisa transfer ke diri sendiri.')
  const src = userData[me.key]; const dst = userData[t.key]
  const amount = p.all ? Math.floor(src.wallet) : p.amount // "all" = seluruh saldo saat perintah diproses
  if (amount < TRANSFER_MIN) return reply(p.all ? `❌ Saldo tidak cukup untuk transfer all. Transfer minimal ${rp(TRANSFER_MIN)}, saldo kamu ${rp(src.wallet)}.` : `❌ Transfer minimal ${rp(TRANSFER_MIN)}.`)
  if (src.wallet < amount) return reply(`❌ Saldo tidak cukup. Saldo kamu ${rp(src.wallet)}.`)
  const dead = !!judolGet(me.key)?.sudahmati
  const tax = dead ? Math.floor(amount * DEAD_TAX) : 0
  const got = amount - tax
  src.wallet -= amount
  dst.wallet = Math.min(WALLET_MAX, dst.wallet + got)
  userSave()
  log(`💸 transfer ${me.key} -> ${t.key}: ${amount}${p.all ? ' (all)' : ''}${tax ? ` (pajak ${tax})` : ''}`)
  const who = playerMention(dst, t.mention)
  const body = `💸 *TRANSFER BERHASIL*\n${THIN}\nKe: ${who}\nDikirim: ${rp(amount)}\n` +
    (tax ? `☠️ Pajak beda alam ${Math.round(DEAD_TAX * 100)}%: -${rp(tax)}\n` : '') +
    `Diterima: ${rp(got)}\n💰 Saldo kamu: ${rp(src.wallet)}`
  return send({ text: body, mentions: t.mention ? [t.mention] : [] }, { quoted: msg })
}

async function cmdTopSultan(c) {
  const { THIN, rp, userLoad } = core
  const list = Object.values(userLoad()).sort((a, b) => b.wallet - a.wallet || a.daftar - b.daftar).slice(0, 10)
  if (!list.length) return c.reply('👑 Belum ada pemain terdaftar.')
  const medal = ['🥇', '🥈', '🥉']
  return c.reply(`👑 *TOP SULTAN*\n${THIN}\n` + list.map((r, i) => `${medal[i] || `${i + 1}.`} ${r.nama || 'Pengguna'} — ${rp(r.wallet)}`).join('\n'))
}

async function cmdTopBottom(c) {
  const { THIN, rp, userLoad } = core
  const list = Object.values(userLoad()).filter((r) => r.wallet > 0).sort((a, b) => a.wallet - b.wallet || a.daftar - b.daftar).slice(0, 10)
  if (!list.length) return c.reply('🪙 Belum ada pemain dengan saldo di atas Rp0.')
  return c.reply(`🪙 *TOP GEMBEL*\n${THIN}\n10 pemain dengan saldo terendah (Rp0 tidak dihitung):\n` + list.map((r, i) => `${i + 1}. ${r.nama || 'Pengguna'} — ${rp(r.wallet)}`).join('\n'))
}

async function cmdWalletAdmin(c) {
  const { WALLET_MAX, findPlayerTarget, log, parseTargetAmount, rp, userData, userSave } = core
  const { cmd, m, arg, isOwner, reply } = c
  if (!isOwner) return reply('❌ Khusus owner.')
  const add = cmd === '.tambahwallet'
  // "all" hanya untuk .kurangiwallet (kosongkan saldo); menambah "all" tidak ada artinya
  const usage = `Gunakan: *${cmd} <nomor> <jumlah${add ? '' : '|all'}>*\nAtau tag/reply orangnya: *${cmd} @user <jumlah${add ? '' : '|all'}>*`
  const p = parseTargetAmount(arg, m.extendedTextMessage?.contextInfo, !add)
  if (!p) return reply(usage)
  const t = await findPlayerTarget(c, p.firstTok)
  if (t.error) return reply(t.error)
  if (t.none) return reply(usage)
  if (!t.key) return reply('❌ Pengguna itu belum terdaftar.')
  const rec = userData[t.key]
  const before = rec.wallet
  const amount = p.all ? before : p.amount
  if (!amount) return reply('ℹ️ Wallet pengguna itu sudah Rp0.')
  rec.wallet = add ? Math.min(WALLET_MAX, before + amount) : Math.max(0, before - amount)
  userSave()
  log(`🧪 ${cmd} ${t.key}: ${before} -> ${rec.wallet}`)
  return reply(`✅ Wallet *${rec.nama}* ${add ? 'ditambah' : 'dikurangi'} ${rp(amount)}\n${rp(before)} → ${rp(rec.wallet)}`)
}

const DAILY_AMOUNT = 60000

const DAILY_COOLDOWN_MS = 24 * 60 * 60 * 1000

function dailyClaim(key, now = Date.now()) {
  const { WALLET_MAX, judolEnsure, judolSave, userData, userSave } = core
  const rec = userData[key]
  if (!rec) return { error: 'none' }
  const j = judolEnsure(key)
  if (j.sudahmati) return { error: 'dead' }
  const last = j.daily > 0 ? Math.min(j.daily, now) : 0 // waktu klaim di masa depan (jam bot dimundurkan) dianggap baru saja
  const wait = last ? DAILY_COOLDOWN_MS - (now - last) : 0
  if (wait > 0) return { error: 'tunggu', wait }
  rec.wallet = Math.min(WALLET_MAX, rec.wallet + DAILY_AMOUNT)
  j.daily = now
  userSave(); judolSave()
  return { amount: DAILY_AMOUNT, balance: rec.wallet }
}

async function cmdDaily(c) {
  const { DEAD_TEXT, NEED_DAFTAR, THIN, fmtAfkDur, judolGet, log, pinjolSettle, pinjolTail, playerSelf, rp } = core
  const me = await playerSelf(c)
  if (!me.key) return c.reply(NEED_DAFTAR)
  if (judolGet(me.key)?.sudahmati) return c.reply(DEAD_TEXT.daily)
  const pr = pinjolSettle(me.key) // auto-debet pinjol dulu, seperti perintah game lain
  const r = dailyClaim(me.key)
  if (r.error === 'dead') return c.reply(DEAD_TEXT.daily)
  if (r.error === 'none') return c.reply(NEED_DAFTAR)
  if (r.error === 'tunggu') return c.reply(`⏳ *DAILY*\n${THIN}\nKamu sudah mengambil hadiah harian.\n⏰ Klaim berikutnya: ${fmtAfkDur(Math.min(r.wait + 59999, DAILY_COOLDOWN_MS - 1))} lagi` + pinjolTail(pr))
  log(`🎁 .daily ${me.key} +${r.amount}`)
  return c.reply(`🎁 *DAILY*\n${THIN}\n✅ Hadiah harian ${rp(r.amount)} masuk ke walletmu.\n💰 Saldo: ${rp(r.balance)}\n⏰ Klaim berikutnya: ${DAILY_COOLDOWN_MS / 3600000} jam lagi` + pinjolTail(pr))
}

const REDEEM_QUOTA_MAX = 1000000

const REDEEM_FAIL_MAX = 5

const REDEEM_FAIL_WINDOW_MS = 10 * 60 * 1000

const redeemCodes = new Map()

const redeemFails = new Map()

async function cmdSetRedeem(c) {
  const { THIN, log, parseAmount, rp } = core
  const { arg, isOwner, from, reply } = c
  if (!isOwner) return reply('❌ Khusus owner.')
  const usage = '🎟️ Gunakan: *.setredeem <jumlah>|<kode>|<kuota>*\nContoh: .setredeem 50000|PROMO123|10\n• jumlah: wallet per klaim (boleh 50k / 1jt)\n• kode: 3-30 karakter huruf/angka/-/_ tanpa spasi\n• kuota: berapa pemain yang boleh klaim\nKode hanya disimpan di memori dan hangus saat bot restart.'
  const parts = arg.split('|').map((x) => x.trim())
  if (parts.length !== 3) return reply(usage)
  const amount = parseAmount(parts[0])
  const code = parts[1]
  const quota = /^\d{1,7}$/.test(parts[2]) ? Number(parts[2]) : 0
  if (!amount) return reply('❌ Jumlah wallet tidak valid.\n\n' + usage)
  if (!/^[A-Za-z0-9_-]{3,30}$/.test(code)) return reply('❌ Kode harus 3-30 karakter huruf/angka/-/_ tanpa spasi.\n\n' + usage)
  if (!quota || quota > REDEEM_QUOTA_MAX) return reply(`❌ Kuota harus angka 1-${REDEEM_QUOTA_MAX}.\n\n` + usage)
  const old = redeemCodes.get(code.toLowerCase())
  if (old) return reply(`❌ Kode *${old.code}* masih aktif (sisa kuota ${old.quota}). Pakai kode lain.`)
  redeemCodes.set(code.toLowerCase(), { code, amount, quota, used: new Set() })
  log(`🎟️ .setredeem ${code} ${amount} x${quota} oleh ${from}`)
  return reply(`✅ *KODE REDEEM DIBUAT*\n${THIN}\n🎟️ Kode: *${code}* (tidak peka huruf besar/kecil)\n💰 Hadiah: ${rp(amount)} per pemain\n👥 Kuota: ${quota} pemain\n⚠️ Hanya di memori, hangus kalau bot mati/restart.\nPemain klaim dengan: *.redeem ${code}*`)
}

async function cmdRedeem(c) {
  const { DEAD_TEXT, NEED_DAFTAR, THIN, WALLET_MAX, fmtAfkDur, judolGet, log, pinjolSettle, pinjolTail, playerSelf, rp, userSave } = core
  const { arg, reply } = c
  const me = await playerSelf(c)
  if (!me.key) return reply(NEED_DAFTAR)
  if (judolGet(me.key)?.sudahmati) return reply(DEAD_TEXT.redeem)
  const code = arg.split(/\s+/)[0].toLowerCase()
  if (!code) return reply('🎟️ Gunakan: *.redeem <kode>*')
  const pr = pinjolSettle(me.key) // auto-debet pinjol dulu, seperti perintah game lain
  const now = Date.now()
  let f = redeemFails.get(me.key)
  if (f && now - f.first > REDEEM_FAIL_WINDOW_MS) { redeemFails.delete(me.key); f = null }
  if (f && f.n >= REDEEM_FAIL_MAX) return reply(`⏳ Terlalu banyak salah kode. Coba lagi ${fmtAfkDur(Math.min(f.first + REDEEM_FAIL_WINDOW_MS - now + 59999, REDEEM_FAIL_WINDOW_MS))} lagi.` + pinjolTail(pr))
  const r = redeemCodes.get(code)
  if (!r) {
    if (!f) { f = { n: 0, first: now }; redeemFails.set(me.key, f) }
    f.n += 1
    return reply('❌ Kode tidak valid atau sudah habis.' + pinjolTail(pr))
  }
  if (r.used.has(me.key)) return reply('❌ Kamu sudah pernah memakai kode ini.' + pinjolTail(pr))
  const before = me.rec.wallet
  me.rec.wallet = Math.min(WALLET_MAX, before + r.amount)
  r.used.add(me.key)
  r.quota -= 1
  if (r.quota <= 0) redeemCodes.delete(code)
  redeemFails.delete(me.key)
  userSave()
  log(`🎟️ .redeem ${r.code} ${me.key} +${me.rec.wallet - before} (sisa kuota ${Math.max(0, r.quota)})`)
  return reply(`🎟️ *REDEEM BERHASIL*\n${THIN}\nKode: ${r.code}\n💰 +${rp(me.rec.wallet - before)} masuk ke walletmu.\nSaldo: ${rp(me.rec.wallet)}` + pinjolTail(pr))
}

const HANDLERS = {
  '.wallet': cmdWallet,
  '.daily': cmdDaily,
  '.transferwallet': cmdTransfer,
  '.redeem': cmdRedeem,
  '.topsultan': cmdTopSultan,
  '.topwallet': cmdTopSultan,
  '.topbottom': cmdTopBottom,
  '.topgembel': cmdTopBottom,
  '.tambahwallet': cmdWalletAdmin,
  '.kurangiwallet': cmdWalletAdmin,
  '.setredeem': cmdSetRedeem,
}

return {
  name: 'wallet',
  menuOrder: 1,
  menus: {
    ekonomi: (cf) => `_Wallet_
▸ *.wallet* — cek saldo (perlu .daftar)
▸ *.daily* — Rp60.000 tiap 24 jam (perlu .daftar)
▸ *.transferwallet <nomor/@tag> <jumlah/all>* — kirim saldo (perlu .daftar)
▸ *.redeem <kode>* — tukar kode, sekali per pemain (perlu .daftar)
▸ *.topsultan* — 10 saldo tertinggi (alias *.topwallet*)
▸ *.topbottom* — 10 saldo terendah di atas Rp0 (alias *.topgembel*)`,
    pengaturan: (cf) => `▸ *.tambahwallet <nomor/@tag> <jumlah>* — tambah saldo uji (owner)
▸ *.kurangiwallet <nomor/@tag> <jumlah/all>* — kurangi saldo uji (owner)
▸ *.setredeem <jumlah>|<kode>|<kuota>* — buat kode, hangus saat restart (owner)`,
  },
  cmds: Object.keys(HANDLERS),
  run: (c) => HANDLERS[c.cmd](c),
}
}
