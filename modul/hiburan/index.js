// modul/hiburan/index.js — Hiburan kecil: lempar koin, kerang ajaib, easter egg, kontak owner
// Dipindahkan dari virgobot8.js tanpa perubahan perilaku. Modul ini dimuat otomatis oleh loader (folder modul/).
// "direct": perintah dijalankan langsung dengan konteks lengkap (sock, msg, m, jid, isGroup, isOwner, realOwner, from, text, first, arg, cmd,
// send, reply, react, submit, cutNotice) dan galatnya ditangani sama seperti perintah inti. Fungsi/variabel inti diambil lewat api.core.

module.exports = (api) => {
  const core = api.core

  // .fc
  async function cmd_fc(mctx) {
    const { from, reply } = mctx
    const { log } = core
    const hasil = Math.random() < 0.5 ? 'Kepala!' : 'Ekor!'
    log(`🪙 Lempar koin dari ${from}: ${hasil}`)
    return reply(`🪙 ${hasil}`)
  }

  // .rawr
  async function cmd_rawr(mctx) {
    const { reply } = mctx
    return reply('arrrrrhh 🦖')
  }

  // .kontakowner
  async function cmd_kontakowner(mctx) {
    const { reply } = mctx
    const { KONTAK_OWNER_TEXT } = core
    return reply(KONTAK_OWNER_TEXT)
  }

  // .apelbusuk
  async function cmd_apelbusuk(mctx) {
    const { reply } = mctx
    return reply('https://youtu.be/FtutLA63Cp8')
  }

  // .kerangajaib
  async function cmd_kerangajaib(mctx) {
    const { arg, from, reply } = mctx
    const { log } = core
    if (!arg) return reply('Gunakan: *.kerangajaib <pertanyaan>*')
    const jawaban = ['Mungkin suatu hari', 'Tidak mungkin', 'Coba tanya lagi', 'Aku rasa tidak', 'Ya', 'Tidak']
    log(`🐚 Kerang ajaib dari ${from}: ${arg}`)
    return reply(`🐚 ${jawaban[Math.floor(Math.random() * jawaban.length)]}`)
  }

  // .ragnamok
  async function cmd_ragnamok(mctx) {
    const { reply } = mctx
    return reply('Maaf, fitur ini belum dan tidak akan pernah dibuat karena ragnamok atau spam dengan stiker jomok itu tuh anu, ga baik.')
  }

  const HANDLERS = {
    '.fc': cmd_fc,
    '.rawr': cmd_rawr,
    '.kontakowner': cmd_kontakowner,
    '.apelbusuk': cmd_apelbusuk,
    '.kerangajaib': cmd_kerangajaib,
    '.ragnamok': cmd_ragnamok,
  }

  return {
    name: 'hiburan',
    menuOrder: 10,
    menus: {
      hiburan: `▸ *.fc* — lempar koin
▸ *.kerangajaib <tanya>* — tanya kerang ajaib
▸ *.apelbusuk* — kirim tautan video
☢️ *.ragnamok <nomor>* — Spam nomor orang dengan stiker jomok`,
      lainnya: `▸ *.kontakowner* — kontak owner & lapor bug`,
      rahasia: `▸ *.rawr* — easter egg (semua orang)`,
    },
    direct: true,
    cmds: Object.keys(HANDLERS),
    run: (mctx) => HANDLERS[mctx.cmd](mctx),
  }
}
