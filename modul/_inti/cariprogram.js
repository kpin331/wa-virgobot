// modul/_inti/cariprogram.js — mencari program lokal (waifu2x, rembg) tanpa menjalankannya.
// Urutan: (1) nilai dari pengaturan.ini, (2) folder tools/ di folder bot, (3) PATH.
// Mengembalikan path file lengkap, atau null kalau tidak ketemu ("tidak terdeteksi" -> bot pindah ke API).
const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..', '..') // folder bot
const IS_WIN = process.platform === 'win32'

function adaFile(p) {
  try { return fs.statSync(p).isFile() } catch { return false }
}

function cariDiPath(nama) {
  const dirs = String(process.env.PATH || '').split(path.delimiter).filter(Boolean)
  const exts = IS_WIN ? ['.exe', '.cmd', '.bat', ''] : ['']
  for (const d of dirs) for (const e of exts) {
    const f = path.join(d, nama + e)
    if (adaFile(f)) return f
  }
  return null
}

// nama: nama program tanpa .exe; dariIni: isi pengaturan (boleh kosong); subfolderTools: mis. 'waifu2x'
function cariProgram(nama, dariIni, subfolderTools) {
  const ini = String(dariIni || '').trim().replace(/^"(.*)"$/, '$1')
  if (ini) {
    if (adaFile(ini)) return path.resolve(ini)
    if (adaFile(ini + '.exe')) return path.resolve(ini + '.exe')
    const dpath = !/[\\/]/.test(ini) ? cariDiPath(ini) : null // nama saja, mis. "rembg"
    if (dpath) return dpath
    return null // diisi tapi salah: jangan diam-diam pakai yang lain
  }
  if (subfolderTools) {
    for (const e of IS_WIN ? ['.exe'] : ['', '.exe']) {
      const f = path.join(ROOT, 'tools', subfolderTools, nama + e)
      if (adaFile(f)) return f
    }
  }
  return cariDiPath(nama)
}

module.exports = { cariProgram, ROOT }
