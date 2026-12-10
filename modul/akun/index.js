// modul/akun/index.js — dipindahkan dari virgobot8.js. Data & mesin permainan tetap di file utama (api.core).
module.exports = (api) => {
const core = api.core

const profileText = (rec, dead, isOwnerRole, key) =>
  {
  const { THIN, rp } = core
  return `👤 *PROFIL*\n${THIN}\n📛 Username: ${rec.nama || 'Pengguna'}\n⚧️ Gender: ${rec.gender}\n🎖️ Role: ${isOwnerRole ? 'Owner' : 'Anggota'}\n💰 Wallet: ${rp(rec.wallet)}\n📈 Level: ${rec.level | 0} (${rec.xp | 0} XP)\n` +
  ((key && api.gacha?.profileLine(key)) ? `${api.gacha.profileLine(key)}\n` : '') + // baris pajangan fumo (modul gacha)
  (dead ? '☠️ Status: *Almarhum*\n' : '') +
  `${THIN}\n📝 Bio:\n${rec.bio || 'Belum ada bio.'}`
}

async function fetchProfilePic(sock, jids) {
  const { fetchImageBuffer, withTimeout } = core
  for (const j of [...new Set(jids.filter(Boolean))].slice(0, 4)) {
    try {
      const url = await withTimeout(sock.profilePictureUrl(j, 'image'), 8000, 'Ambil foto profil')
      if (!url) continue
      return await withTimeout(fetchImageBuffer(url), 15000, 'Unduh foto profil')
    } catch {}
  }
  return null
}

function cleanBio(raw) {
  const lines = String(raw).replace(/\r/g, '').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trim())
  while (lines.length && !lines[0]) lines.shift()
  while (lines.length && !lines[lines.length - 1]) lines.pop()
  return lines.join('\n')
}

async function cmdDaftar(c) {
  const { DAFTAR_USAGE, GENDER_TEXT, gameAsk, normNum, playerWho, userData, userFind, userIndex } = core
  const { arg, msg, from, reply } = c
  const who = await playerWho(c)
  const have = userFind(who.ids)
  if (have) return reply(`ℹ️ Kamu sudah terdaftar sebagai *${userData[have].nama}*. Ketik *.profile* untuk melihat profilmu.`)
  const raw = String(arg || '').trim()
  let nomor = ''
  let namaCustom = ''
  if (raw) {
    // Argumen yang hanya berisi angka/simbol tetap diperlakukan sebagai nomor (perilaku lama).
    // Selain itu dianggap nickname custom, jadi .daftar <nomor> yang lama tidak berubah.
    if (/^[\d+()\s.-]+$/.test(raw)) {
      nomor = normNum(raw)
      if (!nomor) return reply(`❌ Nomor tidak valid.\n\n${DAFTAR_USAGE}`)
      if (who.phones.length && !who.phones.includes(nomor)) return reply('❌ Nomor yang kamu tulis tidak cocok dengan nomor WhatsApp kamu.\nTulis nomormu sendiri, atau ketik *.daftar* saja tanpa nomor.')
    } else {
      // karakter format WhatsApp (* ~ `) dibuang supaya nickname tidak merusak tampilan pesan bot
      namaCustom = raw.replace(/[\u0000-\u001f\u007f*~`]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40)
      if (!namaCustom) return reply(`❌ Nama tidak valid.\n\n${DAFTAR_USAGE}`)
    }
  }
  if (!nomor && who.phones.length) nomor = who.phones[0]
  if (nomor && userIndex.has(nomor)) return reply('❌ Nomor itu sudah terdaftar atas akun lain.')
  const nama = namaCustom || String(msg.pushName || '').trim().slice(0, 40) || `Pengguna ${(nomor || from).slice(-4)}`
  const ids = [...new Set([...who.ids, nomor].filter(Boolean))]
  return gameAsk(c, 'gender', { ids, nomor, nama, custom: !!namaCustom }, GENDER_TEXT)
}

async function cmdProfile(c) {
  const { NEED_DAFTAR, canNotify, findPlayerTarget, judolGet, log, pinjolSettle, pinjolTail, playerIsOwner, playerSelf, userData } = core
  const { sock, msg, m, arg, isOwner, from, send, reply } = c
  if (!isOwner && !canNotify(`profile:${from}`, 10000)) return
  const ctx = m.extendedTextMessage?.contextInfo
  const me = await playerSelf(c)
  const firstTok = arg.split(/\s+/).filter(Boolean)[0] || ''
  const t = await findPlayerTarget(c, firstTok.startsWith('@') ? '' : firstTok)
  let key, rec, jids = []
  if (t.error) return reply(t.error)
  if (t.none) {
    if (!me.key) return reply(NEED_DAFTAR)
    key = me.key; rec = me.rec
    jids = msg.key.fromMe ? [sock.user?.id, sock.user?.lid] : [msg.key.participant, msg.key.participantAlt, ...(c.isGroup ? [] : [msg.key.remoteJid, msg.key.remoteJidAlt])]
  } else {
    if (!t.key) return reply('❌ Pengguna itu belum terdaftar.')
    key = t.key; rec = userData[key]
    jids = [t.jid]
  }
  jids = jids.filter(Boolean).map((j) => String(j).replace(/:\d+@/, '@'))
  jids.push(...(rec.nomor ? [`${rec.nomor}@s.whatsapp.net`] : []), ...rec.ids.filter((id) => id !== rec.nomor).map((id) => `${id}@lid`))
  const own = !!me.key && key === me.key
  const pr = own ? pinjolSettle(key) : null // sebelum profileText supaya saldo yang tampil sudah setelah auto-debet
  const caption = profileText(rec, !!judolGet(key)?.sudahmati, playerIsOwner(rec) || (!!t.none && isOwner), key) + (own ? pinjolTail(pr) : '')
  const pic = await fetchProfilePic(sock, jids)
  log(`👤 .profile ${rec.nama} (${key})${pic ? '' : ' tanpa foto'}`)
  return send(pic ? { image: pic, caption } : { text: caption }, { quoted: msg })
}

async function cmdSetbio(c) {
  const { BIO_MAX, BIO_MAX_LINES, NEED_DAFTAR, playerSelf, rawArg, userSave } = core
  const { text, first, reply } = c
  const me = await playerSelf(c)
  if (!me.key) return reply(NEED_DAFTAR)
  const raw = rawArg(text, first)
  if (!raw) return reply(`✏️ Gunakan: *.setbio <teks>*\nMaksimal ${BIO_MAX} karakter dan ${BIO_MAX_LINES} baris.\nKetik *.setbio hapus* untuk mengosongkan bio.`)
  if (raw.toLowerCase() === 'hapus') {
    me.rec.bio = ''
    userSave()
    return reply('✅ Bio dihapus.')
  }
  const bio = cleanBio(raw)
  if (!bio) return reply('❌ Bio tidak boleh kosong.')
  if (bio.length > BIO_MAX) return reply(`❌ Bio terlalu panjang (${bio.length} karakter). Maksimal ${BIO_MAX}.`)
  if (bio.split('\n').length > BIO_MAX_LINES) return reply(`❌ Bio terlalu banyak baris. Maksimal ${BIO_MAX_LINES} baris.`)
  me.rec.bio = bio
  userSave()
  return reply('✅ Bio disimpan. Ketik *.profile* untuk melihatnya.')
}

async function cmdDelUser(c) {
  const { findPlayerTarget, judolLoad, judolSave, log, playerIsOwner, playerWho, userData, userDeleteHooks, userFind, userIndex, userSave } = core
  const { m, arg, isOwner, realOwner, from, reply } = c
  if (!isOwner) return reply('❌ Khusus owner.')
  const firstTok = arg.split(/\s+/).filter(Boolean)[0] || ''
  const t = await findPlayerTarget(c, firstTok.startsWith('@') ? '' : firstTok)
  const usage = 'Gunakan: *.deluser <nomor>* atau tag/reply orangnya.\nAlias: *.hapususer*'
  if (t.error) return reply(t.error)
  if (t.none) return reply(usage)
  if (!t.key) return reply('❌ Pengguna itu belum terdaftar.')
  const key = t.key
  const rec = userData[key]
  const who = await playerWho(c)
  const myKey = userFind(who.ids)
  const isSelf = !!myKey && key === myKey
  if (playerIsOwner(rec) && !isSelf && !realOwner) return reply('❌ Tidak bisa menghapus data owner.')
  const label = `${rec.nama || 'Pengguna'} (${rec.nomor || key})`
  for (const [id, k] of [...userIndex]) if (k === key) userIndex.delete(id)
  delete userData[key]
  userSave()
  for (const f of userDeleteHooks) { try { f(key) } catch (e) { log(`⚠️ .deluser hook modul: ${String(e.message).split('\n')[0]}`) } } // buang data modul (inves, fx)
  let judolRemoved = false
  const jd = judolLoad()
  if (jd[key]) { delete jd[key]; judolSave(); judolRemoved = true }
  log(`🗑️ .deluser ${key} (${rec.nama || '-'}) oleh ${from}${judolRemoved ? ' + data judol' : ''}`)
  return reply(`✅ User *${label}* dihapus dari user.json${judolRemoved ? ' dan data judol' : ''}.`)
}

const HANDLERS = {
  '.daftar': cmdDaftar,
  '.profile': cmdProfile,
  '.profil': cmdProfile,
  '.setbio': cmdSetbio,
  '.deluser': cmdDelUser,
  '.hapususer': cmdDelUser,
}

return {
  name: 'akun',
  menuOrder: 1,
  menus: {
    akun: (cf) => `▸ *.daftar [nomor/nama]* — daftar akun bot
▸ *.profile [nomor/@tag]* — lihat profil (alias *.profil*)
▸ *.setbio <teks>* — atur bio (maks. 250 karakter)`,
    rahasia: (cf) => `🗑️ *.deluser <nomor/@tag>* (alias *.hapususer*) — hapus user dari user.json dan data judol (owner).`,
  },
  cmds: Object.keys(HANDLERS),
  run: (c) => HANDLERS[c.cmd](c),
}
}
