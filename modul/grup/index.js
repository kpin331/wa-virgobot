// modul/grup/index.js — Perintah grup: .listadmin .infogc .getppgc .setgambarsm .hidetag .kick .setppgc .setnamagc .setdeskripsigc .sambutmember .getpp .tambahkegrup
// Dipindahkan dari virgobot8.js tanpa perubahan perilaku. Modul ini dimuat otomatis oleh loader (folder modul/).
// "direct": perintah dijalankan langsung dengan konteks lengkap (sock, msg, m, jid, isGroup, isOwner, realOwner, from, text, first, arg, cmd,
// send, reply, react, submit, cutNotice) dan galatnya ditangani sama seperti perintah inti. Fungsi/variabel inti diambil lewat api.core.
const { downloadMediaMessage } = require('@whiskeysockets/baileys')

module.exports = (api) => {
  const core = api.core

  // .listadmin
  async function cmd_listadmin(mctx) {
    const { isGroup, jid, msg, reply, send, sock } = mctx
    const { GROUP_ONLY_TEXT, THIN, getMeta, isAdminP, log, num, participantNums, pushNames } = core
    if (!isGroup) return reply(GROUP_ONLY_TEXT)
    try {
      const meta = await getMeta(sock, jid)
      const admins = (meta.participants || []).filter(isAdminP)
      if (!admins.length) return reply('ℹ️ Tidak ada admin yang terdata di grup ini.')
      const lines = admins.map((p, i) => {
        const pn = [p.phoneNumber, p.jid, p.id].filter(Boolean).find((j) => String(j).endsWith('@s.whatsapp.net'))
        const phone = pn ? `+${num(pn)}` : ''
        const name = participantNums(p).map((n) => pushNames.get(n)).find(Boolean) || ''
        return `${i + 1}. ${name && phone ? `${name} (${phone})` : name || phone || 'Admin (nomor disembunyikan)'}`
      })
      log(`🛡️ .listadmin di ${jid}: ${admins.length} admin`)
      return send({ text: `🛡️ *ADMIN ${meta.subject}* (${admins.length})\n${THIN}\n${lines.join('\n')}`, mentions: [] }, { quoted: msg })
    } catch (e) {
      log(`❌ .listadmin: ${String(e.message).split('\n')[0]}`)
      return reply('❌ Daftar admin tidak bisa diambil.')
    }
  }

  // .infogc
  async function cmd_infogc(mctx) {
    const { jid, msg, reply, send, sock } = mctx
    const { THIN, getMeta, isAdminP, log } = core
    try {
      const meta = await getMeta(sock, jid)
      const members = meta.participants || []
      const desc = String(meta.desc || '').trim()
      return send({
        text: `ℹ️ *INFO GRUP*\n${THIN}\n🏷️ Nama: ${meta.subject}\n👥 Member: ${members.length}\n🛡️ Admin: ${members.filter(isAdminP).length}` +
          (desc ? `\n📝 Deskripsi:\n${desc}` : ''),
        mentions: [],
      }, { quoted: msg })
    } catch (e) {
      log(`❌ .infogc: ${e.message}`)
      return reply('❌ Info grup tidak bisa diambil.')
    }
  }

  // .getppgc
  async function cmd_getppgc(mctx) {
    const { jid, msg, reply, send, sock } = mctx
    const { fetchImageBuffer, log } = core
    try {
      const url = await sock.profilePictureUrl(jid, 'image')
      if (!url) throw new Error('tidak ada foto')
      const buf = await fetchImageBuffer(url)
      return await send({ image: buf, caption: '📸 Foto profil grup' }, { quoted: msg })
    } catch (e) {
      log(`❌ .getppgc: ${e.message}`)
      return reply('❌ Grup ini tidak punya foto profil.')
    }
  }

  // .setgambarsm
  async function cmd_setgambarsm(mctx) {
    const { arg, cmd, from, isGroup, isOwner, jid, msg, reply, sock } = mctx
    const { GROUP_ONLY_TEXT, findParticipant, getMeta, getWelcome, isAdminP, loadConf, log, saveConf, senderIds } = core
    if (!isGroup) return reply(GROUP_ONLY_TEXT)
    let meta = null
    try { meta = await getMeta(sock, jid) } catch (e) { log(`⚠️ ${cmd}: ${e.message}`) }
    if (!isOwner) {
      if (!meta) return reply('❌ Data grup tidak bisa diambil, coba lagi.')
      if (!isAdminP(findParticipant(meta, senderIds(msg)))) return reply('❌ Khusus admin grup/owner.')
    }
    const v = arg.toLowerCase()
    const c = loadConf()
    const cur = getWelcome(c, jid)
    if (v !== 'pp' && v !== 'custom') {
      return reply(`Gambar sambutan saat ini: *${cur.gambar === 'pp' ? 'pp' : 'custom'}*\n\nGunakan: *.setgambarsm pp* (foto profil member baru) atau *.setgambarsm custom* (gambar bawaan)`)
    }
    cur.gambar = v
    c.sambutMember = { ...c.sambutMember, [jid]: cur }
    saveConf(c)
    log(`🖼️ .setgambarsm ${v} di ${jid} oleh ${from}`)
    if (v === 'pp') return reply('✅ Gambar sambutan memakai foto profil member baru.\nℹ️ Jika foto profil tidak ada atau disembunyikan, gambar custom yang dipakai.')
    return reply('✅ Gambar sambutan memakai gambar custom.')
  }

  // .hidetag .kick .setppgc .setnamagc .setdeskripsigc .sambutmember
  async function cmd_hidetag(mctx) {
    const { arg, cmd, first, from, isOwner, jid, m, msg, react, reply, send, sock, submit, text } = mctx
    const { OWNER_IDS, PHONE, botIds, findParticipant, getMeta, getWelcome, isAdminP, loadConf, log, num, participantNums, rawArg, resolveMedia, saveConf, senderIds, withTimeout } = core
    let meta = null
    try { meta = await getMeta(sock, jid) } catch (e) { log(`⚠️ ${cmd}: ${e.message}`) }
    if (!isOwner) {
      if (!meta) return reply('❌ Data grup tidak bisa diambil, coba lagi.')
      if (!isAdminP(findParticipant(meta, senderIds(msg)))) return reply('❌ Khusus admin grup/owner.')
    }

    if (cmd === '.sambutmember') {
      const value = rawArg(text, first)
      const c = loadConf()
      const cur = getWelcome(c, jid)
      if (!value) {
        return reply(`Status sambutan: *${cur.status}*\nPesan custom: ${cur.pesanCustom || '(kosong)'}\n\nGunakan: *.sambutmember aktif/nonaktif* atau *.sambutmember <pesan>*`)
      }
      const v = value.toLowerCase()
      const isStatus = v === 'aktif' || v === 'nonaktif'
      if (isStatus) cur.status = v; else cur.pesanCustom = value
      c.sambutMember = { ...c.sambutMember, [jid]: cur }
      saveConf(c)
      if (isStatus) return reply(`✅ Sambutan member ${v === 'aktif' ? 'diaktifkan' : 'dinonaktifkan'}.`)
      return reply(`✅ Pesan sambutan disimpan.${cur.status === 'aktif' ? '' : '\nℹ️ Status masih nonaktif. Ketik *.sambutmember aktif*.'}`)
    }

    if (!meta) return reply('❌ Data grup tidak bisa diambil, coba lagi.')

    if (cmd === '.hidetag') {
      const pesan = rawArg(text, first)
      if (!pesan) return reply('Gunakan: .hidetag <pesan>')
      const mentions = (meta.participants || []).map((p) => p?.id).filter(Boolean)
      return send({ text: pesan, mentions })
    }

    if (cmd === '.kick') {
      const ctx = m.extendedTextMessage?.contextInfo
      const tags = ctx?.mentionedJid || []
      if (tags.length > 1) return reply('❌ Maksimal satu target per perintah.')
      const target = tags[0] || (ctx?.quotedMessage ? ctx.participant : null)
      if (!target) return reply('Gunakan: *.kick @user*, atau balas pesan orangnya dengan *.kick*')
      const p = findParticipant(meta, [target])
      const nums = [num(target), ...participantNums(p)]
      const isBotTarget = nums.includes(PHONE) || botIds(sock).some((j) => j && nums.includes(num(j)))
      if (isBotTarget) {
        try {
          log(`🚪 .kick bot sendiri dari ${jid} oleh ${from}`)
          await send({ text: '👋 Bot keluar dari grup.' }, { quoted: msg }).catch(() => {})
          await withTimeout(sock.groupLeave(jid), 15000, 'Keluar grup')
          return
        } catch (e) {
          log(`❌ .kick (bot): ${e.message}`)
          return reply('❌ Gagal mengeluarkan bot: ' + e.message.split('\n')[0])
        }
      }
      if (!isAdminP(findParticipant(meta, botIds(sock)))) return reply('❌ Bot harus jadi admin grup dulu.')
      if (nums.some((n) => OWNER_IDS.includes(n))) return reply('❌ Tidak bisa mengeluarkan owner.')
      if (!p) return reply('❌ Target tidak ada di grup ini.')
      if (isAdminP(p)) return reply('❌ Tidak bisa mengeluarkan admin grup.')
      try {
        const res = await sock.groupParticipantsUpdate(jid, [p.id], 'remove')
        const status = res?.[0]?.status
        if (status && String(status) !== '200') throw new Error(`ditolak WhatsApp (kode ${status})`)
        log(`🚪 .kick ${num(p.id)} oleh ${from}`)
        return send({ text: `✅ @${num(p.id)} dikeluarkan dari grup.`, mentions: [p.id] }, { quoted: msg })
      } catch (e) {
        log(`❌ .kick: ${e.message}`)
        return reply('❌ Gagal mengeluarkan: ' + e.message.split('\n')[0])
      }
    }

    if (!isAdminP(findParticipant(meta, botIds(sock)))) return reply('❌ Bot harus jadi admin grup dulu.')

    if (cmd === '.setnamagc' || cmd === '.setdeskripsigc') {
      const isName = cmd === '.setnamagc'
      const label = isName ? 'Nama' : 'Deskripsi'
      const value = isName ? arg : rawArg(text, first)
      if (!value) return reply(`Gunakan: *${cmd} <${label.toLowerCase()} baru>*`)
      if (isName && value.length > 100) return reply('❌ Nama grup maksimal 100 karakter.')
      try {
        if (isName) await sock.groupUpdateSubject(jid, value)
        else await sock.groupUpdateDescription(jid, value)
        log(`⚙️ ${cmd} oleh ${from}`)
        return reply(`✅ ${label} grup diganti.`)
      } catch (e) {
        log(`❌ ${cmd}: ${e.message}`)
        return reply(`❌ Gagal mengganti ${label.toLowerCase()} grup: ` + e.message.split('\n')[0])
      }
    }

    // .setppgc
    const found = resolveMedia(msg, m)
    if (!found || found.isVideo) return reply('Kirim gambar dengan caption *.setppgc*, atau balas gambar dengan *.setppgc*')
    return submit(async () => {
      try {
        const buf = await downloadMediaMessage(found.target, 'buffer', {}, { reuploadRequest: sock.updateMediaMessage })
        await sock.updateProfilePicture(jid, buf)
        await reply('✅ Foto profil grup diganti.')
      } catch (e) {
        log(`❌ .setppgc: ${e.message.split('\n')[0]}`)
        await reply('❌ Gagal mengganti foto grup: ' + e.message.split('\n')[0]).catch(() => {})
      } finally { await react('') }
    })
  }

  // .getpp
  async function cmd_getpp(mctx) {
    const { from, isOwner, m, msg, reply, send, sock } = mctx
    const { canNotify, fetchImageBuffer, log, num } = core
    if (!isOwner && !canNotify(`getpp:${from}`, 10000)) return
    const tags = (m.extendedTextMessage?.contextInfo?.mentionedJid || []).slice(0, 3)
    if (!tags.length) return reply('Tag orangnya: *.getpp @user*')
    for (const t of tags) {
      const who = num(t)
      try {
        const url = await sock.profilePictureUrl(t, 'image')
        if (!url) throw new Error('tidak ada foto')
        const buf = await fetchImageBuffer(url)
        await send({ image: buf, caption: `📸 Foto profil @${who}`, mentions: [t] }, { quoted: msg })
        log(`✅ .getpp ${who}`)
      } catch (e) {
        log(`❌ .getpp ${who} gagal: ${e.message.split('\n')[0]}`)
        await send({ text: `❌ Foto profil @${who} tidak bisa diambil (disembunyikan atau tidak ada foto).`, mentions: [t] }, { quoted: msg }).catch(() => {})
      }
    }
    return
  }

  // .tambahkegrup <link>
  async function cmd_tambahkegrup(mctx) {
    const { first, from, isOwner, m, reply, sock, text } = mctx
    const { getMeta, loadConf, log, rawArg, unwrapDoc, withTimeout } = core
    if (!isOwner) return reply('❌ Khusus owner.')
    const qm = unwrapDoc(m.extendedTextMessage?.contextInfo?.quotedMessage)
    const qText = qm?.conversation || qm?.extendedTextMessage?.text || qm?.imageMessage?.caption || qm?.videoMessage?.caption || ''
    const src = rawArg(text, first) || qText.trim()
    const match = src.match(/(?:https?:\/\/)?chat\.whatsapp\.com\/(?:invite\/)?([0-9A-Za-z_-]{10,})/i)
    if (!match) {
      return reply('Gunakan: *.tambahkegrup <link grup>*\nContoh: .tambahkegrup https://chat.whatsapp.com/AbCdEfGhIjKlMnOpQrStUv\n\nBisa juga dengan membalas pesan yang berisi link undangan grup.')
    }
    const code = match[1]
    try {
      const rawJid = await withTimeout(sock.groupAcceptInvite(code), 15000, 'Gabung grup')
      if (!rawJid) {
        log(`📩 .tambahkegrup ${code} oleh ${from}: menunggu persetujuan admin`)
        return reply('📩 Permintaan bergabung telah dikirim (grup mungkin memerlukan persetujuan admin).')
      }
      const groupJid = String(rawJid).includes('@') ? String(rawJid) : `${rawJid}@g.us`
      let subject = ''
      try { subject = (await getMeta(sock, groupJid)).subject || '' } catch {}
      const aktif = loadConf().groups.includes(groupJid)
      log(`✅ .tambahkegrup berhasil: ${groupJid}${subject ? ` (${subject})` : ''} oleh ${from}`)
      return reply(
        `✅ Bot berhasil bergabung ke grup${subject ? ` *${subject}*` : ''}.` +
        (aktif ? '' : '\nℹ️ Bot belum aktif di grup itu. Ketik *.aktif* di dalam grup untuk mengaktifkannya.')
      )
    } catch (e) {
      const status = Number(e?.output?.statusCode || e?.data?.attrs?.code)
      const msg1 = String(e?.message || '').split('\n')[0]
      log(`❌ .tambahkegrup ${code}: ${msg1} (status ${status || '?'})`)
      if (status === 409 || /conflict|already/i.test(msg1)) {
        return reply('ℹ️ Bot sudah berada di dalam grup tersebut.')
      }
      if ([400, 404, 410].includes(status) || /not-found|gone|invalid/i.test(msg1)) {
        return reply('❌ Link undangan tidak valid, sudah kedaluwarsa, atau sudah direset.')
      }
      if ([401, 403].includes(status) || /not-authorized|forbidden/i.test(msg1)) {
        return reply('❌ Bot tidak diizinkan bergabung ke grup ini (mungkin pernah dikeluarkan oleh admin).')
      }
      return reply(`❌ Gagal bergabung ke grup: ${msg1}`)
    }
  }

  const HANDLERS = {
    '.listadmin': cmd_listadmin,
    '.infogc': cmd_infogc,
    '.getppgc': cmd_getppgc,
    '.setgambarsm': cmd_setgambarsm,
    '.hidetag': cmd_hidetag,
    '.kick': cmd_hidetag,
    '.setppgc': cmd_hidetag,
    '.setnamagc': cmd_hidetag,
    '.setdeskripsigc': cmd_hidetag,
    '.sambutmember': cmd_hidetag,
    '.getpp': cmd_getpp,
    '.tambahkegrup': cmd_tambahkegrup,
  }

  return {
    name: 'grup',
    menuOrder: 10,
    menus: {
      grup: `_Info_
▸ *.infogc* — info grup
▸ *.listadmin* — daftar admin
▸ *.getppgc* — foto profil grup
▸ *.getpp @user* — foto profil orang yang ditag

_Admin_
▸ *.hidetag <pesan>* — tag semua secara tersembunyi
▸ *.kick @user* — keluarkan anggota (termasuk bot sendiri)
▸ *.setppgc* — ganti foto grup
▸ *.setnamagc <nama>* — ganti nama grup
▸ *.setdeskripsigc <teks>* — ganti deskripsi
▸ *.sambutmember aktif/nonaktif/<pesan>* — sambutan anggota baru
▸ *.setgambarsm pp/custom* — gambar sambutan`,
      pengaturan: `▸ *.tambahkegrup <link>* — masukkan bot ke grup lewat link (owner)`,
    },
    direct: true,
    cmds: Object.keys(HANDLERS),
    run: (mctx) => HANDLERS[mctx.cmd](mctx),
  }
}
