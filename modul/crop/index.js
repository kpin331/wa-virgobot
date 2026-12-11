// modul/crop/index.js — .crop <rasio>: potong gambar ke rasio bebas (potong tengah, tanpa melar), mis. .crop 1:1, .crop 16:9
// "direct": perintah dijalankan langsung dengan konteks lengkap (sock, msg, m, jid, isGroup, isOwner, realOwner, from, text, first, arg, cmd,
// send, reply, react, submit, cutNotice). Fungsi/variabel inti diambil lewat api.core.
// Hanya gambar (termasuk dokumen gambar). Untuk STIKER potong tengah 1:1 pakai .sc (modul stiker), bukan .crop.
const { downloadMediaMessage } = require('@whiskeysockets/baileys')
const fs = require('fs')

module.exports = (api) => {
  const core = api.core

  const RATIO_MIN = 0.2 // 1:5 (sangat tinggi)
  const RATIO_MAX = 5 // 5:1 (sangat lebar)
  const SIDE_MAX = 100000 // batas angka tiap sisi (cegah input aneh); yang menentukan sah/tidaknya rasio adalah RATIO_MIN/RATIO_MAX, jadi 1920:1080 boleh
  const COMMON = ['1:1', '4:3', '3:4', '16:9', '9:16', '3:2', '2:3', '4:5', '5:4', '21:9']

  // "16:9", "16/9", "16x9", "16 : 9", "1,91:1" -> { w, h, label } atau { error }
  function parseRatio(arg) {
    const mt = /^(\d+(?:[.,]\d+)?)\s*[:/xX]\s*(\d+(?:[.,]\d+)?)$/.exec(String(arg || '').trim())
    if (!mt) return { error: 'format' }
    const w = Number(mt[1].replace(',', '.')); const h = Number(mt[2].replace(',', '.'))
    if (!(w > 0) || !(h > 0) || w > SIDE_MAX || h > SIDE_MAX) return { error: 'angka' }
    const r = w / h
    if (r < RATIO_MIN || r > RATIO_MAX) return { error: 'rentang' }
    return { w, h, r, label: `${mt[1]}:${mt[2]}`.replace(/,/g, '.') }
  }

  // Potong tengah ke rasio r: ambil bagian terbesar dari gambar yang rasionya r (sisi dibulatkan ke genap)
  const cropFilter = (r) => `crop=w='trunc(min(iw,ih*${r.toFixed(6)})/2)*2':h='trunc(min(ih,iw/${r.toFixed(6)})/2)*2'`

  const usage = () => `✂️ *Crop gambar*\nGunakan: *.crop <lebar:tinggi>* sambil mengirim gambar (caption), atau balas gambar dengan *.crop <rasio>*\n\nFormat umum: ${COMMON.map((x) => `*${x}*`).join(' · ')}\nRasio lain juga boleh (mis. *.crop 7:5*) selama antara 1:5 sampai 5:1.\nBagian tengah gambar yang dipertahankan.\n\n_Untuk stiker 1:1 pakai .sc_`

  // .crop
  async function cmd_crop(mctx) {
    const { arg, from, m, msg, react, reply, send, sock, submit, jid } = mctx
    const { cleanTmp, execFileP, log, mimeExt, recordResult, resolveMedia, uid } = core
    if (!arg) return reply(usage())
    const ratio = parseRatio(arg)
    if (ratio.error === 'rentang') return reply(`❌ Rasio terlalu ekstrem. Pilih antara 1:5 sampai 5:1.\nContoh: ${COMMON.slice(0, 4).join(', ')}`)
    if (ratio.error === 'angka') return reply(`❌ Angka rasio harus lebih dari 0 dan paling besar ${SIDE_MAX.toLocaleString('id-ID')}. Contoh: *.crop 16:9*`)
    if (ratio.error) return reply(`❌ Format rasio tidak dikenal.\n\n${usage()}`)
    const found = resolveMedia(msg, m)
    if (!found) return reply('Kirim gambar dengan caption *.crop <rasio>*, atau balas gambar dengan *.crop <rasio>*')
    if (found.isVideo) return reply('❌ .crop hanya untuk gambar (bukan video/GIF).')
    return submit(async () => {
      const prefix = `crop_${uid()}`
      const outExt = /jpe?g/i.test(found.mime || '') || !found.mime ? 'jpg' : 'png'
      const inF = `tmp/${prefix}_in.${mimeExt(found.mime)}`
      const outF = `tmp/${prefix}_out.${outExt}`
      log(`✂️ .crop ${ratio.label} untuk ${from}`)
      try {
        const buf = await downloadMediaMessage(found.target, 'buffer', {}, { reuploadRequest: sock.updateMediaMessage })
        fs.writeFileSync(inF, buf)
        const args = ['-y', '-i', inF, '-frames:v', '1', '-vf', cropFilter(ratio.r)]
        if (outExt === 'jpg') args.push('-q:v', '2')
        args.push(outF)
        await execFileP('ffmpeg', args)
        const hasil = await send({ image: fs.readFileSync(outF), caption: `✂️ Crop ${ratio.label}` }, { quoted: msg })
        recordResult(hasil, jid, from)
        log(`✅ .crop ${ratio.label} terkirim`)
      } catch (e) {
        log(`❌ .crop gagal: ${String(e.message).split('\n')[0]}`)
        await reply('❌ Gagal .crop: ' + String(e.message).split('\n')[0]).catch(() => {})
      } finally { cleanTmp(prefix); await react('') }
    })
  }

  const HANDLERS = { '.crop': cmd_crop }

  return {
    name: 'crop',
    menuOrder: 31,
    menus: {
      alatgambar: `▸ *.crop <rasio>* — potong gambar, mis. *.crop 1:1*, *.crop 16:9* (kirim/balas gambar)`,
    },
    direct: true,
    cmds: Object.keys(HANDLERS),
    run: (mctx) => HANDLERS[mctx.cmd](mctx),
  }
}
