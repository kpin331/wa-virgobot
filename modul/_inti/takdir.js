// modul/_inti/takdir.js — mesin inti, di-require langsung oleh virgobot8.js (bukan modul perintah).
// core.X = fungsi/variabel milik file lain, dibaca saat dipakai.

module.exports = (core) => {
const VASEKTOMI_BONUS = 500000
const ORGAN_MAX = 5
const ORGAN_DEATH = 0.9
const ORGAN_PRIZE = 50000000
const REVIVE_MAX = 3 // batas .revive per pemain; angkanya sengaja tidak pernah ditampilkan ke pemain
// ----- Vasektomi -----
function vasektomiExecute(key) {
  const rec = core.userData[key]
  if (!rec) return { error: 'none' }
  const j = core.judolEnsure(key)
  if (j.sudahmati) return { error: 'dead' }
  if (j.sudahvasektomi) return { error: 'sudah' }
  j.sudahvasektomi = true
  rec.wallet = Math.min(core.WALLET_MAX, rec.wallet + VASEKTOMI_BONUS)
  core.userSave(); core.judolSave()
  return { balance: rec.wallet }
}
// ----- Jual organ -----
function organResolve(key) {
  const rec = core.userData[key]
  if (!rec) return { error: 'none' }
  const j = core.judolEnsure(key)
  if (j.sudahmati) return { error: 'dead' }
  if (j.jualorgan >= ORGAN_MAX) return { error: 'habis' }
  j.jualorgan += 1
  if (Math.random() < ORGAN_DEATH) {
    j.sudahmati = true
    core.judolSave()
    return { dead: true }
  }
  rec.wallet = Math.min(core.WALLET_MAX, rec.wallet + ORGAN_PRIZE)
  core.userSave(); core.judolSave()
  return { dead: false, balance: rec.wallet }
}
// ----- Revive -----
// Hanya berlaku untuk pemain yang sudah meninggal (j.sudahmati === true). Pemain yang masih hidup tidak dibalas sama sekali.
// Sinkron (tanpa await) supaya dua .revive beruntun tidak bisa melewati batas.
function reviveExecute(key) {
  if (!core.userData[key]) return { error: 'none' }
  const j = core.judolGet(key)
  if (!j || !j.sudahmati) return { error: 'hidup' }
  if (j.revive >= REVIVE_MAX) return { error: 'habis' }
  j.revive += 1
  j.sudahmati = false
  core.judolSave()
  return { ok: true }
}
// ----- Pendaftaran -----
function registerPlayer(from, d, gender) {
  core.userLoad()
  if (core.userFind(d.ids)) return { error: 'sudah' }
  if (d.nomor && core.userIndex.has(d.nomor)) return { error: 'nomor' }
  let key = from
  while (core.userData[key]) key += '_'
  const ids = [...new Set([key, d.nomor, ...d.ids].filter(Boolean))]
  core.userData[key] = { nama: d.nama, nomor: d.nomor, ids, gender, bio: '', wallet: core.START_WALLET, daftar: Date.now(), namaCustom: d.custom === true }
  for (const id of ids) if (!core.userIndex.has(id)) core.userIndex.set(id, key)
  core.userSave()
  return { key, rec: core.userData[key] }
}
function registerDone(rec) {
  return `✅ *Pendaftaran berhasil!*\n${core.THIN}\n📛 Username: ${rec.nama}\n⚧️ Gender: ${rec.gender}\n📱 Nomor: ${rec.nomor || 'tidak diketahui (tersembunyi)'}\n💰 Saldo awal: ${core.rp(rec.wallet)}\n${core.THIN}\nKetik *.profile* untuk melihat profilmu, *.wallet* untuk cek saldo.\n✏️ Atur bio profilmu dengan *.setbio <teks>* (contoh: .setbio Suka main slot).`
}
// ----- Profil -----
// Role dihitung saat profil dilihat (tidak disimpan): owner / owner asli / owner sementara = Owner, sisanya Anggota
const playerIsOwner = (rec) => rec.ids.some((id) => core.OWNER_IDS.includes(id) || core.ownerAliasSet.has(id) || core.testOwnerSet.has(id) || core.testAliasSet.has(id))

return { VASEKTOMI_BONUS, ORGAN_MAX, ORGAN_DEATH, ORGAN_PRIZE, REVIVE_MAX, vasektomiExecute, organResolve, reviveExecute, registerPlayer, registerDone, playerIsOwner }
}
