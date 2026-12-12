# AGENTS.md — Peta VirgoBot untuk AI

Dokumen ini untuk AI/agen pengembang (Claude Code, Codex, Cursor, dst.) yang membaca atau mengubah kode bot ini. Isinya peta supaya tidak perlu membaca ulang semua file. Info untuk pengguna dan pengunjung GitHub ada di [`README.md`](README.md).

- Nomor baris sengaja tidak dicatat (cepat basi). Cari lewat **nama fungsi**.
- Keadaan saat dokumen ini diselaraskan dengan kode: **38 modul fitur**, **75 kunci `pengaturan.ini`** (44 angka + 31 teks), `virgobot.js` ±1.430 baris, versi menu `1.2.0 alpha`.
- Kalau kode dan dokumen ini berbeda, **kode yang benar**. Perbaiki dokumennya (lihat §12).

---

## 0. Mulai di sini

**Satu kalimat:** `virgobot.js` mengurus koneksi + routing pesan + loader modul; semua fitur ada di `modul/<fitur>/`; mesin bersama yang dipakai banyak fitur ada di `modul/_inti/`.

**Tumpukan teknologi**

| Hal | Isi |
|---|---|
| Runtime | Node.js **20+** (disarankan 22/24), CommonJS (`"type": "commonjs"`) |
| Pustaka WhatsApp | `@whiskeysockets/baileys` **7.0.2** (versi dikunci) |
| Pustaka lain | `jimp`, `jsqr`, `qrcode`, `qrcode-terminal`, `node-webpmux`, `pino`, `ytmusic-api` |
| Program luar (PATH) | `ffmpeg`, `yt-dlp`, `gallery-dl` (wajib untuk media/unduhan) |
| Program luar opsional | waifu2x-ncnn-vulkan / realcugan-ncnn-vulkan (`.hd`), `rembg` (`.rembg`), Ollama (`.ai`) |
| Platform | **Bot ini dibuat untuk Windows**: `start.bat` → `batas-ram.ps1` → `node virgobot.js`. `start.example.sh` **sengaja disediakan** sebagai opsi bila bot dipasang di Linux/Mac (tanpa batas RAM/CPU karena `batas-ram.ps1` khusus Windows). Jaga kedua jalur peluncur tetap berfungsi; fitur baru diutamakan benar di Windows |
| Penyimpanan | File JSON di folder utama. **Tidak ada database.** |
| Tes otomatis | **Tidak ada.** Verifikasi = `node --check` + jalankan bot + coba di WhatsApp (§10) |

**Gaya kode (ikuti yang sudah ada)**

- Tanpa titik koma, kutip tunggal, indentasi 2 spasi, `const` + arrow function.
- Komentar, log, dan balasan bot ditulis **bahasa Indonesia**. Log memakai `log(...)` dengan emoji awalan (`⚠️`, `❌`, `📩`, dst.).
- Teks menu memakai `▸ *.perintah* — keterangan` (format WhatsApp: `*tebal*`, `_miring_`).
- Galat ke pengguna: satu baris ramah (`❌ ...`); detail teknis hanya ke log. **Jangan pernah** mencetak rahasia (cookie, API key, nomor bot/owner) ke log atau balasan.

**Mau ubah apa → baca bagian mana**

| Tujuan | Baca |
|---|---|
| Tambah perintah/fitur baru | §4, §10 |
| Tambah batas yang bisa disetel | §7.1 |
| Perbaiki bug fitur tertentu | §8 (fitur → file), lalu §9 (catatan fitur itu) |
| Ubah mesin bersama (`_inti`) | §1, §6 |
| Paham urutan pemrosesan pesan | §3 |
| Ubah koneksi/login/backup auth | §8, bagian "Auth" dan "Koneksi" di `virgobot.js` |

---

## 1. Aturan yang tidak boleh dilanggar

1. **Jangan hapus atau pindahkan** `.menu`/`.help`, `.aktif`/`.nonaktif` (dieksekusi **sebelum** cek grup aktif), dan manajemen koneksi dari `virgobot.js`.
2. **`.ragnamok` dan menunya dibiarkan apa adanya.** Perintah itu sengaja hanya membalas penolakan bercanda, bukan spam. Jangan diberi fungsi spam.
3. **`modul/_inti/` jangan dihapus.** Berawalan `_` hanya supaya loader perintah melewatinya. Jaga **urutan `require`** dan pola `core.*` (§6).
4. **Modul tidak boleh `require` file utama** (`../../virgobot`). Akses inti lewat `api` / `api.core`.
5. **Setiap perubahan harus lolos `node --check`** untuk `virgobot.js`, `baca-pengaturan.js`, dan semua `modul/**/*.js`.
6. **Batas baru (angka/opsi yang bisa disetel) jangan ditulis langsung di kode.** Tambahkan ke `pengaturan.contoh.ini` **dan** `DEFS`/`DEFS_TEKS` di `baca-pengaturan.js` (§7.1).
7. **`pengaturan.ini` milik pengguna**: tidak ikut repo dan tidak boleh ditimpa otomatis.
8. **`.ping` / `.info` boleh dipakai semua orang.** Jangan tampilkan isi rahasia di sana; cukup `terisi` / `kosong`.
9. **Fitur tersembunyi tetap tersembunyi:** `.menu rahasia` dan `.menu status` hanya terbuka untuk owner; untuk non-owner pesan jatuh ke "kategori tidak dikenal" supaya keberadaannya tidak terbongkar. Perintah rahasia dari non-owner **tidak dibalas**.
10. **Mode slot `adaptif` jangan diubah** (fitur satir owner). Teks hasil `slotText` harus sama di semua mode supaya pemain tidak bisa menebak setelan.
11. **Data pengguna dan rahasia jangan masuk git** (`auth/`, `auth_rusak-*`, `*.json` data, `start.bat`, `cookies.txt`, `pengaturan.ini`; lihat `.gitignore`). Kalau membuat file data baru, tambahkan ke `.gitignore`.
12. **Hasil taruhan/animasi:** hasil ditentukan dan saldo diubah **lebih dulu**, animasi hanya menampilkan hasil final. Jangan membalik urutan ini.
13. **Lisensi:** repo ini **bukan open source**. `LICENSE` = PolyForm Noncommercial 1.0.0 (*source-available*): orang boleh melihat, mempelajari, dan memakai secara nonkomersial, tapi **tidak boleh menjual/menguangkan** tanpa izin pemilik. Jangan mengganti `LICENSE`, menghapus baris `Required Notice:`, atau menambahkan klaim MIT untuk seluruh repo; bagian pihak ketiga tetap lisensinya sendiri (`THIRD_PARTY_NOTICES.md`).

---

## 2. Peta folder & file

```
wa-virgobot/
├─ virgobot.js            INTI (~1.430 baris): pengaturan, menu, .menu, .aktif/.nonaktif, loader modul,
│                         CMD_ALIASES, handle() (routing pesan), auth/backup, koneksi, shutdown.
├─ baca-pengaturan.js     pembaca + validasi pengaturan.ini (dimuat PALING AWAL; DEFS angka + DEFS_TEKS)
├─ pengaturan.contoh.ini  contoh batas yang ikut repo; disalin otomatis jadi pengaturan.ini
├─ pengaturan.ini         file yang benar-benar dibaca bot (TIDAK ikut repo)
├─ batas-ram.ps1          peluncur Windows: pasang batas RAM/CPU (job object) lalu jalankan virgobot.js
├─ start.example.bat      contoh start.bat (isi BOT_NUMBER, OWNER, dst.); start.bat TIDAK ikut repo
├─ start.example.sh       contoh peluncur Linux/Mac (opsi yang disengaja); start.sh TIDAK ikut repo
├─ restore-auth.js        pulihkan auth/ dari auth_backup/ (bot harus mati): node restore-auth.js [list|2]
├─ cek-cookies.js         diagnosa cookies.txt + env/API: node cek-cookies.js [file] [--fix] [--live]
├─ LICENSE                PolyForm Noncommercial 1.0.0 (source-available, BUKAN open source; §1 butir 13)
├─ THIRD_PARTY_NOTICES.md notice MIT untuk kode yang diadaptasi (WAudioSticker, whatsapp-figurinhas-com-som)
├─ modul/
│  ├─ _inti/              MESIN BERSAMA (bukan perintah). Lihat §6.
│  ├─ <fitur>/index.js    38 modul fitur, dimuat otomatis (unduh/ juga punya kit.js)
│  ├─ _contoh/            template fitur baru (tidak dimuat)
│  └─ README.md           ringkasan singkat folder modul
├─ menu.jpg  sambutmember.jpg  meme.ttf     aset opsional
│
│  — dibuat otomatis saat pertama dibutuhkan/diubah, bukan semuanya saat start (semuanya di .gitignore) —
├─ config.json            runtime: grup aktif, blacklist, antiLink, antiTelepon, privateBot, pack/author, mode slot, dst.
├─ user.json              akun pemain (nama, wallet, xp, level, bio, ...)
├─ dataplayerjudol.json   data judol/takdir/pinjol per pemain (kunci sama dengan user.json)
├─ taruhan.json           taruhan yang sedang berjalan (pemulihan setelah crash)
├─ afk.json  inves.json  fx.json  fumo.json  status.json  ai_config.json   data modul masing-masing
├─ auth/  auth_backup/    sesi WhatsApp + cadangan (JANGAN dihapus/di-commit)
├─ auth_rusak-*/          sesi lama disimpan saat restore-auth.js (JANGAN di-commit)
├─ tmp/                   file sementara + tmp/cache (unduhan/stiker) + tmp/testowners (owner uji). Aman dihapus
├─ tools/                 program lokal (waifu2x, realcugan) dipasang manual, tidak ikut repo
├─ cookies.txt            cookie gallery-dl (opsional, jalurnya lewat env GDL_COOKIES)
└─ bot.lock               kunci satu-instance (hapus manual bila bot mati paksa)
```

Semua file data ada di **folder utama**, bukan di `modul/`. Mengganti isi `modul/` tidak menghapus data.

---

## 3. Alur pesan masuk (urutan ini penting)

Hulu: `sock.ev 'messages.upsert'` di `start()` → `handle(sock, msg, isOwner)`.

**3.1 Penyaringan awal di `start()`**

- Pesan `status@broadcast` **tidak** masuk `handle()`: diserahkan ke `modApi.status.onStatus` lalu `continue`.
- Abaikan duplikat (`seen`), tentukan owner (`OWNER_IDS`, test-owner), cek **blacklist** (`isBlacklisted`, owner kebal), simpan stiker masuk (`rememberIncomingSticker`).

**3.2 `handle()` — urutan langkah**

Di awal, kata pertama pesan diubah lewat **`CMD_ALIASES`** (mis. `.ytmp4` → `.yt`), jadi semua langkah di bawah melihat nama perintah asli.

1. Mode privat (`conf.privateBot`): non-owner diabaikan.
2. Bangun konteks `ctx`: `sock, msg, m, jid, isGroup, isOwner, realOwner, from, text, first, arg, cmd, send, reply, react, submit (antrean), cutNotice`.
3. **AFK:** `rememberPushName` + `afkOnMessage` (dilewati untuk perintah `.afk`; tidak menghalangi perintah).
4. **Grup:** `.aktif`/`.nonaktif` diproses sebelum cek grup aktif. Grup belum aktif → berhenti. Lalu **`antilinkGuard`** (hapus link dari member biasa; bila terhapus → berhenti). Chat pribadi: `.aktif`/`.nonaktif` dibalas "hanya di grup".
5. **`modHooks`**: `onAny` semua modul (mis. XP level), lalu `onText` (jawaban game: tebakkata, math, family100, suit, tebakangka, dst.). `onText` **dilewati** bila pesan sedang menunggu balasan pilihan (`gamePending`, `dlPending`, `saucePending`, `playPending`, `nndSearchPending`) atau bila pesan diawali `.`.
6. **Balasan angka `gamePending`** (gender `.daftar`, bansos `.slot`, pilihan `.gacha`, verifikasi `.jualorgan`) → `playerReply`. Kunci: `jid|from|stanzaId` (reply ke pesan bot).
7. **`modApi.unduh.pending(ctx)`**: balasan angka untuk `.dl`, `.sauce`, `.nndsearch`, `.play`. Lalu **`modApi.stiker.pending(ctx)`**: balasan audio `.smix`/`.smixd`.
8. **`DIRECT_CMDS`** → modul `direct` dijalankan dengan konteks lengkap (cek `GROUP_CMDS` bila hanya grup). Galat **naik** ke pemanggil.
9. **`.menu` / `.help`** (di `virgobot.js`).
10. **`PLAYER_CMDS`** → `playerCommand` → `MOD_CMDS` (modul non-direct). Galat ditangkap dan dibalas `❌ Terjadi kesalahan, coba lagi sebentar lagi.`

**3.3 Event lain di `start()`**

- `call` → `antiTeleponOnCall`.
- `group-participants.update` → `welcomeMembers`.
- `sock.sendMessage` dibungkus untuk `refreshSessions` + `cacheSent`.

**Catatan konteks:** modul non-direct (lewat `playerCommand`) menerima konteks **tanpa** `react`, `submit`, `cutNotice`. Hanya modul `direct: true` yang mendapat konteks penuh.

---

## 4. Sistem modul (loader di `virgobot.js`)

- **Lokasi dimuat:** `modul/<nama>/index.js` (berkas `.js` langsung di `modul/` juga diterima). Berawalan `_` diabaikan. Urutan muat = urutan nama. Modul rusak hanya dilewati (`❌ Modul X gagal dimuat`), bot tidak crash.
- **Bentuk modul:**

  ```js
  module.exports = (api) => ({
    name, cmds: ['.x'], run(mctx),
    menus: { kategori: string | (cf) => string }, menuOrder,   // kecil = lebih atas
    direct?, onAny?, onText?, flush?, expose?,
  })
  ```

- **`direct: true`** (stiker, unduh, grup, hd, rembg, dst.): dilayani `handle()` langkah 8 dengan konteks lengkap, galat naik. **Non-direct** (judi, wallet, game, ekonomi, `ai`, dst.): lewat `playerCommand`.
- **Bentrok:** perintah yang sudah terdaftar → `⚠️ Modul X: perintah .y bentrok/tidak valid, dilewati`.
- **Dua pintu ke inti:**
  - `api.*` (`modApi`): daftar kecil untuk modul ekonomi/game: `userData/userLoad/userSave/userFind`, `playerSelf`, `judolGet/Ensure`, `rp`, `THIN`, `log/sleep/rand/num`, `wager`, `quiz`, `warnJudi`, `findPlayerTarget`, `parseAmount`, `pinjolSettle/Tail/Aktif`, `makeJsonStore`, `onUserSave/onUserDelete`, `getSock()`, `isShuttingDown()`, `DEAD_TEXT`, `NEED_DAFTAR`, `WALLET_MAX`, `OWNER_IDS`.
  - `api.core.*` (`modApi.core`): ratusan getter ke mesin inti, dipakai modul folder (stiker, unduh, grup, dst.). Dibaca saat dipakai, jadi selalu terbaru.
  - Modul ekonomi/game murni (`inves`, `fx`, `tebak*`, dst.) hanya memakai `api.*`. Pengecualian yang ada: `ai` juga membaca `api.core.PENGATURAN`.
- **`expose`:** `level` → `api.level.levelUpText`/`addXp`/`levelOf`/`xpFor`/`rewardFor`; `gacha` → `profileLine`/`go`; `unduh` → `modApi.unduh.pending`; `stiker` → `modApi.stiker.pending`; `status` → `modApi.status.onStatus`.
- **Hook:** `onAny(c)` (semua pesan), `onText(c)` (teks non-perintah; `true` = pesan terpakai, hentikan pemrosesan), `flush()` dipanggil `shutdown()` (game menyimpan/refund state, timer dibersihkan).
- **Menu:** tiap modul membawa teks menunya. Bagian: `stiker efek audio unduh alatgambar carigambar akun ekonomi game hiburan grup pengaturan lainnya` + tersembunyi `rahasia`, `status`. Kategori kosong disembunyikan. Builder (`buildMenu*`, `MENU_ALIASES`) ada di `virgobot.js`.
- **Alias perintah (`CMD_ALIASES`):** satu `Map` di bawah `loadModules()`. `handle()` menghitung `cmd = CMD_ALIASES.get(cmd0) || cmd0` sebelum routing, jadi alias berlaku di semua jalur. `text`/`first`/`arg` tidak diubah. Alias aktif: `.ytmp4`→`.yt` · `.lowres`→`.burikin` · `.tf`→`.transferwallet` · `.stiker`→`.s` · `.pinterest`→`.pin` · `.unduh`→`.dl`. Alias bentrok/menunjuk perintah tak ada dilewati dengan `⚠️ Alias ...`. Alias yang didaftarkan langsung oleh modul (mis. `.profil`, `.balapkuda`, `.remini`) tidak perlu dipindah.
- **Shutdown:** `shutdown()` memanggil `flush()` tiap modul, lalu backup auth.

---

## 5. Daftar modul (38)

`direct` = dilayani `handle()` langkah 8. Selain itu lewat `playerCommand`.

| Folder | Perintah | Menu | Jenis & catatan |
|---|---|---|---|
| `stiker/` | .s .sd .sa .sad .smix .smixd .sbs* .sc* .smeme .smemed .swm .setpack .setauthor .setlimitsa .setfps .setsmix | stiker, pengaturan | direct; mesin `_inti/stiker.js`; §9.1–9.3 |
| `konversi/` | .toimg .togif .tovid .tomp3 .pudin .burikin | audio, efek, alatgambar | direct; mesin `_inti/stiker.js` |
| `unduh/` (+`kit.js`) | .dl .dla .play .spotify .nndsearch .sauce .del .fb .ig .yt .tt .x .twitter .nnd | unduh, audio, carigambar, lainnya | direct; mesin `_inti/unduh.js`; `kit.js` = balasan angka; §9.4–9.5 |
| `gambar/` | .pin .pixiv .nsfw | carigambar, pengaturan | direct; mesin `_inti/gambar.js` |
| `hd/` | .hd (.remini .upscale .waifu2x) | alatgambar | direct; waifu2x/realcugan lokal → API cadangan; §9.9 |
| `rembg/` | .rembg (.removebg .nobg) | alatgambar | direct; rembg lokal → API cadangan; §9.9 |
| `crop/` | .crop | alatgambar | direct; potong tengah via ffmpeg; §9.6 |
| `alat/` | .qr .qrscan | alatgambar | direct; pustaka `_inti/qr.js` |
| `grup/` | .listadmin .infogc .getppgc .getpp .hidetag .kick .setppgc .setnamagc .setdeskripsigc .sambutmember .setgambarsm .tambahkegrup | grup, pengaturan | direct; helper `_inti/grup.js` |
| `keamanan/` | .antitlp .antilink .privatebot .testowner .blacklist .unblacklist .listblacklist | grup, pengaturan | direct; penjaga `_inti/keamanan.js` |
| `afk/` | .afk | grup | direct; pengecekan pesan masuk di `_inti/afk.js` |
| `sistem/` | .ping .info .dlplatformcepat | lainnya, pengaturan | direct; angka dari `_inti/sistem.js`. `.ping` (1×/10 dtk per chat) & `.info` untuk semua orang; `.dlplatformcepat` owner |
| `hiburan/` | .fc .rawr .kontakowner .apelbusuk .kerangajaib .omkegams .omkegamstl .ragnamok | hiburan, lainnya, rahasia | direct; `.ragnamok` jangan diubah (§1); §9.7 |
| `status/` | .statusview .statusreact .statusemoji .statusdl .statusaman | tersembunyi (`.menu status`, owner) | direct; `status.json`; §9.8 |
| `ai/` | .ai .aimodel .aiprompt .aiharga .aitemp | hiburan, pengaturan | non-direct; Ollama → API; biaya wallet via `wager.lock`; `ai_config.json`; §9.9 |
| `akun/` | .daftar .profile/.profil .setbio .deluser/.hapususer | akun, rahasia | non-direct; memakai `api.gacha.profileLine` |
| `wallet/` | .wallet .daily .transferwallet .redeem .topsultan .topwallet .topbottom .topgembel .tambahwallet .kurangiwallet .setredeem | ekonomi, pengaturan | non-direct |
| `judi/` | .slot .tobat .settingslot .kirimbansos | ekonomi, rahasia | non-direct; mesin `_inti/slot.js`, `taruhan.js`; §9.10 |
| `pinjol/` | .pinjol .bayarpinjol | ekonomi | non-direct; mesin `_inti/pinjol.js` |
| `takdir/` | .vasektomi .jualorgan/.jualginjal .revive | rahasia | non-direct; mesin `_inti/takdir.js` |
| `level/` | .level .toplevel | akun | non-direct; `onAny` (XP); `expose` level |
| `inves/` | .inves .cekinves .cekkoin .tarikinves | ekonomi | non-direct; `inves.json`; §9.12 |
| `fx/` | .fx .forex .cekfx .cekforex .tarikfx .tarikforex | ekonomi | non-direct; `fx.json`; §9.12 |
| `balap/` | .balap .balapkuda .balapuma | game | non-direct; hanya grup; `api.wager`; §9.11 |
| `gacha/` | .gacha .koleksi .pajang .copot | game | non-direct; `fumo.json`; §9.11 |
| `blackjack/` | .bj .blackjack | game | non-direct; `api.wager` |
| `suit/` | .suit | game | non-direct; `api.wager` |
| `tictactoe/` | .ttt .tictactoe | game | non-direct; `api.wager` |
| `tebakangka/` | .tebakangka | game | non-direct; `api.quiz` + `api.level`; §9.12 |
| `tebakkata/` `tebakbendera/` `tebaktokoh/` `tebakunsur/` | .tebakkata .tebakbendera .tebaktokoh .tebakunsur | game | non-direct; `api.quiz` + `api.level` |
| `math/` `family100/` `deretangka/` | .math .family100 .deretangka | game | non-direct; `api.quiz` + `api.level` (`deretangka` = soal TIU CPNS) |
| `doa/` | .doa | hiburan | non-direct; placebo, tanpa RNG |
| `announcement/` | .announcement | pengaturan | non-direct; broadcast ke grup aktif (owner asli) |
| `_contoh/` | — | — | template fitur baru (tidak dimuat) |

Pemain/ekonomi: `akun/ wallet/ judi/ pinjol/ takdir/` hanya berisi perintah. Data pemain, mesin slot/pinjol/takdir, taruhan, dan balasan angka ada di `_inti/`.

---

## 6. Mesin inti `modul/_inti/`

Dimuat `virgobot.js` lewat `require('./modul/_inti/<x>')(intiCore)`. Setiap file berbentuk `module.exports = (core) => { ...; return { ... } }`. **`intiCore`** adalah objek getter (`get X() { return X }`) di `virgobot.js`; file `_inti` memakai `core.X` untuk apa pun milik file lain.

Dua file **bukan** pola `(core) =>`: `apicadangan.js` dan `cariprogram.js` adalah helper murni (`module.exports = { ... }`), di-`require` langsung oleh modul `hd`, `rembg`, `ai` (`../_inti/...`). Keduanya tidak membaca pengaturan sendiri; nilainya dikirim pemanggil dari `pengaturan.ini`.

### 6.1 Urutan `require` (WAJIB dijaga)

```
sistem → infra → keamanan → stiker → unduh → gambar → grup → qr → afk      ← mesin umum
dasar → takdir → slot → pinjol → pemain → taruhan → balasan               ← mesin pemain/judol
```

Kenapa penting:

- Semua `require` terjadi **sebelum** `modApi`/`loadModules()` dibuat, karena `modApi` membaca nama-nama ini.
- Kode yang berjalan **saat dimuat** (bukan di dalam fungsi) hanya boleh memakai nama yang sudah ada saat itu: `keamanan` memanggil `loadConf()`; `stiker` mem-patch protobuf `proto`; **`taruhan` menjalankan `wager.recover()` (refund taruhan sisa crash) tepat saat dimuat**, jadi log `♻️ Taruhan crash dipulihkan` muncul saat start, sebelum login.
- Jangan menukar urutan di grup kedua tanpa memeriksa pemakaian nama saat muat.

### 6.2 Aturan menulis di `_inti`

1. Nama dari file lain → `core.nama` (lazy). Menambah nama baru yang dipakai lintas file = tambah getter di `intiCore` (dan di `modApi.core` bila modul folder memakainya).
2. Boleh `const { log, num, loadConf, fs, ... } = core` di baris atas **hanya** untuk const/fungsi milik `virgobot.js` yang sudah ada sebelum blok require (pengaturan, `log`, `loadConf`, modul Node, Baileys).
3. Variabel `let` yang dibaca lintas file (`running` di infra, `qrLib`/`jsQrLib` di qr, `afkData` di afk) **tidak boleh** di-destructure; akses lewat getter: `infraInti.running`, `qrInti.qrLib`, `afkInti.afkData`. Kalau tidak, nilainya jadi salinan basi.
4. Jangan `require('../../virgobot')` dari mana pun.

### 6.3 Isi tiap file dan fungsi penting (`core.X`)

| File | Peran | Fungsi/konstanta penting |
|---|---|---|
| `sistem.js` | pemantauan sumber daya | `cpuUsage`, `botCpuUsage`, `ramLimitInfo`, `cpuLimitInfo`, `fmtUptime`, `fmtGB`, `BAILEYS_VERSION` |
| `infra.js` | cache, tmp, antrean, test-owner | `withTimeout`, `canNotify`, `cleanTmp/clearTmp`, `ensureDiskRoom`, `queue`, `activeUsers`, `runQueue`, `running`*, `cachedProduce`, `cacheLookup/Store/Sweep`, `cacheSent`, `refreshSessions`, `learnAliases`, `isTestOwnerJids`, `protectedReason` |
| `keamanan.js` | blacklist, link, penjaga | `isBlacklisted`, `setBlacklist`, `normNum`, `collectTargets`, `hasLink`, `antilinkGuard`, `antiTeleponOnCall`, `incomingStickers`, `rememberIncomingSticker` |
| `stiker.js` | mesin stiker & konversi | `addExif`, `toStickerImage`, `makeVF/VFSbs/VFCrop`, `makeAnimatedWebp`, `makeSbsaWebp`, `makeSadWebp`, `buildSoundSticker`, `relaySound`, `probeVideoInfo/Duration/Fps`, `makeOgg`, `webpToPng`, `animatedWebpToGif`, `renderMemeStillWebp`, `burnMemeVideo`, `pudinFilter`, `findStickerSource`, `loadSticker`, `parsePackArg`, `LINE`, `THIN` |
| `unduh.js` | mesin unduhan | `downloadVideo/Audio/Music`, `extractAudio`, `ensureWhatsAppVideo`, `tryGalleryFallback`, `ytdlpWhy`, `isAllowedUrl`, `findUrl`, `PLATFORMS`, `isPlatformUrl`, `dlPending/dlAsking`, `playPending`, `searchSongsYtm`, `searchNiconico`, `nndSearchPending`, `sauceNaoSearch`, `traceMoeSearch`, `saucePending`, `spotifyResolve`, `resolveMedia`, `unwrapDoc`, `delRecords/recordResult` |
| `gambar.js` | gambar & tautan | `fetchImageBuffer`, `downloadPinimg`, `pinterestSearch`, `pixivSearch`, `fetchPixivImage`, `fetchPinterestPinPage`, `resolvePinterestShortLink`, `normalizePinterestPinUrl`, `downloadPinterestVideoDirect`, `isPixivHost/isPinterestHost` |
| `grup.js` | helper grup & sambutan | `getMeta`, `findParticipant`, `isAdminP`, `senderIds`, `botIds`, `participantNums`, `rawArg`, `GROUP_CMDS`, `GROUP_ONLY_TEXT`, `getWelcome`, `welcomeMembers` |
| `qr.js` | pustaka QR | `qrLib`*, `jsQrLib`*, `QR_MAX_BYTES`, `QRSCAN_SIZES`, `QRSCAN_MAX_REPLY` |
| `afk.js` | AFK & nama panggilan | `afkOnMessage`, `afkLoad/Save/Find/Reindex`, `afkData`*, `fmtAfkDur`, `pushNames`, `rememberPushName`, `senderNums` |
| `dasar.js` | konstanta pemain | `USER_FILE`, `JUDOL_FILE`, `WAGER_FILE`, `START_WALLET`, `WALLET_MAX`, `NEED_DAFTAR`, `GAME_WAIT_MS`, `rp` (format Rp) |
| `takdir.js` | vasektomi/organ/revive/daftar | `vasektomiExecute`, `organResolve`, `reviveExecute`, `registerPlayer/Done`, `playerIsOwner` |
| `slot.js` | mesin slot | `slotExecute`, `slotText`, `slotReplyError`, `slotSecretHint`, `slotRtpTable`, `slotRtpSpin`, `SLOT_MIN_BET`, `SLOT_COOLDOWN_MS` |
| `pinjol.js` | mesin pinjol | `pinjolOf/State/Settle/Quote/Ambil/Bayar`, `pinjolWalletBlock`, `pinjol*Text`, `PINJOL_LIMITS` |
| `pemain.js` | data pemain & judol | `userLoad/Save/Find`, `judolLoad/Save/Get/Ensure`, `makeJsonStore`, `playerSelf/Who`, `findPlayerTarget`, `parseAmount`, `parseTargetAmount`, `playerMention`, `gamePending/gameAsk/gameEdit`, `userSaveHooks/userDeleteHooks`, teks (`DEAD_TEXT`, `GENDER_TEXT`, dst.) |
| `taruhan.js` | taruhan, kuis, tobat | `wager` (`enter`/`lock`/`pay`/`refund`/`recover`), `quiz`, `warnJudi`, `tobatApply`, `TOBAT_COOLDOWN_MS` |
| `balasan.js` | balasan angka pemain | `playerReply` (gender daftar, bansos slot, verifikasi jual organ) |
| `apicadangan.js` | klien API cadangan (helper murni) | `postGambar`, `chatOpenAI`, `chatGemini`, `isImg`, `bersih`, `parseParam`, `cariGambar`. Key API dibersihkan dari semua pesan galat (`bersih`) |
| `cariprogram.js` | cari program lokal (helper murni) | `cariProgram` (urutan: nilai `pengaturan.ini` → `tools/` → PATH), `ROOT` |

\* = `let` yang diakses lewat getter (§6.2 butir 3).

Yang **tetap** di `virgobot.js` (bisa dibaca lewat `core`): `OWNER_IDS`, `PHONE`, `BOT_NAME`, konstanta pengaturan, `CONF/loadConf/saveConf`, `SLOT_MODES/SLOT_MODE_LABEL/slotModeOf`, `log/num/sleep/rand/uid/secs/tsOf`, `execFileP/cmdTimeout`, builder menu, `PLAYER_CMDS`, `currentSock`, `seen`, `PENGATURAN`/`PENGATURAN_DEFS`.

### 6.4 Siapa bergantung pada siapa

```
virgobot.js ──intiCore (getter)──► _inti/*  (satu sama lain lewat core.X, lazy)
     │                                  ▲
     ├─ modApi (kecil) ─────────────────┼──► modul/<fitur>  (game, level, inves, fx, doa, announcement, balap, gacha, ai)
     └─ modApi.core (besar) ────────────┴──► modul/<fitur>  (stiker, unduh, grup, akun, wallet, judi, pinjol, takdir, dll.)

pemain.js ◄─ dasar, takdir, slot, pinjol, taruhan, balasan   (data pemain = pusat ekonomi/game)
taruhan.js ◄─ blackjack, suit, tictactoe, balap, ai (wager)  ·  quiz ◄─ tebak*, math, family100, deretangka
stiker.js ◄─ konversi, stiker, unduh (probeVideoInfo)  ·  unduh.js ◄─ gambar (isAllowedUrl, MAX_PHOTO_MB), nnd/sauce
gambar.js ◄─ unduh (fetchImageBuffer di .play), grup (sambutan)
infra.js  ◄─ hampir semua (antrean `submit`, cache hasil, tmp)
grup.js   ◄─ keamanan (isAdminP, getMeta), afk, kick/hidetag, sambutan
apicadangan.js + cariprogram.js ◄─ hd, rembg, ai (langsung, bukan lewat core)
```

Lintas-file sengaja lewat `core.*` (lazy), jadi siklus `unduh ↔ gambar` aman.

---

## 7. Konfigurasi & data

### 7.1 `pengaturan.ini` — semua batas di satu file

- Format `kunci = nilai`; `#`/`;` = catatan; `[bagian]` hanya pemanis. Kunci angka: hanya angka (desimal boleh titik atau koma). Kunci teks (`DEFS_TEKS`): `ya`/`tidak`, teks bebas, URL, atau pilihan.
- Perubahan baru berlaku setelah **bot (dan jendela PowerShell) dimatikan lalu dijalankan lagi**.
- Nilai bawaan di file contoh = nilai lama, jadi perilaku tidak berubah sampai pengguna mengubahnya.
- `pengaturan.ini` **tidak ikut repo**. Bila belum ada, `baca-pengaturan.js` dan `batas-ram.ps1` menyalinnya dari `pengaturan.contoh.ini`. Kalau contoh juga hilang → semua nilai bawaan dari `DEFS`.

**Bagian di file:** `[unduh]`, `[antrean]`, `[penyimpanan]`, `[media]`, `[status]`, `[gambar]` (`.hd`, `.rembg`), `[ai]`, `[peluncur]`.

| Bagian | Kunci angka | Bawaan | Konstanta lama |
|---|---|---|---|
| unduh | `video_maks_mb` · `audio_maks_mb` · `foto_maks_mb` | 100 · 50 · 16 | `MAX_VIDEO_MB` · `MAX_AUDIO_MB` · `MAX_PHOTO_MB` |
| unduh | `lagu_maks_menit` · `unduh_timeout_menit` | 20 · 5 | `PLAY_MAX_MIN` · `DL_TIMEOUT_MS` |
| unduh | `tinggi_maks_youtube` · `_niconico` · `_platform_lain` | 720 · 720 · 1080 | format yt-dlp di `downloadVideo`; `WA_MAX_HEIGHT` = yang tertinggi |
| unduh | `galeri_maks_item` | 20 | `GDL_MAX_ITEMS` |
| unduh | `tunggu_pilihan_dl/play/nndsearch/sauce_detik` | 60 | `DL_WAIT_MS`, `PLAY_WAIT_MS`, `NND_SEARCH_WAIT_MS`, `SAUCE_WAIT_MS` |
| unduh | `sauce_cooldown_menit` · `nnd_shorts_maks_detik` | 3 · 60 | `SAUCE_COOLDOWN_MS` · `NND_SHORT_MAX_SECONDS` |
| antrean | `proses_bersamaan_maks` · `antrean_maks` | 5 · 20 | `MAX_PARALLEL` · `MAX_QUEUE` |
| antrean | `jeda_antar_tugas_detik` · `timeout_tugas_menit` · `timeout_ffmpeg_menit` | 3 · 8 · 5 | `JOB_GAP_MS` · `TASK_TIMEOUT_MS` · `FFMPEG_TIMEOUT_MS` |
| antrean | `jeda_balas_min_ms` · `jeda_balas_maks_ms` | 1000 · 2000 | `REPLY_DELAY_MIN/MAX` |
| penyimpanan | `tmp_maks_gb` | 2 | `BOT_DISK_LIMIT_GB` (juga dibaca `batas-ram.ps1`) |
| penyimpanan | `cache_umur_menit` · `cache_item_maks_mb` · `cache_sapu_detik` · `tmp_umur_maks_menit` | 60 · 500 · 60 · 30 | `CACHE_TTL_MS` · `CACHE_MAX_ITEM_BYTES` · `CACHE_SWEEP_EVERY_MS` · `TMP_MAX_AGE_MS` |
| media | `stiker_maks_detik` · `stiker_sd_maks_detik` · `pudin_maks_detik` · `burikin_maks_detik` | 6 · 6 · 300 · 300 | `S_MAX_SECONDS` · `SD_MAX_SECONDS` · `PUDIN_MAX_SECONDS` · `BURIKIN_MAX_SECONDS` |
| media | `tunggu_audio_smix_detik` | 60 | dibaca `stiker/index.js` |
| status | `status_aman_jeda_min_detik` · `_maks_detik` | 5 · 20 | dibaca `modul/status`; tidak tampil di `.info` (fitur tersembunyi) |
| gambar | `hd_skala` · `hd_input_maks_px` · `hd_timeout_menit` · `waifu2x_noise` · `realcugan_noise` · `rembg_timeout_menit` · `api_timeout_detik` · `api_hasil_maks_mb` | 2 · 2560 · 5 · 1 · -1 · 3 · 60 · 40 | dibaca `hd/`, `rembg/`, `ai/` lewat `core.PENGATURAN.v` |
| peluncur | `ram_maks_gb` · `cpu_maks_persen` | 4 · 33 | dibaca **hanya** `batas-ram.ps1` (job object Windows) |

**Kunci teks** (`DEFS_TEKS`, 31 kunci, di `[gambar]` dan `[ai]`): `hd_lokal`, `hd_mesin` (`waifu2x`/`realcugan`), `hd_kirim_sebagai` (`dokumen`/`gambar`), `waifu2x_*`, `realcugan_*`, `hd_api_*`, `rembg_lokal`, `rembg_*`, `rembg_api_*`, `ai_lokal`, `ai_api_provider` (`openai`/`gemini`), `ai_api_url`, `ai_api_key`, `ai_api_model`. Kunci bertanda `rahasia` (`*_api_key`) **tidak pernah** dicetak.

**Cara kerja**

- `virgobot.js` (paling atas) → `baca-pengaturan.js` → objek `BATAS`/`PENGATURAN`. Konstanta lama tetap ada dengan nama sama; nilainya kini berasal dari `BATAS`. Modul membaca `core.PENGATURAN.v` / `core.PENGATURAN_DEFS` (dipakai `.info`).
- **Validasi:** tiap kunci punya rentang. Salah (bukan angka/bulat, di luar rentang, kunci hilang) → **nilai bawaan + peringatan `⚠️ pengaturan.ini ...`**; bot tidak mati. Kunci tak dikenal dan kunci ganda ikut diperingatkan.
- **Log start:** `⚙️ pengaturan.ini dimuat: 75 nilai, diubah dari bawaan: ...` (atau `(semua nilai = bawaan)`).
- **Kunci baru setelah update:** file pengguna tidak diubah otomatis. Bot memberi satu peringatan `⚠️ pengaturan.ini tidak memuat kunci ...` dan memakai bawaan.
- **Tiga tempat harus sama:** nilai bawaan di `DEFS`/`DEFS_TEKS` (`baca-pengaturan.js`) = yang tertulis di `pengaturan.contoh.ini`. Menambah batas baru = (1) baris di `DEFS`/`DEFS_TEKS`, (2) baris + komentar di `pengaturan.contoh.ini`, (3) pakai `BATAS.<kunci>` di tempat batas dipakai, (4) tampilkan di `.info`/`.ping` bila perlu. Jangan lupa memperbarui jumlah kunci di dokumen ini.
- **`tmp_maks_gb`:** kalau kunci tidak sah/tidak ada, env `BOT_DISK_LIMIT_GB` (lama) dipakai sebagai cadangan.
- **`ram_maks_gb`/`cpu_maks_persen`** hanya berlaku lewat `batas-ram.ps1` (`start.bat`). `node virgobot.js` langsung = tanpa batas RAM/CPU.
- **Sengaja tidak dipindah ke sini:** `.setlimitsa`, `.setfps`, `.setsmix`, `.settingslot` dkk. (disimpan di `config.json` lewat perintah WhatsApp); batas game/ekonomi (cooldown slot, taruhan, dst.); batas stiker 990 KB (batas WhatsApp); satu pengguna = satu tugas aktif (`activeUsers`).

### 7.2 Env dan `config.json`

**Env** (diisi `start.bat` / `start.sh`): `BOT_NUMBER` dan `OWNER` **wajib** (bot langsung keluar bila kosong). `OWNER` dan `OWNER_LID` boleh berisi **banyak nomor**, dipisah koma, titik koma, atau baris baru (`parseNums`; mis. `OWNER=6281111111111,6282222222222`); nomor pertama jadi owner utama (`OWNER`), semuanya masuk `OWNER_IDS`. Opsional: `OWNER_LID`, `LOGIN_MODE` (`qr`/`kode`; tanpa ini bot bertanya saat login), `DEBUG=1`, `RESET_AUTH=1` (**destruktif**: saat bot dihentikan, logout lalu hapus `auth/` dan `auth_backup/`, jadi harus login ulang), `SIGNAL_REFRESH=0` (matikan penyegaran sesi Signal sebelum mengirim, `refreshSessions` di `infra.js`; bawaan aktif, TTL 5 menit), `PIXIV_COOKIE` (harus diawali `PHPSESSID=`), `SAUCENAO_API_KEY`, `GDL_COOKIES` (jalur `cookies.txt`; **tanpa env ini bot mengabaikan `cookies.txt`**), `SA_KEEP`, `SA_SIDECAR`, `BOT_DISK_LIMIT_GB` (cadangan), `BOT_CPU_LIMIT_PERCENT` & `BOT_RAM_LIMIT_GB` (diisi `batas-ram.ps1` dari `pengaturan.ini`), `BOT_LAUNCHER_PID` (internal peluncur).

**`config.json`** (bawaan di `loadConf()`): `groups` (grup aktif), `blacklist`, `privateBot`, `pack`/`author`, `nsfwPixiv`, `limitSa`, `fps`, `smixMode` (`timpa`/`hapus`), `slotMode` (`off` = adaptif, `on`, `gacor`, `rtp`; dibaca `slotModeOf`), `slotRtp` (0–321, bawaan 95), `slotNormal` (turunan, disinkronkan otomatis; `true` untuk semua mode selain `off`). Ditambah perintah keamanan: `antiLink` (daftar grup) dan `antiTelepon` (boolean). Dibaca lewat `loadConf()`, ditulis lewat `saveConf()`. File ini dibuat otomatis saat pengaturan diubah.

### 7.3 File data (semua di folder utama, semua di `.gitignore`)

File ini **tidak dibuat saat start**: `config.json` baru muncul saat pengaturan pertama diubah lewat perintah; `user.json`, `fumo.json`, `status.json`, `ai_config.json`, dst. baru dibuat saat pertama disimpan/dipakai. Yang dibuat saat start hanya `pengaturan.ini` (dari contoh), `tmp/`, `auth/` (saat login), dan `bot.lock`.

`user.json`, `dataplayerjudol.json`, `taruhan.json`, `afk.json`, `inves.json`, `fx.json`, `fumo.json`, `status.json`, `ai_config.json`, `config.json`. Dimuat lewat `makeJsonStore`: file rusak → dibuat ulang dan yang lama disimpan sebagai `<nama>.json.rusak-…`; penulisan memakai `*.json.tmp` dulu.

---

## 8. Cheat sheet troubleshooting

### 8.1 Fitur / gejala → file

| Gejala / fitur | Cek di |
|---|---|
| `.smix`/`.smixd` tidak merespons audio | audio harus me-**reply** pesan bot, oleh pemakai yang sama, sebelum `tunggu_audio_smix_detik`; `pending` di `stiker/index.js`, dipanggil `handle()` langkah 7 |
| Sumber stiker `.smix`/`.smixd` | `findStickerSource`/`loadSticker` (`_inti/stiker.js`); `cmd_smix`/`runSmix` (`stiker/index.js`); animasi lewat `animatedWebpToGif`; audio reply lewat `makeOgg`/`buildSoundSticker` |
| `.s .sa .sbs .smeme .swm` | perintah: `stiker/index.js` · mesin: `_inti/stiker.js` |
| `.smeme` dari reply stiker gagal (`Must call Image.initLib()` / `animasi tidak dipakai`) | `cmd_smeme` + `webpToPng`/`animatedWebpToGif`; §9.2. Pastikan `ffmpeg` ada di PATH |
| Stiker animasi gagal/ukuran | `makeAnimatedWebp`, `webpMaxBytes`, `FINAL_MAX_BYTES` |
| `.toimg .togif .tovid .tomp3 .pudin .burikin` | `konversi/index.js` + `_inti/stiker.js` |
| Unduhan `.dl .ig .yt .tt .fb .x .nnd` | `unduh/index.js` + `_inti/unduh.js` (`downloadVideo`, `tryGalleryFallback`, `ytdlpWhy`); yt-dlp/gallery-dl harus ada di PATH |
| Balasan angka unduhan/.play/.sauce tidak jalan | `unduh/kit.js` (`pending`), `dlPending/playPending/saucePending`; `handle()` langkah 7 |
| `.play` / `.spotify` | `_inti/unduh.js` (`searchSongsYtm`, `downloadMusic`, `spotifyResolve`) |
| `.pin` / `.pixiv` | `gambar/index.js` + `_inti/gambar.js`; cookie `PIXIV_COOKIE` |
| Video Pinterest gagal | log `📌 yt-dlp gagal ...` lalu `⚠️ Ambil langsung gagal ...`; cek `yt-dlp -U`, `gallery-dl`, dan `fetchPinterestPinPage`/`extractPinVideoUrl` bila Pinterest mengubah halaman |
| Cookie/API terasa tidak jalan (IG/FB/X/Nico minta login, `.sauce`, Pixiv R-18, `.ai`) | `node cek-cookies.js` → baca temuan; `--fix` merapikan cookie; `--live` tes SauceNAO/Pixiv/Ollama, plus Gemini bila `ai_api_provider = gemini` |
| `.sauce` | `_inti/unduh.js` (`sauceNaoSearch`, `traceMoeSearch`); `SAUCENAO_API_KEY` |
| `.hd` / `.rembg` gagal atau "belum tersedia" | `hd/index.js`, `rembg/index.js`; program lokal tidak ditemukan (`cariProgram`) **dan** API cadangan kosong; cek `tools/waifu2x/` (butuh `waifu2x-ncnn-vulkan.exe` + folder model), `pip install "rembg[cli]" onnxruntime`, kunci `[gambar]` |
| `.ai` gagal / tidak membalas | `ai/index.js`; Ollama harus hidup di `127.0.0.1:11434` atau isi `[ai]`; hanya 1 proses AI global; biaya di-refund bila gagal |
| AFK tidak muncul/tidak dicabut | `_inti/afk.js` (`afkOnMessage`), `handle()` langkah 3; `afk.json` |
| Sambutan member baru | `_inti/grup.js` (`welcomeMembers`); event di `start()`; `.sambutmember` di `grup/index.js`; `sambutmember.jpg` |
| `.antilink` tidak menghapus | `_inti/keamanan.js` (`antilinkGuard`, `hasLink`); `handle()` langkah 4; bot harus admin grup. Deteksi ketat: semua domain ber-TLD (`j.co`, `bit.ly/abc`), skema apa pun, `www.`, penyamaran `[dot]`/`(.)`; nama file umum (`data.json`, `sticker.webp`) dikecualikan |
| `.antitlp` tidak menolak telepon | `antiTeleponOnCall`; event `call` di `start()`; `config.json: antiTelepon` |
| Blacklist / mode privat | `isBlacklisted` (dicek di `start()`); `privateBot` dicek di awal `handle()` |
| Bot lambat / "antrean ke-N" / "penyimpanan penuh" | `submit` di `handle()`; `_inti/infra.js` (`queue`, `runQueue`, `ensureDiskRoom`); batas `antrean_maks`, `proses_bersamaan_maks`, `tmp_maks_gb` |
| Mengubah batas tapi bot tidak berubah / `⚠️ pengaturan.ini ...` | matikan lalu jalankan ulang; baca peringatan di terminal; cek baris `⚙️ pengaturan.ini dimuat`; RAM/CPU hanya lewat `batas-ram.ps1` |
| `pengaturan.ini` hilang / baru clone | normal: disalin otomatis dari `pengaturan.contoh.ini`; kalau contoh juga hilang, memakai `DEFS` |
| `⚠️ pengaturan.ini tidak memuat kunci ...` | ada batas baru di `pengaturan.contoh.ini`; salin barisnya ke `pengaturan.ini`, restart |
| Ingin tahu batas aktif | `.info` (rinci + daftar yang diubah) atau `.ping` (ringkas + status file) |
| Video "terlalu besar" / unduhan dibatalkan | `video_maks_mb` / `audio_maks_mb` / `foto_maks_mb` (juga dipakai `--max-filesize` yt-dlp) |
| `.del` tidak menghapus / galat | `unduh/index.js` `cmd_del`; pesan orang lain butuh bot admin grup; log `🗑️ .del oleh` / `❌ .del:`; §9.5 |
| `.crop` gagal | `crop/index.js` (`parseRatio`, `cropFilter`); `ffmpeg` di PATH; hanya gambar, rasio 1:5 s.d. 5:1 |
| Alias tidak jalan / `⚠️ Alias ...` | tabel `CMD_ALIASES` di `virgobot.js` |
| Fitur status tidak jalan | `status/index.js` (`onStatus`, `proses`, `phoneOf`); `.menu status`; log `👁️ Status dilihat` / `📥 Status … dikirim` / `⚠️ Gagal …`; §9.8 |
| `.slot`, `.tobat`, bansos | `judi/index.js` + `_inti/slot.js`, `taruhan.js`, `balasan.js` |
| `.settingslot` tidak dibalas / mode tidak berubah | harus owner (non-owner sengaja diabaikan); `slotMode`/`slotRtp` di `config.json`; `cmdSettingSlot` |
| `.slot` tidak membalas saat beruntun | normal: `slotBusy` + cooldown `SLOT_COOLDOWN_MS` |
| Animasi `.slot` tidak jalan | normal bila animasi serentak sudah 4 atau sedang shutdown; bila edit gagal, log `⚠️ .slot gagal edit` (`slotPlay`) |
| `.daftar`, profil, `.setbio`, `.deluser` | `akun/index.js` + `_inti/pemain.js`, `takdir.js` (`registerPlayer`), `balasan.js` |
| `.wallet .daily .transferwallet .redeem .top*` | `wallet/index.js` + `_inti/pemain.js` |
| `.pinjol`, `.bayarpinjol` | `pinjol/index.js` + `_inti/pinjol.js` |
| `.vasektomi .jualorgan .revive` | `takdir/index.js` + `_inti/takdir.js` |
| Taruhan hilang/ganda setelah bot mati | `_inti/taruhan.js` (`wager.recover()` jalan saat dimuat) + `taruhan.json` |
| `.balap` tidak membuka/menolak taruhan | `balap/index.js` (`run`, `placeBet`); hanya grup; pemain harus `.daftar`, hidup, tidak sedang taruhan game lain (`wager.enter`); jendela 60 dtk |
| Hasil `.balap` tanpa animasi / taruhan tidak cair | `playAnimation` (log `⚠️ balap gagal edit …`); bayar di `closeRace` sebelum animasi; log `🏇 balap … menang …` |
| `.gacha` tidak mengurangi saldo / koleksi hilang | `gacha/index.js` (`cmdGacha`) + `fumo.json` (rusak = dibuat ulang, lama jadi `fumo.json.rusak-…`) |
| Baris `🧸 Plushie` tidak muncul di `.profile` | belum ada yang dipajang, atau modul `gacha` gagal dimuat; sambungan `api.gacha.profileLine` di `akun/index.js` |
| `.suit .ttt .bj .tebak* .math .family100 .deretangka` | `<nama>/index.js`; taruhan lewat `api.wager`; hadiah kuis lewat `api.quiz` |
| `.level`, XP | `level/index.js` (`onAny`) + `user.json` |
| `.inves`, `.cekkoin`, `.fx` | `inves/index.js`, `fx/index.js` + `inves.json`, `fx.json` |
| Harga inves aneh / koin hilang | `inves/index.js`: `stepFactor`, `migrate` (sekali saat dimuat; log `koin dimigrasi ke model v2`), field `v: 2` |
| Notifikasi SL/TP/likuidasi fx tak terkirim | `fx/index.js` `tick()` (butuh `api.getSock()`, `NOTIFY=true`); posisi `notified` tidak dikirim ulang |
| `.fx` bilang pasar tutup | normal: Sabtu–Minggu WIB (`isWeekend`) |
| `.tebakangka` tidak merespons angka | `tebakangka/index.js` `onText` (hanya grup; game hilang saat restart) |
| Menu salah/kosong/urutan | `menus`/`menuOrder` di modul terkait; `buildMenu*` + `MENU_ALIASES` di `virgobot.js` |
| `.ping`, `.info` | `sistem/index.js` + `_inti/sistem.js` |
| Login/koneksi/QR/pairing/backup auth | `virgobot.js` bagian "Auth" dan "Koneksi" (`start`, `reconnectLoop`, `backupAuth`, `restoreAuthFromBackup`); pemulihan manual `restore-auth.js` |

### 8.2 Galat umum → artinya

| Pesan | Penyebab biasa |
|---|---|
| `ReferenceError: X is not defined` di file `_inti` | `X` milik file lain: pakai `core.X`, pastikan getter ada di `intiCore` |
| `TypeError: core.X is not a function` / `undefined` | getter `X` belum ada di `intiCore`, atau `X` tidak diekspor file asalnya (cek `return {...}` di akhir) |
| `Cannot access 'X' before initialization` | kode saat-muat memakai nama dari file yang di-require lebih akhir (§6.1) |
| Nilai variabel tidak pernah berubah | `let` di-destructure (salinan basi): pakai getter (§6.2 butir 3) |
| `❌ Modul X gagal dimuat, dilewati` | galat di modul itu; baca pesan setelahnya; perintahnya hilang dari menu |
| `⚠️ Modul X: perintah .y bentrok` | dua modul mendaftarkan perintah sama (mis. sisa file lama di `modul/`) |
| `Command failed` saat unduh | `yt-dlp`/`gallery-dl`/`ffmpeg` tidak ada di PATH atau kedaluwarsa |
| `Bot sudah berjalan (PID …)` | hapus `bot.lock` bila yakin tidak ada instance lain |

### 8.3 Pola log

`⚙️ pengaturan.ini dimuat` (+ `📝 ... dibuat otomatis dari contoh`, `⚠️ pengaturan.ini ...`) · `🧩 Modul dimuat` (**harus 38 baris**, satu per folder modul) · `🔀 Alias perintah aktif: N` (sekarang 6) · `📩 .cmd dari …` · `🔒 Mode privat` · `🚫 …blacklist` · `📋 Antrean ke-N` · `💾 … penyimpanan penuh` · `💤 Balasan AFK` · `🔗 .antilink` · `📵 … ditolak` · `✂️ Video … dipotong` · `♻️ Taruhan crash dipulihkan` · `⚠️ Modul X (onText/onAny/flush)` galat hook · `❌ … gagal` galat perintah.

---

## 9. Catatan per fitur

Catatan ini merekam keputusan dan jebakan yang sudah ditemukan. Baca bagian yang relevan sebelum mengubah fitur tersebut.

### 9.1 `.smix` / `.smixd`

- **Alur:** kirim/balas gambar, video, GIF, atau **stiker** (termasuk bersuara) dengan `.smix`/`.smixd` → bot minta audio → pemakai yang sama **me-reply pesan bot** dengan voice note, file audio, atau dokumen audio. Balasan orang lain dan audio tanpa reply diabaikan. Satu pemakai satu `.smix` menunggu per chat; batas tunggu `tunggu_audio_smix_detik`. Pending hanya di memori (hilang saat restart).
- **Mode audio:** `timpa` (bawaan) = audio asli video/stiker **dicampur** dengan audio reply (`makeMixOgg`: `loudnorm` + `amix`; fungsinya ada di `modul/stiker/index.js`, **bukan** di `_inti/stiker.js`); `hapus` = hanya audio reply (`makeOgg`). Sekali pakai: `.smix timpa` / `.smix hapus` (boleh digabung pack di urutan mana pun: `.smix timpa Lucu|Budi`). Mode hanya dikenali bila berdiri sendiri. Bawaan global: `.setsmix` (`config.json: smixMode`).
- **Stiker sebagai sumber:** `findStickerSource`/`loadSticker` (sama dengan `.smeme`/`.smemed`, termasuk `incomingStickers`/`sentCache`). WebP animasi dibaca lewat `animatedWebpToGif(..., { alpha: true })`. Stiker statis di-loop seperti gambar (1 fps; 4 fps bila < 3 detik). Stiker bersuara tetap meminta audio reply. Stiker Lottie ditolak dengan pesan jelas.
- **Durasi:** yang terpendek dari `.setlimitsa`, panjang sumber bergerak, dan panjang audio reply (audio dipotong dari awal, pengirim diberi tahu). Stiker diam mengikuti panjang audio reply.
- **Fps:** `.smix` otomatis seperti `.sa`; `.smixd` fokus-fps (`.setfps`) seperti `.sad`.
- **Pack:** `.smix Lucu|Budi`; tanpa `|` dipakai `.setpack`/`.setauthor`.

**Tes lapangan (WhatsApp):** (1) mode `timpa`: video keras + VN pelan lalu sebaliknya, tidak boleh pecah; ulangi `hapus`. (2) Gambar diam/PNG transparan, audio ±1 dtk dan panjang. (3) Video tanpa audio dan GIF. (4) Audio lebih panjang/pendek dari video. (5) Orang lain me-reply dengan audio: diabaikan, pemakai asli masih bisa. (6) VN, mp3/m4a, dokumen audio, dan biarkan timeout. (7) Balas stiker diam/animasi: transparansi dan animasi tetap. (8) Balas stiker bersuara: tetap minta audio; `timpa` = tercampur, `hapus` = audio baru saja. (9) `.setlimitsa` lebih pendek: hasil terpotong. (10) Balas dokumen `.webp`. (11) Stiker Lottie ditolak.

### 9.2 `.smeme` / `.smemed` dan konversi WebP

- ffmpeg **tidak bisa** membaca WebP animasi langsung (`image data not found`). Karena itu `cmd_smeme` memakai `animatedWebpToGif(..., { alpha: true })` (pembaca frame sendiri), lalu `burnMemeAlpha` (transparansi terjaga) dan `makeAnimatedWebp`. Durasi mengikuti `.setlimitsa`; audio stiker diteruskan lewat `relayExistingSound`. Kunci cache `stiker-suara-v2` (animasi tanpa suara: `stiker-anim-v1`).
- **`webpToPng`** (`.smeme` stiker diam, `.toimg`, cadangan stiker bersuara): urutan ffmpeg → frame pertama lewat pembaca sendiri (`animatedWebpFirstFramePng`) → cadangan `node-webpmux`, yang di v3.x **wajib** didahului `Image.initLib()` (dipanggil lewat `initWebpmuxLib`).
- **Rasio ganjil** (mis. 3:2 → 512×341): `burnMemeVideo` membulatkan sisi ke bawah ke genap karena `libx264 -pix_fmt yuv420p` menolak sisi ganjil. Berlaku juga untuk `.smemed`.
- Animasi gagal total → stiker tetap dikirim sebagai meme diam + `⚠️ Animasi stiker gagal diproses...`.
- Stiker punya `sound-sha256` di EXIF tetapi audionya tak terbaca → berhenti dengan pesan "audio stiker ini tidak terbaca. Kirim ulang stikernya" (tidak diam-diam membuang suara).

### 9.3 EXIF stiker, kompresi, RAM

- **`parseStickerExif`**: JSON dicari lewat `{`…`}`, bukan offset tetap 22 byte (EXIF yang dibaca balik bisa punya karakter tak terlihat). JSON rusak → `sound-sha256` diselamatkan via regex; EXIF tanpa JSON dianggap "tanpa suara" tanpa log galat.
- **`compressSticker`**: tiap percobaan men-decode ulang sumber. Bila percobaan pertama gagal dan > 2,5 dtk, dibuat salinan sementara 512 px (`*.proxy.mov`, dihapus otomatis); dilewati bila perkiraan > 250 MB.
- **`animatedWebpToGif`**: bila animasi tak perlu diulang, frame dialirkan ke ffmpeg satu per satu (RAM tidak sebanding panjang stiker). Hanya animasi pendek yang diulang disimpan di memori.
- **`.swm` pada dokumen `.webp`**: WebP animasi dipertahankan (hanya EXIF diganti); statis dinormalkan ke 512×512. Bukan WebP atau > 990 KB ditolak.

### 9.4 Unduhan video platform (`.dl .ig .tt .fb .x`) dan Pinterest

- **Kualitas:** batas tinggi per platform dari `pengaturan.ini` (YouTube/Niconico 720, lainnya 1080), prioritas H.264/AAC.
- **Kompatibilitas WhatsApp:** WhatsApp menolak video yang bukan H.264+AAC, bukan 8-bit yuv420p, berdimensi ganjil, atau `moov` tidak di awal. `ensureWhatsAppVideo` (`_inti/unduh.js`) memeriksa semua video unduhan (termasuk hasil gallery-dl) dan hanya mengubah yang perlu: remux cepat, encode audio, atau encode H.264 ulang. Video aman tidak disentuh. Cache kunci `video_wa_hq`.
- **`.pin <kata kunci>`** cari gambar; **`.pin <link pin>`** kirim gambar, atau **video** bila pin video. Link `pin.it/...`, domain regional, dan slug `/pin/judul--<id>/` diterima.
- **`.dl <link pin video>`**: Pinterest hanya untuk `.dl` (bukan `.dla`, bukan `ALLOWED_HOSTS` global; pakai `isAllowedUrl(url, PINTEREST_HOSTS)`). Board/profil/pencarian ditolak `listUrlMsg`.
- **Urutan pengambilan video Pinterest** (`downloadVideo`): (1) `yt-dlp`; (2) gagal → `downloadPinterestVideoDirect` (mp4 atau HLS via ffmpeg dari halaman pin); (3) di handler `tryGalleryFallback` (`pinterest.com` ada di `GDL_HOSTS`). Bila (2) gagal, galat asli yt-dlp dilempar.
- **`normalizePinterestPinUrl`** mengubah semua bentuk link menjadi `https://www.pinterest.com/pin/<id>/` (yt-dlp tak mengenal `pin.it`), jadi cache sama.
- **Deteksi video** (`fetchPinterestPinPage`): meta `og:video`/`twitter:player:stream`, lalu JSON pin sendiri (`video_list`, termasuk story pin), bukan "pin terkait". Bila hanya tebakan (`weak: true`) dan unduhan gagal, `.pin` mengirim gambarnya. Tidak butuh cookie.

### 9.5 `.del`

- Balas pesan lalu `.del`. **Owner** dan **admin grup** boleh menghapus pesan apa pun di grup itu (pesan orang lain: **bot harus admin grup**, kalau bukan bot menjelaskan). Tanpa perlindungan khusus.
- **Peminta** hasil unduhan/`.play`/`.spotify`/`.pin`/`.pixiv`/`.sauce`/`.crop`/`.hd`/`.rembg` boleh menghapus hasil miliknya (lewat `delRecords`, hanya memori, maks 2.000 catatan). Member lain dijawab `❌ Hanya yang meminta, admin grup, atau owner...`.
- Non-admin memakai `.del` pada pesan biasa: diam. Admin/owner tanpa reply: dibalas petunjuk.
- Chat pribadi: hanya pesan bot yang bisa dihapus. Bila WhatsApp tak mengirim `participant`, pesan dianggap milik bot dan penghapusan dicoba.
- Hasil cek admin "bukan admin" disimpan 20 detik per pengirim per grup (anti-spam ke WhatsApp); admin baru bisa menunggu sampai 20 detik.
- Catatan ada tapi chat beda → log `⚠️ .del: catatan ada tapi chat berbeda` (diagnosa kasus LID/nomor campur).
- Kunci hapus: pesan bot `{ remoteJid, fromMe:true, id }`; pesan orang lain `{ remoteJid, fromMe:false, id, participant }` (dari `contextInfo` pesan yang di-reply). Kode: `unduh/index.js` `cmd_del`.

### 9.6 `.crop`

Rasio sah antara 1:5 dan 5:1; angka tiap sisi boleh besar (`1920:1080`, maks 100.000); sisi hasil dibulatkan ke genap (selisih maks 1 px). Potong tengah via `ffmpeg`, hasil dikirim sebagai gambar dan dicatat `recordResult` (bisa `.del`). Hanya gambar; stiker 1:1 tetap `.sc`.

### 9.7 `hiburan/` (Omke Gams)

- **`.omkegams <kata>`**: (1) akhiran `nya` → `.x`; (2) sisip `m` setelah vokal (kecuali vokal terakhir dan sebelum `m` alami); (3) `b/p/f` → `v`; (4) akhiran khas: kata kecil berakhiran `i`/`k` → `ers`, kata kapital berakhiran `i` → `m`. Beberapa kata dari teks contoh punya bentuk khusus.
- **`.omkegamstl <kata>`**: kebalikannya. Karena `b/p/f` jadi `v` (tak bisa dibedakan), hasil `.omkegams` disimpan di memo per kata (memori, maks 1.000 entri). Tanpa memo, `v` ditebak jadi `b` lalu `m` sisipan dan akhiran dilepas coba-coba sampai cocok.
- Keduanya menerima teks dari argumen atau pesan yang di-reply, maks 2.000 karakter.

### 9.8 `status/` (VirgoBot Status)

- **Semua bawaan NONAKTIF.** Tersembunyi: tidak ada di `.menu`, `.menu semua`, `.menu rahasia`, `.info`, `.ping`. Hanya owner yang bisa membuka `.menu status`.
- **Yang boleh mengubah on/off:** hanya **nomor bot sendiri** dan **owner asli** (`realOwner`). Owner sementara (`.testowner`) hanya melihat; mencoba mengubah dibalas `❌ Khusus owner asli atau nomor bot`.
- **Perintah:** `.statusview on/off` (lihat status kontak otomatis) · `.statusdl on/off` (unduh foto/video status → dikirim ke nomor bot sendiri; teks/audio tidak diunduh; batas `video_maks_mb`/`foto_maks_mb`) · `.statusaman on/off` (jeda acak `status_aman_jeda_min/maks_detik` sebelum melihat).
- **Reaksi status DIHAPUS:** reaksi ke status lewat Baileys 7 tidak berfungsi (issue Baileys #2790/#2794). `.statusreact`/`.statusemoji` tetap ada di `.menu status` (ditandai "belum tersedia"); dibalas `⚠️ Fitur reaksi status masih belum bisa digunakan untuk saat ini.` Mengaktifkan kembali = tulis ulang `bereaksi()` di `status/index.js` + tambah kunci ke `DEFS` dan `pengaturan.contoh.ini`.
- **Alur:** `messages.upsert` di `virgobot.js` untuk `status@broadcast` memanggil `modApi.status.onStatus(sock, msg)` (tidak masuk `handle()`). `onStatus` menyaring (semua fitur mati = keluar; status sendiri, reaksi/protokol, > 24 jam, id ganda dibuang) lalu mengantre. Antrean **serial** (maks 200); setelan dibaca ulang saat diproses. Hitungan kumulatif di `status.json`.
- **Nomor pengirim:** status kontak sering datang dengan `participant` berformat LID tanpa `participantAlt`. `phoneOf` mencari lewat `sock.signalRepository.lidMapping.getPNForLID`, lalu penyimpanan `lid-mapping` di `authState`; bila tidak ada → `nomor tidak diketahui`.
- **Syarat WhatsApp:** privasi *Read receipts* nomor bot harus aktif; kalau mati Baileys mengirim `read-self` dan pemilik status tidak melihat bot di daftar penonton.

### 9.9 `.hd`, `.rembg`, `.ai` (lokal dulu, API cadangan kedua)

- **Aturan:** lokal tidak terpasang/gagal/dimatikan (`hd_lokal`/`rembg_lokal`/`ai_lokal` = `tidak`) → otomatis ke API (bila diisi). Keduanya kosong → bot membalas "belum tersedia".
- **`.hd`** (alias `.remini .upscale .waifu2x`): skala `hd_skala` 2/3/4 (bawaan 2); mesin `hd_mesin` = `waifu2x` atau `realcugan` (hanya satu dipakai); waifu2x mendukung 2 dan 4 langsung, skala 3 = 2× lalu dirapikan ffmpeg. Input maks `hd_input_maks_px` (bawaan 2560). Hasil dikirim sebagai `dokumen` (kualitas utuh) atau `gambar`. Program dicari `cariProgram`: nilai ini → `tools/waifu2x/` atau `tools/realcugan/` → PATH.
- **`.rembg`** (alias `.removebg .nobg`): `rembg` Python; model diunduh otomatis saat pemakaian pertama (~170 MB untuk `u2net`).
- **`.ai`**: Ollama dulu (host `127.0.0.1:11434`, model bawaan kode `gemma3:1b`, `ai_config.json`), cadangan API (`ai_api_provider` = `openai` memakai `ai_api_url` + `/chat/completions`; `gemini` memakai API resmi Google, cukup `ai_api_key`). Tanpa ingatan; **GLOBAL hanya 1 proses AI**; biaya wallet per tanya (bawaan Rp1.000, `.aiharga`) dipotong lewat `wager.lock` dan **di-refund** bila gagal/timeout (crash dipulihkan `taruhan.json`). Pemain harus terdaftar dan hidup.
- **Gemini:** thinking otomatis dibuat serendah mungkin per model (`2.5-flash`/`flash-lite` `thinkingBudget: 0`; `2.5-pro` 128; Gemini 3+ `minimal`/`low`); bila API menolak, bot mencoba level berikutnya.
- **API gambar:** POST multipart; hasil boleh gambar langsung atau JSON berisi link/base64 (otomatis, atau tunjuk `*_api_hasil`). API yang harus polling (async) belum didukung. Key tidak pernah dicetak.

### 9.10 `judi/` (slot)

- **`.settingslot` (owner, hanya di `.menu rahasia`):** `adaptif` (alias `off`) · `normal` (`on`; di `config.json` tetap `slotMode: "on"`) · `gacor` · `rtp <0-321>` atau preset (`pelit`=70, `normal`=95, `adil`=100, `gacor`=120, `maks`=321) · tanpa argumen = status. Satu mode aktif sekali waktu; `slotRtp` tetap tersimpan saat pindah mode.
- **Mesin (`_inti/slot.js`):** `adaptif` = mode "umpan lalu jerat" lama (**jangan diubah**); `normal` = tabel RTP 95; `gacor` = RTP 120; `rtp` = `slotRtpTable(conf.slotRtp)`. Di atas ~276,4 peluang kalah sudah 0 dan di ~320,51 seri juga 0, jadi setiap spin menang (jackpot 1,7%, besar 12,8%, menang 85,5%); nilai di atasnya dijepit ke tabel itu. Ambang yang dipakai kode perintah `.settingslot` adalah `SLOT_RTP_FULLWIN = 320.6` (`judi/index.js`); lihat §11 soal angka yang tidak seragam. `slotExecute` tetap **sinkron** (cek saldo, potong, simpan hasil sekaligus).
- **Animasi (`slotPlay`):** hasil final tersimpan sebelum animasi. Delay awal 0,4–1,0 dtk → `send` → 3 frame putar lewat **edit pesan** (`sendMessage(jid, { text, edit: key })`) → hasil akhir. Jumlah frame/jeda tidak bergantung hasil/mode. Edit gagal → hasil akhir dikirim sebagai balasan baru; saat shutdown jeda frame terakhir dilewati.
- **Pengaman race:** `slotBusy` (Set per pemain) mengabaikan `.slot` kedua selama animasi; maks 4 animasi serentak (`SLOT_ANIM_MAX_PARALLEL`), selebihnya langsung hasil akhir.
- **Belum teranimasi:** spin pertama setelah memilih bansos (jalur `gameAsk` → `balasan.js`) masih instan. **Efek samping:** saldo dipotong sebelum animasi selesai, jadi `.wallet` bisa membocorkan hasil lebih dulu.

### 9.11 `balap/` dan `gacha/`

**`balap/` (balap kuda)**

- `.balap` membuka balapan + jendela taruhan 60 dtk (hanya grup). `.balap` saat terbuka = status. Taruhan `.balap <nominal> <no 1-6>` (min Rp1.000, satu per pemain; `parseAmount` menerima `10k`/`10rb`/`1jt`, `all` tidak). State hanya di memori (`races`, per grup).
- **Kuda:** tiap balapan 6 dari 33 kuda (`HORSE_POOL`, `pickRaceHorses`). Bila `Cahaya Musim Semi` (`haru: true`) ikut, peluangnya 1% (`HARU_WIN_PCT`) dan ia finis terakhir bila kalah; sisanya rata. Tanpa dia, keenam kuda sama.
- **Pembayaran (`settleRace`):** pot = semua taruhan; potongan rumah 5% (`HOUSE_PCT`, dibulatkan ke atas) **hilang dari peredaran**; sisanya dibagi ke penebak benar sebanding taruhan (sisa pembulatan ke taruhan terbesar). **Refund penuh (tanpa potongan)** bila < 2 pemain atau tak ada yang menebak benar. Bila *semua* menebak benar, potongan 5% tetap berlaku.
- **Pola suit:** `warnJudi`; pemain `sudahmati` ditolak (`DEAD_TEXT.taruhan`); `flush()` me-refund taruhan terbuka saat shutdown; crash dipulihkan `wager.recover()`. Satu pemain = satu game taruhan (`wager.enter`). Auto-debet pinjol jalan sebelum cek saldo; pemain berutang **tidak** diblokir (beda dengan `.suit`).
- **Animasi:** hasil ditentukan dan dibayar lebih dulu (`closeRace`); animasi 1 pesan + 3 edit + 1 edit akhir (jeda 0,9–1,4 dtk), posisi kuda tak pernah mundur. Selama animasi `.balap` baru di grup itu ditolak (fase `run`).

**`gacha/` (gacha fumo, Touhou)**

- **Harga:** 1x Rp5.000; 10x Rp45.000 (min. 1 Rare+; tarikan ke-10 dipaksa Rare+ bila 9 sebelumnya Biasa, rasio Rare 22 : Legendaris 3). `.gacha 1`/`.gacha 10` tampil konfirmasi harga dulu. Saldo dipotong sinkron setelah konfirmasi, tanpa refund. Pemain terdaftar & hidup; auto-debet pinjol seperti `.slot`.
- **Peluang:** Biasa 75% · Rare 22% · Legendaris 3%. **Pity** 50 (`PITY_MAX`): tarikan berikutnya pasti Legendaris, lalu reset; pity per pemain, lanjut antar paket.
- **Karakter (31):** daftar di `POOL` (`gacha/index.js`); tiap tingkat dipilih rata. Menambah nama = tambah ke `POOL`; menghapus nama = entri lama di `fumo.json` dibuang saat dimuat.
- **Animasi:** hasil final & saldo disimpan dulu; 1 pesan + 3 edit + 1 edit akhir (jeda 0,7–1,1 dtk); maks 4 animasi serentak; satu pemain tak bisa gacha ganda.
- **`fumo.json`:** `{ "<pemain>": { koleksi: { "<fumo>": jumlah }, pity, tarik, pajang: [nama|null ×3] } }`. Dimuat dengan validasi. `.deluser` ikut menghapus koleksi (`api.onUserDelete`).
- **Profil:** `akun/index.js` (`profileText`) menambah baris `🧸 Plushie: ...` lewat `api.gacha.profileLine(key)`. Modul gacha gagal dimuat → baris hilang, `.profile` tetap jalan.

### 9.12 Ekonomi & game lain (`inves/`, `fx/`, `tebakangka/`)

- **`inves` (model harga v2):** harga koin deterministik dari `seed + waktu` (tanpa timer), 1 langkah/menit, tanpa batas 24 jam. Harga = `0,1 + 0,9×S`, S martingale (tak bias, tak di bawah 0,1x); koin baru lebih liar. Cache harga hanya memori. `inves.json`: `{ coins: { "<koin>": { seed, start, v: 2 } }, pos: { "<pemain>": { "<koin>": { shares, modal } } } }`. Koin tanpa `v` dimigrasi otomatis saat dimuat. `.cekkoin` hanya membaca.
- **`fx`:** pasar tutup **Sabtu–Minggu WIB** (`.cekfx` tetap bisa). `setInterval` 60 dtk (`unref`, dibersihkan di `flush()`) untuk notifikasi SL/TP/likuidasi lewat `api.getSock()`. Data `fx.json` (`salt` + `pos`).
- **`tebakangka`:** hanya grup, state memori, `flush()` membatalkan timer. Maks 12 tebakan; 5 salah pertama bebas, mulai ke-6 hadiah menyusut dan yang salah kena jeda. Hadiah maks 20×/jam per pemain (memori). Memakai `api.quiz` (kunci satu-game-per-grup) dan `api.level`.
- Kuis `tebak*`, `math`, `family100`, `deretangka`: hanya grup, state memori, hadiah dari `api.quiz`, XP dari `api.level`.

---

## 10. Menambah / mengubah fitur

**Cara menambah**

- **Alias untuk perintah yang sudah ada:** tambah satu baris di `CMD_ALIASES` (`virgobot.js`). Tidak perlu menyentuh modul.
- **Perintah baru:** salin `modul/_contoh/index.js` ke `modul/<nama>/index.js` (tanpa `_`), isi `cmds`, `run`, `menus`, `menuOrder`, restart. Tidak perlu menyentuh `virgobot.js`. Template `_contoh` memakai `direct: true`; hapus baris itu untuk gaya `playerCommand`.
- **Mesin yang dipakai ≥ 2 modul:** taruh di `_inti/` (pola §6.2), tambah getter di `intiCore` dan `modApi.core`.
- **Batas baru yang bisa disetel:** §7.1.
- **Game bertaruhan:** pakai `api.wager` (`enter` → `lock` → `pay`/`refund`), daftarkan `flush()` untuk refund saat shutdown, tolak `sudahmati`, panggil `warnJudi`. **Kuis berhadiah:** pakai `api.quiz` + `api.level`.
- **Data baru:** pakai `makeJsonStore`, tambah ke `.gitignore`, dan pertimbangkan `api.onUserDelete` agar `.deluser` ikut membersihkan.

**Checklist setelah mengubah apa pun**

1. `node --check` semua file:

   ```bash
   node --check virgobot.js && node --check baca-pengaturan.js \
     && for f in $(find modul -name '*.js'); do node --check "$f" || break; done
   ```

   PowerShell: `Get-ChildItem modul -Recurse -Filter *.js | ForEach-Object { node --check $_.FullName }`
2. Tidak ada identifier tak terdefinisi (khususnya `X` yang seharusnya `core.X`).
3. Jalankan bot: log menunjukkan **38 baris `🧩 Modul dimuat`** (sesuai jumlah folder modul tanpa `_`) dan tanpa `❌`/`⚠️ Modul`.
4. Coba perintah yang disentuh di WhatsApp, termasuk jalur galat dan jalur grup vs pribadi.
5. Bila menyentuh `pengaturan.contoh.ini` atau `DEFS`: pastikan peringatan `⚠️ pengaturan.ini ...` tidak muncul pada file contoh bersih.

---

## 11. Hal janggal yang sudah diketahui

Jangan "diperbaiki" diam-diam tanpa diminta; laporkan atau tanyakan dulu.

- **`package.json`**: `name` = `stickerbot`, `main` = `index.js` (file itu **tidak ada**), dan tidak ada script `start`. Titik masuk sebenarnya `virgobot.js` (lewat `start.bat`/`start.sh`).
- **Versi menu** (`1.2.0 alpha`) ditulis langsung di `virgobot.js` (`buildMenu`, `buildMenuFull`), bukan dari `package.json`.
- **Menu `.ragnamok`** bertuliskan "Spam nomor orang dengan stiker jomok" padahal perintahnya hanya membalas penolakan bercanda. Sengaja dibiarkan (§1 butir 2).
- **Ambang "semua spin menang" slot tidak seragam di komentar kode:** `virgobot.js` menulis ≥ ~320,5, `_inti/slot.js` menyebut seri hilang di ~320,51, dan `judi/index.js` memakai konstanta `SLOT_RTP_FULLWIN = 320.6`. Perilaku nyata mengikuti `slot.js` (tabel dijepit); seragamkan komentar bila menyentuh area ini.
- Pesan galat modul bisa menampilkan nama perintah asli, bukan alias yang diketik pengguna.
- Alias `.hd`/`.rembg` (`.remini`, `.nobg`, dst.) didaftarkan langsung oleh modulnya, bukan di `CMD_ALIASES`.
- **Atribusi pihak ketiga:** `computeAudioStreamingSidecar` dan patch encode/decode stiker bersuara (`_inti/stiker.js`) serta `refreshSessions` (`_inti/infra.js`) diadaptasi dari WAudioSticker dan mengacu ke whatsapp-figurinhas-com-som (keduanya MIT). **Jangan hapus komentar atribusi di atas fungsi-fungsi itu maupun `THIRD_PARTY_NOTICES.md`**; kalau fungsinya dipindah atau ditulis ulang total, perbarui keduanya.
- **Lisensi proyek bukan MIT:** `LICENSE` = PolyForm Noncommercial 1.0.0 (*source-available*, bukan open source OSI). Jangan mengganti `LICENSE`, menghapus baris `Required Notice:`, atau menyatakan seluruh repo open source. Hanya bagian yang memang diadaptasi dari proyek MIT yang tetap MIT.

---

## 12. Merawat dokumen ini

Perbarui `AGENTS.md` **dalam commit yang sama** dengan perubahan kodenya.

| Kalau kamu... | Perbarui |
|---|---|
| menambah/menghapus folder modul | §5 (tabel), angka "38" di §0, §8.3, §10 |
| menambah getter/berkas di `_inti` | §6.3, §6.4 (dan §6.1 bila urutan `require` berubah) |
| menambah kunci `pengaturan.ini` | §7.1 (tabel + jumlah 75), `pengaturan.contoh.ini`, `DEFS`/`DEFS_TEKS` |
| menambah alias | §4 (daftar alias), §8.3 (jumlah alias) |
| mengubah urutan pemrosesan di `handle()` | §3 |
| menemukan jebakan baru | §9 (catatan fitur) atau §8.2 (galat umum) |
| menambah file data | §2, §7.3, `.gitignore` |
| menambah/mengubah kredit atau lisensi pihak ketiga | `THIRD_PARTY_NOTICES.md`, bagian "Terima kasih" di `README.md`, §9/§11 bila menyangkut fungsi tertentu |
| mengubah cara instalasi/pemakaian untuk pengguna | `README.md` (bukan dokumen ini) |
