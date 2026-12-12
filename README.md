<div align="center">

# 🌌 VirgoBot

**Bot WhatsApp serba bisa berbahasa Indonesia: stiker, unduh media, alat gambar, ekonomi & game, sampai AI.**

![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?logo=node.js&logoColor=white)
![Baileys](https://img.shields.io/badge/Baileys-7.0.2-25D366?logo=whatsapp&logoColor=white)
![Status](https://img.shields.io/badge/versi%20menu-1.2.0%20alpha-orange)
![Platform](https://img.shields.io/badge/platform-Windows%20(utama)-0078D6?logo=windows&logoColor=white)
![Lisensi](https://img.shields.io/badge/lisensi-PolyForm%20Noncommercial%201.0.0-blue)

</div>

VirgoBot adalah bot WhatsApp berbasis [Baileys](https://github.com/WhiskeySockets/Baileys) (Node.js). Semua perintah diawali titik (`.menu`, `.s`, `.dl`, ...), sebagian besar bekerja di chat pribadi maupun grup (beberapa khusus grup atau khusus owner), dan tersusun modular: **satu fitur = satu folder** di `modul/`, jadi gampang ditambah, dimatikan, atau diubah.

> **Untuk pengembang / asisten AI:** peta arsitektur lengkap ada di [`AGENTS.md`](AGENTS.md). README ini fokus ke cara memasang dan memakai bot.

## Daftar isi

- [Fitur](#fitur)
- [Kebutuhan](#kebutuhan)
- [Instalasi cepat](#instalasi-cepat)
- [Memakai bot di WhatsApp](#memakai-bot-di-whatsapp)
- [Konfigurasi](#konfigurasi)
- [Gambar lokal & API cadangan](#gambar-lokal--api-cadangan)
- [Alat bantu](#alat-bantu)
- [Struktur proyek](#struktur-proyek)
- [Menambah fitur sendiri](#menambah-fitur-sendiri)
- [Pemecahan masalah](#pemecahan-masalah)
- [Keamanan & catatan penting](#keamanan--catatan-penting)
- [Terima kasih](#terima-kasih)
- [Lisensi](#lisensi)

---

## Fitur

Ketik `.menu` untuk daftar kategori, `.menu <kategori>` untuk satu kategori, atau `.menu semua` untuk semuanya. Beberapa kategori khusus owner.

| Kategori | Perintah utama | Keterangan |
|---|---|---|
| 🎨 **Stiker** | `.s` `.sd` `.sa` `.sad` `.smix` `.sbs` `.sc` `.smeme` `.swm` | Gambar/video/GIF jadi stiker (statis, animasi, **bersuara**), mode 1:1 melar/potong tengah, meme bertulisan, ganti nama pack, campur audio sendiri (`.smix`) |
| 🤡 **Efek & konversi** | `.pudin` `.burikin` `.toimg` `.togif` `.tovid` `.tomp3` | Efek lucu foto/video, ubah stiker kembali jadi gambar/GIF/video, video jadi MP3 |
| 📥 **Unduh** | `.dl` `.dla` `.ig` `.tt` `.fb` `.yt` `.x` `.nnd` | Video dari Instagram, TikTok, Facebook, YouTube, X/Twitter, Niconico, Pinterest; audio MP3 |
| 🎵 **Musik** | `.play` `.spotify` | Cari dan kirim lagu dari judul/link |
| 🛠️ **Alat gambar** | `.hd` `.rembg` `.crop` `.qr` `.qrscan` | Perbesar gambar anime (waifu2x / Real-CUGAN), hapus background, potong rasio bebas, buat & baca QR |
| 🖼️ **Cari gambar** | `.pin` `.pixiv` `.sauce` | Pinterest, Pixiv, dan pencari sumber gambar/adegan anime (SauceNAO / trace.moe) |
| 👤 **Akun & level** | `.daftar` `.profile` `.setbio` `.level` `.toplevel` | Profil pemain, XP, dan level |
| 💰 **Ekonomi** | `.wallet` `.daily` `.transferwallet` `.slot` `.pinjol` `.inves` `.fx` | Saldo virtual, bonus harian, transfer, slot, pinjaman, investasi koin, forex fiktif |
| 🎮 **Game** | `.balap` `.gacha` `.bj` `.suit` `.ttt` `.tebakkata` `.tebakbendera` `.tebaktokoh` `.tebakunsur` `.tebakangka` `.math` `.family100` `.deretangka` | Balap kuda, gacha fumo, blackjack, suit & tic-tac-toe antar pemain, dan beragam kuis berhadiah |
| 🎲 **Hiburan & AI** | `.ai` `.fc` `.kerangajaib` `.omkegams` `.doa` | Tanya AI (Ollama lokal atau API Gemini/OpenAI), lempar koin, kerang ajaib, dan iseng lainnya |
| 👥 **Grup** | `.infogc` `.listadmin` `.hidetag` `.kick` `.afk` `.antilink` `.sambutmember` | Info grup, alat admin, AFK, anti-link, sambutan anggota baru |
| ⚙️ **Pengaturan (owner)** | `.aktif` `.nonaktif` `.blacklist` `.antitlp` `.privatebot` `.setpack` `.setlimitsa` `.setfps` `.announcement` | Aktifkan bot per grup, blokir pengguna, tolak telepon, mode privat, siaran ke semua grup |
| 📖 **Lainnya** | `.ping` `.info` `.del` `.kontakowner` | Kesehatan bot & batas aktif, hapus pesan hasil bot, kontak owner |

**Sorotan teknis**

- **Antrean tugas** dengan batas proses bersamaan, jeda antar tugas, dan penolakan sopan saat penuh.
- **Batas RAM/CPU/penyimpanan** yang bisa diatur (RAM/CPU di Windows lewat peluncur PowerShell).
- **Cache hasil unduhan dan stiker** dengan umur dan ukuran terbatas.
- **Pemulihan otomatis:** backup berkala folder sesi login, dan taruhan yang tertinggal setelah crash dikembalikan saat bot menyala lagi.
- **Lokal dulu, API cadangan kedua** untuk `.hd`, `.rembg`, dan `.ai`.

> 💡 Mata uang "Rp" di ekonomi dan game hanyalah **saldo virtual dalam bot**. Tidak ada hubungannya dengan uang sungguhan.

---

## Kebutuhan

| Wajib | Keterangan |
|---|---|
| **Node.js 20+** (disarankan 22/24) | Baileys 7 menolak Node yang lebih lama. Cek: `node -v` |
| **ffmpeg** (di `PATH`) | Konversi video/audio/GIF, stiker animasi, `.tomp3`, `.togif`, `.crop` |
| **yt-dlp** dan **gallery-dl** (di `PATH`) | Fitur unduh: `.dl .play .spotify .nnd` dan tautan platform. Tanpa keduanya unduhan gagal dengan galat `Command failed`. (`.sauce` tidak butuh keduanya, cukup `SAUCENAO_API_KEY`.) |
| **Python + pip** | Untuk memasang yt-dlp dan gallery-dl |
| Nomor WhatsApp untuk bot | Sebaiknya nomor khusus, bukan nomor pribadi utama (lihat [catatan penting](#keamanan--catatan-penting)) |

**Opsional:** [Ollama](https://ollama.com) (untuk `.ai` lokal), waifu2x-ncnn-vulkan atau Real-CUGAN (`.hd`), `rembg` (`.rembg`). Lihat [Gambar lokal & API cadangan](#gambar-lokal--api-cadangan).

---

## Instalasi cepat

```bash
# 1. Ambil kode dan pasang dependensi Node
git clone https://github.com/artallen-n/wa-virgobot.git
cd wa-virgobot
npm install

# 2. Pasang program pendukung (contoh)
pip install -U yt-dlp gallery-dl
#   ffmpeg: Windows `winget install Gyan.FFmpeg` · Debian/Ubuntu `sudo apt install ffmpeg` · macOS `brew install ffmpeg`
```

**3. Siapkan file peluncur** (berisi data pribadi, tidak ikut repo):

<details open>
<summary><b>Windows (platform utama)</b></summary>

```bat
copy start.example.bat start.bat
```

Buka `start.bat`, isi minimal:

```bat
set "BOT_NUMBER=628xxxxxxxxxx"
set "OWNER=628xxxxxxxxxx"
```

Jalankan dengan klik dua kali `start.bat`. File ini memanggil `batas-ram.ps1` yang memasang batas RAM/CPU lalu menyalakan bot.

</details>

<details>
<summary><b>Linux / macOS (opsional)</b></summary>

Bot ini dibuat untuk Windows, tetapi tersedia `start.example.sh` kalau kamu ingin memasangnya di Linux/macOS.

```bash
cp start.example.sh start.sh
chmod +x start.sh
# edit start.sh: isi BOT_NUMBER dan OWNER
./start.sh
```

Catatan: batas RAM/CPU (`ram_maks_gb`, `cpu_maks_persen`) hanya berlaku di Windows lewat `batas-ram.ps1`, jadi tidak aktif di jalur ini.

</details>

**4. Login WhatsApp.** Saat pertama kali jalan, bot menanyakan cara login:

- **1 = kode pairing:** di WhatsApp nomor bot buka **Perangkat tertaut → Tautkan perangkat → Tautkan dengan nomor telepon**, lalu masukkan kode 8 digit.
- **2 = QR code:** scan lewat **Tautkan perangkat**.
- Ingin melewati pertanyaan? Isi env `LOGIN_MODE=qr` atau `LOGIN_MODE=kode`.

Sesi login disimpan di folder `auth/`. **Jangan di-commit atau dibagikan.** Siapa pun yang punya folder itu bisa memakai bot kamu.

**Menghentikan bot:** `Ctrl+C` atau tutup jendelanya.

---

## Memakai bot di WhatsApp

1. **Di grup:** owner mengetik `.aktif` agar bot merespons di grup itu (`.nonaktif` untuk mematikan). Di chat pribadi bot langsung merespons.
2. Ketik **`.menu`** untuk melihat semua fitur.
3. **Fitur ekonomi dan game** butuh akun: ketik **`.daftar`** dulu.
4. **Perintah khusus owner** (kategori pengaturan) hanya jalan untuk nomor yang kamu isi di `OWNER`, ditambah owner uji yang ditambahkan lewat `.testowner`.
5. Banyak perintah media bekerja dengan **mengirim atau membalas** gambar/video/stiker, misalnya balas gambar dengan `.s` untuk jadi stiker.
6. **Menghapus pesan bot:** balas pesan lalu ketik `.del`.
   - **Owner** dan **admin grup** boleh menghapus pesan apa pun di grup itu. Untuk pesan orang lain, **bot harus admin grup**.
   - **Peminta** hasil unduhan, `.play`, `.spotify`, `.pin`, `.pixiv`, `.sauce`, `.crop`, `.hd`, atau `.rembg` boleh menghapus hasil miliknya sendiri.
   - Di chat pribadi hanya pesan bot yang bisa dihapus. Catatan peminta hanya disimpan di memori, jadi hilang saat bot restart.

---

## Konfigurasi

Ada tiga tempat pengaturan, masing-masing untuk hal yang berbeda.

### 1. Variabel env (di `start.bat` / `start.sh`)

| Variabel | Wajib | Fungsi |
|---|---|---|
| `BOT_NUMBER` | ✅ | Nomor bot, format `62xxx` |
| `OWNER` | ✅ | Nomor owner, format `62xxx`. **Boleh banyak nomor**, dipisah koma, titik koma, atau baris baru (nomor pertama jadi owner utama) |
| `OWNER_LID` | – | LID owner, boleh kosong; boleh banyak, format pemisah sama seperti `OWNER` |
| `LOGIN_MODE` | – | `qr` atau `kode` agar tidak ditanya saat login |
| `PIXIV_COOKIE` | – | Cookie Pixiv (nilai diawali `PHPSESSID=`) |
| `SAUCENAO_API_KEY` | – | Kunci SauceNAO untuk `.sauce` |
| `GDL_COOKIES` | – | Jalur `cookies.txt` untuk gallery-dl. **Tanpa ini `cookies.txt` diabaikan** |
| `DEBUG=1` | – | Log lebih rinci |
| `RESET_AUTH=1` | – | ⚠️ Saat bot dihentikan, logout lalu **hapus sesi login** (`auth/` dan `auth_backup/`). Kamu harus login ulang. Pakai hanya bila sengaja ingin mereset |
| `SIGNAL_REFRESH=0` | – | Matikan penyegaran sesi enkripsi sebelum bot mengirim pesan (bawaan aktif). Biasanya tidak perlu diubah |

### 2. `pengaturan.ini` (batas dan opsi bot)

Semua angka batas bot diatur di satu file. Saat pertama kali bot jalan, file ini dibuat otomatis dari `pengaturan.contoh.ini`.

```ini
video_maks_mb = 100        # ukuran maksimal video unduhan
antrean_maks = 20          # panjang antrean
proses_bersamaan_maks = 5  # proses berjalan bersamaan
tmp_maks_gb = 2            # batas folder sementara
ram_maks_gb = 4            # batas RAM (Windows, lewat batas-ram.ps1)
cpu_maks_persen = 33       # batas CPU (Windows, lewat batas-ram.ps1)
```

- Setiap kunci dijelaskan lewat komentar di `pengaturan.contoh.ini`.
- **Matikan bot lalu jalankan lagi** setelah mengubah file (perubahan tidak berlaku saat bot jalan).
- Nilai yang salah **tidak membuat bot mati**: dipakai nilai bawaan dan muncul peringatan `⚠️ pengaturan.ini ...` di terminal.
- Ketik `.info` di WhatsApp untuk melihat batas yang sedang aktif.
- Setelah `git pull`, kalau ada batas baru di `pengaturan.contoh.ini`, bot memberi peringatan; salin barisnya ke `pengaturan.ini` bila ingin mengubahnya.
- Setelah `git pull`, jalankan `npm install` lagi bila `package.json` berubah.

### 3. `config.json` (lewat perintah WhatsApp)

Dibuat otomatis saat pengaturan pertama diubah lewat perintah. Pengaturan seperti grup aktif, blacklist, nama pack stiker, batas durasi stiker bersuara, dan fps diubah **lewat perintah** (`.setpack`, `.setlimitsa`, `.setfps`, `.antilink`, ...), jadi tidak perlu diedit manual.

---

## Gambar lokal & API cadangan

Untuk `.hd`, `.rembg`, dan `.ai` aturannya: **lokal dulu, API cadangan kedua.** Kalau program lokal tidak terpasang, gagal, atau dimatikan, bot otomatis memakai API (bila kamu isi). Kalau keduanya kosong, bot membalas bahwa fitur belum tersedia. Semuanya diatur di `pengaturan.ini` bagian `[gambar]` dan `[ai]`.

### `.hd` — perbesar gambar anime

(alias `.remini` `.upscale` `.waifu2x`)

1. Unduh rilis Windows dari [waifu2x-ncnn-vulkan](https://github.com/nihui/waifu2x-ncnn-vulkan/releases) dan ekstrak ke **`tools/waifu2x/`** (harus ada `waifu2x-ncnn-vulkan.exe` dan folder `models-cunet`).
2. Atau pakai [Real-CUGAN](https://github.com/nihui/realcugan-ncnn-vulkan/releases): ekstrak ke **`tools/realcugan/`** dan set `hd_mesin = realcugan`.
3. Skala diatur `hd_skala` (`2`, `3`, atau `4`; bawaan 2). Tanpa GPU Vulkan, set `waifu2x_gpu = -1` (pakai CPU, lambat).

### `.rembg` — hapus background

(alias `.removebg` `.nobg`)

```bash
pip install "rembg[cli]" onnxruntime
```

Model diunduh otomatis saat pemakaian pertama.

### `.ai` — tanya AI

- **Ollama lokal:** pasang [Ollama](https://ollama.com), unduh model, lalu atur lewat `.aimodel` (owner).
- **API cadangan:** isi bagian `[ai]` di `pengaturan.ini`. Penyedia: `openai` (apa pun yang kompatibel dengan `/chat/completions`) atau `gemini` (API resmi Google).
- Setiap pertanyaan memotong sedikit saldo virtual pemain (bawaan Rp1.000, diubah owner lewat `.aiharga`) dan dikembalikan bila AI gagal.

**Contoh memakai Gemini saja (melewati Ollama):**

1. Buat API key di [Google AI Studio](https://aistudio.google.com/apikey).
2. Isi `pengaturan.ini`:

   ```ini
   ai_lokal = tidak
   ai_api_provider = gemini
   ai_api_key = kunci-gemini-kamu
   ai_api_model = gemini-2.5-flash
   ```

3. Jalankan ulang bot, lalu tes dengan `.ai halo`.

> Key API tidak pernah dicetak ke log maupun pesan bot.

---

## Alat bantu

| Perintah | Fungsi |
|---|---|
| `node cek-cookies.js` | Diagnosa `cookies.txt` dan isi `start.bat` tanpa mencetak nilai rahasia. Tambah `--fix` untuk merapikan file cookie (cadangan dibuat otomatis) dan `--live` untuk tes sungguhan ke SauceNAO, Pixiv, dan Ollama; API Gemini ikut dites hanya bila `ai_api_provider = gemini` (OpenAI belum dites) |
| `node restore-auth.js list` | Tampilkan daftar backup sesi login (bot harus **mati**) |
| `node restore-auth.js` | Pulihkan backup sah terbaru ke `auth/`. Pakai `node restore-auth.js 2` untuk backup terbaru ke-2 |

---

## Struktur proyek

```
wa-virgobot/
├─ virgobot.js            inti: koneksi, routing pesan, menu, loader modul
├─ baca-pengaturan.js     pembaca + validasi pengaturan.ini
├─ pengaturan.contoh.ini  contoh batas bot (disalin jadi pengaturan.ini)
├─ batas-ram.ps1          peluncur Windows (batas RAM/CPU)
├─ start.example.bat      contoh peluncur Windows (salin jadi start.bat)
├─ start.example.sh       contoh peluncur Linux/macOS, opsional (salin jadi start.sh)
├─ restore-auth.js        pulihkan sesi login dari backup
├─ cek-cookies.js         diagnosa cookie & kunci API
└─ modul/
   ├─ _inti/              mesin bersama (stiker, unduh, data pemain, taruhan, ...)
   ├─ <fitur>/index.js    38 modul fitur, satu folder per fitur
   └─ _contoh/            template fitur baru
```

File yang **dibuat otomatis saat pertama dibutuhkan atau diubah** (tidak ikut repo; mis. `config.json` baru muncul saat pengaturan pertama diubah lewat perintah): `auth/`, `auth_backup/`, `tmp/`, `config.json`, `pengaturan.ini`, `user.json`, `dataplayerjudol.json`, `taruhan.json`, `afk.json`, `inves.json`, `fx.json`, `fumo.json`, `status.json`, `ai_config.json`, `bot.lock`.

---

## Menambah fitur sendiri

1. Salin `modul/_contoh/` menjadi `modul/<namafitur>/` (tanpa awalan `_`).
2. Ubah isi `index.js` (daftar perintah, fungsi, teks menu).
3. Cek sintaks: `node --check modul/<namafitur>/index.js`.
4. Jalankan ulang bot. Modul dimuat otomatis tanpa menyentuh `virgobot.js`.

Alias perintah (mis. `.ytmp4` → `.yt`) didaftarkan di tabel `CMD_ALIASES` di `virgobot.js`.

Detail aturan, pola `core.*`, dan jebakan yang perlu dihindari ada di [`AGENTS.md`](AGENTS.md) dan [`modul/README.md`](modul/README.md).

---

## Pemecahan masalah

| Masalah | Penyebab & solusi |
|---|---|
| Bot tidak membalas di grup | Owner belum mengetik `.aktif` di grup itu. Cek juga apakah mode privat (`.privatebot`) sedang menyala |
| Unduhan gagal, galat `Command failed` | `yt-dlp`, `gallery-dl`, atau `ffmpeg` belum ada di `PATH` atau sudah kedaluwarsa. Coba `yt-dlp -U` |
| IG/FB/X/Niconico minta login | Isi `cookies.txt` dan env `GDL_COOKIES`, lalu cek dengan `node cek-cookies.js` |
| `Bot sudah berjalan (PID …)` | Ada instance lain. Kalau yakin tidak ada, hapus file `bot.lock` |
| Bot tidak mau jalan, langsung keluar | `BOT_NUMBER` atau `OWNER` kosong di `start.bat`/`start.sh` |
| Mengubah `pengaturan.ini` tapi tak berpengaruh | Matikan bot (dan jendela PowerShell) lalu jalankan lagi. Baca peringatan di terminal |
| Sesi login hilang/rusak | Bot mati dulu, lalu `node restore-auth.js` |
| `.hd` / `.rembg` bilang belum tersedia | Program lokal belum terpasang **dan** API cadangan belum diisi. Lihat [Gambar lokal & API cadangan](#gambar-lokal--api-cadangan) |
| `.antilink` tidak menghapus pesan | Bot harus menjadi **admin grup** |
| Bot lambat / "antrean ke-N" | Normal saat banyak permintaan. Atur `antrean_maks` dan `proses_bersamaan_maks` |
| Fitur "penyimpanan penuh" | Folder `tmp/` mencapai `tmp_maks_gb`. Folder itu aman dihapus saat bot mati |

---

## Keamanan & catatan penting

- 🔐 **Jangan pernah commit atau bagikan** `auth/`, `auth_backup/`, `auth_rusak-*` (sesi lama yang disimpan saat `restore-auth.js`), `start.bat`/`start.sh`, `cookies.txt`, `pengaturan.ini` (bisa berisi API key), dan file data pemain. Semuanya sudah ada di `.gitignore`.
- ⚠️ Bot ini memakai protokol WhatsApp Web **tidak resmi** lewat Baileys. Bot WhatsApp tidak bisa dijamin aman dari pembatasan atau pemblokiran nomor oleh WhatsApp. **Pakai nomor khusus bot** dan risiko ditanggung sendiri.
- 📥 Fitur unduh hanya alat bantu. Patuhi ketentuan layanan platform dan hak cipta konten yang kamu unduh.
- 🎰 Fitur ekonomi/judi/pinjol adalah **simulasi hiburan** dengan saldo virtual. Bukan perjudian atau pinjaman sungguhan.
- 🧪 Versi saat ini masih **alpha**. Perilaku dan format data bisa berubah antar pembaruan, jadi cadangkan file data sebelum `git pull` bila datanya penting.

---

## Terima kasih

Dibangun di atas karya open source berikut:

- [Baileys](https://github.com/WhiskeySockets/Baileys) — pustaka WhatsApp Web
- [yt-dlp](https://github.com/yt-dlp/yt-dlp) dan [gallery-dl](https://github.com/mikf/gallery-dl) — mesin unduhan
- [FFmpeg](https://ffmpeg.org) — pengolah video/audio
- [waifu2x-ncnn-vulkan](https://github.com/nihui/waifu2x-ncnn-vulkan) dan [Real-CUGAN ncnn-vulkan](https://github.com/nihui/realcugan-ncnn-vulkan) — perbesar gambar
- [rembg](https://github.com/danielgatis/rembg) — hapus background
- [Ollama](https://ollama.com) — AI lokal
- [WAudioSticker](https://github.com/t6mas/WAudioSticker) (t6mas, MIT) — referensi untuk perhitungan `streamingSidecar` stiker bersuara dan penyegaran sesi Signal sebelum kirim
- [whatsapp-figurinhas-com-som](https://github.com/coelhobugado/whatsapp-figurinhas-com-som) (Gabriel Fonseca Silva, MIT) — referensi protokol stiker bersuara, pendekatan patch encode/decode protobuf (field 134), dan validasi hash sidecar. Rincian atribusi di [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)
- [node-webpmux](https://github.com/ApeironTsuka/node-webpmux), [Jimp](https://github.com/jimp-dev/jimp), [jsQR](https://github.com/cozmo/jsQR), [qrcode](https://github.com/soldair/node-qrcode), [pino](https://github.com/pinojs/pino)

## Lisensi

VirgoBot **boleh dilihat, dipelajari, dan dipakai** untuk keperluan pribadi/nonkomersial, tetapi **tidak boleh diperjualbelikan atau diuangkan** tanpa izin tertulis dari pemilik. Lisensi resminya **[PolyForm Noncommercial 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0)** — teks lengkap di [`LICENSE`](LICENSE).

| Status | Ketentuan |
|---|---|
| ✅ **Boleh** | Melihat dan mempelajari kode; menyalin, mengubah, dan membuat karya turunan untuk keperluan nonkomersial; membagikan ulang versi asli atau modifikasimu secara nonkomersial — tetap dengan `LICENSE` dan baris `Required Notice:` |
| ❌ **Tanpa izin** | Menjual atau menyewakan; menjadikannya bagian produk/layanan berbayar; jasa pasang, jasa hosting, atau jual-beli bot; konten monetisasi (iklan, afiliasi, donasi berbayar); menghapus notice hak cipta |
| 💬 **Komersial** | Hubungi pemilik repo lewat [GitHub](https://github.com/artallen-n) untuk meminta izin/lisensi komersial |

Catatan:

- Istilah "nonkomersial" mengikuti definisi resmi PolyForm: riset, belajar, eksperimen, hiburan pribadi, proyek hobi, serta pemakaian oleh lembaga nirlaba, pendidikan, dan sejenisnya.
- PolyForm **bukan** lisensi open source menurut OSI. Repo ini *source-available*: publik supaya bisa dipelajari, bukan supaya bebas dipakai untuk bisnis.
- Bagian yang diadaptasi dari proyek lain tetap memakai lisensinya masing-masing (MIT). Lihat [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).
- Tabel di atas hanya ringkasan. Yang mengikat adalah teks di [`LICENSE`](LICENSE).
