// modul/_inti/qr.js — pustaka QR dan konstanta .qr/.qrscan.
// Di-require langsung oleh virgobot8.js (bukan modul perintah). core.X = fungsi/variabel milik file lain, dibaca saat dipakai.

module.exports = (core) => {
// ===== Fitur: .qr / .qrscan / .listadmin / .afk =====
// Paket npm: qrcode (membuat QR) dan jsqr (membaca QR). Instal: npm install qrcode jsqr
// Kalau belum terpasang, bot tetap jalan dan perintahnya memberi tahu.
let qrLib = null
let jsQrLib = null
try { qrLib = require('qrcode') } catch {}
try { const j = require('jsqr'); jsQrLib = j.default || j } catch {}
const QR_MAX_BYTES = 1500 // batas teks untuk .qr
const QRSCAN_SIZES = [1200, 640] // ukuran kanvas persegi untuk membaca QR (dicoba berurutan)
const QRSCAN_MAX_REPLY = 3000 // batas karakter isi QR yang dibalas

return { QR_MAX_BYTES, QRSCAN_SIZES, QRSCAN_MAX_REPLY, get qrLib() { return qrLib }, get jsQrLib() { return jsQrLib } }
}
