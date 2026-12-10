// modul/announcement/index.js — broadcast pengumuman ke semua grup di conf.groups (khusus owner asli)
const DELAY_MIN = 4000
const DELAY_MAX = 8000
const TEXT_MAX = 4000

module.exports = (api) => {
  let active = null // { cancel, total, sent, failed:[], jid } selama broadcast berjalan
  let stopAll = false // diset saat shutdown

  const ownerJid = () => {
    const o = api.OWNER_IDS[0]
    if (!o) return null
    return o === api.OWNER_LID ? `${o}@lid` : `${o}@s.whatsapp.net`
  }

  const nap = async (ms) => {
    const end = Date.now() + ms
    while (Date.now() < end) {
      if (!active || active.cancel || stopAll) return
      await api.sleep(Math.min(500, end - Date.now()))
    }
  }

  async function groupName(sock, gid) {
    try {
      const meta = await Promise.race([sock.groupMetadata(gid), api.sleep(5000).then(() => null)])
      if (meta?.subject) return meta.subject
    } catch {}
    return null
  }

  async function broadcast(state, groups, text, replyJid) {
    try {
      for (let i = 0; i < groups.length; i++) {
        if (state.cancel || stopAll) break
        const gid = groups[i]
        const sock = api.getSock() // socket terbaru tiap pengiriman (bisa berganti saat reconnect)
        try {
          if (!sock) throw new Error('bot sedang tidak tersambung')
          await sock.sendMessage(gid, { text })
          state.sent++
          api.log(`📢 pengumuman terkirim ke ${gid} (${state.sent}/${groups.length})`)
        } catch (e) {
          const why = String(e.message || e).split('\n')[0]
          const name = sock ? await groupName(sock, gid) : null
          state.failed.push({ gid, name, why })
          api.log(`⚠️ pengumuman gagal ke ${gid}: ${why}`) // grup TIDAK dihapus dari conf.groups
        }
        if (i < groups.length - 1) await nap(api.rand(DELAY_MIN, DELAY_MAX))
      }
    } catch (e) {
      api.log(`❌ pengumuman: ${String(e.message || e).split('\n')[0]}`)
    }
    const belum = groups.length - state.sent - state.failed.length
    const status = stopAll ? 'dihentikan (bot dimatikan)' : state.cancel ? 'dibatalkan' : 'selesai'
    let rep = `📢 *LAPORAN PENGUMUMAN* (${status})\n${api.THIN}\n✅ Berhasil: ${state.sent}\n❌ Gagal: ${state.failed.length}\n⏸️ Belum terkirim: ${belum}`
    if (state.failed.length) rep += `\n${api.THIN}\nGrup gagal:\n` + state.failed.map((f, i) => `${i + 1}. ${f.name ? `${f.name} (${f.gid})` : f.gid} — ${f.why}`).join('\n')
    active = null
    if (stopAll) return // proses sedang mati, tidak ada gunanya mengirim
    const target = replyJid || ownerJid()
    const sock = api.getSock()
    if (!target || !sock) { api.log(`ℹ️ ${rep.replace(/\n/g, ' | ')}`); return }
    try { await sock.sendMessage(target, { text: rep }) }
    catch (e) { api.log(`⚠️ laporan pengumuman gagal dikirim: ${String(e.message || e).split('\n')[0]}`) }
  }

  async function run(c) {
    const { realOwner, text, first, isGroup, jid, reply } = c
    if (!realOwner) return reply('❌ Khusus owner asli.')
    const raw = api.rawArg(text, first) // teks mentah: baris baru tetap utuh
    if (!raw) return reply('📢 Gunakan: *.announcement <teks>* (boleh beberapa baris)\n*.announcement stop* — batalkan pengumuman yang sedang berjalan')
    if (raw.toLowerCase() === 'stop') {
      if (!active) return reply('ℹ️ Tidak ada pengumuman yang sedang berjalan.')
      active.cancel = true
      return reply('🛑 Pengumuman dibatalkan. Laporan akhir akan dikirim sebentar lagi.')
    }
    if (active) return reply('❌ Masih ada pengumuman yang sedang dikirim. Tunggu selesai atau ketik *.announcement stop*.')
    if (raw.length > TEXT_MAX) return reply(`❌ Teks terlalu panjang (maksimal ${TEXT_MAX} karakter).`)
    const groups = [...new Set(api.loadConf().groups || [])]
    if (!groups.length) return reply('ℹ️ Tidak ada grup aktif untuk dikirimi pengumuman.')
    const state = { cancel: false, sent: 0, failed: [] }
    active = state
    const body = `📢 *PENGUMUMAN*\n${api.THIN}\n${raw}`
    const estMin = Math.max(1, Math.round((groups.length * (DELAY_MIN + DELAY_MAX) / 2) / 60000))
    api.log(`📢 pengumuman dimulai: ${groups.length} grup`)
    // Laporan ke DM owner utama; kalau perintah dijalankan dari DM, laporan dikirim di chat itu
    broadcast(state, groups, body, isGroup ? null : jid).catch((e) => { active = null; api.log(`❌ pengumuman: ${String(e.message || e).split('\n')[0]}`) })
    return reply(`✅ Pengumuman dikirim di background ke ${groups.length} grup (jeda 4-8 detik antar grup, perkiraan ±${estMin} menit).\nBot tetap bisa dipakai. *.announcement stop* untuk membatalkan; laporan akhir dikirim ke ${isGroup ? 'DM owner' : 'chat ini'}.`)
  }

  return {
    name: 'announcement',
    menuOrder: 50,
    menus: {
      pengaturan: `▸ *.announcement <teks>* — pengumuman ke semua grup aktif (owner asli)
▸ *.announcement stop* — batalkan`,
    },
    cmds: ['.announcement'],
    run,
    flush: () => { stopAll = true; if (active) active.cancel = true },
    _sim: { active: () => active },
  }
}
