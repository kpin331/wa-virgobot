// modul/afk/index.js — Status AFK (.afk). Pengecekan AFK saat ada pesan masuk tetap di virgobot8.js (afkOnMessage).
// Dipindahkan dari virgobot8.js tanpa perubahan perilaku. Modul ini dimuat otomatis oleh loader (folder modul/).
// "direct": perintah dijalankan langsung dengan konteks lengkap (sock, msg, m, jid, isGroup, isOwner, realOwner, from, text, first, arg, cmd,
// send, reply, react, submit, cutNotice) dan galatnya ditangani sama seperti perintah inti. Fungsi/variabel inti diambil lewat api.core.

module.exports = (api) => {
  const core = api.core

  // .afk
  async function cmd_afk(mctx) {
    const { first, from, isGroup, jid, msg, reply, sock, text } = mctx
    const { AFK_REASON_MAX, afkFind, afkLoad, afkReindex, afkSave, findParticipant, getMeta, log, participantNums, rawArg, senderIds, senderNums, tsOf } = core
    const reason = rawArg(text, first).replace(/\s+/g, ' ').trim().slice(0, AFK_REASON_MAX)
    const ids = new Set(senderNums(msg))
    if (isGroup) { // di grup, ambil semua variasi ID (nomor + LID) supaya tag lewat ID mana pun tetap cocok
      try {
        const p = findParticipant(await getMeta(sock, jid), senderIds(msg))
        if (p) participantNums(p).forEach((n) => ids.add(n))
      } catch (e) { log(`⚠️ .afk: data grup tidak diambil (${String(e.message).split('\n')[0]}), memakai ID pesan saja`) }
    }
    afkLoad()
    const existing = afkFind([...ids])
    const key = existing || from
    const prev = existing ? core.afkData[existing] : null
    core.afkData[key] = {
      since: prev ? prev.since : (tsOf(msg) * 1000 || Date.now()),
      reason,
      name: String(msg.pushName || '').trim().slice(0, 40) || prev?.name || '',
      ids: [...new Set([...(prev ? prev.ids : []), ...ids, key])],
    }
    afkReindex()
    afkSave()
    log(`💤 .afk ${prev ? 'diperbarui' : 'aktif'}: ${key}${reason ? ` (${reason})` : ''}`)
    return reply(`💤 ${prev ? 'AFK diperbarui' : 'Kamu sekarang AFK'}.` + (reason ? `\n📝 Alasan: ${reason}` : '') + '\nKirim pesan apa saja untuk menandai kamu sudah kembali.')
  }

  const HANDLERS = {
    '.afk': cmd_afk,
  }

  return {
    name: 'afk',
    menuOrder: 30,
    menus: {
      grup: `▸ *.afk <alasan>* — tandai AFK, bot membalas saat kamu ditag (semua chat)`,
    },
    direct: true,
    cmds: Object.keys(HANDLERS),
    run: (mctx) => HANDLERS[mctx.cmd](mctx),
  }
}
