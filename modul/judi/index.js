// modul/judi/index.js — dipindahkan dari virgobot8.js. Data & mesin permainan tetap di file utama (api.core).
module.exports = (api) => {
const core = api.core

// ===== Animasi putar (edit pesan WA) + pengaman race =====
// Hasil spin SELALU ditentukan & disimpan lebih dulu oleh slotExecute (sinkron), animasi hanya menampilkan hasil yang sudah final.
// Animasi sama untuk semua mode/RTP/hasil (jumlah frame dan jeda tidak bergantung hasil), jadi tidak membocorkan setelan.
const SLOT_SPIN_SYMBOLS = ['🍒', '🍋', '🔔', '⭐', '7️⃣', '💎']
const SLOT_START_DELAY_MIN = 400 // jeda awal sebelum bot mulai membalas (di luar jeda "mengetik" milik send(): 1-2 dtk)
const SLOT_START_DELAY_MAX = 1000
const SLOT_FRAME_DELAY_MIN = 700 // jeda antar edit pesan
const SLOT_FRAME_DELAY_MAX = 1100
const SLOT_ANIM_MAX_PARALLEL = 4 // animasi serentak maksimum; selebihnya langsung hasil akhir (identik) supaya WA tidak kebanjiran edit
const slotBusy = new Set() // pemain yang .slot-nya sedang berjalan: .slot kedua dari pemain yang sama diabaikan sampai selesai
let slotAnimating = 0
const spinSym = () => SLOT_SPIN_SYMBOLS[Math.floor(Math.random() * SLOT_SPIN_SYMBOLS.length)]
// locked = jumlah gulungan (dari kiri) yang sudah berhenti di simbol aslinya; sisanya masih berputar acak.
function slotFrame(reels, locked) {
  let cells
  do { cells = reels.map((s, i) => (i < locked ? s : spinSym())) } while (cells[0] === cells[1] && cells[1] === cells[2]) // baris putaran tidak boleh kebetulan tampak seperti kemenangan palsu
  const row = cells.join(' | ')
  return `🎰 *SLOT MACHINE*\n${core.THIN}\n[ ${row} ]\n${core.THIN}\n🎰 Memutar...`
}
async function slotPlay(c, res, finalText) {
  const sockNow = () => api.getSock() || c.sock // soket bisa berganti saat reconnect
  const edit = (key, text) => sockNow().sendMessage(c.jid, { text, edit: key })
  const finish = async (key) => {
    if (key) {
      try { await edit(key, finalText); return } catch (e) { core.log(`⚠️ .slot gagal edit hasil akhir: ${String(e.message).split('\n')[0]}`) }
    }
    await c.reply(finalText) // cadangan: hasil akhir tetap sampai walau edit gagal
  }
  if (slotAnimating >= SLOT_ANIM_MAX_PARALLEL || api.isShuttingDown()) return c.reply(finalText)
  slotAnimating++
  let key = null
  try {
    const sent = await c.send({ text: slotFrame(res.reels, 0) }, { quoted: c.msg })
    key = sent?.key || null
    for (let locked = 1; locked <= 2 && key; locked++) {
      await api.sleep(api.rand(SLOT_FRAME_DELAY_MIN, SLOT_FRAME_DELAY_MAX))
      if (api.isShuttingDown()) break
      try { await edit(key, slotFrame(res.reels, locked)) } catch (e) { core.log(`⚠️ .slot gagal edit animasi: ${String(e.message).split('\n')[0]}`); break }
    }
    if (key && !api.isShuttingDown()) await api.sleep(api.rand(SLOT_FRAME_DELAY_MIN, SLOT_FRAME_DELAY_MAX)) // jangan tunda shutdown demi frame terakhir
    await finish(key)
  } finally { slotAnimating-- }
}

async function cmdSlot(c) {
  const { BANSOS_TEXT, DEAD_TEXT, NEED_DAFTAR, SLOT_COOLDOWN_MS, SLOT_MIN_BET, canNotify, gameAsk, judolGet, log, parseAmount, pinjolSettle, pinjolTail, playerSelf, rp, slotExecute, slotReplyError, slotSecretHint, slotText } = core
  const { arg, isOwner } = c
  let reply = c.reply
  const me = await playerSelf(c)
  if (!me.key) return reply(NEED_DAFTAR)
  if (judolGet(me.key)?.sudahmati) return reply(DEAD_TEXT.slot)
  if (slotBusy.has(me.key)) return // spin sebelumnya masih berjalan: abaikan diam-diam (tidak memakai jeda, tidak memotong saldo)
  const pjTail = pinjolTail(pinjolSettle(me.key)) // auto-debet pinjol sebelum taruhan dihitung; kabar dan penagih ikut di balasan
  if (pjTail) reply = (t) => c.reply(t + pjTail)
  const tok = arg.split(/\s+/)[0]
  const all = tok.toLowerCase() === 'all'
  const bet = all ? me.rec.wallet : parseAmount(tok)
  if (all && bet < SLOT_MIN_BET) return reply(`❌ Saldo tidak cukup untuk all in. Taruhan minimal ${rp(SLOT_MIN_BET)}, saldo kamu ${rp(me.rec.wallet)}.`)
  if (!bet) return reply(`🎰 Gunakan: *.slot <taruhan>* atau *.slot all* (all in seluruh saldo)\nContoh: .slot 5000\nTaruhan minimal ${rp(SLOT_MIN_BET)}.`)
  if (bet < SLOT_MIN_BET) return reply(`❌ Taruhan minimal ${rp(SLOT_MIN_BET)}.`)
  if (me.rec.wallet < bet) return reply(`❌ Saldo tidak cukup. Saldo kamu ${rp(me.rec.wallet)}.`)
  if (!isOwner && !canNotify(`slot:${me.key}`, SLOT_COOLDOWN_MS)) return // jeda hanya dihitung untuk taruhan yang valid
  if (!judolGet(me.key)?.bansos) return gameAsk(c, 'bansos', { userKey: me.key, bet, all }, BANSOS_TEXT)
  // Dari sini sampai slotBusy.add TIDAK ada await, jadi dua pesan .slot bersamaan dari pemain yang sama tidak bisa lolos keduanya.
  slotBusy.add(me.key)
  try {
    await api.sleep(api.rand(SLOT_START_DELAY_MIN, SLOT_START_DELAY_MAX)) // delay balasan awal anti-spam
    const res = slotExecute(me.key, bet) // sinkron: saldo dicek ulang, dipotong, dan hasil disimpan sekaligus
    if (res.error) return await reply(slotReplyError(res))
    log(`🎰 .slot ${me.key} taruhan ${bet} -> ${res.outcome}`)
    return await slotPlay(c, res, slotText(res) + slotSecretHint(me.key) + (pjTail || ''))
  } finally { slotBusy.delete(me.key) }
}

async function cmdKirimBansos(c) {
  const { WALLET_MAX, judolGet, judolLoad, log, parseAmount, rp, userData, userLoad, userSave } = core
  const { arg, isOwner, reply } = c
  if (!isOwner) return
  const amount = parseAmount(arg.split(/\s+/)[0])
  if (!amount) return reply('Gunakan: *.kirimbansos <jumlah>*\nContoh: .kirimbansos 10000')
  userLoad(); judolLoad()
  let sent = 0; let skipped = 0; let dead = 0
  for (const [k, rec] of Object.entries(userData)) {
    const j = judolGet(k)
    if (j?.sudahmati) { dead++; continue }
    if (j?.bansos) { skipped++; continue }
    rec.wallet = Math.min(WALLET_MAX, rec.wallet + amount)
    sent++
  }
  if (sent) userSave()
  log(`🏛️ .kirimbansos ${amount}: ${sent} penerima, ${skipped} dilewati${dead ? `, ${dead} almarhum` : ''}`)
  return reply(`✅ Bansos ${rp(amount)} terkirim ke ${sent} pemain tanpa pemberitahuan.\n⏭️ ${skipped} pemain dilewati (tercatat main slot).` + (dead ? `\n☠️ ${dead} pemain almarhum dilewati.` : ''))
}

// Pengaturan mesin slot (owner) lewat satu perintah: .settingslot <adaptif|normal|gacor|rtp <angka/preset>>
// Disimpan di config.json (conf.slotMode + conf.slotRtp); hanya satu mode aktif dalam satu waktu:
//  adaptif (slotMode 'off')   = mode adaptif lama (umpan lalu jerat, pity, dll.)
//  normal  (slotMode 'on')    = tabel tetap RTP 95 (di config.json tetap disimpan sebagai 'on'; kata 'on' masih diterima sebagai alias)
//  gacor   (slotMode 'gacor') = tabel tetap RTP 120
//  rtp     (slotMode 'rtp')   = RTP bebas 0-321 sesuai conf.slotRtp (>= 320,6 = semua spin menang) (nilainya tetap tersimpan saat pindah ke mode lain)
const SLOT_RTP_PRESETS = { pelit: 70, normal: 95, adil: 100, gacor: 120, maks: 321 }
const SLOT_RTP_FULLWIN = 320.6 // di atas ini semua spin menang (tabel dijepit di slot.js)
const slotModeLabel = (cf) => (core.slotModeOf(cf) === 'rtp' ? `RTP bebas ${cf.slotRtp}%${cf.slotRtp >= SLOT_RTP_FULLWIN ? ' (semua spin menang)' : ''}` : core.SLOT_MODE_LABEL[core.slotModeOf(cf)])

async function cmdSettingSlot(c) {
  const { loadConf, log, saveConf } = core
  const { arg, isOwner, from, reply } = c
  if (!isOwner) return
  const [v = '', v2 = ''] = arg.trim().toLowerCase().split(/\s+/)
  const conf = loadConf()
  const usage = `🎰 *SETTING SLOT*\nMode sekarang: *${slotModeLabel(conf)}* (RTP tersimpan: ${conf.slotRtp}%)\n`
    + `Gunakan:\n`
    + `▸ *.settingslot adaptif* — mode adaptif lama\n`
    + `▸ *.settingslot normal* — normal (RTP 95)\n`
    + `▸ *.settingslot gacor* — condong untung (RTP 120)\n`
    + `▸ *.settingslot rtp <0-321>* — RTP bebas (321/maks = semua spin menang). Preset: ${Object.entries(SLOT_RTP_PRESETS).map(([k, n]) => `${k}=${n}`).join(', ')}\n`
    + `RTP 100 = adil. Di bawah 100 condong merugikan pemain, di atas 100 condong menguntungkan.`
  if (v === 'adaptif' || v === 'adaptive' || v === 'off') conf.slotMode = 'off'
  else if (v === 'normal' || v === 'on') conf.slotMode = 'on'
  else if (v === 'gacor') conf.slotMode = 'gacor'
  else if (v === 'rtp') {
    const t = v2.replace('%', '').replace(',', '.')
    let rtp
    if (Object.prototype.hasOwnProperty.call(SLOT_RTP_PRESETS, t)) rtp = SLOT_RTP_PRESETS[t]
    else if (/^\d{1,3}(\.\d+)?$/.test(t)) rtp = Math.round(Number(t) * 10) / 10
    if (rtp === undefined || rtp < 0 || rtp > 321) return reply(usage)
    conf.slotRtp = rtp
    conf.slotMode = 'rtp'
  } else return reply(usage)
  conf.slotNormal = conf.slotMode !== 'off'
  saveConf(conf)
  log(`🎰 .settingslot ${conf.slotMode}${conf.slotMode === 'rtp' ? ` ${conf.slotRtp}` : ''} oleh ${from}`)
  return reply(`✅ Mode slot sekarang: *${slotModeLabel(conf)}*.`)
}

async function cmdTobat(c) {
  const { NEED_DAFTAR, THIN, TOBAT_COOLDOWN_MS, fmtAfkDur, judolGet, judolSave, log, playerSelf, tobatApply } = core
  const me = await playerSelf(c)
  if (!me.key) return c.reply(NEED_DAFTAR)
  const r = tobatApply(judolGet(me.key), Date.now())
  if (r.error === 'tunggu') return c.reply(`⏳ *TOBAT*\n${THIN}\nPintunya tetap ada, tapi belum 24 jam sejak tobat terakhir.\n⏰ Bisa lagi ${fmtAfkDur(Math.min(r.wait + 59999, TOBAT_COOLDOWN_MS - 1))} lagi.`)
  if (!r.ok) return c.reply('🙏 Kamu tidak tercatat di database judol. Bansosmu aman, tidak ada yang perlu dihapus.')
  judolSave()
  log(`🙏 .tobat ${me.key}`)
  return c.reply(`🙏 *TOBAT*\n${THIN}\nStatus judolmu dihapus dari database. Kamu bisa menerima bansos lagi.\n⚠️ Kalau main judi lagi, peringatan *akan masuk database* muncul kembali.\n⏳ Tobat berikutnya baru bisa 24 jam lagi.`)
}

const HANDLERS = {
  '.slot': cmdSlot,
  '.tobat': cmdTobat,
  '.settingslot': cmdSettingSlot,
  '.kirimbansos': cmdKirimBansos,
}

return {
  name: 'judi',
  menuOrder: 2,
  menus: {
    ekonomi: (cf) => `_Judi_ (perlu .daftar)
▸ *.slot <taruhan/all>* — min Rp1.000
▸ *.tobat* — hapus status judol agar bisa terima bansos (jeda 24 jam)`,
    rahasia: (cf) => `🎰 *.settingslot adaptif/normal/gacor/rtp <0-321>* — atur mesin slot (owner): adaptif = mode adaptif lama, normal = RTP 95, gacor = RTP 120, rtp = RTP bebas (preset: pelit=70, normal=95, adil=100, gacor=120, maks=321 = semua spin menang). Status sekarang: *${slotModeLabel(cf)}*. Tanpa argumen menampilkan status. Non-owner tidak dibalas.
🏛️ *.kirimbansos <jumlah>* — kirim saldo ke semua pemain terdaftar tanpa pemberitahuan, pemain yang tercatat main slot dilewati (owner). Non-owner tidak dibalas.`,
  },
  cmds: Object.keys(HANDLERS),
  run: (c) => HANDLERS[c.cmd](c),
}
}
