// modul/takdir/index.js — dipindahkan dari virgobot8.js. Data & mesin permainan tetap di file utama (api.core).
module.exports = (api) => {
const core = api.core

async function cmdVasektomi(c) {
  const { DEAD_TEXT, VASEKTOMI_SUDAH_TEXT, VASEKTOMI_TEXT, gameAsk, judolEnsure, playerSelf } = core
  const me = await playerSelf(c)
  if (!me.key) return // perintah rahasia: pengguna yang belum daftar tidak ditanggapi
  const j = judolEnsure(me.key)
  if (j.sudahmati) return c.reply(DEAD_TEXT.vasektomi)
  if (j.sudahvasektomi) return c.reply(VASEKTOMI_SUDAH_TEXT)
  return gameAsk(c, 'vasektomi', { userKey: me.key }, VASEKTOMI_TEXT)
}

async function cmdJualOrgan(c) {
  const { DEAD_TEXT, ORGAN_MAX, ORGAN_TEXT_1, gameAsk, judolEnsure, playerSelf } = core
  const me = await playerSelf(c)
  if (!me.key) return // perintah rahasia: pengguna yang belum daftar tidak ditanggapi
  const j = judolEnsure(me.key)
  if (j.sudahmati) return c.reply(DEAD_TEXT.jualorgan)
  if (j.jualorgan >= ORGAN_MAX) return c.reply('🏥 Tidak ada lagi organ yang tersisa untuk dijual. Pasar gelap sudah menutup bukumu.')
  return gameAsk(c, 'organ1', { userKey: me.key }, ORGAN_TEXT_1)
}

async function cmdRevive(c) {
  const { REVIVE_GAGAL_TEXT, REVIVE_OK_TEXT, log, playerSelf, reviveExecute } = core
  const me = await playerSelf(c)
  if (!me.key) return // perintah rahasia: pengguna yang belum daftar tidak ditanggapi
  const r = reviveExecute(me.key)
  if (r.error === 'habis') { log(`🕯️ .revive ${me.key} -> ditolak`); return c.reply(REVIVE_GAGAL_TEXT) }
  if (r.error) return // masih hidup atau data tidak ada: tidak ada balasan
  log(`✨ .revive ${me.key} -> hidup kembali`)
  return c.reply(REVIVE_OK_TEXT)
}

const HANDLERS = {
  '.vasektomi': cmdVasektomi,
  '.jualorgan': cmdJualOrgan,
  '.jualginjal': cmdJualOrgan,
  '.revive': cmdRevive,
}

return {
  name: 'takdir',
  menuOrder: 4,
  menus: {
    rahasia: (cf) => `🩺 *.vasektomi* — program KB gubernur: bonus ${core.rp(core.VASEKTOMI_BONUS)} sekali seumur hidup, konfirmasi dengan balasan angka. Pemain yang belum daftar tidak dibalas.
🏥 *.jualorgan* (alias *.jualginjal*) — jual organ maksimal ${core.ORGAN_MAX} kali, peluang meninggal ${Math.round(core.ORGAN_DEATH * 100)}% tiap jual, hadiah ${core.rp(core.ORGAN_PRIZE)} kalau selamat. Pemain yang meninggal tidak bisa .slot, .vasektomi, .jualorgan, .pinjol, dan .bayarpinjol. Pemain yang belum daftar tidak dibalas.
✨ *.revive* — hidupkan kembali pemain yang sudah meninggal. Pemain yang masih hidup atau belum daftar tidak dibalas, batas 3 kali.`,
  },
  cmds: Object.keys(HANDLERS),
  run: (c) => HANDLERS[c.cmd](c),
}
}
