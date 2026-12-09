// modul/alat/index.js — Alat: .qr (buat) dan .qrscan (baca)
// Dipindahkan dari virgobot8.js tanpa perubahan perilaku. Modul ini dimuat otomatis oleh loader (folder modul/).
// "direct": perintah dijalankan langsung dengan konteks lengkap (sock, msg, m, jid, isGroup, isOwner, realOwner, from, text, first, arg, cmd,
// send, reply, react, submit, cutNotice) dan galatnya ditangani sama seperti perintah inti. Fungsi/variabel inti diambil lewat api.core.
const { downloadMediaMessage } = require('@whiskeysockets/baileys')
const fs = require('fs')

module.exports = (api) => {
  const core = api.core

  // .qr
  async function cmd_qr(mctx) {
    const { first, from, m, msg, reply, send, text } = mctx
    const { QR_MAX_BYTES, log, rawArg, unwrapDoc } = core
    const qm = unwrapDoc(m.extendedTextMessage?.contextInfo?.quotedMessage)
    const qText = qm?.conversation || qm?.extendedTextMessage?.text || qm?.imageMessage?.caption || qm?.videoMessage?.caption || ''
    const content = rawArg(text, first) || qText.trim()
    if (!content) return reply('Gunakan: *.qr <teks>* atau balas pesan teks dengan *.qr*\n\nTeks apa saja boleh (link, nomor, kalimat).')
    if (!core.qrLib) {
      log('❌ .qr: paket "qrcode" belum terpasang (jalankan: npm install qrcode jsqr)')
      return reply('❌ Fitur QR belum siap di server bot. Hubungi owner.')
    }
    const bytes = Buffer.byteLength(content, 'utf8')
    if (bytes > QR_MAX_BYTES) return reply(`❌ Teks terlalu panjang untuk QR (maksimal ${QR_MAX_BYTES} byte, teksmu ${bytes} byte).`)
    try {
      const png = await core.qrLib.toBuffer(content, { type: 'png', width: 640, margin: 2, errorCorrectionLevel: 'M' })
      log(`🔳 .qr dari ${from}: ${content.length} karakter, ${png.length} byte`)
      return send({ image: png, caption: '🔳 QR code' }, { quoted: msg })
    } catch (e) {
      log(`❌ .qr gagal: ${String(e.message).split('\n')[0]}`)
      return reply('❌ Gagal membuat QR: ' + String(e.message).split('\n')[0])
    }
  }

  // .qrscan
  async function cmd_qrscan(mctx) {
    const { from, isGroup, isOwner, jid, m, msg, react, reply, sock, submit } = mctx
    const { QRSCAN_MAX_REPLY, QRSCAN_SIZES, THIN, cleanTmp, execFileP, findParticipant, getMeta, hasLink, isAdminP, loadConf, log, mimeExt, resolveMedia, senderIds, uid } = core
    const found = resolveMedia(msg, m)
    if (!found || found.isVideo) return reply('Kirim gambar dengan caption *.qrscan*, atau balas gambar berisi QR dengan *.qrscan*')
    if (!core.jsQrLib) {
      log('❌ .qrscan: paket "jsqr" belum terpasang (jalankan: npm install qrcode jsqr)')
      return reply('❌ Fitur baca QR belum siap di server bot. Hubungi owner.')
    }
    return submit(async () => {
      const prefix = `qrscan_${uid()}`
      const inF = `tmp/${prefix}_in.${mimeExt(found.mime)}`
      log(`🔍 .qrscan ${from}`)
      try {
        const buf = await downloadMediaMessage(found.target, 'buffer', {}, { reuploadRequest: sock.updateMediaMessage })
        fs.writeFileSync(inF, buf)
        let data = null
        for (const size of QRSCAN_SIZES) {
          const rawF = `tmp/${prefix}_${size}.rgba`
          // Gambar dimuat ke kanvas persegi putih tanpa merusak rasio, lalu piksel mentah RGBA dibaca jsQR
          await execFileP('ffmpeg', [
            '-y', '-i', inF, '-frames:v', '1',
            '-vf', `scale=${size}:${size}:force_original_aspect_ratio=decrease,pad=${size}:${size}:(ow-iw)/2:(oh-ih)/2:white`,
            '-f', 'rawvideo', '-pix_fmt', 'rgba', rawF,
          ])
          const px = fs.readFileSync(rawF)
          if (px.length !== size * size * 4) { log(`⚠️ .qrscan: ukuran piksel tidak sesuai (${px.length} byte untuk ${size}px)`); continue }
          const code = core.jsQrLib(new Uint8ClampedArray(px), size, size, { inversionAttempts: 'attemptBoth' })
          if (code && code.data) { data = code.data; log(`🔍 .qrscan: terbaca pada kanvas ${size}px`); break }
        }
        if (!data) {
          log('🔍 .qrscan: QR tidak ditemukan')
          await reply('❌ QR tidak ditemukan di gambar. Pastikan QR terlihat jelas, tidak terpotong, dan tidak terlalu kecil.')
          return
        }
        // Grup dengan .antilink aktif: isi QR berupa link tidak ditampilkan (owner dan admin dikecualikan, sama seperti .antilink)
        if (isGroup && (loadConf().antiLink || []).includes(jid) && hasLink(data)) {
          let exempt = isOwner
          if (!exempt) {
            try { exempt = isAdminP(findParticipant(await getMeta(sock, jid), senderIds(msg))) }
            catch (e) { log(`⚠️ .qrscan: cek admin gagal (${String(e.message).split('\n')[0]}), dianggap bukan admin`) }
          }
          if (!exempt) {
            log(`🔗 .qrscan: isi QR berupa link ditolak karena antilink aktif di ${jid}`)
            await reply('🔗 QR ini berisi link, tidak ditampilkan karena anti link aktif di grup ini.')
            return
          }
        }
        const shown = data.length > QRSCAN_MAX_REPLY ? `${data.slice(0, QRSCAN_MAX_REPLY)}…` : data
        await reply(`🔍 *Isi QR*\n${THIN}\n${shown}`)
        log(`✅ .qrscan terkirim (${data.length} karakter)`)
      } catch (e) {
        log(`❌ .qrscan gagal: ${String(e.message).split('\n')[0]}`)
        await reply('❌ Gagal membaca gambar: ' + String(e.message).split('\n')[0]).catch(() => {})
      } finally { cleanTmp(prefix); await react('') }
    })
  }

  const HANDLERS = {
    '.qr': cmd_qr,
    '.qrscan': cmd_qrscan,
  }

  return {
    name: 'alat',
    menuOrder: 30,
    menus: {
      alatgambar: `▸ *.qr <teks>* — buat QR code (bisa balas teks)
▸ *.qrscan* — baca isi gambar QR`,
    },
    direct: true,
    cmds: Object.keys(HANDLERS),
    run: (mctx) => HANDLERS[mctx.cmd](mctx),
  }
}
