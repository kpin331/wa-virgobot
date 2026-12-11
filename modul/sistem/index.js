// modul/sistem/index.js — Info sistem bot: .ping (semua orang), .info (semua orang), .dlplatformcepat (owner)
// Dipindahkan dari virgobot.js; isi .ping/.info diperluas agar menampilkan batas aktif dari pengaturan.ini.
// "direct": perintah dijalankan langsung dengan konteks lengkap (sock, msg, m, jid, isGroup, isOwner, realOwner, from, text, first, arg, cmd,
// send, reply, react, submit, cutNotice) dan galatnya ditangani sama seperti perintah inti. Fungsi/variabel inti diambil lewat api.core.
const fs = require('fs')
const { monitorEventLoopDelay } = require('perf_hooks')
const os = require('os')

module.exports = (api) => {
  const core = api.core

  // Ringkasan status pengaturan.ini untuk .ping/.info
  const iniRingkas = (P, singkat = false) => {
    if (!P || !P.ada) return '⚠️ pengaturan.ini tidak ada/tidak terbaca (semua nilai bawaan)'
    const n = Object.keys(P.v).length
    const ubah = P.berubah.length
    if (singkat) return `⚙️ pengaturan.ini: ${n} nilai${ubah ? ` · ${ubah} diubah` : ' (semua bawaan)'}`
    return `📄 pengaturan.ini: ✅ terbaca, ${n} nilai${ubah ? `, ${ubah} diubah dari bawaan` : ' (semua nilai = bawaan)'}${P.dibuat ? ', dibuat otomatis dari pengaturan.contoh.ini' : ''}${P.warnings.length ? ` · ${P.warnings.length} peringatan (lihat terminal)` : ''}`
  }

  // .ping — kesehatan & beban bot. Boleh dipakai siapa saja (dibatasi jeda 10 detik per chat).
  async function cmd_ping(mctx) {
    const { from, jid, msg, sock } = mctx
    const { BAILEYS_VERSION, BOT_DISK_LIMIT_BYTES, DL_TIMEOUT_MS, FFMPEG_TIMEOUT_MS, JOB_GAP_MS, MAX_AUDIO_MB, MAX_PARALLEL, MAX_QUEUE, MAX_VIDEO_MB, PENGATURAN, REPLY_DELAY_MAX, REPLY_DELAY_MIN, TASK_TIMEOUT_MS, activeUsers, botCpuUsage, cacheInfo, canNotify, cpuLimitInfo, cpuUsage, fmtGB, fmtUptime, loadConf, queue, ramLimitInfo, tmpBytes, tsOf, ROOT_DIR } = core
    if (!canNotify(`ping:${from}`, 10000)) return
    const t0 = Date.now()
    const sentAt = tsOf(msg) * 1000
    const delivery = sentAt ? Math.max(0, t0 - sentAt) : null
    const sent = await sock.sendMessage(jid, { text: '🏓 Pong!' }, { quoted: msg })
    const rtt = Date.now() - t0
    // Pengukuran tambahan: lag event loop dan CPU bot berjalan bersamaan dengan pengukuran lain di bawah
    const loopMon = monitorEventLoopDelay({ resolution: 10 })
    loopMon.enable()
    const botCpuP = botCpuUsage().catch(() => ({ node: 0, tree: null, cores: os.cpus().length || 1 }))
    const cpus = os.cpus()
    const cpu = await cpuUsage()
    const ramLimit = await ramLimitInfo()
    const botCpu = await botCpuP
    loopMon.disable()
    // Nilai histogram sudah termasuk resolusi timer (10 ms), jadi dikurangi supaya yang tampil lag sebenarnya
    const loopMs = (n) => (Number.isFinite(n) && loopMon.count > 0 ? Math.max(0, n / 1e6 - 10).toFixed(1) : '-')
    const mem = process.memoryUsage()
    const mb = (n) => (n / 1048576).toFixed(0)
    let disk = '-'
    try {
      const d = await fs.promises.statfs(ROOT_DIR)
      disk = `${fmtGB((d.blocks - d.bfree) * d.bsize)} / ${fmtGB(d.blocks * d.bsize)} (kosong ${fmtGB(d.bavail * d.bsize)})`
    } catch {}
    const v = (PENGATURAN && PENGATURAN.v) || {}
    const conf = loadConf()
    const info =
      `🏓 *Pong!*\n` +
      `⏱️ Kirim balasan: ${rtt} ms\n` +
      `📥 Sampai ke bot: ${delivery === null ? '-' : delivery + ' ms'}\n` +
      `🔄 Lag event loop: rata-rata ${loopMs(loopMon.mean)} ms | p99 ${loopMs(loopMon.percentile(99))} ms | maks ${loopMs(loopMon.max)} ms\n` +
      `⌛ Uptime: ${fmtUptime(process.uptime())}\n` +
      `${iniRingkas(PENGATURAN, true)}\n` +
      `📋 Diproses: ${core.running}/${MAX_PARALLEL} | Menunggu: ${queue.length}/${MAX_QUEUE} | Pengguna aktif: ${activeUsers.size}\n` +
      `⏳ Batas waktu: tugas ${Math.round(TASK_TIMEOUT_MS / 60000)} mnt | unduh ${Math.round(DL_TIMEOUT_MS / 60000)} mnt | ffmpeg ${Math.round(FFMPEG_TIMEOUT_MS / 60000)} mnt | jeda antar tugas ${JOB_GAP_MS / 1000} dtk\n` +
      `💬 Jeda balas: ${REPLY_DELAY_MIN}-${REPLY_DELAY_MAX} ms\n` +
      `📥 Batas unduh: video ${MAX_VIDEO_MB} MB | audio ${MAX_AUDIO_MB} MB${v.foto_maks_mb ? ` | foto ${v.foto_maks_mb} MB` : ''}${v.galeri_maks_item ? ` | galeri ${v.galeri_maks_item} item` : ''}${v.lagu_maks_menit ? ` | .play ${v.lagu_maks_menit} mnt` : ''}\n` +
      (v.tinggi_maks_youtube ? `🎬 Resolusi maks: YouTube ${v.tinggi_maks_youtube}p | Niconico ${v.tinggi_maks_niconico}p | platform lain ${v.tinggi_maks_platform_lain}p\n` : '') +
      `🖥️ Prosesor: ${cpus[0]?.model.trim() || '-'} (${cpus.length} thread)\n` +
      `📊 Penggunaan CPU: ${cpu}%\n` +
      `🤖 CPU Node.js saja: ${botCpu.node.toFixed(1)}% dari total CPU\n` +
      `💾 RAM terpakai: ${fmtGB(os.totalmem() - os.freemem())} / ${fmtGB(os.totalmem())}\n` +
      `💽 Disk terpakai: ${disk}\n` +
      `🤖 RAM Node.js saja: ${(mem.rss / 1048576).toFixed(0)} MB\n` +
      `🧠 Heap V8: ${mb(mem.heapUsed)} / ${mb(mem.heapTotal)} MB | External: ${mb(mem.external)} MB | ArrayBuffers: ${mb(mem.arrayBuffers)} MB\n` +
      `📦 Penyimpanan bot: ${fmtGB(tmpBytes())} / ${fmtGB(BOT_DISK_LIMIT_BYTES)} (${Math.min(100, Math.round((tmpBytes() / BOT_DISK_LIMIT_BYTES) * 100))}%)\n` +
      cacheInfo() +
      `⏱️ Batas stiker suara: ${conf.limitSa} dtk | 🎞️ FPS stiker: ${conf.fps}\n` +
      `🧬 Runtime: Node ${process.version} | V8 ${process.versions.v8} | Baileys ${BAILEYS_VERSION}\n` +
      `🧱 Sistem: ${os.type()} ${os.release()} (${os.arch()}) | PID ${process.pid}\n` +
      ramLimit + `\n` +
      cpuLimitInfo(botCpu)
    try { await sock.sendMessage(jid, { text: info, edit: sent.key }) }
    catch { await sock.sendMessage(jid, { text: info }) }
    return
  }

  // .info — identitas bot + semua batas aktif (pengaturan.ini) + pengaturan WhatsApp (config.json)
  async function cmd_info(mctx) {
    const { isGroup, jid, reply } = mctx
    const { BAILEYS_VERSION, BOT_ASSISTANT, BOT_CREATOR, BOT_NAME, CONF, FPS_DEFAULT, FPS_MAX, FPS_MIN, LIMIT_SA_DEFAULT, LIMIT_SA_MAX, LIMIT_SA_MIN, PENGATURAN, PIXIV_COOKIE, SAUCENAO_API_KEY, THIN, fmtUptime, getWelcome, loadConf } = core
    const c = loadConf()
    const v = (PENGATURAN && PENGATURAN.v) || {}
    // Status file config.json (ada / terbaca / ukuran / terakhir diubah)
    let confFile = '⚠️ config.json belum ada (memakai nilai bawaan, file dibuat saat pengaturan pertama diubah)'
    try {
      const st = fs.statSync(CONF)
      let ok = true
      try { JSON.parse(fs.readFileSync(CONF, 'utf8')) } catch { ok = false }
      confFile = `${ok ? '✅' : '❌ rusak, memakai nilai bawaan:'} config.json (${(st.size / 1024).toFixed(1)} KB, diubah ${st.mtime.toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })} WIB)`
    } catch {}
    const onOff = (vl) => (vl ? 'aktif' : 'nonaktif')
    const sambut = Object.entries(c.sambutMember || {})
    const sambutAktif = sambut.filter(([, vl]) => vl && vl.status === 'aktif').length
    const antiLinkList = Array.isArray(c.antiLink) ? c.antiLink : []
    const grupIni = isGroup
      ? `\n📍 *Grup ini*\n` +
        `• Bot: ${onOff(c.groups.includes(jid))}\n` +
        `• Anti link: ${onOff(antiLinkList.includes(jid))}\n` +
        `• Sambutan member: ${getWelcome(c, jid).status}${getWelcome(c, jid).pesanCustom ? ' (pesan custom diisi)' : ''}\n`
      : ''
    return reply(
      `ℹ️ *INFO ${BOT_NAME.toUpperCase()}*\n${THIN}\n` +
      `🏷️ Pack: ${c.pack}\n` +
      `✍️ Author: ${c.author}\n` +
      `👤 Pembuat bot: ${BOT_CREATOR}\n` +
      `🤖 Asisten AI utama: ${BOT_ASSISTANT}\n` +
      `🧬 Runtime: Node ${process.version} | V8 ${process.versions.v8} | Baileys ${BAILEYS_VERSION}\n` +
      `🧱 Sistem: ${os.type()} ${os.release()} (${os.arch()})\n` +
      `⌛ Aktif: ${fmtUptime(process.uptime())}\n` +
      `📦 Konten & kredensial\n` +
      `• NSFW (Pixiv & .sauce): ${c.nsfwPixiv ? 'aktif' : 'nonaktif'}\n` +
      `• Cookie Pixiv: ${PIXIV_COOKIE ? 'terisi' : 'kosong'}${c.nsfwPixiv && !PIXIV_COOKIE ? ' (NSFW aktif tapi hasil R-18 tidak akan muncul)' : ''}\n` +
      `• API key SauceNAO: ${SAUCENAO_API_KEY ? 'terisi' : 'kosong'}\n\n` +
      `⚙️ *Batas aktif (pengaturan.ini)*\n${THIN}\n` +
      `${iniRingkas(PENGATURAN)}\n` +
      `📥 Unduh: video ${v.video_maks_mb} MB · audio ${v.audio_maks_mb} MB · foto ${v.foto_maks_mb} MB\n` +
      `🎵 .play: maks ${v.lagu_maks_menit} menit · galeri ${v.galeri_maks_item} item · timeout unduh ${v.unduh_timeout_menit} menit\n` +
      `🎬 Resolusi maks: YouTube ${v.tinggi_maks_youtube}p · Niconico ${v.tinggi_maks_niconico}p · platform lain ${v.tinggi_maks_platform_lain}p\n` +
      `⏲️ Tunggu pilihan: dl/play/nndsearch/sauce ${v.tunggu_pilihan_dl_detik}/${v.tunggu_pilihan_play_detik}/${v.tunggu_pilihan_nndsearch_detik}/${v.tunggu_pilihan_sauce_detik} dtk · audio .smix ${v.tunggu_audio_smix_detik} dtk · .sauce cooldown ${v.sauce_cooldown_menit} mnt · NND Shorts ≤ ${v.nnd_shorts_maks_detik} dtk\n` +
      `🚦 Antrean: ${v.proses_bersamaan_maks} bersamaan · ${v.antrean_maks} menunggu · jeda ${v.jeda_antar_tugas_detik} dtk · timeout tugas ${v.timeout_tugas_menit} mnt · ffmpeg ${v.timeout_ffmpeg_menit} mnt\n` +
      `💬 Jeda balas: ${v.jeda_balas_min_ms}-${v.jeda_balas_maks_ms} ms\n` +
      `💾 Penyimpanan: tmp ${v.tmp_maks_gb} GB · cache ${v.cache_umur_menit} mnt, ${v.cache_item_maks_mb} MB/item, sapu ${v.cache_sapu_detik} dtk · tmp ${v.tmp_umur_maks_menit} mnt\n` +
      `🎨 Media: stiker ${v.stiker_maks_detik} dtk · stiker fokus-fps ${v.stiker_sd_maks_detik} dtk · .pudin ${v.pudin_maks_detik} dtk · .burikin ${v.burikin_maks_detik} dtk\n` +
      `🛡️ Peluncur: RAM ${v.ram_maks_gb} GB · CPU ${v.cpu_maks_persen}% (aktif bila dijalankan lewat start.bat/batas-ram.ps1)\n` +
      (PENGATURAN && PENGATURAN.berubah.length
        ? `✏️ Diubah dari bawaan: ${PENGATURAN.berubah.join(', ')}\n`
        : `✅ Tidak ada yang diubah dari nilai bawaan\n`) +
      `💡 Ubah angka di pengaturan.ini lalu restart bot.\n\n` +
      `🔧 *Pengaturan WhatsApp (config.json)*\n${THIN}\n` +
      `• Mode privat: ${onOff(c.privateBot)}\n` +
      `• Anti telepon: ${onOff(c.antiTelepon === true)}\n` +
      `• Download platform cepat: ${onOff(c.dlPlatformCepat === true)}\n` +
      `• Batas durasi stiker suara: ${c.limitSa} dtk (rentang ${LIMIT_SA_MIN}-${LIMIT_SA_MAX}, bawaan ${LIMIT_SA_DEFAULT})\n` +
      `• FPS stiker: ${c.fps} (rentang ${FPS_MIN}-${FPS_MAX}, bawaan ${FPS_DEFAULT})\n` +
      `• Blacklist: ${c.blacklist.length} nomor\n` +
      `• Grup dengan bot aktif: ${c.groups.length}\n` +
      `• Grup dengan anti link aktif: ${antiLinkList.length}\n` +
      `• Grup dengan sambutan aktif: ${sambutAktif} dari ${sambut.length} yang pernah diatur\n` +
      `📄 ${confFile}\n` +
      grupIni + `\n` +
      `💡 Bot ini dibuat dengan bantuan Claude, DeepSeek, ChatGPT, Grok, dan Gemini`
    )
  }

  // .dlplatformcepat
  async function cmd_dlplatformcepat(mctx) {
    const { arg, isOwner, reply } = mctx
    const { loadConf, saveConf } = core
    if (!isOwner) return reply('❌ Khusus owner.')
    const c = loadConf()
    const v = arg.toLowerCase()
    if (v === 'on' || v === 'off') {
      c.dlPlatformCepat = v === 'on'; saveConf(c)
      return reply(`✅ .dlplatformcepat ${v === 'on' ? 'diaktifkan' : 'dinonaktifkan'}.`)
    }
    const status = `Status .dlplatformcepat: *${c.dlPlatformCepat === true ? 'aktif' : 'nonaktif'}*\n`
    return reply((arg ? '' : status) + 'Gunakan: *.dlplatformcepat on* atau *.dlplatformcepat off*')
  }

  const HANDLERS = {
    '.ping': cmd_ping,
    '.info': cmd_info,
    '.dlplatformcepat': cmd_dlplatformcepat,
  }

  return {
    name: 'sistem',
    menuOrder: 5,
    menus: {
      lainnya: `▸ *.info* — identitas bot, batas aktif (pengaturan.ini), dan status pengaturan
▸ *.ping* — kesehatan, latensi, dan beban bot (semua orang)`,
      pengaturan: `▸ *.dlplatformcepat on/off* — opsi video/audio saat unduh (owner)`,
    },
    direct: true,
    cmds: Object.keys(HANDLERS),
    run: (mctx) => HANDLERS[mctx.cmd](mctx),
  }
}
