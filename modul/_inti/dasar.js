// modul/_inti/dasar.js — mesin inti, di-require langsung oleh virgobot8.js (bukan modul perintah).
// core.X = fungsi/variabel milik file lain, dibaca saat dipakai.

module.exports = (core) => {
// ===== Pemain: .daftar, wallet, profil, dan minigame judol =====
// File data, disimpan dengan tulis-ke-file-sementara lalu rename (seperti afk.json):
//   user.json            { "<kunci>": { nama, nomor, ids: [semua variasi nomor/LID], gender, bio, wallet, daftar, xp, level } }
//   dataplayerjudol.json { "<kunci>": { spin, streak, kalah, lastBet, bansos, tobat, sudahmati, sudahvasektomi, jualorgan, revive } }  (kunci sama dengan user.json)
//   taruhan.json         { holds: { "<id>": { key, amount, game } } } — hold taruhan modul, direfund saat bot start kalau sebelumnya crash
// Wallet ada di user.json supaya bisa dipakai fitur lain kelak; dataplayerjudol.json hanya berisi data khusus judol.
const USER_FILE = './user.json'
const JUDOL_FILE = './dataplayerjudol.json'
const WAGER_FILE = './taruhan.json' // hold taruhan yang sedang berjalan; dipakai untuk refund setelah crash
const START_WALLET = 50000
const WALLET_MAX = 1e15
const BIO_MAX = 250 // karakter; bersama baris lain profil tetap jauh di bawah batas caption gambar (±1000)
const BIO_MAX_LINES = 5
const GENDER_CUSTOM_MAX = 20
const TRANSFER_MIN = 1000
const DEAD_TAX = 0.2 // pajak transfer "beda alam" kalau pengirim sudah mati
const GAME_WAIT_MS = 60 * 1000 // batas waktu membalas pesan pilihan (angka)
const NEED_DAFTAR = '❌ Kamu belum terdaftar. Ketik *.daftar* dulu.'
const rp = (n) => 'Rp' + String(Math.max(0, Math.floor(Number(n) || 0))).replace(/\B(?=(\d{3})+(?!\d))/g, '.')

return { USER_FILE, JUDOL_FILE, WAGER_FILE, START_WALLET, WALLET_MAX, BIO_MAX, BIO_MAX_LINES, GENDER_CUSTOM_MAX, TRANSFER_MIN, DEAD_TAX, GAME_WAIT_MS, NEED_DAFTAR, rp }
}
