// modul/unduh/index.js — Unduhan & musik (.dl juga menerima link video Pinterest): .dl .dla .play .spotify .nndsearch .sauce .del dan tautan platform (.fb .ig .yt .tt .x .nnd ...)
// Dipindahkan dari virgobot.js tanpa perubahan perilaku. Modul ini dimuat otomatis oleh loader (folder modul/).
// "direct": perintah dijalankan langsung dengan konteks lengkap (sock, msg, m, jid, isGroup, isOwner, realOwner, from, text, first, arg, cmd,
// send, reply, react, submit, cutNotice) dan galatnya ditangani sama seperti perintah inti. Fungsi/variabel inti diambil lewat api.core.
const fs = require('fs')
const { makeKit, pending } = require('./kit')

module.exports = (api) => {
  const core = api.core

  // .dla
  async function cmd_dla(mctx) {
    const kit = makeKit(core, mctx)
    const { spotifyRun } = kit
    const { arg, from, jid, m, msg, react, reply, send, submit } = mctx
    const { MAX_AUDIO_MB, cleanTmp, downloadAudio, findUrl, isAllowedUrl, isSpotifyUrl, listUrlMsg, log, platformErrorText, probeAudioBitrate, probeDuration, recordResult, uid, ytdlpWhy } = core
    const url = findUrl(arg, m)
    if (!url) return reply('Gunakan: .dla <link>, atau balas pesan berisi link dengan .dla')
    if (isSpotifyUrl(url)) return spotifyRun(url, '.dla') // Spotify: audio dicari di YouTube Music, sama seperti .spotify
    if (!isAllowedUrl(url)) return reply('❌ Link hanya dari IG / TikTok / FB / YT / X / Niconico.')
    if (listUrlMsg(url)) return reply(listUrlMsg(url))
    return submit(async () => {
      const prefix = `dla_${uid()}`
      log(`🎧 .dla ${url}`)
      try {
        await reply('Mengunduh audio...')
        const outF = await downloadAudio(url, prefix)
        const size = fs.statSync(outF).size
        if (size > MAX_AUDIO_MB * 1024 * 1024) { await reply(`❌ Terlalu besar (${(size / 1048576).toFixed(1)} MB).`); return }
        const hasil = await send({ audio: fs.readFileSync(outF), mimetype: 'audio/mpeg' }, { quoted: msg })
        recordResult(hasil, jid, from)
        try {
          const kbps = await probeAudioBitrate(outF); const dur = await probeDuration(outF)
          await reply(`🎧 *Info audio*\n🎵 Bitrate: ${kbps || '?'} kbps\n⏱️ Durasi: ${Math.round(dur)} dtk\n📦 ${(size / 1048576).toFixed(2)} MB`)
        } catch {}
      } catch (e) { log(`❌ .dla: ${ytdlpWhy(e)}`); await reply('❌ Gagal: ' + platformErrorText(e)).catch(() => {}) }
      finally { cleanTmp(prefix); await react('') }
    })
  }

  // .dl
  async function cmd_dl(mctx) {
    const { arg, from, jid, m, msg, react, reply, send, submit } = mctx
    const { MAX_VIDEO_MB, PINTEREST_HOSTS, cleanTmp, downloadVideo, findUrl, isAllowedUrl, isPinterestHost, listUrlMsg, log, normalizePinterestPinUrl, platformErrorText, probeVideoInfo, recordResult, tryGalleryFallback, uid, ytdlpWhy } = core
    let url = findUrl(arg, m)
    if (!url) return reply('Gunakan: .dl <link>, atau balas pesan berisi link dengan .dl')
    if (!isAllowedUrl(url, PINTEREST_HOSTS)) return reply('❌ Link hanya dari IG / TikTok / FB / YT / X / Niconico / Pinterest.')
    if (listUrlMsg(url)) return reply(listUrlMsg(url))
    const isPin = isPinterestHost(url)
    return submit(async () => {
      const prefix = `dl_${uid()}`
      const outF = `tmp/${prefix}.mp4`
      log(`📥 .dl ${url}`)
      try {
        // Pinterest: link pendek (pin.it) dan domain regional diseragamkan ke https://www.pinterest.com/pin/<id>/
        if (isPin) {
          try { url = await normalizePinterestPinUrl(url) }
          catch (e) { log(`❌ .dl Pinterest: ${String(e.message).split('\n')[0]}`); await reply('❌ Pin tidak ditemukan atau tidak bisa dibuka.').catch(() => {}); return }
        }
        await reply('Mengunduh video...')
        await downloadVideo(url, outF)
        const size = fs.statSync(outF).size
        if (size > MAX_VIDEO_MB * 1024 * 1024) { await reply(`❌ Terlalu besar (${(size / 1048576).toFixed(1)} MB).`); return }
        const info = await probeVideoInfo(outF)
        const caption =
          `📥 *Video selesai*\n` +
          `📺 Resolusi: ${info.width || '?'}×${info.height || '?'}\n` +
          `📦 Ukuran: ${(size / 1048576).toFixed(2)} MB` +
          (info.bitrate ? `\n⚡ Bitrate: ${info.bitrate} kbps` : '') +
          (info.codec ? `\n🎞️ Codec: ${info.codec}` : '')
        const hasil = await send({ video: fs.readFileSync(outF), mimetype: 'video/mp4', caption }, { quoted: msg })
        recordResult(hasil, jid, from)
      } catch (e) {
        if (await tryGalleryFallback(url, e, `${prefix}_g`, async (content) => recordResult(await send(content, { quoted: msg }), jid, from))) return
        log(`❌ .dl: ${ytdlpWhy(e)}`)
        const hint = isPin && /no video formats|no video|there is no video/i.test(ytdlpWhy(e)) ? 'pin ini bukan video. Untuk pin gambar pakai *.pin <link>*' : platformErrorText(e)
        await reply('❌ Gagal: ' + hint).catch(() => {})
      }
      finally { cleanTmp(prefix); await react('') }
    })
  }

  // .play
  async function cmd_play(mctx) {
    const kit = makeKit(core, mctx)
    const { playDownload, playSearch } = kit
    const { arg, reply } = mctx
    const { isYoutubeUrl, listUrlMsg } = core
    if (!arg) return reply('Gunakan: *.play <judul lagu>* atau *.play <link YouTube>*')
    const urlHit = arg.match(/https?:\/\/\S+/i)
    if (urlHit) {
      const url = urlHit[0].replace(/[)\]>.,;!?]+$/, '')
      if (!isYoutubeUrl(url)) return reply('❌ Link harus dari YouTube / YouTube Music.')
      if (listUrlMsg(url)) return reply(listUrlMsg(url))
      return playDownload({ id: '', url, title: '', artist: '', duration: 0 })
    }
    return playSearch(arg.slice(0, 100))
  }

  // .nndsearch
  async function cmd_nndsearch(mctx) {
    const { arg, from, jid, react, reply, submit } = mctx
    const { NND_SEARCH_WAIT_MS, THIN, clearNndSearch, clearPlay, fmtDur, log, nndSearchPending, oneLine, searchNiconico, trunc } = core
    const q = arg.slice(0, 100)
    if (!q) return reply('Gunakan: *.nndsearch <kata kunci>*\nContoh: .nndsearch vocaloid')
    return submit(async () => {
      log(`🔎 .nndsearch "${q}" untuk ${from}`)
      try {
        const items = await searchNiconico(q)
        if (!items.length) { await reply(`❌ Video Niconico yang bisa diunduh tidak ditemukan untuk: ${q}`); return }
        const rows = items.map((it, i) =>
          `${i + 1}. ${trunc(oneLine(it.title), 55)} (${fmtDur(it.lengthSeconds)})`)
        await reply(
          `📺 *Hasil Niconico:* ${q}\n${THIN}\n${rows.join('\n')}\n${THIN}\n` +
          `Balas dengan angka 1-${items.length} dalam 1 menit untuk memilih video.\nKetik .nndsearch lagi untuk mencari ulang.`)
        const key = `${jid}|${from}`
        clearNndSearch(key); clearPlay(key)
        const entry = { items }
        entry.timer = setTimeout(async () => {
          if (nndSearchPending.get(key) !== entry) return
          nndSearchPending.delete(key)
          try { await reply('⌛ Waktu memilih habis, .nndsearch dibatalkan. Ketik .nndsearch lagi untuk mencari ulang.') } catch {}
        }, NND_SEARCH_WAIT_MS)
        nndSearchPending.set(key, entry)
      } catch (e) {
        log(`❌ .nndsearch gagal: ${String(e.message).split('\n')[0]}`)
        await reply('❌ Gagal mencari: ' + String(e.message).split('\n')[0]).catch(() => {})
      } finally { await react('') }
    })
  }

  // .spotify
  async function cmd_spotify(mctx) {
    const kit = makeKit(core, mctx)
    const { playSearch, spotifyRun } = kit
    const { arg, m, reply } = mctx
    const { findUrl } = core
    // Ada teks tanpa link: dianggap judul lagu, sama seperti .play
    if (arg && !/https?:\/\/\S+/i.test(arg)) return playSearch(arg.slice(0, 100), '.spotify')
    const url = findUrl(arg, m)
    if (!url) return reply('Gunakan: *.spotify <link lagu Spotify>* atau *.spotify <judul lagu>*, atau balas pesan berisi link dengan *.spotify*\nLink hanya satu lagu. Audio diambil dari YouTube Music, bukan langsung dari Spotify.')
    return spotifyRun(url, '.spotify')
  }

  // .sauce
  async function cmd_sauce(mctx) {
    const { from, isOwner, jid, m, msg, reply, sock } = mctx
    const { SAUCE_WAIT_MS, fmtWait, hasSaucePending, log, resolveMedia, sauceAsking, sauceCooldownLeft, saucePending, senderNums } = core
    const found = resolveMedia(msg, m)
    if (!found) return reply('Kirim gambar/video/GIF dengan caption *.sauce*, atau balas gambar/video/GIF dengan *.sauce*')
    const left = isOwner ? 0 : sauceCooldownLeft(senderNums(msg))
    if (left > 0) return reply(`⏳ Tunggu ${fmtWait(left)} lagi sebelum memakai .sauce lagi (jeda 3 menit per pengguna).`)
    const base = `${jid}|${from}`
    if (hasSaucePending(base)) return reply('❌ Masih ada pilihan yang belum dijawab.')
    sauceAsking.add(base)
    try {
      const sent = await reply(
        `🔍 *Cari sumber* — pilih layanan:\n` +
        `1. trace.moe — adegan anime (gambar, video, GIF)\n` +
        `2. SauceNAO — ilustrasi/fanart (hanya gambar)\n` +
        (found.isVideo ? `Media kamu video/GIF, jadi pilih 1.\n` : '') +
        `Balas pesan ini dengan 1 atau 2 (1 menit)`)
      const key = `${base}|${sent.key.id}`
      const entry = { found, msg, key: sent.key }
      entry.timer = setTimeout(async () => {
        if (saucePending.get(key) !== entry) return
        saucePending.delete(key)
        try { await sock.sendMessage(jid, { text: 'dibatalkan karena tidak ada balasan', edit: entry.key }) }
        catch (e) { log(`⚠️ Edit pesan opsi gagal: ${e.message}`) }
      }, SAUCE_WAIT_MS)
      saucePending.set(key, entry)
    } finally { sauceAsking.delete(base) }
    return
  }

  // tautan platform (.fb .ig .yt .tt .x .twitter .nnd, lihat PLATFORMS)
  async function cmd_platform(mctx) {
    const kit = makeKit(core, mctx)
    const { askDlChoice } = kit
    const { arg, cmd, m, msg, reply } = mctx
    const { PLATFORMS, findUrl, isAllowedUrl, isPlatformUrl, listUrlMsg } = core
    const plat = PLATFORMS[cmd]
    const url = findUrl(arg, m)
    if (!url) return reply(`Gunakan: ${cmd} <link>, atau balas pesan berisi link dengan ${cmd}`)
    if (!isAllowedUrl(url) || !isPlatformUrl(url, plat.domains)) return reply(`❌ Link ini bukan dari ${plat.name}.`)
    if (listUrlMsg(url)) return reply(listUrlMsg(url))
    return askDlChoice(url, msg)
  }

  // .del — balas pesan lalu ketik .del
  //  - owner: boleh menghapus pesan apa pun (pesan bot, atau pesan orang lain di grup bila bot admin)
  //  - admin grup: sama seperti owner (hanya di grup itu)
  //  - peminta hasil unduhan/.play/.spotify/.pin/.pixiv/.sauce/.crop: tetap boleh menghapus hasilnya sendiri (aturan lama)
  //  - chat pribadi: hanya pesan bot yang bisa dihapus (WhatsApp tidak mengizinkan menghapus pesan lawan bicara)
  const notAdminUntil = new Map() // `${chat}|${pengirim}` -> waktu (ms) sampai hasil "bukan admin" dipakai ulang (cegah groupMetadata berulang saat .del di-spam)
  async function cmd_del(mctx) {
    const { from, isGroup, isOwner, jid, m, msg, reply, sock } = mctx
    const { botIds, delRecords, findParticipant, getMeta, isAdminP, log, num, senderIds } = core
    const ci = m.extendedTextMessage?.contextInfo
    const id = ci?.stanzaId
    const rec = id ? delRecords.get(id) : null
    if (rec && rec.jid !== jid) { log(`⚠️ .del: catatan ada tapi chat berbeda (${rec.jid} vs ${jid}), diabaikan`); return }

    let meta = null
    const groupMeta = async () => { if (!meta) meta = await getMeta(sock, jid); return meta }
    const senderIsAdmin = async () => {
      if (!isGroup) return false
      const ck = `${jid}|${from}`
      if ((notAdminUntil.get(ck) || 0) > Date.now()) return false
      try {
        const ok = isAdminP(findParticipant(await groupMeta(), senderIds(msg)))
        if (!ok) {
          notAdminUntil.set(ck, Date.now() + 20000) // bukan admin: 20 dtk berikutnya tidak perlu tanya WhatsApp lagi
          if (notAdminUntil.size > 500) notAdminUntil.delete(notAdminUntil.keys().next().value)
        }
        return ok
      } catch (e) { log(`⚠️ .del: cek admin pengirim gagal (${String(e.message).split('\n')[0]})`); return false }
    }

    const asRequester = !!rec && rec.requester === from
    const privileged = isOwner || asRequester || await senderIsAdmin()
    if (!privileged) {
      if (rec) return reply('❌ Hanya yang meminta, admin grup, atau owner yang bisa menghapus hasil ini.')
      return // non-admin memakai .del di pesan biasa: diam, sama seperti sebelumnya
    }
    if (!id) return reply('Balas pesan yang ingin dihapus dengan *.del*')

    const bots = botIds(sock).filter(Boolean).map((j) => num(j))
    // Di chat pribadi, kalau WhatsApp tidak menyertakan participant, anggap pesan bot lalu coba hapus
    // (kalau ternyata bukan milik bot, WhatsApp menolak dan galatnya dibalas ke pengguna).
    const isBotMsg = !!rec || bots.includes(num(ci.participant || '')) || (!isGroup && !ci.participant)
    let key
    if (isBotMsg) {
      key = rec ? rec.key : { remoteJid: jid, fromMe: true, id }
    } else {
      if (!isGroup) return reply('ℹ️ Di chat pribadi hanya pesan bot yang bisa dihapus.')
      if (!ci.participant) return reply('❌ Pengirim pesan itu tidak terbaca, tidak bisa dihapus.')
      let botAdmin = false
      try { botAdmin = isAdminP(findParticipant(await groupMeta(), botIds(sock))) }
      catch (e) { log(`⚠️ .del: cek admin bot gagal (${String(e.message).split('\n')[0]})`) }
      if (!botAdmin) return reply('❌ Bot harus jadi admin grup untuk menghapus pesan orang lain.')
      key = { remoteJid: jid, fromMe: false, id, participant: ci.participant }
    }
    try {
      await sock.sendMessage(jid, { delete: key })
      if (rec) delRecords.delete(id)
      log(`🗑️ .del oleh ${from}${isBotMsg ? '' : ' (pesan orang lain)'}`)
    } catch (e) {
      log(`❌ .del: ${e.message}`)
      return reply('❌ Tidak bisa dihapus: ' + e.message.split('\n')[0])
    }
    return
  }

  const HANDLERS = {
    '.dla': cmd_dla,
    '.dl': cmd_dl,
    '.play': cmd_play,
    '.nndsearch': cmd_nndsearch,
    '.spotify': cmd_spotify,
    '.sauce': cmd_sauce,
    '.del': cmd_del,
  }
  for (const k of Object.keys(core.PLATFORMS)) HANDLERS[k] = cmd_platform

  return {
    name: 'unduh',
    menuOrder: 10,
    menus: {
      unduh: `▸ *.dl <link>* — video IG, TikTok, FB, YouTube, X, Niconico, Pinterest
▸ *.dla <link>* — MP3 dari platform di atas atau Spotify
▸ Per platform: *.ig .tt .fb .yt .x .twitter .nnd <link>*
▸ *.nndsearch <kata kunci>* — 10 video Niconico terpopuler, pilih nomor`,
      audio: `▸ *.play <judul/link>* — cari & kirim lagu
▸ *.spotify <link/judul>* — lagu Spotify (audio dari YouTube Music)`,
      carigambar: `▸ *.sauce* — cari sumber gambar/adegan anime (kirim atau balas gambar/video/GIF)
   Jeda 3 menit per pengguna, owner bebas.`,
      lainnya: `▸ *.del* — balas pesan untuk menghapusnya (admin grup/owner: pesan apa pun; peminta: hasil .play/.spotify/.pin/.pixiv/unduhan/.crop miliknya)`,
    },
    direct: true,
    cmds: Object.keys(HANDLERS),
    run: (mctx) => HANDLERS[mctx.cmd](mctx),
    expose: { pending: (mctx) => pending(core, mctx) }, // dipakai virgobot.js untuk balasan angka/pilihan (.play, .sauce, .nndsearch, opsi unduhan)
  }
}
