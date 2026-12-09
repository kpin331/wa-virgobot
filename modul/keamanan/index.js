// modul/keamanan/index.js — Keamanan & akses: anti telepon, anti link, mode privat, blacklist, testowner
// Dipindahkan dari virgobot8.js tanpa perubahan perilaku. Modul ini dimuat otomatis oleh loader (folder modul/).
// "direct": perintah dijalankan langsung dengan konteks lengkap (sock, msg, m, jid, isGroup, isOwner, realOwner, from, text, first, arg, cmd,
// send, reply, react, submit, cutNotice) dan galatnya ditangani sama seperti perintah inti. Fungsi/variabel inti diambil lewat api.core.

module.exports = (api) => {
  const core = api.core

  // .antitlp
  async function cmd_antitlp(mctx) {
    const { arg, from, isOwner, reply } = mctx
    const { loadConf, log, saveConf } = core
    if (!isOwner) return reply('❌ Khusus owner.')
    const c = loadConf()
    const v = arg.toLowerCase()
    if (v !== 'on' && v !== 'off') return reply(`Status .antitlp: *${c.antiTelepon === true ? 'aktif' : 'nonaktif'}*\nGunakan: *.antitlp on* atau *.antitlp off*`)
    c.antiTelepon = v === 'on'; saveConf(c)
    log(`📵 .antitlp ${v} oleh ${from}`)
    return reply(v === 'on' ? '✅ Anti telepon aktif. Telepon dan video call yang masuk akan ditolak otomatis.' : '✅ Anti telepon dinonaktifkan.')
  }

  // .antilink
  async function cmd_antilink(mctx) {
    const { arg, cmd, from, isGroup, isOwner, jid, msg, reply, sock } = mctx
    const { GROUP_ONLY_TEXT, botIds, findParticipant, getMeta, isAdminP, loadConf, log, saveConf, senderIds } = core
    if (!isGroup) return reply(GROUP_ONLY_TEXT)
    let meta = null
    try { meta = await getMeta(sock, jid) } catch (e) { log(`⚠️ ${cmd}: ${e.message}`) }
    if (!isOwner) {
      if (!meta) return reply('❌ Data grup tidak bisa diambil, coba lagi.')
      if (!isAdminP(findParticipant(meta, senderIds(msg)))) return reply('❌ Khusus admin grup/owner.')
    }
    const v = arg.toLowerCase() === 'of' ? 'off' : arg.toLowerCase()
    const c = loadConf()
    const list = c.antiLink || []
    if (v !== 'on' && v !== 'off') return reply(`Status .antilink: *${list.includes(jid) ? 'aktif' : 'nonaktif'}*\nGunakan: *.antilink on* atau *.antilink off*`)
    c.antiLink = list.filter((g) => g !== jid)
    if (v === 'on') c.antiLink.push(jid)
    saveConf(c)
    log(`🔗 .antilink ${v} di ${jid} oleh ${from}`)
    if (v === 'off') return reply('✅ Anti link dinonaktifkan.')
    const botAdmin = meta && isAdminP(findParticipant(meta, botIds(sock)))
    return reply('✅ Anti link aktif. Pesan berisi link dari member akan dihapus.' + (meta && !botAdmin ? '\nℹ️ Jadikan bot sebagai admin grup agar dapat menghapus pesan.' : ''))
  }

  // .privatebot
  async function cmd_privatebot(mctx) {
    const { arg, from, realOwner, reply } = mctx
    const { loadConf, log, saveConf } = core
    if (!realOwner) return reply('❌ Khusus owner asli.')
    const c = loadConf()
    const v = arg.toLowerCase()
    if (v === 'on' || v === 'off') {
      const want = v === 'on'
      if (c.privateBot === want) {
        return reply(want
          ? 'ℹ️ Bot sudah dalam mode privat (aktif). Tidak ada yang diubah.'
          : 'ℹ️ Mode privat sudah nonaktif. Tidak ada yang diubah.')
      }
      c.privateBot = want
      saveConf(c)
      log(`🔒 .privatebot ${v} oleh ${from}`)
      return reply(v === 'on'
        ? '✅ Mode privat aktif. Selain owner (termasuk owner sementara), semua chat diabaikan.'
        : '✅ Mode privat dimatikan. Bot membalas seperti biasa.')
    }
    return reply(`Status .privatebot: *${c.privateBot ? 'aktif' : 'nonaktif'}*\nGunakan: *.privatebot on* atau *.privatebot off*`)
  }

  // .testowner
  async function cmd_testowner(mctx) {
    const { arg, from, m, realOwner, reply } = mctx
    const { addTestOwners, collectTestOwnerIds, log } = core
    if (!realOwner) return reply('❌ Khusus owner asli. Owner sementara tidak bisa mengangkat owner lain.')
    const bctx = m.extendedTextMessage?.contextInfo
    const targets = collectTestOwnerIds(arg, bctx)
    if (!targets.length) {
      return reply('Gunakan: *.testowner <nomor>*\nContoh: .testowner 6281234567890\n\nBoleh tag atau balas pesannya. Di grup, tag orangnya supaya ID grupnya ikut tersimpan.\nHak ini hilang saat bot dimatikan, dan tidak mencakup *.testowner* serta *.privatebot*.')
    }
    addTestOwners(targets)
    log(`🧪 .testowner oleh ${from}: ${targets.join(', ')}`)
    return reply(
      `✅ Owner sementara (${targets.length}):\n${targets.map((n) => `• ${n}`).join('\n')}\n\n` +
      `ℹ️ Hilang saat bot dimatikan. Tidak bisa memakai *.testowner* dan *.privatebot*.`
    )
  }

  // .blacklist .unblacklist
  async function cmd_blacklist(mctx) {
    const { arg, cmd, isOwner, m, reply, sock } = mctx
    const { collectTargets, loadConf, log, protectedReason, saveConf, setBlacklist } = core
    if (!isOwner) return reply('❌ Khusus owner.')
    const bctx = m.extendedTextMessage?.contextInfo
    const targets = collectTargets(arg, bctx)
    if (!targets.length) {
      return reply(
        `Gunakan: *${cmd} <nomor>*\n` +
        `Contoh: ${cmd} 6281234567890\n\n` +
        `• Tulis nomor tanpa spasi (08xxx otomatis jadi 628xxx)\n` +
        `• Boleh banyak nomor, pisahkan dengan koma\n` +
        `• Atau tag orangnya / balas pesannya dengan ${cmd}`
      )
    }
    const c = loadConf()
    const bl = new Set(c.blacklist.map((x) => String(x).replace(/\D/g, '')).filter(Boolean))
    const done = []; const skipped = []; let protectedHit = false
    for (const n of targets) {
      if (cmd === '.blacklist') {
        const why = protectedReason(sock, n)
        if (why) { skipped.push(`${n} (${why} tidak bisa di-blacklist)`); protectedHit = true; continue }
        if (bl.has(n)) { skipped.push(`${n} (sudah diblokir)`); continue }
        bl.add(n); done.push(n)
      } else {
        if (!bl.has(n)) { skipped.push(`${n} (tidak ada di daftar)`); continue }
        bl.delete(n); done.push(n)
      }
    }
    c.blacklist = [...bl]
    saveConf(c)
    setBlacklist(c.blacklist)
    log(`🚫 ${cmd}: berhasil [${done.join(', ')}] dilewati [${skipped.join(', ')}]`)

    let out = ''
    if (done.length) out += `${cmd === '.blacklist' ? '🚫 Diblokir' : '♻️ Dibuka blokirnya'}:\n${done.map((n) => `• ${n}`).join('\n')}`
    if (skipped.length) out += `${out ? '\n\n' : ''}⚠️ Dilewati:\n${skipped.map((n) => `• ${n}`).join('\n')}`
    if (protectedHit) out += `${out ? '\n\n' : ''}🛡️ Owner, owner sementara, dan bot sendiri tidak bisa di-blacklist.`
    if (cmd === '.blacklist' && done.length) {
      out += `\n\nℹ️ Blacklist juga dapat dilakukan dengan reply pesan target.`
    }
    return reply(out)
  }

  // .listblacklist
  async function cmd_listblacklist(mctx) {
    const { isOwner, reply } = mctx
    const { THIN, loadConf } = core
    if (!isOwner) return reply('❌ Khusus owner.')
    const list = loadConf().blacklist
    if (!list.length) return reply('📃 Daftar blacklist kosong.')
    return reply(`📃 *DAFTAR BLACKLIST* (${list.length})\n${THIN}\n` + list.map((n, i) => `${i + 1}. ${n}`).join('\n'))
  }

  const HANDLERS = {
    '.antitlp': cmd_antitlp,
    '.antilink': cmd_antilink,
    '.privatebot': cmd_privatebot,
    '.testowner': cmd_testowner,
    '.blacklist': cmd_blacklist,
    '.unblacklist': cmd_blacklist,
    '.listblacklist': cmd_listblacklist,
  }

  return {
    name: 'keamanan',
    menuOrder: 20,
    menus: {
      grup: `▸ *.antilink on/off* — hapus otomatis pesan berisi link (admin)`,
      pengaturan: `▸ *.blacklist <nomor>* — blokir pengguna (owner)
▸ *.unblacklist <nomor>* — buka blokir (owner)
▸ *.listblacklist* — daftar blokir (owner)
▸ *.antitlp on/off* — tolak telepon & video call (owner)
▸ *.privatebot on/off* — hanya balas owner (owner asli)
▸ *.testowner <nomor>* — owner sementara sampai bot mati (owner asli)`,
    },
    direct: true,
    cmds: Object.keys(HANDLERS),
    run: (mctx) => HANDLERS[mctx.cmd](mctx),
  }
}
