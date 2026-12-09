// modul/sistem/index.js — Info sistem bot: .ping (owner), .info, .dlplatformcepat (owner)
// Dipindahkan dari virgobot8.js tanpa perubahan perilaku. Modul ini dimuat otomatis oleh loader (folder modul/).
// "direct": perintah dijalankan langsung dengan konteks lengkap (sock, msg, m, jid, isGroup, isOwner, realOwner, from, text, first, arg, cmd,
// send, reply, react, submit, cutNotice) dan galatnya ditangani sama seperti perintah inti. Fungsi/variabel inti diambil lewat api.core.
const fs = require('fs')
const { monitorEventLoopDelay } = require('perf_hooks')
const os = require('os')

module.exports = (api) => {
  const core = api.core

  // .ping
  async function cmd_ping(mctx) {
    const { from, jid, msg, realOwner, reply, sock } = mctx
    const { BAILEYS_VERSION, BOT_DISK_LIMIT_BYTES, DL_TIMEOUT_MS, FFMPEG_TIMEOUT_MS, JOB_GAP_MS, MAX_PARALLEL, MAX_QUEUE, TASK_TIMEOUT_MS, activeUsers, botCpuUsage, cacheInfo, canNotify, cpuLimitInfo, cpuUsage, fmtGB, fmtUptime, loadConf, queue, ramLimitInfo, tmpBytes, tsOf, ROOT_DIR } = core
    if (!realOwner) return reply('❌ Khusus owner.')
    if (!canNotify(`ping:${from}`, 5000)) return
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
    const info =
      `🏓 *Pong!*\n` +
      `⏱️ Kirim balasan: ${rtt} ms\n` +
      `📥 Sampai ke bot: ${delivery === null ? '-' : delivery + ' ms'}\n` +
      `🔄 Lag event loop: rata-rata ${loopMs(loopMon.mean)} ms | p99 ${loopMs(loopMon.percentile(99))} ms | maks ${loopMs(loopMon.max)} ms\n` +
      `⌛ Uptime: ${fmtUptime(process.uptime())}\n` +
      `📋 Diproses: ${core.running}/${MAX_PARALLEL} | Menunggu: ${queue.length}\n` +
      `📬 Kapasitas antrean: ${queue.length}/${MAX_QUEUE} | Pengguna aktif: ${activeUsers.size}\n` +
      `⏳ Batas waktu tugas: ${Math.round(TASK_TIMEOUT_MS / 60000)} mnt | Unduh: ${Math.round(DL_TIMEOUT_MS / 60000)} mnt | ffmpeg: ${Math.round(FFMPEG_TIMEOUT_MS / 60000)} mnt | Jeda antar tugas: ${JOB_GAP_MS / 1000} dtk\n` +
      `🖥️ Prosesor: ${cpus[0]?.model.trim() || '-'} (${cpus.length} thread)\n` +
      `📊 Penggunaan CPU: ${cpu}%\n` +
      `🤖 CPU Node.js saja: ${botCpu.node.toFixed(1)}% dari total CPU\n` +
      `💾 RAM terpakai: ${fmtGB(os.totalmem() - os.freemem())} / ${fmtGB(os.totalmem())}\n` +
      `💽 Disk terpakai: ${disk}\n` +
      `🤖 RAM Node.js saja: ${(process.memoryUsage().rss / 1048576).toFixed(0)} MB\n` +
      `🧠 Heap V8: ${mb(mem.heapUsed)} / ${mb(mem.heapTotal)} MB | External: ${mb(mem.external)} MB | ArrayBuffers: ${mb(mem.arrayBuffers)} MB\n` +
      `📦 Penyimpanan bot: ${fmtGB(tmpBytes())} / ${fmtGB(BOT_DISK_LIMIT_BYTES)} (${Math.min(100, Math.round((tmpBytes() / BOT_DISK_LIMIT_BYTES) * 100))}%)\n` +
      cacheInfo() +
      `⏱️ Batas stiker suara: ${loadConf().limitSa} dtk | 🎞️ FPS stiker: ${loadConf().fps}\n` +
      `🧬 Runtime: Node ${process.version} | V8 ${process.versions.v8} | Baileys ${BAILEYS_VERSION}\n` +
      `🧱 Sistem: ${os.type()} ${os.release()} (${os.arch()}) | PID ${process.pid}\n` +
      ramLimit + `\n` +
      cpuLimitInfo(botCpu)
    try { await sock.sendMessage(jid, { text: info, edit: sent.key }) }
    catch { await sock.sendMessage(jid, { text: info }) }
    return
  }

  // .info
  async function cmd_info(mctx) {
    const { isGroup, jid, reply } = mctx
    const { BOT_ASSISTANT, BOT_CREATOR, BOT_NAME, CONF, FPS_DEFAULT, FPS_MAX, FPS_MIN, LIMIT_SA_DEFAULT, LIMIT_SA_MAX, LIMIT_SA_MIN, PIXIV_COOKIE, SAUCENAO_API_KEY, THIN, getWelcome, loadConf } = core
    const c = loadConf()
    // Status file config.json (ada / terbaca / ukuran / terakhir diubah)
    let confFile = '⚠️ config.json belum ada (memakai nilai bawaan, file dibuat saat pengaturan pertama diubah)'
    try {
      const st = fs.statSync(CONF)
      let ok = true
      try { JSON.parse(fs.readFileSync(CONF, 'utf8')) } catch { ok = false }
      confFile = `${ok ? '✅' : '❌ rusak, memakai nilai bawaan:'} config.json (${(st.size / 1024).toFixed(1)} KB, diubah ${st.mtime.toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })} WIB)`
    } catch {}
    const onOff = (v) => (v ? 'aktif' : 'nonaktif')
    const sambut = Object.entries(c.sambutMember || {})
    const sambutAktif = sambut.filter(([, v]) => v && v.status === 'aktif').length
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
      `🔞 NSFW (Pixiv & .sauce): ${c.nsfwPixiv ? 'aktif' : 'nonaktif'}\n` +
      `🍪 Cookie Pixiv: ${PIXIV_COOKIE ? 'terisi' : 'kosong'}${c.nsfwPixiv && !PIXIV_COOKIE ? ' (NSFW aktif tapi hasil R-18 tidak akan muncul)' : ''}\n` +
      `🔑 API key SauceNAO: ${SAUCENAO_API_KEY ? 'terisi' : 'kosong'}\n` +
      `🚫 Blacklist: ${c.blacklist.length} nomor\n\n` +
      `⚙️ *Pengaturan (config.json)*\n${THIN}\n` +
      `🔒 Mode privat: ${onOff(c.privateBot)}\n` +
      `📵 Anti telepon: ${onOff(c.antiTelepon === true)}\n` +
      `⚡ Download platform cepat: ${onOff(c.dlPlatformCepat === true)}\n` +
      `⏱️ Batas durasi stiker suara: ${c.limitSa} dtk (rentang ${LIMIT_SA_MIN}-${LIMIT_SA_MAX}, bawaan ${LIMIT_SA_DEFAULT})\n` +
      `🎞️ FPS stiker: ${c.fps} (rentang ${FPS_MIN}-${FPS_MAX}, bawaan ${FPS_DEFAULT})\n` +
      `👥 Grup dengan bot aktif: ${c.groups.length}\n` +
      `🔗 Grup dengan anti link aktif: ${antiLinkList.length}\n` +
      `👋 Grup dengan sambutan aktif: ${sambutAktif} dari ${sambut.length} yang pernah diatur\n` +
      `📄 ${confFile}\n` +
      grupIni + `\n` +
      `👤 Pembuat bot: ${BOT_CREATOR}\n` +
      `🤖 Asisten AI utama: ${BOT_ASSISTANT}\n` +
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
      lainnya: `▸ *.info* — info bot & pack
▸ *.ping* — tes bot (owner asli)`,
      pengaturan: `▸ *.dlplatformcepat on/off* — opsi video/audio saat unduh (owner)`,
    },
    direct: true,
    cmds: Object.keys(HANDLERS),
    run: (mctx) => HANDLERS[mctx.cmd](mctx),
  }
}
