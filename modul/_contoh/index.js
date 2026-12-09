// modul/_contoh/index.js — TEMPLATE fitur baru. Folder berawalan "_" tidak dimuat bot.
// Cara pakai: salin folder ini jadi modul/<namafitur>/ (tanpa "_"), ubah isinya, restart bot.
module.exports = (api) => {
  const core = api.core // fungsi/variabel inti (log, loadConf, saveConf, rp, THIN, getMeta, ...), dibaca saat dipakai

  async function cmd_halo(mctx) {
    const { from, arg, reply } = mctx // juga ada: sock, msg, m, jid, isGroup, isOwner, realOwner, text, first, cmd, send, react, submit, cutNotice
    const { log } = core
    log(`👋 .halo dari ${from}`)
    return reply(arg ? `Halo, ${arg}!` : 'Halo! Ketik *.halo <nama>*')
  }

  const HANDLERS = { '.halo': cmd_halo }

  return {
    name: 'contoh',
    direct: true, // true = konteks lengkap (submit/react/...), galat naik seperti perintah inti. Hapus baris ini untuk gaya modul lama (playerCommand).
    cmds: Object.keys(HANDLERS),
    run: (mctx) => HANDLERS[mctx.cmd](mctx),
  }
}
