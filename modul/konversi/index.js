// modul/konversi/index.js — Konversi media: .toimg .togif .tovid .tomp3 dan efek .pudin .burikin
// Dipindahkan dari virgobot8.js tanpa perubahan perilaku. Modul ini dimuat otomatis oleh loader (folder modul/).
// "direct": perintah dijalankan langsung dengan konteks lengkap (sock, msg, m, jid, isGroup, isOwner, realOwner, from, text, first, arg, cmd,
// send, reply, react, submit, cutNotice) dan galatnya ditangani sama seperti perintah inti. Fungsi/variabel inti diambil lewat api.core.
const { downloadMediaMessage } = require('@whiskeysockets/baileys')
const fs = require('fs')
const pino = require('pino')

module.exports = (api) => {
  const core = api.core

  // .pudin
  async function cmd_pudin(mctx) {
    const { from, m, msg, react, reply, send, sock, submit } = mctx
    const { PUDIN_MAX_SECONDS, bufSha, cachedProduce, cleanTmp, execFileP, hasAudioStream, log, mimeExt, pudinFilter, resolveMedia, uid } = core
    const found = resolveMedia(msg, m)
    if (!found) return reply('Kirim foto/video/GIF dengan caption *.pudin*, atau balas foto/video/GIF dengan *.pudin*\n\nHasil dipenyet 68,36% mengikuti ukuran asli (9:16 menjadi 16:9) dan dibuat sangat jelek. Video dipotong 5 menit. Audio video tetap biasa.')
    return submit(async () => {
      const prefix = `pudin_${uid()}`
      const motion = found.isVideo || /gif/i.test(found.mime || '')
      const inF = `tmp/${prefix}_in.${found.isVideo ? 'mp4' : mimeExt(found.mime)}`
      const outF = motion ? `tmp/${prefix}.mp4` : `tmp/${prefix}.jpg`
      log(`🤡 .pudin ${from}`)
      try {
        const buf = await downloadMediaMessage(found.target, 'buffer', {}, { reuploadRequest: sock.updateMediaMessage })
        fs.writeFileSync(inF, buf)
        const hit = await cachedProduce('.pudin', [bufSha(buf), motion ? 'gerak' : 'diam', found.gif ? 'gif' : 'bukan-gif', PUDIN_MAX_SECONDS], outF, async () => {
          const squash = await pudinFilter(inF, prefix)
          if (motion) {
            const audio = !found.gif && await hasAudioStream(inF)
            const args = [
              '-y', '-i', inF, '-t', String(PUDIN_MAX_SECONDS),
              '-vf', `${squash},fps=10`,
              '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '42', '-pix_fmt', 'yuv420p',
            ]
            if (audio) args.push('-c:a', 'aac', '-b:a', '64k', '-ac', '1')
            else args.push('-an')
            args.push(outF)
            await execFileP('ffmpeg', args)
          } else {
            await execFileP('ffmpeg', [
              '-y', '-i', inF, '-vf', squash,
              '-frames:v', '1', '-q:v', '20', outF,
            ])
          }
        })
        if (motion) await send({ video: fs.readFileSync(outF), mimetype: 'video/mp4', gifPlayback: !!found.gif, caption: '🤡 pudin' }, { quoted: msg })
        else await send({ image: fs.readFileSync(outF), caption: '🤡 pudin' }, { quoted: msg })
        log(`✅ .pudin terkirim${hit ? ' (dari cache)' : ''}`)
      } catch (e) {
        log(`❌ .pudin gagal: ${e.message.split('\n')[0]}`)
        await reply('❌ Gagal .pudin: ' + e.message.split('\n')[0]).catch(() => {})
      } finally { cleanTmp(prefix); await react('') }
    })
  }

  // .burikin
  async function cmd_burikin(mctx) {
    const { from, m, msg, react, reply, send, sock, submit } = mctx
    const { BURIKIN_MAX_SECONDS, bufSha, cachedProduce, cleanTmp, execFileP, hasAudioStream, log, resolveMedia, uid } = core
    const found = resolveMedia(msg, m)
    if (!found || !found.isVideo) return reply('Kirim video dengan caption *.burikin*, atau balas video dengan *.burikin*\n\nVideo tidak dilenturkan. Kualitas dan audionya dibuat seperti HP jadul. Maksimal 5 menit.')
    return submit(async () => {
      const prefix = `burik_${uid()}`
      const inF = `tmp/${prefix}_in.mp4`
      const outF = `tmp/${prefix}.mp4`
      log(`📞 .burikin ${from}`)
      try {
        const buf = await downloadMediaMessage(found.target, 'buffer', {}, { reuploadRequest: sock.updateMediaMessage })
        fs.writeFileSync(inF, buf)
        const hit = await cachedProduce('.burikin', [bufSha(buf), BURIKIN_MAX_SECONDS], outF, async () => {
          const audio = await hasAudioStream(inF)
          const args = [
            '-y', '-i', inF, '-t', String(BURIKIN_MAX_SECONDS),
            '-vf', 'scale=-2:144,fps=8,eq=saturation=0.55',
            '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '48', '-b:v', '60k', '-maxrate', '70k', '-bufsize', '70k',
            '-pix_fmt', 'yuv420p',
          ]
          if (audio) args.push('-af', 'highpass=f=300,lowpass=f=3400,aresample=16000', '-c:a', 'aac', '-b:a', '24k', '-ac', '1')
          else args.push('-an')
          args.push(outF)
          await execFileP('ffmpeg', args)
        })
        await send({ video: fs.readFileSync(outF), mimetype: 'video/mp4', caption: '📞 burikin' }, { quoted: msg })
        log(`✅ .burikin terkirim${hit ? ' (dari cache)' : ''}`)
      } catch (e) {
        log(`❌ .burikin gagal: ${e.message.split('\n')[0]}`)
        await reply('❌ Gagal .burikin: ' + e.message.split('\n')[0]).catch(() => {})
      } finally { cleanTmp(prefix); await react('') }
    })
  }

  // .tomp3
  async function cmd_tomp3(mctx) {
    const { from, m, msg, react, reply, send, sock, submit } = mctx
    const { MAX_AUDIO_MB, bufSha, cachedProduce, cleanTmp, extractAudio, findStickerSource, isAnimatedWebp, loadSticker, log, readSoundSha, resolveMedia, uid } = core
    const found = resolveMedia(msg, m)
    const videoSrc = found && found.isVideo ? found : null
    const stickerSrc = videoSrc ? null : findStickerSource(msg, m)
    if (!videoSrc && !stickerSrc) return reply('Kirim video dengan caption *.tomp3*, atau balas video / stiker bersuara dengan *.tomp3*')
    if (stickerSrc?.lottie) return reply('❌ Stiker jenis Lottie belum bisa dijadikan MP3.')
    return submit(async () => {
      const prefix = `mp3_${uid()}`
      const inF = `tmp/${prefix}_in.mp4`; const outF = `tmp/${prefix}.mp3`
      log(`🎞️ .tomp3 ${stickerSrc ? '(stiker) ' : ''}${from}`)
      try {
        if (videoSrc) {
          const buf = await downloadMediaMessage(videoSrc.target, 'buffer', {}, { reuploadRequest: sock.updateMediaMessage })
          fs.writeFileSync(inF, buf)
          await cachedProduce('.tomp3', ['video', bufSha(buf)], outF, () => extractAudio(inF, outF))
        } else {
          const webpF = `tmp/${prefix}.webp`; const audioF = `tmp/${prefix}.ogg`
          const { buf, audioMsg } = await loadSticker(sock, stickerSrc)
          fs.writeFileSync(webpF, buf)
          if (!audioMsg) {
            if (await readSoundSha(webpF)) {
              await reply('❌ Audio stiker ini tidak terbaca. Kirim ulang stikernya, lalu balas dengan *.tomp3*')
            } else {
              const gerak = isAnimatedWebp(buf)
              log(`ℹ️ .tomp3 ditolak: stiker ${gerak ? 'animated' : 'biasa'} tidak bersuara`)
              await reply(`❌ Stiker ini tidak bersuara, jadi tidak ada audio yang bisa dijadikan MP3.${gerak ? '\nUntuk stiker animated pakai *.tovid* atau *.togif*.' : ''}`)
            }
            return
          }
          const aId = audioMsg.fileSha256 ? Buffer.from(audioMsg.fileSha256).toString('hex') : null
          await cachedProduce('.tomp3', ['stiker', bufSha(buf), aId], outF, async () => {
            const audioBuf = await downloadMediaMessage({ key: stickerSrc.key, message: { audioMessage: audioMsg } }, 'buffer', {}, {
              reuploadRequest: sock.updateMediaMessage,
              logger: pino({ level: 'silent' }),
            })
            fs.writeFileSync(audioF, audioBuf)
            await extractAudio(audioF, outF)
          })
        }
        const size = fs.statSync(outF).size
        if (size > MAX_AUDIO_MB * 1024 * 1024) { await reply(`❌ Terlalu besar (${(size / 1048576).toFixed(1)} MB).`); return }
        await send({ audio: fs.readFileSync(outF), mimetype: 'audio/mpeg' }, { quoted: msg })
        log('✅ .tomp3 terkirim')
      } catch (e) {
        const tanpaAudio = /does not contain any stream|Stream map/i.test(`${e.stderr || ''} ${e.message}`)
        log(`❌ .tomp3 gagal: ${tanpaAudio ? 'tanpa audio' : e.message.split('\n')[0]}`)
        await reply(tanpaAudio ? '❌ Video tidak punya audio.' : '❌ Gagal.').catch(() => {})
      } finally { cleanTmp(prefix); await react('') }
    })
  }

  // .toimg
  async function cmd_toimg(mctx) {
    const { from, jid, m, msg, react, reply, send, sock, submit } = mctx
    const { bufSha, cachedProduce, cleanTmp, isAnimatedWebp, log, uid, unwrapDoc, webpToPng } = core
    const tctx = m.extendedTextMessage?.contextInfo
    const tq = unwrapDoc(tctx?.quotedMessage)
    if (!tq?.stickerMessage && !/image\/webp/i.test(tq?.documentMessage?.mimetype || '')) return reply('Balas sebuah stiker dengan *.toimg*')
    const tTarget = { key: { remoteJid: jid, id: tctx.stanzaId, participant: tctx.participant, fromMe: false }, message: tq }
    return submit(async () => {
      const prefix = `img_${uid()}`
      const inF = `tmp/${prefix}.webp`; const outF = `tmp/${prefix}.png`
      log(`🖼️ .toimg ${from}`)
      try {
        const buf = await downloadMediaMessage(tTarget, 'buffer', {}, { reuploadRequest: sock.updateMediaMessage })
        fs.writeFileSync(inF, buf)
        const animated = isAnimatedWebp(buf)
        await cachedProduce('.toimg', [bufSha(buf)], outF, async () => {
          try { await webpToPng(inF, outF) }
          catch (e) {
            log(`❌ .toimg gagal convert: ${e.message.split('\n')[0]}`)
            throw new Error(animated ? 'stiker animasi tidak bisa dibaca di perangkat ini' : 'stiker tidak bisa dibaca')
          }
        })
        const caption = animated ? '🖼️ Stiker jadi gambar (frame pertama)' : '🖼️ Stiker jadi gambar'
        await send({ image: fs.readFileSync(outF), mimetype: 'image/png', caption }, { quoted: msg })
        log('✅ .toimg terkirim')
      } catch (e) {
        log(`❌ .toimg gagal: ${e.message.split('\n')[0]}`)
        await reply('❌ Gagal: ' + e.message.split('\n')[0]).catch(() => {})
      } finally { cleanTmp(prefix); await react('') }
    })
  }

  // .togif
  async function cmd_togif(mctx) {
    const { from, jid, m, msg, react, reply, send, sock, submit } = mctx
    const { animatedWebpToGif, bufSha, cachedProduce, cleanTmp, isAnimatedWebp, log, uid, unwrapDoc } = core
    const gctx = m.extendedTextMessage?.contextInfo
    const gq = unwrapDoc(gctx?.quotedMessage)
    // Stiker animated kadang dibungkus lottieStickerMessage
    const st = gq?.stickerMessage || gq?.lottieStickerMessage?.message?.stickerMessage
    const webpDoc = /image\/webp/i.test(gq?.documentMessage?.mimetype || '')
    if (!st && !webpDoc) return reply('Balas sebuah stiker animated dengan *.togif*')
    if (gq.lottieStickerMessage || st?.isLottie) return reply('❌ Stiker animated jenis Lottie belum bisa dijadikan GIF.')
    const gTarget = { key: { remoteJid: jid, id: gctx.stanzaId, participant: gctx.participant, fromMe: false }, message: gq }
    return submit(async () => {
      const prefix = `gif_${uid()}`
      const outF = `tmp/${prefix}.mp4`
      log(`🎞️ .togif ${from}`)
      try {
        const buf = await downloadMediaMessage(gTarget, 'buffer', {}, { reuploadRequest: sock.updateMediaMessage })
        if (!isAnimatedWebp(buf)) {
          log('ℹ️ .togif ditolak: stiker tidak animated')
          await reply('❌ Tidak bisa: stiker ini tidak bergerak. *.togif* hanya untuk stiker animated.\nUntuk stiker biasa pakai *.toimg*.')
          return
        }
        await cachedProduce('.togif', [bufSha(buf)], outF, () => animatedWebpToGif(buf, outF, prefix))
        await send({ video: fs.readFileSync(outF), gifPlayback: true, mimetype: 'video/mp4', caption: '🎞️ Stiker jadi GIF' }, { quoted: msg })
        log('✅ .togif terkirim')
      } catch (e) {
        log(`❌ .togif gagal: ${e.message.split('\n')[0]}`)
        await reply('❌ Gagal: ' + e.message.split('\n')[0]).catch(() => {})
      } finally { cleanTmp(prefix); await react('') }
    })
  }

  // .tovid
  async function cmd_tovid(mctx) {
    const { from, m, msg, react, reply, send, sock, submit } = mctx
    const { animatedWebpToGif, bufSha, cachedProduce, cleanTmp, execFileP, findStickerSource, isAnimatedWebp, loadSticker, log, probeDuration, readSoundSha, uid, webpToPng } = core
    const src = findStickerSource(msg, m)
    if (!src) return reply('Balas stiker animated atau stiker bersuara dengan *.tovid*')
    if (src.lottie) return reply('❌ Stiker jenis Lottie belum bisa dijadikan video.')
    return submit(async () => {
      const prefix = `vid_${uid()}`
      const webpF = `tmp/${prefix}.webp`; const outF = `tmp/${prefix}.mp4`
      log(`🎬 .tovid ${from}`)
      try {
        const { buf, audioMsg } = await loadSticker(sock, src)
        fs.writeFileSync(webpF, buf)
        const animated = isAnimatedWebp(buf)
        if (!audioMsg && await readSoundSha(webpF)) throw new Error('audio stiker ini tidak terbaca. Kirim ulang stikernya, lalu balas dengan .tovid')
        if (!animated && !audioMsg) throw new Error('stiker ini tidak bergerak dan tidak bersuara. Gunakan .toimg')
        const vidAudioId = audioMsg ? (audioMsg.fileSha256 ? Buffer.from(audioMsg.fileSha256).toString('hex') : null) : 'tanpa-suara'
        await cachedProduce('.tovid', [bufSha(buf), vidAudioId], outF, async () => {
        if (!audioMsg) {
          await animatedWebpToGif(buf, outF, prefix, { maxMs: 30000 })
        } else {
          const audioBuf = await downloadMediaMessage({ key: src.key, message: { audioMessage: audioMsg } }, 'buffer', {}, {
            reuploadRequest: sock.updateMediaMessage,
            logger: pino({ level: 'silent' }),
          })
          const audioF = `tmp/${prefix}.ogg`
          fs.writeFileSync(audioF, audioBuf)
          const duration = Math.min(60, (await probeDuration(audioF)) || Number(audioMsg.seconds) || 0)
          if (duration < 0.2) throw new Error('durasi audio tidak terbaca')
          let input
          if (animated) {
            const cycleF = `tmp/${prefix}_cycle.mp4`
            await animatedWebpToGif(buf, cycleF, prefix, { maxMs: 60000, minMs: 0 })
            input = ['-stream_loop', '-1', '-i', cycleF]
          } else {
            const pngF = `tmp/${prefix}.png`; const flatF = `tmp/${prefix}_flat.png`
            await webpToPng(webpF, pngF)
            await execFileP('ffmpeg', ['-y', '-i', pngF, '-filter_complex',
              'split[a][b];[a]drawbox=c=white:t=fill:replace=1[bg];[bg][b]overlay=format=auto,pad=ceil(iw/2)*2:ceil(ih/2)*2:color=white',
              '-frames:v', '1', flatF])
            input = ['-loop', '1', '-framerate', '20', '-i', flatF]
          }
          await execFileP('ffmpeg', [
            '-y', ...input, '-i', audioF, '-map', '0:v:0', '-map', '1:a:0', '-t', duration.toFixed(2),
            '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p',
            '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', outF,
          ])
        }
        })
        await send({ video: fs.readFileSync(outF), mimetype: 'video/mp4', caption: '🎬 Stiker jadi video' }, { quoted: msg })
        log('✅ .tovid terkirim')
      } catch (e) {
        log(`❌ .tovid gagal: ${e.message.split('\n')[0]}`)
        await reply('❌ Gagal .tovid: ' + e.message.split('\n')[0]).catch(() => {})
      } finally { cleanTmp(prefix); await react('') }
    })
  }

  const HANDLERS = {
    '.pudin': cmd_pudin,
    '.burikin': cmd_burikin,
    '.tomp3': cmd_tomp3,
    '.toimg': cmd_toimg,
    '.togif': cmd_togif,
    '.tovid': cmd_tovid,
  }

  return {
    name: 'konversi',
    menuOrder: 20,
    menus: {
      efek: `▸ *.pudin* — foto/video/GIF dipenyet 68,36% & sangat jelek (video maks. 5 mnt)
▸ *.burikin* — video bergaya HP jadul (maks. 5 mnt)`,
      audio: `▸ *.tomp3* — video atau stiker bersuara jadi MP3`,
      alatgambar: `▸ *.toimg* — balas stiker, jadi gambar
▸ *.togif* — balas stiker animasi, jadi GIF
▸ *.tovid* — balas stiker animasi/bersuara, jadi video`,
    },
    direct: true,
    cmds: Object.keys(HANDLERS),
    run: (mctx) => HANDLERS[mctx.cmd](mctx),
  }
}
