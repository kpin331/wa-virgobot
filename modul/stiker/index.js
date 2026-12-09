// modul/stiker/index.js — Stiker: .s .sd .sbs* .sc* .sa/.sad .smeme/.smemed .swm dan pengaturannya (.setpack .setlimitsa .setfps)
// Dipindahkan dari virgobot8.js tanpa perubahan perilaku. Modul ini dimuat otomatis oleh loader (folder modul/).
// "direct": perintah dijalankan langsung dengan konteks lengkap (sock, msg, m, jid, isGroup, isOwner, realOwner, from, text, first, arg, cmd,
// send, reply, react, submit, cutNotice) dan galatnya ditangani sama seperti perintah inti. Fungsi/variabel inti diambil lewat api.core.
const { downloadMediaMessage, prepareWAMessageMedia } = require('@whiskeysockets/baileys')
const fs = require('fs')
const pino = require('pino')
const webpmux = require('node-webpmux')

module.exports = (api) => {
  const core = api.core

  // .setpack .setauthor
  async function cmd_setpack(mctx) {
    const { arg, cmd, isOwner, reply } = mctx
    const { loadConf, log, saveConf } = core
    if (!isOwner) return reply('❌ Khusus owner.')
    if (!arg) return reply(`Gunakan: ${cmd} <teks>`)
    const c = loadConf()
    if (cmd === '.setpack') c.pack = arg; else c.author = arg
    saveConf(c)
    log(`⚙️ ${cmd}: ${arg}`)
    return reply(cmd === '.setpack' ? `✅ Nama pack: ${arg}` : `✅ Author: ${arg}`)
  }

  // .setlimitsa
  async function cmd_setlimitsa(mctx) {
    const { arg, from, isOwner, reply } = mctx
    const { LIMIT_SA_MAX, LIMIT_SA_MIN, loadConf, log, saveConf } = core
    if (!isOwner) return reply('❌ Khusus owner.')
    const c = loadConf()
    if (!arg) return reply(`⏱️ Batas durasi stiker suara saat ini: *${c.limitSa} dtk*\nGunakan: *.setlimitsa <${LIMIT_SA_MIN}-${LIMIT_SA_MAX}>*\n\nBerlaku untuk .sa .sad .sbsa .sbsad .sca .scad. Video yang lebih panjang dipotong dari detik awal.`)
    if (!/^\d+$/.test(arg)) return reply(`❌ Nilai harus angka bulat ${LIMIT_SA_MIN}-${LIMIT_SA_MAX} (detik). Contoh: .setlimitsa 15`)
    const v = Number(arg)
    if (v < LIMIT_SA_MIN || v > LIMIT_SA_MAX) return reply(`❌ Di luar batas. Isi angka ${LIMIT_SA_MIN}-${LIMIT_SA_MAX} (detik).`)
    c.limitSa = v
    saveConf(c)
    log(`⚙️ .setlimitsa ${v} oleh ${from}`)
    return reply(`✅ Batas durasi stiker suara: *${v} dtk*\nVideo yang lebih panjang dipotong dari detik awal, pengirim diberi tahu.`)
  }

  // .setfps
  async function cmd_setfps(mctx) {
    const { arg, from, isOwner, reply } = mctx
    const { FPS_MAX, FPS_MIN, loadConf, log, saveConf } = core
    if (!isOwner) return reply('❌ Khusus owner.')
    const c = loadConf()
    if (!arg) return reply(`🎞️ FPS stiker saat ini: *${c.fps}*\nGunakan: *.setfps <${FPS_MIN}-${FPS_MAX}>*\n\nBerlaku untuk .sad .sd .sbsad .sbsd .scad .scd .smemed. FPS tidak diturunkan otomatis; kalau tidak muat di 990 KB, resolusi dan kualitas yang turun, dan jika masih tidak muat, stiker gagal dengan alasan.`)
    if (!/^\d+$/.test(arg)) return reply(`❌ Nilai harus angka bulat ${FPS_MIN}-${FPS_MAX}. Contoh: .setfps 15`)
    const v = Number(arg)
    if (v < FPS_MIN || v > FPS_MAX) return reply(`❌ Di luar batas. Isi angka ${FPS_MIN}-${FPS_MAX}.`)
    c.fps = v
    saveConf(c)
    log(`⚙️ .setfps ${v} oleh ${from}`)
    return reply(`✅ FPS stiker: *${v}*\nBerlaku untuk .sad .sd .sbsad .sbsd .scad .scd.`)
  }

  // .sa
  async function cmd_sa(mctx) {
    const { arg, cutNotice, from, jid, m, msg, react, reply, sock, submit } = mctx
    const { PACK_USAGE, SA_KEEP, buildSoundSticker, cleanTmp, loadConf, log, makeAnimatedWebp, makeOgg, parsePackArg, probeDuration, probeFps, relaySound, resolveMedia, secs, uid } = core
    const meta = parsePackArg(arg)
    if (!meta) return reply(PACK_USAGE)
    const found = resolveMedia(msg, m)
    if (!found) return reply('Kirim gambar/video/dokumen gambar dengan caption *.s*, atau balas gambar/video/dokumen gambar dengan *.s*')
    return submit(async () => {
      const tAll = Date.now()
      const prefix = `sa_${uid()}`
      const inF = `tmp/${prefix}_in.mp4`; const oggF = `tmp/${prefix}.ogg`; const webpF = `tmp/${prefix}.webp`
      log(`🔊 Memulai stiker .sa untuk ${from}`)
      try {
        const buf = await downloadMediaMessage(found.target, 'buffer', {}, { reuploadRequest: sock.updateMediaMessage })
        fs.writeFileSync(inF, buf)
        const rawDur = await probeDuration(inF); const srcFps = await probeFps(inF)
        const duration = Math.min(loadConf().limitSa, rawDur)
        if (duration < 0.5) throw new Error('durasi video tidak terbaca')
        await cutNotice(rawDur, duration)
        await makeOgg(inF, oggF, duration)
        const oggDur = await probeDuration(oggF)
        const seconds = Math.max(1, Math.round(oggDur))
        log(`ℹ️ Video ${rawDur.toFixed(1)} dtk (${srcFps || '?'} fps), audio ${oggDur.toFixed(1)} dtk`)
        await makeAnimatedWebp(inF, webpF, duration, srcFps)
        const content = await buildSoundSticker(sock, webpF, oggF, seconds, 0, meta.pack, meta.author)
        await relaySound(sock, jid, content)
        log(`✅ .sa terkirim, total ${secs(tAll)} dtk`)
      } catch (e) {
        const tanpaAudio = /does not contain any stream|Stream map/i.test(`${e.stderr || ''} ${e.message}`)
        log(`❌ .sa gagal: ${tanpaAudio ? 'tanpa audio' : e.message.split('\n')[0]}`)
        await reply(tanpaAudio ? '❌ Video ini tidak punya audio. Pakai .s.' : '❌ Gagal .sa: ' + e.message.split('\n')[0]).catch(() => {})
      } finally {
        if (SA_KEEP) log(`📁 tmp/${prefix}*`) ; else cleanTmp(prefix)
        await react('')
      }
    })
  }

  // .sad
  async function cmd_sad(mctx) {
    const { arg, cutNotice, from, jid, m, msg, react, reply, sock, submit } = mctx
    const { FINAL_MAX_BYTES, PACK_USAGE, buildSoundSticker, cleanTmp, loadConf, log, makeOgg, makeSadWebp, makeVF, parsePackArg, probeDuration, probeFps, relaySound, resolveMedia, secs, uid } = core
    const meta = parsePackArg(arg)
    if (!meta) return reply(PACK_USAGE)
    const found = resolveMedia(msg, m)
    if (!found || !found.isVideo) return reply('Kirim video dengan caption *.sad*, atau balas video dengan *.sad*')
    return submit(async () => {
      const tAll = Date.now()
      const prefix = `sad_${uid()}`
      const inF = `tmp/${prefix}_in.mp4`; const oggF = `tmp/${prefix}.ogg`; const webpF = `tmp/${prefix}.webp`
      log(`🔊 .sad untuk ${from}`)
      try {
        const buf = await downloadMediaMessage(found.target, 'buffer', {}, { reuploadRequest: sock.updateMediaMessage })
        fs.writeFileSync(inF, buf)
        const rawDur = await probeDuration(inF); const srcFps = await probeFps(inF)
        const duration = Math.min(loadConf().limitSa, rawDur)
        if (duration < 0.5) throw new Error('durasi video tidak terbaca')
        await cutNotice(rawDur, duration)
        await makeOgg(inF, oggF, duration)
        const oggDur = await probeDuration(oggF)
        const seconds = Math.max(1, Math.round(oggDur))
        log(`ℹ️ Video ${rawDur.toFixed(1)} dtk (${srcFps || '?'} fps), audio ${oggDur.toFixed(1)} dtk`)
        await makeSadWebp(inF, webpF, duration, srcFps, makeVF, true)
        const content = await buildSoundSticker(sock, webpF, oggF, seconds, FINAL_MAX_BYTES, meta.pack, meta.author)
        log(`📦 Ukuran akhir .sad: ${(fs.statSync(webpF).size / 1000).toFixed(0)} KB`)
        await relaySound(sock, jid, content)
        log(`✅ .sad terkirim, total ${secs(tAll)} dtk`)
      } catch (e) {
        const tanpaAudio = /does not contain any stream|Stream map/i.test(`${e.stderr || ''} ${e.message}`)
        log(`❌ .sad gagal: ${tanpaAudio ? 'tanpa audio' : e.message.split('\n')[0]}`)
        await reply(tanpaAudio ? '❌ Video ini tidak punya audio. Pakai .sd.' : '❌ Gagal .sad: ' + e.message.split('\n')[0]).catch(() => {})
      } finally { cleanTmp(prefix); await react('') }
    })
  }

  // .sd
  async function cmd_sd(mctx) {
    const { arg, from, m, msg, react, reply, send, sock, submit } = mctx
    const { FINAL_MAX_BYTES, PACK_USAGE, SD_MAX_SECONDS, addExif, cleanTmp, log, makeSadWebp, parsePackArg, probeDuration, probeFps, resolveMedia, secs, uid } = core
    const meta = parsePackArg(arg)
    if (!meta) return reply(PACK_USAGE)
    const found = resolveMedia(msg, m)
    if (!found || !found.isVideo) return reply('Kirim video dengan caption *.sd*, atau balas video dengan *.sd*')
    return submit(async () => {
      const tAll = Date.now()
      const prefix = `sd_${uid()}`
      const inF = `tmp/${prefix}_in.mp4`; const webpF = `tmp/${prefix}.webp`
      log(`📹 .sd untuk ${from}`)
      try {
        const buf = await downloadMediaMessage(found.target, 'buffer', {}, { reuploadRequest: sock.updateMediaMessage })
        fs.writeFileSync(inF, buf)
        const rawDur = await probeDuration(inF); const srcFps = await probeFps(inF)
        const duration = Math.min(SD_MAX_SECONDS, rawDur)
        if (duration < 0.2) throw new Error('durasi video tidak terbaca')
        log(`ℹ️ Video ${rawDur.toFixed(1)} dtk (${srcFps || '?'} fps)`)
        await makeSadWebp(inF, webpF, duration, srcFps)
        await addExif(webpF, meta.pack, meta.author, '🤖')
        const finalBytes = fs.statSync(webpF).size
        if (finalBytes > FINAL_MAX_BYTES) throw new Error('ukuran stiker melebihi 990 KB')
        log(`📦 Ukuran akhir .sd: ${(finalBytes / 1000).toFixed(0)} KB`)
        await send({ sticker: fs.readFileSync(webpF) }, { quoted: msg })
        log(`✅ .sd terkirim, total ${secs(tAll)} dtk`)
      } catch (e) {
        log(`❌ .sd gagal: ${e.message.split('\n')[0]}`)
        await reply('❌ Gagal .sd: ' + e.message.split('\n')[0]).catch(() => {})
      } finally { cleanTmp(prefix); await react('') }
    })
  }

  // .sbs
  async function cmd_sbs(mctx) {
    const { arg, from, m, msg, react, reply, send, sock, submit } = mctx
    const { PACK_USAGE, SBS_VF, S_MAX_SECONDS, addExif, cleanTmp, log, makeAnimatedWebp, mimeExt, parsePackArg, probeDuration, probeFps, resolveMedia, toStickerImage, uid } = core
    const meta = parsePackArg(arg)
    if (!meta) return reply(PACK_USAGE)
    const found = resolveMedia(msg, m)
    if (!found) return reply('Kirim gambar/video dengan caption *.sbs*, atau balas gambar/video dengan *.sbs*\n\nHasil dipaksa 1:1 (kotak, bisa tampak melar).')
    return submit(async () => {
      const prefix = `sbs_${uid()}`
      const inF = `tmp/${prefix}.${found.isVideo ? 'mp4' : mimeExt(found.mime)}`
      const outF = `tmp/${prefix}.webp`
      log(`🟦 .sbs (${found.isVideo ? 'video' : 'gambar'}) untuk ${from}`)
      try {
        const buf = await downloadMediaMessage(found.target, 'buffer', {}, { reuploadRequest: sock.updateMediaMessage })
        fs.writeFileSync(inF, buf)
        if (found.isVideo) {
          const rawDur = await probeDuration(inF); const srcFps = await probeFps(inF)
          const duration = Math.min(S_MAX_SECONDS, rawDur)
          if (duration < 0.2) throw new Error('durasi tidak terbaca')
          await makeAnimatedWebp(inF, outF, duration, srcFps, SBS_VF)
        } else {
          await toStickerImage(inF, outF, SBS_VF)
        }
        await addExif(outF, meta.pack, meta.author, '🤖')
        await send({ sticker: fs.readFileSync(outF) }, { quoted: msg })
        log('✅ .sbs terkirim')
      } catch (e) {
        log(`❌ .sbs gagal: ${e.message.split('\n')[0]}`)
        await reply('❌ Gagal: ' + e.message.split('\n')[0]).catch(() => {})
      } finally { cleanTmp(prefix); await react('') }
    })
  }

  // .sbsa
  async function cmd_sbsa(mctx) {
    const { arg, cutNotice, from, jid, m, msg, react, reply, sock, submit } = mctx
    const { PACK_USAGE, buildSoundSticker, cleanTmp, loadConf, log, makeOgg, makeSbsaWebp, parsePackArg, probeDuration, probeFps, relaySound, resolveMedia, secs, uid } = core
    const meta = parsePackArg(arg)
    if (!meta) return reply(PACK_USAGE)
    const found = resolveMedia(msg, m)
    if (!found || !found.isVideo) return reply('Kirim video dengan caption *.sbsa*, atau balas video dengan *.sbsa*\n\nStiker suara 1:1 (kotak, bisa tampak melar).')
    return submit(async () => {
      const tAll = Date.now()
      const prefix = `sbsa_${uid()}`
      const inF = `tmp/${prefix}_in.mp4`; const oggF = `tmp/${prefix}.ogg`; const webpF = `tmp/${prefix}.webp`
      log(`🔊 .sbsa untuk ${from}`)
      try {
        const buf = await downloadMediaMessage(found.target, 'buffer', {}, { reuploadRequest: sock.updateMediaMessage })
        fs.writeFileSync(inF, buf)
        const rawDur = await probeDuration(inF); const srcFps = await probeFps(inF)
        const duration = Math.min(loadConf().limitSa, rawDur)
        if (duration < 0.5) throw new Error('durasi video tidak terbaca')
        await cutNotice(rawDur, duration)
        await makeOgg(inF, oggF, duration)
        const oggDur = await probeDuration(oggF)
        const seconds = Math.max(1, Math.round(oggDur))
        log(`ℹ️ Video ${rawDur.toFixed(1)} dtk (${srcFps || '?'} fps), audio ${oggDur.toFixed(1)} dtk`)
        await makeSbsaWebp(inF, webpF, duration, srcFps)
        const content = await buildSoundSticker(sock, webpF, oggF, seconds, 0, meta.pack, meta.author)
        await relaySound(sock, jid, content)
        log(`✅ .sbsa terkirim, total ${secs(tAll)} dtk`)
      } catch (e) {
        const tanpaAudio = /does not contain any stream|Stream map/i.test(`${e.stderr || ''} ${e.message}`)
        log(`❌ .sbsa gagal: ${tanpaAudio ? 'tanpa audio' : e.message.split('\n')[0]}`)
        await reply(tanpaAudio ? '❌ Video ini tidak punya audio. Pakai .sbs.' : '❌ Gagal .sbsa: ' + e.message.split('\n')[0]).catch(() => {})
      } finally { cleanTmp(prefix); await react('') }
    })
  }

  // .sbsad
  async function cmd_sbsad(mctx) {
    const { arg, cutNotice, from, jid, m, msg, react, reply, sock, submit } = mctx
    const { FINAL_MAX_BYTES, PACK_USAGE, buildSoundSticker, cleanTmp, loadConf, log, makeOgg, makeSadWebp, makeVFSbs, parsePackArg, probeDuration, probeFps, relaySound, resolveMedia, secs, uid } = core
    const meta = parsePackArg(arg)
    if (!meta) return reply(PACK_USAGE)
    const found = resolveMedia(msg, m)
    if (!found || !found.isVideo) return reply('Kirim video dengan caption *.sbsad*, atau balas video dengan *.sbsad*\n\nStiker suara 1:1 (kotak, bisa tampak melar), fps sesuai *.setfps*.')
    return submit(async () => {
      const tAll = Date.now()
      const prefix = `sbsad_${uid()}`
      const inF = `tmp/${prefix}_in.mp4`; const oggF = `tmp/${prefix}.ogg`; const webpF = `tmp/${prefix}.webp`
      log(`🔊 .sbsad untuk ${from}`)
      try {
        const buf = await downloadMediaMessage(found.target, 'buffer', {}, { reuploadRequest: sock.updateMediaMessage })
        fs.writeFileSync(inF, buf)
        const rawDur = await probeDuration(inF); const srcFps = await probeFps(inF)
        const duration = Math.min(loadConf().limitSa, rawDur)
        if (duration < 0.5) throw new Error('durasi video tidak terbaca')
        await cutNotice(rawDur, duration)
        await makeOgg(inF, oggF, duration)
        const oggDur = await probeDuration(oggF)
        const seconds = Math.max(1, Math.round(oggDur))
        log(`ℹ️ Video ${rawDur.toFixed(1)} dtk (${srcFps || '?'} fps), audio ${oggDur.toFixed(1)} dtk`)
        await makeSadWebp(inF, webpF, duration, srcFps, makeVFSbs, true)
        const content = await buildSoundSticker(sock, webpF, oggF, seconds, FINAL_MAX_BYTES, meta.pack, meta.author)
        log(`📦 Ukuran akhir .sbsad: ${(fs.statSync(webpF).size / 1000).toFixed(0)} KB`)
        await relaySound(sock, jid, content)
        log(`✅ .sbsad terkirim, total ${secs(tAll)} dtk`)
      } catch (e) {
        const tanpaAudio = /does not contain any stream|Stream map/i.test(`${e.stderr || ''} ${e.message}`)
        log(`❌ .sbsad gagal: ${tanpaAudio ? 'tanpa audio' : e.message.split('\n')[0]}`)
        await reply(tanpaAudio ? '❌ Video ini tidak punya audio. Pakai .sbsd.' : '❌ Gagal .sbsad: ' + e.message.split('\n')[0]).catch(() => {})
      } finally { cleanTmp(prefix); await react('') }
    })
  }

  // .sbsd
  async function cmd_sbsd(mctx) {
    const { arg, from, m, msg, react, reply, send, sock, submit } = mctx
    const { FINAL_MAX_BYTES, PACK_USAGE, SD_MAX_SECONDS, addExif, cleanTmp, log, makeSadWebp, makeVFSbs, parsePackArg, probeDuration, probeFps, resolveMedia, secs, uid } = core
    const meta = parsePackArg(arg)
    if (!meta) return reply(PACK_USAGE)
    const found = resolveMedia(msg, m)
    if (!found || !found.isVideo) return reply('Kirim video dengan caption *.sbsd*, atau balas video dengan *.sbsd*\n\nStiker 1:1 (kotak, bisa tampak melar), fps sesuai *.setfps*.')
    return submit(async () => {
      const tAll = Date.now()
      const prefix = `sbsd_${uid()}`
      const inF = `tmp/${prefix}_in.mp4`; const webpF = `tmp/${prefix}.webp`
      log(`📹 .sbsd untuk ${from}`)
      try {
        const buf = await downloadMediaMessage(found.target, 'buffer', {}, { reuploadRequest: sock.updateMediaMessage })
        fs.writeFileSync(inF, buf)
        const rawDur = await probeDuration(inF); const srcFps = await probeFps(inF)
        const duration = Math.min(SD_MAX_SECONDS, rawDur)
        if (duration < 0.2) throw new Error('durasi video tidak terbaca')
        log(`ℹ️ Video ${rawDur.toFixed(1)} dtk (${srcFps || '?'} fps)`)
        await makeSadWebp(inF, webpF, duration, srcFps, makeVFSbs)
        await addExif(webpF, meta.pack, meta.author, '🤖')
        const finalBytes = fs.statSync(webpF).size
        if (finalBytes > FINAL_MAX_BYTES) throw new Error('ukuran stiker melebihi 990 KB')
        log(`📦 Ukuran akhir .sbsd: ${(finalBytes / 1000).toFixed(0)} KB`)
        await send({ sticker: fs.readFileSync(webpF) }, { quoted: msg })
        log(`✅ .sbsd terkirim, total ${secs(tAll)} dtk`)
      } catch (e) {
        log(`❌ .sbsd gagal: ${e.message.split('\n')[0]}`)
        await reply('❌ Gagal .sbsd: ' + e.message.split('\n')[0]).catch(() => {})
      } finally { cleanTmp(prefix); await react('') }
    })
  }

  // .sc
  async function cmd_sc(mctx) {
    const { arg, from, m, msg, react, reply, send, sock, submit } = mctx
    const { PACK_USAGE, SC_VF, S_MAX_SECONDS, addExif, cleanTmp, log, makeAnimatedWebp, mimeExt, parsePackArg, probeDuration, probeFps, resolveMedia, toStickerImage, uid } = core
    const meta = parsePackArg(arg)
    if (!meta) return reply(PACK_USAGE)
    const found = resolveMedia(msg, m)
    if (!found) return reply('Kirim gambar/video dengan caption *.sc*, atau balas gambar/video dengan *.sc*\n\nHasil 1:1 dipotong di tengah, tidak dilenturkan.')
    return submit(async () => {
      const prefix = `sc_${uid()}`
      const inF = `tmp/${prefix}.${found.isVideo ? 'mp4' : mimeExt(found.mime)}`
      const outF = `tmp/${prefix}.webp`
      log(`✂️ .sc (${found.isVideo ? 'video' : 'gambar'}) untuk ${from}`)
      try {
        const buf = await downloadMediaMessage(found.target, 'buffer', {}, { reuploadRequest: sock.updateMediaMessage })
        fs.writeFileSync(inF, buf)
        if (found.isVideo) {
          const rawDur = await probeDuration(inF); const srcFps = await probeFps(inF)
          const duration = Math.min(S_MAX_SECONDS, rawDur)
          if (duration < 0.2) throw new Error('durasi tidak terbaca')
          await makeAnimatedWebp(inF, outF, duration, srcFps, SC_VF)
        } else {
          await toStickerImage(inF, outF, SC_VF)
        }
        await addExif(outF, meta.pack, meta.author, '🤖')
        await send({ sticker: fs.readFileSync(outF) }, { quoted: msg })
        log('✅ .sc terkirim')
      } catch (e) {
        log(`❌ .sc gagal: ${e.message.split('\n')[0]}`)
        await reply('❌ Gagal .sc: ' + e.message.split('\n')[0]).catch(() => {})
      } finally { cleanTmp(prefix); await react('') }
    })
  }

  // .sca
  async function cmd_sca(mctx) {
    const { arg, cutNotice, from, jid, m, msg, react, reply, sock, submit } = mctx
    const { PACK_USAGE, SC_VF, buildSoundSticker, cleanTmp, loadConf, log, makeOgg, makeSbsaWebp, makeVFCrop, parsePackArg, probeDuration, probeFps, relaySound, resolveMedia, secs, uid } = core
    const meta = parsePackArg(arg)
    if (!meta) return reply(PACK_USAGE)
    const found = resolveMedia(msg, m)
    if (!found || !found.isVideo) return reply('Kirim video dengan caption *.sca*, atau balas video dengan *.sca*\n\nStiker suara 1:1, dipotong di tengah, tidak dilenturkan.')
    return submit(async () => {
      const tAll = Date.now()
      const prefix = `sca_${uid()}`
      const inF = `tmp/${prefix}_in.mp4`; const oggF = `tmp/${prefix}.ogg`; const webpF = `tmp/${prefix}.webp`
      log(`🔊 .sca untuk ${from}`)
      try {
        const buf = await downloadMediaMessage(found.target, 'buffer', {}, { reuploadRequest: sock.updateMediaMessage })
        fs.writeFileSync(inF, buf)
        const rawDur = await probeDuration(inF); const srcFps = await probeFps(inF)
        const duration = Math.min(loadConf().limitSa, rawDur)
        if (duration < 0.5) throw new Error('durasi video tidak terbaca')
        await cutNotice(rawDur, duration)
        await makeOgg(inF, oggF, duration)
        const oggDur = await probeDuration(oggF)
        const seconds = Math.max(1, Math.round(oggDur))
        log(`ℹ️ Video ${rawDur.toFixed(1)} dtk (${srcFps || '?'} fps), audio ${oggDur.toFixed(1)} dtk`)
        await makeSbsaWebp(inF, webpF, duration, srcFps, SC_VF, makeVFCrop)
        const content = await buildSoundSticker(sock, webpF, oggF, seconds, 0, meta.pack, meta.author)
        await relaySound(sock, jid, content)
        log(`✅ .sca terkirim, total ${secs(tAll)} dtk`)
      } catch (e) {
        const tanpaAudio = /does not contain any stream|Stream map/i.test(`${e.stderr || ''} ${e.message}`)
        log(`❌ .sca gagal: ${tanpaAudio ? 'tanpa audio' : e.message.split('\n')[0]}`)
        await reply(tanpaAudio ? '❌ Video ini tidak punya audio. Pakai .sc.' : '❌ Gagal .sca: ' + e.message.split('\n')[0]).catch(() => {})
      } finally { cleanTmp(prefix); await react('') }
    })
  }

  // .scad
  async function cmd_scad(mctx) {
    const { arg, cutNotice, from, jid, m, msg, react, reply, sock, submit } = mctx
    const { FINAL_MAX_BYTES, PACK_USAGE, buildSoundSticker, cleanTmp, loadConf, log, makeOgg, makeSadWebp, makeVFCrop, parsePackArg, probeDuration, probeFps, relaySound, resolveMedia, secs, uid } = core
    const meta = parsePackArg(arg)
    if (!meta) return reply(PACK_USAGE)
    const found = resolveMedia(msg, m)
    if (!found || !found.isVideo) return reply('Kirim video dengan caption *.scad*, atau balas video dengan *.scad*\n\nStiker suara 1:1, dipotong di tengah, fps sesuai *.setfps*.')
    return submit(async () => {
      const tAll = Date.now()
      const prefix = `scad_${uid()}`
      const inF = `tmp/${prefix}_in.mp4`; const oggF = `tmp/${prefix}.ogg`; const webpF = `tmp/${prefix}.webp`
      log(`🔊 .scad untuk ${from}`)
      try {
        const buf = await downloadMediaMessage(found.target, 'buffer', {}, { reuploadRequest: sock.updateMediaMessage })
        fs.writeFileSync(inF, buf)
        const rawDur = await probeDuration(inF); const srcFps = await probeFps(inF)
        const duration = Math.min(loadConf().limitSa, rawDur)
        if (duration < 0.5) throw new Error('durasi video tidak terbaca')
        await cutNotice(rawDur, duration)
        await makeOgg(inF, oggF, duration)
        const oggDur = await probeDuration(oggF)
        const seconds = Math.max(1, Math.round(oggDur))
        log(`ℹ️ Video ${rawDur.toFixed(1)} dtk (${srcFps || '?'} fps), audio ${oggDur.toFixed(1)} dtk`)
        await makeSadWebp(inF, webpF, duration, srcFps, makeVFCrop, true)
        const content = await buildSoundSticker(sock, webpF, oggF, seconds, FINAL_MAX_BYTES, meta.pack, meta.author)
        log(`📦 Ukuran akhir .scad: ${(fs.statSync(webpF).size / 1000).toFixed(0)} KB`)
        await relaySound(sock, jid, content)
        log(`✅ .scad terkirim, total ${secs(tAll)} dtk`)
      } catch (e) {
        const tanpaAudio = /does not contain any stream|Stream map/i.test(`${e.stderr || ''} ${e.message}`)
        log(`❌ .scad gagal: ${tanpaAudio ? 'tanpa audio' : e.message.split('\n')[0]}`)
        await reply(tanpaAudio ? '❌ Video ini tidak punya audio. Pakai .scd.' : '❌ Gagal .scad: ' + e.message.split('\n')[0]).catch(() => {})
      } finally { cleanTmp(prefix); await react('') }
    })
  }

  // .scd
  async function cmd_scd(mctx) {
    const { arg, from, m, msg, react, reply, send, sock, submit } = mctx
    const { FINAL_MAX_BYTES, PACK_USAGE, SD_MAX_SECONDS, addExif, cleanTmp, log, makeSadWebp, makeVFCrop, parsePackArg, probeDuration, probeFps, resolveMedia, secs, uid } = core
    const meta = parsePackArg(arg)
    if (!meta) return reply(PACK_USAGE)
    const found = resolveMedia(msg, m)
    if (!found || !found.isVideo) return reply('Kirim video dengan caption *.scd*, atau balas video dengan *.scd*\n\nStiker 1:1 dipotong di tengah, fps sesuai *.setfps*.')
    return submit(async () => {
      const tAll = Date.now()
      const prefix = `scd_${uid()}`
      const inF = `tmp/${prefix}_in.mp4`; const webpF = `tmp/${prefix}.webp`
      log(`📹 .scd untuk ${from}`)
      try {
        const buf = await downloadMediaMessage(found.target, 'buffer', {}, { reuploadRequest: sock.updateMediaMessage })
        fs.writeFileSync(inF, buf)
        const rawDur = await probeDuration(inF); const srcFps = await probeFps(inF)
        const duration = Math.min(SD_MAX_SECONDS, rawDur)
        if (duration < 0.2) throw new Error('durasi video tidak terbaca')
        log(`ℹ️ Video ${rawDur.toFixed(1)} dtk (${srcFps || '?'} fps)`)
        await makeSadWebp(inF, webpF, duration, srcFps, makeVFCrop)
        await addExif(webpF, meta.pack, meta.author, '🤖')
        const finalBytes = fs.statSync(webpF).size
        if (finalBytes > FINAL_MAX_BYTES) throw new Error('ukuran stiker melebihi 990 KB')
        log(`📦 Ukuran akhir .scd: ${(finalBytes / 1000).toFixed(0)} KB`)
        await send({ sticker: fs.readFileSync(webpF) }, { quoted: msg })
        log(`✅ .scd terkirim, total ${secs(tAll)} dtk`)
      } catch (e) {
        log(`❌ .scd gagal: ${e.message.split('\n')[0]}`)
        await reply('❌ Gagal .scd: ' + e.message.split('\n')[0]).catch(() => {})
      } finally { cleanTmp(prefix); await react('') }
    })
  }

  // .smeme
  async function cmd_smeme(mctx) {
    const { arg, from, jid, m, msg, react, reply, send, sock, submit } = mctx
    const { MEME_FONT, S_MAX_SECONDS, addExif, bufSha, burnMemeVideo, cachedProduce, cleanTmp, execFileP, incomingStickers, isAnimatedWebp, log, makeAnimatedWebp, memeFailWhy, mimeExt, parsePackArg, probeDuration, probeFps, readSoundSha, relayExistingSound, renderMemeStillWebp, resolveMedia, sentCache, splitMemeArg, uid, webpMaxBytes, webpToPng } = core
    const { topT, botT, packPart } = splitMemeArg(arg)
    if (!topT && !botT) {
      return reply('Gunakan: *.smeme <teks atas>|<teks bawah>*\nContoh: .smeme kamu lagi apa|aku lagi mikirin kamu\n\nBisa pada gambar, video, GIF, atau dengan membalas stiker.\nVideo dan GIF jadi stiker tanpa suara (maks. 6 dtk).\nBalas stiker bersuara supaya suaranya tetap ada.\nPack khusus: *.smeme atas|bawah :: Pack|Author*\nTanpa tanda | berarti teks hanya di atas.')
    }
    if (packPart && !packPart.includes('|')) return reply('Pack khusus .smeme: *.smeme atas|bawah :: Nama|Author*\nKedua sisi wajib diisi.')
    const meta = parsePackArg(packPart)
    if (!meta) return reply('Pack khusus .smeme: *.smeme atas|bawah :: Nama|Author*\nKedua sisi wajib diisi.')
    if (!fs.existsSync(MEME_FONT)) {
      log('❌ .smeme: file meme.ttf tidak ada di folder bot')
      return reply('❌ Font meme belum dipasang. Taruh file font .ttf bernama *meme.ttf* di folder bot.')
    }
    const ctx = m.extendedTextMessage?.contextInfo
    const quoted = ctx?.quotedMessage
    const quotedSticker = quoted?.stickerMessage || quoted?.lottieStickerMessage?.message?.stickerMessage
    const directSticker = quotedSticker ? null : m.stickerMessage
    const srcSticker = quotedSticker || directSticker
    if (quoted?.lottieStickerMessage || srcSticker?.isLottie) return reply('❌ Stiker Lottie belum bisa dijadikan meme.')
    const found = srcSticker ? null : resolveMedia(msg, m)
    if (!srcSticker && !found) return reply('Kirim gambar/video/GIF dengan caption *.smeme <atas>|<bawah>*, atau balas gambar/video/GIF/stiker dengan perintah itu.')
    return submit(async () => {
      const prefix = `smeme_${uid()}`
      const outF = `tmp/${prefix}.webp`
      log(`💬 .smeme untuk ${from}`)
      try {
        if (srcSticker) {
          const quotedId = quotedSticker ? ctx.stanzaId : msg.key.id
          const stored = quotedId ? incomingStickers.get(quotedId) : null
          const cachedSticker = stored?.message?.stickerMessage || (quotedId ? sentCache.get(quotedId)?.stickerMessage : null)
          const audioMsg = srcSticker.audioMessage || cachedSticker?.audioMessage || null
          const srcKey = quotedSticker
            ? { remoteJid: jid, id: quotedId, participant: ctx.participant, fromMe: false }
            : msg.key
          const srcMsg = stored && !srcSticker.audioMessage
            ? stored
            : { key: srcKey, message: quotedSticker ? quoted : { stickerMessage: srcSticker } }
          const webpBuf = await downloadMediaMessage(srcMsg, 'buffer', {}, {
            reuploadRequest: sock.updateMediaMessage,
            logger: pino({ level: 'silent' }),
          })
          const srcWebp = `tmp/${prefix}_src.webp`
          fs.writeFileSync(srcWebp, webpBuf)
          if (audioMsg) {
            const soundSha = await readSoundSha(srcWebp)
            await cachedProduce('.smeme', ['stiker-suara', bufSha(webpBuf), topT, botT, S_MAX_SECONDS, webpMaxBytes()], outF, async () => {
            let keptMotion = false
            if (isAnimatedWebp(webpBuf)) {
              const decoded = `tmp/${prefix}_dec.mp4`
              const burned = `tmp/${prefix}_mid.mp4`
              try {
                await execFileP('ffmpeg', ['-y', '-i', srcWebp, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p', '-an', decoded])
                const d = await probeDuration(decoded)
                if (d >= 0.2 && fs.existsSync(decoded) && fs.statSync(decoded).size > 0) {
                  const srcFps = await probeFps(decoded)
                  await burnMemeVideo(decoded, burned, prefix, topT, botT, d)
                  await makeAnimatedWebp(burned, outF, d, srcFps)
                  keptMotion = true
                }
              } catch (e) {
                log(`⚠️ .smeme suara: animasi tidak dipakai (${String(e.message).split('\n')[0]})`)
              }
            }
            if (!keptMotion) {
              const png = `tmp/${prefix}.png`
              await webpToPng(srcWebp, png)
              await renderMemeStillWebp(png, outF, prefix, topT, botT)
            }
            })
            await relayExistingSound(sock, jid, outF, audioMsg, meta.pack, meta.author, soundSha)
            log('✅ .smeme stiker suara terkirim')
          } else {
            const png = `tmp/${prefix}.png`
            let size = 'cache'
            await cachedProduce('.smeme', ['stiker', bufSha(webpBuf), topT, botT], outF, async () => {
              await webpToPng(srcWebp, png)
              size = `${await renderMemeStillWebp(png, outF, prefix, topT, botT)}px`
            })
            await addExif(outF, meta.pack, meta.author, '🤖')
            await send({ sticker: fs.readFileSync(outF) }, { quoted: msg })
            log(`✅ .smeme dari stiker terkirim (font ${size})`)
          }
        } else {
          const motion = found.isVideo || /gif/i.test(found.mime || '')
          const inF = `tmp/${prefix}_in.${found.isVideo ? 'mp4' : mimeExt(found.mime)}`
          const buf = await downloadMediaMessage(found.target, 'buffer', {}, { reuploadRequest: sock.updateMediaMessage })
          fs.writeFileSync(inF, buf)
          if (motion) {
            let info = 'dari cache'
            await cachedProduce('.smeme', ['gerak', bufSha(buf), topT, botT, S_MAX_SECONDS, webpMaxBytes()], outF, async () => {
              const rawDur = await probeDuration(inF)
              const duration = Math.min(S_MAX_SECONDS, rawDur)
              if (duration < 0.2) throw new Error('durasi tidak terbaca')
              const srcFps = await probeFps(inF)
              const midF = `tmp/${prefix}_mid.mp4`
              const size = await burnMemeVideo(inF, midF, prefix, topT, botT, duration)
              await makeAnimatedWebp(midF, outF, duration, srcFps)
              info = `font ${size}px, ${duration.toFixed(1)} dtk`
            })
            await addExif(outF, meta.pack, meta.author, '🤖')
            await send({ sticker: fs.readFileSync(outF) }, { quoted: msg })
            log(`✅ .smeme video/gif terkirim (${info})`)
          } else {
            let info = 'dari cache'
            await cachedProduce('.smeme', ['diam', bufSha(buf), topT, botT], outF, async () => {
              info = `font ${await renderMemeStillWebp(inF, outF, prefix, topT, botT)}px`
            })
            await addExif(outF, meta.pack, meta.author, '🤖')
            await send({ sticker: fs.readFileSync(outF) }, { quoted: msg })
            log(`✅ .smeme terkirim (${info})`)
          }
        }
      } catch (e) {
        const why = memeFailWhy(e)
        log(`❌ .smeme gagal: ${why}`)
        await reply('❌ Gagal .smeme: ' + why).catch(() => {})
      } finally { cleanTmp(prefix); await react('') }
    })
  }

  // .smemed
  async function cmd_smemed(mctx) {
    const { arg, from, jid, m, msg, react, reply, send, sock, submit } = mctx
    const { FINAL_MAX_BYTES, MEME_FONT, SD_MAX_SECONDS, addExif, animatedWebpToGif, bufSha, burnMemeAlpha, burnMemeVideo, cachedProduce, cleanTmp, findStickerSource, isAnimatedWebp, loadConf, loadSticker, log, makeSadWebp, makeVF, memeFailWhy, parsePackArg, probeDuration, probeFps, readSoundSha, relayExistingSound, resolveMedia, splitMemeArg, uid, webpMaxBytes } = core
    const usage = 'Gunakan: *.smemed <teks atas>|<teks bawah>*\nKirim video/GIF dengan caption tersebut, atau balas video/GIF/stiker animated.\nFps sesuai *.setfps*. Video & GIF tanpa suara (maks. 6 dtk). Stiker bersuara tetap bersuara.\nPack khusus: *.smemed atas|bawah :: Pack|Author*'
    const { topT, botT, packPart } = splitMemeArg(arg)
    if (!topT && !botT) return reply(usage)
    const meta = packPart && !packPart.includes('|') ? null : parsePackArg(packPart)
    if (!meta) return reply('Pack khusus .smemed: *.smemed atas|bawah :: Nama|Author*\nKedua sisi wajib diisi.')
    if (!fs.existsSync(MEME_FONT)) return reply('❌ Font meme belum dipasang. Taruh file font .ttf bernama *meme.ttf* di folder bot.')
    const found = resolveMedia(msg, m)
    const video = found?.isVideo ? found : null
    const src = video ? null : findStickerSource(msg, m)
    if (!video && !src) return reply(usage)
    if (src?.lottie) return reply('❌ Stiker Lottie belum bisa dijadikan meme.')
    return submit(async () => {
      const prefix = `smemed_${uid()}`
      const outF = `tmp/${prefix}.webp`
      log(`💬 .smemed untuk ${from}`)
      try {
        if (video) {
          const inF = `tmp/${prefix}_in.mp4`; const midF = `tmp/${prefix}_mid.mp4`
          const buf = await downloadMediaMessage(video.target, 'buffer', {}, { reuploadRequest: sock.updateMediaMessage })
          fs.writeFileSync(inF, buf)
          await cachedProduce('.smemed', ['video', bufSha(buf), topT, botT, SD_MAX_SECONDS, loadConf().fps, webpMaxBytes()], outF, async () => {
            const rawDur = await probeDuration(inF)
            const duration = Math.min(SD_MAX_SECONDS, rawDur)
            if (duration < 0.2) throw new Error('durasi tidak terbaca')
            const srcFps = await probeFps(inF)
            await burnMemeVideo(inF, midF, prefix, topT, botT, duration)
            await makeSadWebp(midF, outF, duration, srcFps)
          })
        } else {
          const { buf, audioMsg } = await loadSticker(sock, src)
          const srcWebp = `tmp/${prefix}_src.webp`
          fs.writeFileSync(srcWebp, buf)
          if (!isAnimatedWebp(buf)) throw new Error('stiker ini tidak bergerak. Gunakan .smeme')
          const soundSha = await readSoundSha(srcWebp)
          if (!audioMsg && soundSha) throw new Error('audio stiker ini tidak terbaca. Kirim ulang stikernya, lalu coba lagi')
          const decoded = `tmp/${prefix}_dec.mov`; const midF = `tmp/${prefix}_mid.mov`
          const maxSec = audioMsg ? loadConf().limitSa : SD_MAX_SECONDS
          await cachedProduce('.smemed', ['stiker', bufSha(buf), topT, botT, maxSec, loadConf().fps, webpMaxBytes(), audioMsg ? 'suara' : 'senyap'], outF, async () => {
            await animatedWebpToGif(buf, decoded, prefix, { alpha: true, maxMs: maxSec * 1000, minMs: 0 })
            const duration = Math.min(maxSec, await probeDuration(decoded))
            if (!(duration > 0)) throw new Error('durasi stiker tidak terbaca')
            await burnMemeAlpha(decoded, midF, prefix, topT, botT, duration)
            await makeSadWebp(midF, outF, duration, 20, makeVF, !!audioMsg)
          })
          if (audioMsg) {
            await relayExistingSound(sock, jid, outF, audioMsg, meta.pack, meta.author, soundSha)
            log('✅ .smemed stiker suara terkirim')
            return
          }
        }
        await addExif(outF, meta.pack, meta.author, '🤖')
        if (fs.statSync(outF).size > FINAL_MAX_BYTES) throw new Error('ukuran stiker melebihi 990 KB')
        await send({ sticker: fs.readFileSync(outF) }, { quoted: msg })
        log('✅ .smemed terkirim')
      } catch (e) {
        const why = memeFailWhy(e)
        log(`❌ .smemed gagal: ${why}`)
        await reply('❌ Gagal .smemed: ' + why).catch(() => {})
      } finally { cleanTmp(prefix); await react('') }
    })
  }

  // .swm
  async function cmd_swm(mctx) {
    const { arg, from, jid, m, msg, react, reply, send, sock, submit } = mctx
    const { S_MAX_SECONDS, addExif, cleanTmp, incomingStickers, log, makeAnimatedWebp, mimeExt, probeDuration, probeFps, relaySound, resolveMedia, secs, sentCache, toStickerImage, uid } = core
    const bar = arg.indexOf('|')
    const name = (bar >= 0 ? arg.slice(0, bar) : arg).trim().slice(0, 40)
    const author = (bar >= 0 ? arg.slice(bar + 1) : '').trim().slice(0, 40)
    if (!name || !author) {
      return reply('Gunakan: *.swm <nama>|<author>*\nContoh: .swm Stiker Lucu|Budi\n\nBisa dipakai untuk:\n• Kirim gambar/video dengan caption .swm\n• Balas gambar/video dengan .swm\n• Balas stiker apa pun dengan .swm')
    }

    // Cek reply ke stiker dulu
    const ctx = m.extendedTextMessage?.contextInfo
    const quoted = ctx?.quotedMessage
    const quotedSticker = quoted?.stickerMessage
    const directSticker = m.stickerMessage

    if (quotedSticker || directSticker) {
      const srcSticker = quotedSticker || directSticker
      const quotedId = ctx?.stanzaId
      // Salinan asli stiker masuk (yang punya audio), lalu cache stiker buatan bot
      const stored = quotedId ? incomingStickers.get(quotedId) : null
      const cachedSticker = stored?.message?.stickerMessage || (quotedId ? sentCache.get(quotedId)?.stickerMessage : null)
      const isAudio = !!(srcSticker.audioMessage || cachedSticker?.audioMessage)
      const srcKey = quotedSticker
        ? { remoteJid: jid, id: quotedId, participant: ctx.participant, fromMe: false }
        : msg.key
      // Kalau stiker yang di-reply tidak membawa audio, pakai pesan asli yang tersimpan
      const srcMsg = stored && !srcSticker.audioMessage
        ? stored
        : { key: srcKey, message: quotedSticker ? quoted : { stickerMessage: srcSticker } }

      return submit(async () => {
        const tAll = Date.now()
        const prefix = `swm_${uid()}`
        const webpF = `tmp/${prefix}.webp`
        log(`✏️ .swm dari stiker (${isAudio ? 'audio' : srcSticker.isAnimated ? 'animated' : 'static'})`)
        try {
          const webpBuf = await downloadMediaMessage(srcMsg, 'buffer', {}, {
            reuploadRequest: sock.updateMediaMessage,
            logger: pino({ level: 'silent' }),
          })
          fs.writeFileSync(webpF, webpBuf)

          if (isAudio) {
            // Pakai audioMessage LAMA — jangan re-upload audio.
            const audioMsg = srcSticker.audioMessage || cachedSticker?.audioMessage
            if (!srcSticker.audioMessage && cachedSticker?.audioMessage) log(`📦 Pakai audioMessage dari cache ${quotedId}`)
            if (!audioMsg) throw new Error('audioMessage tidak terbaca dari stiker ini')

            // Baca sound-sha256 lama dari EXIF webp
            let oldSoundSha = null
            try {
              const img = new webpmux.Image()
              await img.load(webpF)
              if (img.exif && img.exif.length > 22) {
                const parsed = JSON.parse(img.exif.slice(22).toString('utf8'))
                oldSoundSha = parsed['sound-sha256'] || null
              }
            } catch (e) {
              log(`⚠️ Baca EXIF lama gagal: ${e.message}`)
            }

            // Edit EXIF saja (pack/author baru, soundSha tetap lama)
            await addExif(webpF, name, author, '🔊', oldSoundSha)

            // Re-upload HANYA webp. Audio tetap pakai audioMessage lama.
            const opts = { upload: sock.waUploadToServer, logger: pino({ level: 'silent' }) }
            const stickerUp = await prepareWAMessageMedia({ sticker: fs.readFileSync(webpF) }, opts)
            const sticker = { ...stickerUp.stickerMessage, isAnimated: true, width: 512, height: 512 }
            sticker.audioMessage = audioMsg

            await relaySound(sock, jid, { stickerMessage: sticker })
            log(`✅ .swm audio selesai (${secs(tAll)} dtk, tanpa re-upload audio)`)
          } else {
            // Stiker biasa/animated — cukup edit EXIF & kirim ulang
            await addExif(webpF, name, author, '🤖')
            await send({ sticker: fs.readFileSync(webpF) }, { quoted: msg })
            log(`✅ .swm static/animated selesai (${secs(tAll)} dtk)`)
          }
        } catch (e) {
          log(`❌ .swm gagal: ${e.message.split('\n')[0]}`)
          await reply('❌ Gagal .swm: ' + e.message.split('\n')[0]).catch(() => {})
        } finally {
          cleanTmp(prefix)
          await react('')
        }
      })
    }

    // Fallback: gambar/video dengan caption .swm
    const found = resolveMedia(msg, m)
    if (!found) return reply('Kirim gambar/video/dokumen gambar dengan caption *.swm <nama>|<author>*, atau balas gambar/video/dokumen gambar/stiker dengan perintah tersebut.')

    return submit(async () => {
      const prefix = `stk_${uid()}`
      const inF = `tmp/${prefix}.${found.isVideo ? 'mp4' : mimeExt(found.mime)}`
      const outF = `tmp/${prefix}.webp`
      log(`🎨 .swm (${found.isVideo ? 'video' : 'gambar'}) untuk ${from}`)
      try {
        const buf = await downloadMediaMessage(found.target, 'buffer', {}, { reuploadRequest: sock.updateMediaMessage })
        fs.writeFileSync(inF, buf)
        if (found.isVideo) {
          const rawDur = await probeDuration(inF); const srcFps = await probeFps(inF)
          const duration = Math.min(S_MAX_SECONDS, rawDur)
          if (duration < 0.2) throw new Error('durasi tidak terbaca')
          await makeAnimatedWebp(inF, outF, duration, srcFps)
        } else {
          await toStickerImage(inF, outF)
        }
        await addExif(outF, name, author, '🤖')
        await send({ sticker: fs.readFileSync(outF) }, { quoted: msg })
        log('✅ .swm terkirim')
      } catch (e) {
        log(`❌ .swm gagal: ${e.message.split('\n')[0]}`)
        await reply('❌ Gagal: ' + e.message.split('\n')[0]).catch(() => {})
      } finally { cleanTmp(prefix); await react('') }
    })
  }

  // .s
  async function cmd_s(mctx) {
    const { arg, from, m, msg, react, reply, send, sock, submit } = mctx
    const { PACK_USAGE, S_MAX_SECONDS, addExif, cleanTmp, log, makeAnimatedWebp, mimeExt, parsePackArg, probeDuration, probeFps, resolveMedia, toStickerImage, uid } = core
    const meta = parsePackArg(arg)
    if (!meta) return reply(PACK_USAGE)
    const found = resolveMedia(msg, m)
    if (!found) return reply('Kirim gambar/video dengan caption *.s*, atau balas gambar/video dengan *.s*')
    return submit(async () => {
      const prefix = `stk_${uid()}`
      const inF = `tmp/${prefix}.${found.isVideo ? 'mp4' : mimeExt(found.mime)}`
      const outF = `tmp/${prefix}.webp`
      log(`🎨 .s (${found.isVideo ? 'video' : 'gambar'}) untuk ${from}`)
      try {
        const buf = await downloadMediaMessage(found.target, 'buffer', {}, { reuploadRequest: sock.updateMediaMessage })
        fs.writeFileSync(inF, buf)
        if (found.isVideo) {
          const rawDur = await probeDuration(inF); const srcFps = await probeFps(inF)
          const duration = Math.min(S_MAX_SECONDS, rawDur)
          if (duration < 0.2) throw new Error('durasi tidak terbaca')
          await makeAnimatedWebp(inF, outF, duration, srcFps)
        } else {
          await toStickerImage(inF, outF)
        }
        await addExif(outF, meta.pack, meta.author, '🤖')
        await send({ sticker: fs.readFileSync(outF) }, { quoted: msg })
        log('✅ Stiker terkirim')
      } catch (e) {
        log(`❌ Gagal .s: ${e.message.split('\n')[0]}`)
        await reply('❌ Gagal: ' + e.message.split('\n')[0]).catch(() => {})
      } finally { cleanTmp(prefix); await react('') }
    })
  }

  const HANDLERS = {
    '.setpack': cmd_setpack,
    '.setauthor': cmd_setpack,
    '.setlimitsa': cmd_setlimitsa,
    '.setfps': cmd_setfps,
    '.sa': cmd_sa,
    '.sad': cmd_sad,
    '.sd': cmd_sd,
    '.sbs': cmd_sbs,
    '.sbsa': cmd_sbsa,
    '.sbsad': cmd_sbsad,
    '.sbsd': cmd_sbsd,
    '.sc': cmd_sc,
    '.sca': cmd_sca,
    '.scad': cmd_scad,
    '.scd': cmd_scd,
    '.smeme': cmd_smeme,
    '.smemed': cmd_smemed,
    '.swm': cmd_swm,
    '.s': cmd_s,
  }

  return {
    name: 'stiker',
    menuOrder: 10,
    menus: {
      stiker: (cf) => `_Dasar_
▸ *.s* — gambar/video jadi stiker (6 dtk)
▸ *.sd* — animasi ${cf.fps} fps (6 dtk)
▸ *.sa* — stiker bersuara (${cf.limitSa} dtk)
▸ *.sad* — bersuara, ${cf.fps} fps (${cf.limitSa} dtk)

_1:1 melar_
▸ *.sbs* / *.sbsd* — tanpa suara / ${cf.fps} fps (6 dtk)
▸ *.sbsa* / *.sbsad* — bersuara / bersuara ${cf.fps} fps (${cf.limitSa} dtk)

_1:1 potong tengah_
▸ *.sc* / *.scd* — tanpa suara / ${cf.fps} fps (6 dtk)
▸ *.sca* / *.scad* — bersuara / bersuara ${cf.fps} fps (${cf.limitSa} dtk)

_Meme & nama pack_
▸ *.smeme <atas>|<bawah>* — meme dari gambar, video, GIF, atau stiker
   Video & GIF tanpa suara (6 dtk). Balas stiker bersuara agar tetap bersuara.
   Pack: *.smeme atas|bawah :: pack|author*
▸ *.smemed <atas>|<bawah>* — meme animasi ${cf.fps} fps
▸ *.swm <nama>|<author>* — ganti nama stiker atau buat dari gambar/video
▸ Pack khusus: *<perintah> <pack>|<author>*, contoh: .s Lucu|Budi`,
      pengaturan: `▸ *.setpack <nama>* — nama pack bawaan (owner)
▸ *.setauthor <nama>* — author bawaan (owner)
▸ *.setlimitsa <1-30>* — durasi maksimal stiker bersuara, detik (owner)
▸ *.setfps <1-20>* — fps untuk .sd .sad .sbsd .sbsad .scd .scad .smemed (owner)`,
    },
    direct: true,
    cmds: Object.keys(HANDLERS),
    run: (mctx) => HANDLERS[mctx.cmd](mctx),
  }
}
