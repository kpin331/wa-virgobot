// modul/unduh/kit.js — alat bersama fitur unduhan/musik (dipakai modul/unduh/index.js).
// Berisi penutup (closure) per-pesan yang dulu ada di dalam handle() virgobot.js: unduh platform, pilihan 1 video / 2 audio,
// pencarian .sauce, pemutar .play, dan .spotify, ditambah penangkap balasan angka/pilihan (fungsi pending).
// Nama berawalan "_" atau berkas selain index.js tidak dimuat sebagai modul, jadi berkas ini hanya dipakai lewat require.
const { downloadMediaMessage } = require('@whiskeysockets/baileys')
const fs = require('fs')

function makeKit(core, mctx) {
  const { from, isOwner, jid, msg, react, reply, send, sock, submit } = mctx
  const { DL_WAIT_MS, MAX_AUDIO_MB, MAX_VIDEO_MB, PLAY_MAX_MIN, PLAY_WAIT_MS, THIN, cleanTmp, clearNndSearch, clearPlay, dlAsking, dlPending, downloadAudio, downloadMusic, downloadVideo, fetchImageBuffer, fetchSongCover, fmtDur, hasDlPending, loadConf, log, mimeExt, platformErrorText, playPending, probeAudioBitrate, probeDuration, probeVideoInfo, recordResult, sauceBuildUpload, sauceCooldownMark, sauceNaoCaption, sauceNaoSearch, scrubSecret, searchSongsYtm, senderNums, spotifyPick, spotifyResolve, traceMoeCaption, traceMoeSearch, trunc, tryGalleryFallback, uid, ytErrorText, ytdlpWhy } = core

  // ===== Unduhan platform =====
  const platformDownload = (url, kind, quotedMsg) => submit(async () => {
    const prefix = `plat_${uid()}`
    log(`📥 unduh platform (${kind}) ${url}`)
    try {
      await reply(`Mengunduh ${kind}...`)
      if (kind === 'audio') {
        const outF = await downloadAudio(url, prefix)
        const size = fs.statSync(outF).size
        if (size > MAX_AUDIO_MB * 1024 * 1024) { await reply(`❌ Terlalu besar (${(size / 1048576).toFixed(1)} MB).`); return }
        recordResult(await send({ audio: fs.readFileSync(outF), mimetype: 'audio/mpeg' }, { quoted: quotedMsg }), jid, from)
      } else {
        const outF = `tmp/${prefix}.mp4`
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
        recordResult(await send({ video: fs.readFileSync(outF), mimetype: 'video/mp4', caption }, { quoted: quotedMsg }), jid, from)
      }
    } catch (e) {
      if (kind === 'video' && await tryGalleryFallback(url, e, `${prefix}_g`, async (content) => recordResult(await send(content, { quoted: quotedMsg }), jid, from))) return
      log(`❌ unduh platform: ${ytdlpWhy(e)}`)
      await reply('❌ Gagal: ' + platformErrorText(e)).catch(() => {})
    } finally { cleanTmp(prefix); await react('') }
  })

  // Tanyakan "1 video / 2 audio" untuk sebuah link (dipakai .nnd dan .nndsearch). Mengikuti .dlplatformcepat.
  const askDlChoice = async (url, quotedMsg) => {
    if (loadConf().dlPlatformCepat === true) return platformDownload(url, 'video', quotedMsg)
    const base = `${jid}|${from}`
    if (hasDlPending(base)) return reply('❌ Masih ada pilihan yang belum dijawab.')
    dlAsking.add(base)
    try {
      const sent = await reply('Balas pesan ini dengan 1 untuk video atau 2 untuk audio (1 menit)')
      const key = `${base}|${sent.key.id}`
      const entry = { url, msg: quotedMsg, key: sent.key }
      entry.timer = setTimeout(async () => {
        if (dlPending.get(key) !== entry) return
        dlPending.delete(key)
        try { await sock.sendMessage(jid, { text: 'dibatalkan karena tidak ada balasan', edit: entry.key }) }
        catch (e) { log(`⚠️ Edit pesan opsi gagal: ${e.message}`) }
      }, DL_WAIT_MS)
      dlPending.set(key, entry)
    } finally { dlAsking.delete(base) }
  }

  // .sauce: jalankan pencarian setelah pengguna memilih layanan ('trace' atau 'nao')
  const runSauce = (service, entry) => submit(async () => {
    const prefix = `sauce_${uid()}`
    const found = entry.found
    const inF = `tmp/${prefix}_in.${found.isVideo ? 'mp4' : mimeExt(found.mime)}`
    const name = service === 'trace' ? 'trace.moe' : 'SauceNAO'
    log(`🔍 .sauce ${name} (${found.isVideo ? 'video/GIF' : 'gambar'}) untuk ${from}`)
    try {
      const raw = await downloadMediaMessage(found.target, 'buffer', {}, { reuploadRequest: sock.updateMediaMessage })
      fs.writeFileSync(inF, raw)
      const up = await sauceBuildUpload(inF, prefix, found)
      // Cooldown baru dicatat di sini: pencarian benar-benar akan dijalankan (validasi dan persiapan berkas sudah lolos)
      if (!isOwner) sauceCooldownMark(senderNums(msg)) // owner dikecualikan dari jeda
      const nsfwOk = !!loadConf().nsfwPixiv // sama dengan .nsfw: konten dewasa hanya tampil bila aktif
      const NSFW_MSG = '🔞 Hasil yang cocok berupa konten dewasa. Hasil seperti ini hanya ditampilkan bila .nsfw aktif (diatur owner).'
      let cap; let thumbUrl
      if (service === 'trace') {
        cap = traceMoeCaption(await traceMoeSearch(up))
        if (cap.adult && !nsfwOk) { await reply(NSFW_MSG); return } // seluruh hasil disembunyikan, bukan hanya thumbnail
        thumbUrl = cap.thumb
      } else {
        const { best, hidden } = await sauceNaoSearch(up, nsfwOk)
        if (!best) {
          await reply(hidden ? NSFW_MSG : '❌ SauceNAO tidak menemukan hasil untuk gambar ini.' + (nsfwOk ? '' : '\nCatatan: selama .nsfw nonaktif, hasil yang diperkirakan eksplisit tidak ditampilkan.'))
          return
        }
        cap = sauceNaoCaption(best)
        thumbUrl = cap.thumb
      }
      let thumb = null
      if (thumbUrl) {
        try { const b = await fetchImageBuffer(thumbUrl); if (b && b.length > 500) thumb = b }
        catch (e) { log(`⚠️ .sauce thumbnail gagal diambil: ${scrubSecret(String(e.message).split('\n')[0])}`) }
      }
      const content = thumb ? { image: thumb, caption: cap.text } : { text: cap.text }
      recordResult(await send(content, { quoted: entry.msg }), jid, from)
      log(`✅ .sauce ${name} terkirim (${cap.sim.toFixed(1)}%)`)
    } catch (e) {
      const why = scrubSecret(String(e.message).split('\n')[0])
      log(`❌ .sauce ${name} gagal: ${why}`)
      await reply('❌ Gagal .sauce: ' + why).catch(() => {})
    } finally { cleanTmp(prefix); await react('') }
  })

  // ===== .play: unduh lagu + tangkap balasan angka =====
  const playKey = `${jid}|${from}`

  // Dipakai .play, .spotify, dan .dla (Spotify): sampul + audio dicatat lewat recordResult supaya peminta bisa .del.
  const playRun = async (item, tag = '.play', withInfo = false) => {
    clearPlay(playKey)
    const prefix = `play_${uid()}`
    const label = item.title ? `${item.title}${item.artist ? ' — ' + item.artist : ''}` : 'audio'
    log(`🎵 ${tag} unduh ${item.id || item.url} untuk ${from}`)
    try {
      if (item.duration && item.duration > PLAY_MAX_MIN * 60) {
        await reply(`❌ Lagu terlalu panjang (${fmtDur(item.duration)}). Maksimal ${PLAY_MAX_MIN} menit.`)
        return
      }
      await reply(`🎵 Mengunduh: ${label}`)
      const coverP = fetchSongCover(item) // berjalan bersamaan dengan unduhan; tidak pernah melempar galat
      const outF = await downloadMusic(item.url || `https://www.youtube.com/watch?v=${item.id}`, prefix)
      const size = fs.statSync(outF).size
      if (size > MAX_AUDIO_MB * 1024 * 1024) { await reply(`❌ Terlalu besar (${(size / 1048576).toFixed(1)} MB).`); return }
      const cover = await coverP
      if (cover) {
        const cap = [item.title && `🎵 *${item.title}*`, item.artist && `👤 ${item.artist}`, item.duration && `⏱️ ${fmtDur(item.duration)}`].filter(Boolean).join('\n')
        try { recordResult(await send({ image: cover, ...(cap ? { caption: cap } : {}) }, { quoted: msg }), jid, from) }
        catch (e) { log(`⚠️ .play sampul gagal dikirim: ${e.message.split('\n')[0]}`) }
      }
      recordResult(await send({ audio: fs.readFileSync(outF), mimetype: 'audio/mpeg' }, { quoted: msg }), jid, from)
      log(`✅ ${tag} terkirim`)
      if (withInfo) { // .dla: sama seperti .dla biasa, kirim info audio setelah audionya
        try {
          const kbps = await probeAudioBitrate(outF); const dur = await probeDuration(outF)
          await reply(`🎧 *Info audio*\n🎵 Bitrate: ${kbps || '?'} kbps\n⏱️ Durasi: ${Math.round(dur)} dtk\n📦 ${(size / 1048576).toFixed(2)} MB`)
        } catch {}
      }
    } catch (e) {
      const why = ytErrorText(e)
      log(`❌ ${tag} gagal: ${why} | ${String(e.stderr || e.message).trim().split('\n').pop().slice(0, 200)}`)
      await reply('❌ Gagal memutar lagu: ' + why).catch(() => {})
    } finally { cleanTmp(prefix); await react('') }
  }

  const playDownload = (item) => submit(() => playRun(item))

  // Cari lagu di YouTube Music lalu minta user memilih nomor (dipakai .play dan .spotify <judul>)
  const playSearch = (q, tag = '.play') => {
    return submit(async () => {
      log(`🔎 ${tag} cari "${q}" untuk ${from}`)
      try {
        const items = await searchSongsYtm(q)
        if (!items.length) { await reply(`❌ Lagu tidak ditemukan: ${q}`); return }
        const rows = items.map((it, i) =>
          `${i + 1}. ${trunc(it.title, 55)}${it.artist ? ' — ' + trunc(it.artist, 25) : ''}${it.duration ? ` (${fmtDur(it.duration)})` : ''}`)
        await reply(
          `🎵 *Hasil pencarian:* ${q}\n${THIN}\n${rows.join('\n')}\n${THIN}\n` +
          `Balas dengan angka 1-${items.length} dalam 1 menit untuk memilih lagu.\nKetik ${tag} lagi untuk mencari ulang.`)
        clearPlay(playKey); clearNndSearch(playKey)
        const entry = { items }
        entry.timer = setTimeout(async () => {
          if (playPending.get(playKey) !== entry) return
          playPending.delete(playKey)
          try { await reply(`⌛ Waktu memilih habis, ${tag} dibatalkan. Ketik ${tag} lagi untuk mencari ulang.`) } catch {}
        }, PLAY_WAIT_MS)
        playPending.set(playKey, entry)
      } catch (e) {
        log(`❌ ${tag} cari gagal: ${e.message.split('\n')[0]}`)
        await reply('❌ Gagal mencari lagu: ' + e.message.split('\n')[0]).catch(() => {})
      } finally { await react('') }
    })
  }

  // Link Spotify -> judul + artis dibaca dari Spotify, audio dicari & diunduh dari YouTube Music (dipakai .spotify dan .dla)
  const spotifyRun = (url, tag) => submit(async () => {
    log(`🟢 ${tag} ${from}`)
    let item
    try {
      const meta = await spotifyResolve(url)
      const query = `${meta.title} ${(meta.artist || '').split(/[,&]/)[0].trim()}`.trim().slice(0, 100)
      const items = await searchSongsYtm(query)
      if (!items.length) { await reply(`❌ Lagu tidak ditemukan di YouTube Music: ${meta.title}`); await react(''); return }
      const pick = spotifyPick(items, meta)
      item = pick.item
      log(`🟢 ${tag} "${meta.title}" — ${meta.artist} → ${item.id}${pick.weak ? ' (kecocokan lemah)' : ''}`)
      if (pick.weak) await reply('⚠️ Kecocokan hasil hanya perkiraan, lagu yang dikirim mungkin bukan versi yang sama.')
    } catch (e) {
      const why = String(e.message).split('\n')[0]
      log(`❌ ${tag} gagal: ${why}`)
      await reply(`❌ Gagal ${tag}: ` + why).catch(() => {})
      await react('')
      return
    }
    await playRun(item, tag, tag === '.dla')
  })

  return { platformDownload, askDlChoice, runSauce, playKey, playRun, playDownload, playSearch, spotifyRun }
}

// Balasan angka/pilihan tanpa awalan titik: opsi 1/2 unduhan, pilihan layanan .sauce, angka .nndsearch dan angka .play.
// Mengembalikan true kalau pesan sudah dipakai (handle() lalu berhenti), false kalau bukan urusan modul ini.
async function pending(core, mctx) {
  const kit = makeKit(core, mctx)
  const { askDlChoice, platformDownload, playDownload, playKey, runSauce } = kit
  const { cmd, from, isOwner, jid, m, msg, reply, sock, text } = mctx
  const { MAX_QUEUE, SAUCENAO_API_KEY, activeUsers, clearNndSearch, clearPlay, dlPending, fmtWait, log, nndSearchPending, playPending, queue, sauceCooldownLeft, saucePending, senderNums } = core

  // Reply ke pesan opsi .dlplatformcepat. Diletakkan sebelum penangkap angka .play
  // supaya reply "1"/"2" ke pesan opsi tidak dianggap pilihan lagu.
  const dlKey = `${jid}|${from}|${m.extendedTextMessage?.contextInfo?.stanzaId || ''}`

  const dlWait = dlPending.get(dlKey)

  if (dlWait && !cmd.startsWith('.')) {
    const pick = text.trim()
    if (pick !== '1' && pick !== '2') return true
    if (activeUsers.has(from) || queue.length >= MAX_QUEUE) return (await reply('⏳ Permintaan sebelumnya masih diproses, balas lagi sebentar lagi.'), true)
    clearTimeout(dlWait.timer)
    dlPending.delete(dlKey)
    const kind = pick === '1' ? 'video' : 'audio'
    try { await sock.sendMessage(jid, { text: `✅ Diproses: ${kind}`, edit: dlWait.key }) }
    catch (e) { log(`⚠️ Edit pesan opsi gagal: ${e.message}`) }
    return (await platformDownload(dlWait.url, kind, dlWait.msg), true)
  }

  // Reply ke pesan pilihan layanan .sauce (1 = trace.moe, 2 = SauceNAO)
  const sauceWait = saucePending.get(dlKey)

  if (sauceWait && !cmd.startsWith('.')) {
    const pick = text.trim()
    if (pick !== '1' && pick !== '2') return true
    if (pick === '2' && sauceWait.found.isVideo) {
      return (await reply('❌ SauceNAO hanya mendukung gambar, bukan video/GIF.\nBalas pesan pilihan tadi dengan 1 untuk memakai trace.moe (mendukung video/GIF).'), true)
    }
    if (pick === '2' && !SAUCENAO_API_KEY) {
      log('⚠️ .sauce: SAUCENAO_API_KEY belum diisi di start.bat')
      return (await reply('❌ SauceNAO belum disiapkan (API key belum diisi oleh owner). Balas dengan 1 untuk memakai trace.moe.'), true)
    }
    const left = isOwner ? 0 : sauceCooldownLeft(senderNums(msg))
    if (left > 0) return (await reply(`⏳ Tunggu ${fmtWait(left)} lagi sebelum memakai .sauce lagi (jeda 3 menit per pengguna).`), true)
    if (activeUsers.has(from) || queue.length >= MAX_QUEUE) return (await reply('⏳ Permintaan sebelumnya masih diproses, balas lagi sebentar lagi.'), true)
    clearTimeout(sauceWait.timer)
    saucePending.delete(dlKey)
    const service = pick === '1' ? 'trace' : 'nao'
    try { await sock.sendMessage(jid, { text: `✅ Diproses: ${service === 'trace' ? 'trace.moe' : 'SauceNAO'}`, edit: sauceWait.key }) }
    catch (e) { log(`⚠️ Edit pesan opsi gagal: ${e.message}`) }
    return (await runSauce(service, sauceWait), true)
  }

  // Balasan angka setelah .nndsearch: lanjut ke pertanyaan 1 video / 2 audio (alur .nnd)
  const nndKey = `${jid}|${from}`

  const nndPend = nndSearchPending.get(nndKey)

  if (nndPend && /^\d{1,2}$/.test(text.trim())) {
    const pick = parseInt(text.trim(), 10)
    if (pick < 1 || pick > nndPend.items.length) return (await reply(`Pilih angka 1-${nndPend.items.length}.`), true)
    if (activeUsers.has(from) || queue.length >= MAX_QUEUE) return (await reply('⏳ Permintaan sebelumnya masih diproses, kirim angkanya lagi sebentar lagi.'), true)
    const item = nndPend.items[pick - 1]
    clearNndSearch(nndKey)
    log(`🔎 .nndsearch pilih ${item.contentId} untuk ${from}`)
    return (await askDlChoice(`https://www.nicovideo.jp/watch/${item.contentId}`, msg), true)
  }

  // Balasan angka dari orang yang sama di chat yang sama dalam 1 menit setelah .play
  const playPend = playPending.get(playKey)

  if (playPend && /^\d{1,2}$/.test(text.trim())) {
    const pick = parseInt(text.trim(), 10)
    if (pick < 1 || pick > playPend.items.length) return (await reply(`Pilih angka 1-${playPend.items.length}.`), true)
    if (activeUsers.has(from) || queue.length >= MAX_QUEUE) return (await reply('⏳ Permintaan sebelumnya masih diproses, kirim angkanya lagi sebentar lagi.'), true)
    clearPlay(playKey)
    return (await playDownload(playPend.items[pick - 1]), true)
  }

  return false
}

module.exports = { makeKit, pending }
