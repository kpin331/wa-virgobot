// modul/_inti/balasan.js — mesin inti, di-require langsung oleh virgobot8.js (bukan modul perintah).
// core.X = fungsi/variabel milik file lain, dibaca saat dipakai.

module.exports = (core) => {
// Balasan atas pesan pilihan (gender .daftar, bansos .slot, pilihan .gacha, persetujuan .pinjol, verifikasi .vasektomi dan .jualorgan)
async function playerReply(c, gKey) {
  const { sock, jid, from, text, reply } = c
  const entry = core.gamePending.get(gKey)
  if (!entry) return
  const pick = text.trim()
  const finish = (note) => {
    clearTimeout(entry.timer)
    core.gamePending.delete(gKey)
    if (note) core.gameEdit(sock, jid, entry.key, note)
  }
  try {
    if (entry.type === 'gendertext') {
      const g = pick.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()
      if (!g || /\n/.test(text.trim()) || g.length > core.GENDER_CUSTOM_MAX) {
        return reply(`❌ Gender custom harus 1–${core.GENDER_CUSTOM_MAX} karakter dalam satu baris. Balas pesan tadi lagi.`)
      }
      finish('✅ Dipilih: custom')
      return await finishRegister(c, entry.data, g)
    }
    const valid = entry.type === 'gender' ? ['1', '2', '3'] : ['1', '2']
    if (!valid.includes(pick)) {
      if (core.canNotify(`gamehint:${from}`, 10000)) await reply(`Balas *pesan pilihan tadi* dengan angka ${valid.join(', ')}.`)
      return
    }
    if (entry.type === 'gender') {
      if (pick === '3') {
        finish('✅ Dipilih: custom')
        return await core.gameAsk(c, 'gendertext', entry.data, core.GENDER_CUSTOM_TEXT)
      }
      finish(`✅ Dipilih: ${pick === '1' ? 'Cowok' : 'Cewek'}`)
      return await finishRegister(c, entry.data, pick === '1' ? 'Cowok' : 'Cewek')
    }
    if (entry.type === 'bansos') {
      if (pick === '2') { finish('❎ Dibatalkan'); return await reply('Keputusan bijak. Bansosmu aman. 🙏') }
      finish('✅ Dipilih: lanjut')
      const key = entry.data.userKey
      if (!core.userData[key]) return await reply('❌ Data pemain tidak ditemukan.')
      const j = core.judolEnsure(key)
      if (j.sudahmati) return await reply(core.DEAD_TEXT.slot)
      j.bansos = true
      core.judolSave()
      core.log(`🎰 ${key} menyetujui peringatan bansos`)
      const bet = entry.data.all ? core.userData[key].wallet : entry.data.bet // all in: pakai saldo terbaru saat konfirmasi
      if (entry.data.all && bet < core.SLOT_MIN_BET) return await reply(`❌ Saldo tidak cukup untuk all in. Taruhan minimal ${core.rp(core.SLOT_MIN_BET)}, saldo kamu ${core.rp(bet)}.`)
      const res = core.slotExecute(key, bet)
      if (res.error) return await reply(core.slotReplyError(res))
      core.log(`🎰 .slot ${key} taruhan ${bet}${entry.data.all ? ' (all in)' : ''} -> ${res.outcome}`)
      return await reply(core.slotText(res))
    }
    if (entry.type === 'bansosflag') {
      const onResult = typeof entry.data?.onResult === 'function' ? entry.data.onResult : null
      if (onResult) entry.data.onResult = null
      if (pick === '2') {
        finish('❎ Dibatalkan')
        if (onResult) return await onResult(false)
        return await reply('Keputusan bijak. Bansosmu aman. 🙏')
      }
      finish('✅ Dipilih: lanjut')
      const key = entry.data.userKey
      if (!core.userData[key]) return await reply('❌ Data pemain tidak ditemukan.')
      const j = core.judolEnsure(key)
      if (j.sudahmati) return await reply(core.DEAD_TEXT.taruhan)
      j.bansos = true
      core.judolSave()
      core.log(`🎰 ${key} menyetujui peringatan bansos (game)`)
      if (onResult) return await onResult(true)
      return await reply('🚨 Kamu *masuk database*. Bansos tidak akan cair untukmu.\nUlangi perintah taruhan tadi kalau tetap mau main.')
    }
    if (entry.type === 'gacha') {
      const fn = core.gachaGo
      if (!fn) return await reply('❌ Gacha sedang tidak tersedia.')
      const d = entry.data || {}
      if (d.count === 1 || d.count === 10) {
        if (pick === '2') { finish('❎ Dibatalkan'); return await reply('Gacha dibatalkan. Saldo aman. 🙏') }
        finish(`✅ Dipilih: lanjut ${d.count}x`)
        return await fn(c, d, d.count)
      }
      const count = pick === '1' ? 1 : 10
      finish(`✅ Dipilih: ${count}x`)
      return await fn(c, d, count)
    }
    if (entry.type === 'pinjol') {
      if (pick === '2') { finish('❎ Dibatalkan'); return await reply('Kamu menutup aplikasi pinjol. Dompetmu selamat... untuk sekarang.') }
      finish('✅ Dipilih: ajukan')
      const res = core.pinjolAmbil(entry.data.userKey, entry.data.amount)
      if (res.error === 'dead') return await reply(core.DEAD_TEXT.pinjol)
      if (res.error === 'none') return await reply('❌ Data pemain tidak ditemukan.')
      if (res.error) return await reply(core.pinjolErrorText(res.q) + core.pinjolTail(res.pr))
      core.log(`💳 .pinjol ${entry.data.userKey} ${entry.data.amount} -> cair ${res.cair}${res.lama ? ` (gabung utang lama ${res.lama})` : ''}`)
      return await reply(core.pinjolCairText(res) + core.pinjolTail(res.pr))
    }
    if (entry.type === 'vasektomi') {
      if (pick === '2') { finish('❎ Dibatalkan'); return await reply('Kamu pulang dari kantor gubernur. Masa depanmu aman.') }
      finish('✅ Dipilih: yakin')
      const res = core.vasektomiExecute(entry.data.userKey)
      if (res.error === 'dead') return await reply(core.DEAD_TEXT.vasektomi)
      if (res.error === 'sudah') return await reply(core.VASEKTOMI_SUDAH_TEXT)
      if (res.error) return await reply('❌ Data pemain tidak ditemukan.')
      core.log(`🏛️ .vasektomi ${entry.data.userKey}`)
      return await reply(`🏛️ *PROGRAM KB GUBERNUR*\nKamu datang ke kantor gubernur untuk vasektomi. Pak Gubernur menyalami, berfoto untuk baliho, lalu menyerahkan amplop.\n\n💰 Bonus *${core.rp(core.VASEKTOMI_BONUS)}* masuk ke wallet.\nSaldo: ${core.rp(res.balance)}`)
    }
    if (entry.type === 'organ1') {
      if (pick === '2') { finish('❎ Dibatalkan'); return await reply('Kamu pergi dari gang gelap itu. Kali ini.') }
      finish('✅ Dipilih: lanjut')
      return await core.gameAsk(c, 'organ2', entry.data, core.ORGAN_TEXT_2)
    }
    if (entry.type === 'organ2') {
      if (pick === '2') { finish('❎ Dibatalkan'); return await reply('Kamu pergi dari gang gelap itu. Kali ini.') }
      finish('✅ Dipilih: jual')
      const res = core.organResolve(entry.data.userKey)
      if (res.error === 'dead') return await reply(core.DEAD_TEXT.jualorgan)
      if (res.error) return await reply('🏥 Tidak ada lagi organ yang tersisa untuk dijual.')
      core.log(`🏥 .jualorgan ${entry.data.userKey} -> ${res.dead ? 'meninggal' : 'selamat'}`)
      if (res.dead) return await reply('🔪 Kamu menjual organmu ke tempat ilegal dan sayang kamu tidak selamat.\n☠️ Slot tidak lagi bisa kamu mainkan.')
      return await reply(`🏥 Kamu menjual organmu ke tempat ilegal dan ajaibnya kamu selamat!\n💰 Kamu menerima *${core.rp(core.ORGAN_PRIZE)}*.\nSaldo: ${core.rp(res.balance)}`)
    }
  } catch (e) {
    core.log(`❌ balasan pilihan gagal: ${String(e.message).split('\n')[0]}`)
    await reply('❌ Terjadi kesalahan, coba lagi sebentar lagi.').catch(() => {})
  }
}
async function finishRegister(c, d, gender) {
  const r = core.registerPlayer(c.from, d, gender)
  if (r.error === 'sudah') return c.reply('ℹ️ Kamu sudah terdaftar.')
  if (r.error === 'nomor') return c.reply('❌ Nomor itu sudah terdaftar atas akun lain.')
  core.log(`👤 .daftar ${r.key} (${d.nomor || 'tanpa nomor'}) gender ${gender}`)
  return c.reply(core.registerDone(r.rec))
}

return { playerReply, finishRegister }
}
