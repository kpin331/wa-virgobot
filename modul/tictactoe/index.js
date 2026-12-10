// modul/tictactoe/index.js — tic-tac-toe PvP.
// Gratis: semua orang bisa main, termasuk yang belum .daftar. Tidak ada taruhan dan tidak ada hadiah.
// Taruhan: kedua pemain wajib terdaftar dan memakai api.wager (min Rp1.000).
const WAIT_MS = 60 * 1000
const TURN_MS = 60 * 1000
const MIN_BET = 1000
const GAME = 'tictactoe'
const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]]
// Emoji angka membuat lebar tiap kotak sama, jadi papan tidak miring saat diisi ❌/⭕.
const MARK = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣']

function winner(b) {
  for (const [a, c, d] of LINES) if (b[a] && b[a] === b[c] && b[a] === b[d]) return b[a]
  if (b.every(Boolean)) return 'draw'
  return null
}
function draw(b) {
  const c = b.map((v, i) => (v === 'X' ? '❌' : v === 'O' ? '⭕' : MARK[i]))
  return `${c[0]} ${c[1]} ${c[2]}\n${c[3]} ${c[4]} ${c[5]}\n${c[6]} ${c[7]} ${c[8]}`
}
// Semua garis sudah berisi X dan O, jadi tidak ada pemain yang masih bisa menang.
// Papan belum tentu penuh; hasil seri sudah pasti dan tidak perlu menunggu kotak terakhir.
function forcedDraw(b) {
  return LINES.every(([a, c, d]) => {
    const vals = [b[a], b[c], b[d]]
    return vals.includes('X') && vals.includes('O')
  })
}
function applyMove(b, cell, mark) {
  const i = cell - 1
  if (i < 0 || i > 8 || b[i]) return false
  b[i] = mark
  return true
}

module.exports = (api) => {
  const sessions = new Map()
  const byUser = new Map()
  let seq = 1

  const pkeyOf = (me, c) => me.key || c.from
  const targetKey = (t) => t.key || api.num(t.jid) || api.num(t.mention) || ''
  const nameOf = (me, c) => String(me.rec?.nama || c.msg?.pushName || 'Pemain').trim().slice(0, 40) || 'Pemain'
  const targetName = (t, opp) => opp?.nama || (t.mention ? `@${api.num(t.mention)}` : `@${api.num(t.jid)}`)
  const whoText = (t, opp) => (t.mention ? `@${api.num(t.mention)}` : opp?.nama ? `*${opp.nama}*` : `@${api.num(t.jid)}`)
  // Pemain belum terdaftar tidak punya kunci tetap; cocokkan lewat semua ID yang dikenali playerSelf.
  const idsOf = (me, c) => (me.who?.ids?.length ? me.who.ids : [String(c.from || '')].filter(Boolean))
  const matchSession = (me, c) => {
    if (me.key) { const s = byUser.get(me.key); if (s) return s }
    for (const id of idsOf(me, c)) { const s = byUser.get(id); if (s) return s }
    return null
  }
  const sideOf = (s, me, c) => {
    if (me.key && me.key === s.a) return 'a'
    if (me.key && me.key === s.b) return 'b'
    const ids = idsOf(me, c)
    if (ids.includes(s.a)) return 'a'
    if (ids.includes(s.b)) return 'b'
    return null
  }
  const targetBusy = (t) => [t.key, api.num(t.jid), api.num(t.mention)].filter(Boolean).some((id) => byUser.has(id))

  function drop(s) {
    clearTimeout(s.timer)
    sessions.delete(s.id)
    if (byUser.get(s.a) === s) byUser.delete(s.a)
    if (byUser.get(s.b) === s) byUser.delete(s.b)
    api.wager.leave(s.a, GAME); api.wager.leave(s.b, GAME)
  }
  function refundAll(s) {
    if (s.holdA) { api.wager.refund(s.holdA); s.holdA = null }
    if (s.holdB) { api.wager.refund(s.holdB); s.holdB = null }
  }
  function cancel(s) { refundAll(s); drop(s) }

  function arm(s, ms, fn) {
    clearTimeout(s.timer)
    s.timer = setTimeout(fn, ms)
    if (s.timer.unref) s.timer.unref()
  }
  // Dipakai saat lawan harus menjawab peringatan bansos dulu. Timer menunggu diperpanjang
  // supaya sesi tidak menggantung kalau peringatan tidak pernah dijawab.
  function armWarnTimeout(s) {
    arm(s, WAIT_MS + 5000, () => {
      if (sessions.get(s.id) !== s || s.phase !== 'wait') return
      cancel(s)
      api.log(`⭕ ttt ${s.id} hangus (peringatan tidak dijawab)`)
      const sock = api.getSock()
      if (sock && s.jid) sock.sendMessage(s.jid, { text: '⌛ Tantangan tic-tac-toe hangus karena peringatan tidak dijawab. Taruhan dikembalikan.' }).catch(() => {})
    })
  }

  // Mode gratis murni: tanpa taruhan dan tanpa hadiah. Mode taruhan memakai pot.
  function winTail(s) {
    if (s.bet) return `\n💰 Pot ${api.rp(s.bet * 2)} masuk ke pemenang.`
    return '\n🎮 Mode gratis: tanpa taruhan, tanpa hadiah.'
  }
  function drawTail(s) {
    return s.bet ? '\nTaruhan kembali ke masing-masing.' : '\nTidak ada hadiah.'
  }

  // Selesaikan kemenangan saat permainan selesai normal (papan penuh/garis).
  function payWin(s, mark) {
    const winKey = mark === 'X' ? s.a : s.b
    if (s.bet) {
      const winHold = mark === 'X' ? s.holdA : s.holdB
      const loseHold = mark === 'X' ? s.holdB : s.holdA
      if (winHold) api.wager.pay(winHold, s.bet * 2)
      if (loseHold) api.wager.pay(loseHold, 0)
      s.holdA = null; s.holdB = null
    }
    drop(s)
    return winKey
  }
  // Kalah di tengah permainan (menyerah atau kehabisan waktu): lawan langsung membawa pot.
  function award(s, winKey) {
    clearTimeout(s.timer)
    if (s.bet) {
      const winHold = winKey === s.a ? s.holdA : s.holdB
      const loseHold = winKey === s.a ? s.holdB : s.holdA
      if (winHold) api.wager.pay(winHold, s.bet * 2)
      if (loseHold) api.wager.pay(loseHold, 0)
      s.holdA = null; s.holdB = null
    }
    drop(s)
    return winKey
  }

  function groupSend(s, text) {
    const sock = api.getSock()
    if (!sock || !s.jid) return Promise.resolve()
    return sock.sendMessage(s.jid, { text }).catch((e) => api.log(`⚠️ ttt kirim grup gagal: ${String(e.message).split('\n')[0]}`))
  }

  function onTurnTimeout(s) {
    if (sessions.get(s.id) !== s || s.phase !== 'play') return
    const loser = s.turn
    const loserName = loser === 'X' ? s.nameA : s.nameB
    const winKey = loser === 'X' ? s.b : s.a
    const winName = loser === 'X' ? s.nameB : s.nameA
    award(s, winKey)
    api.log(`⭕ ttt ${s.id} timeout, ${loserName} kalah`)
    const body = `⌛ ${loserName} kehabisan waktu. ${winName} menang.` + winTail(s)
    api.getSock()?.sendMessage?.(s.jid, { text: body })?.catch?.(() => {})
  }

  // Mulai permainan setelah lawan menerima tantangan.
  async function startPlay(s, c, me) {
    if (sessions.get(s.id) !== s || s.phase !== 'wait') return
    if (s.bet) {
      if (!me.key) { cancel(s); return c.reply('❌ Data pemain tidak ditemukan. Tantangan dibatalkan, taruhan dikembalikan.') }
      const pr = api.pinjolSettle(me.key)
      if (api.pinjolAktif(me.key) || api.pinjolAktif(s.a)) {
        cancel(s)
        return c.reply('❌ Ada pemain dengan utang pinjol aktif. Tantangan dibatalkan, taruhan dikembalikan.' + api.pinjolTail(pr))
      }
      if (api.judolGet(me.key)?.sudahmati) { cancel(s); return c.reply(api.DEAD_TEXT.taruhan) }
      const rec = api.userData[me.key]
      if (!rec || rec.wallet < s.bet) { cancel(s); return c.reply('❌ Saldomu tidak cukup. Tantangan dibatalkan dan taruhan penantang dikembalikan.') }
      const lock = api.wager.lock(me.key, s.bet, GAME)
      if (!lock.ok) {
        cancel(s)
        return c.reply(lock.error === 'saldo' ? `❌ Saldo tidak cukup. Saldo kamu ${api.rp(lock.balance)}.` : '❌ Taruhan lawan tidak bisa dikunci. Tic-tac-toe dibatalkan.')
      }
      s.holdB = lock.id
    }
    s.phase = 'play'
    s.nameB = nameOf(me, c)
    arm(s, TURN_MS, () => onTurnTimeout(s))
    api.log(`⭕ ttt mulai ${s.id}${s.bet ? ` taruhan ${s.bet}` : ' gratis'}`)
    const mode = s.bet ? `Taruhan ${api.rp(s.bet)} tiap orang.` : 'Gratis, tanpa taruhan.'
    if (c.jid !== s.jid) groupSend(s, `⭕ *TIC TAC TOE DIMULAI*\n${api.THIN}\n${s.nameA} (❌) vs ${s.nameB} (⭕)\n${mode}\n${s.nameA} jalan dulu.`)
    return c.reply(`⭕ Dimulai. ${s.nameA} (❌) jalan dulu.\n${mode}\n${draw(s.board)}\nKetik *.ttt <1-9>*.`)
  }

  async function onChallenge(c) {
    const me = await api.playerSelf(c)
    const myKey = pkeyOf(me, c)
    if (matchSession(me, c)) return c.reply('❌ Kamu masih punya tic-tac-toe. Isi kotak dengan *.ttt <1-9>*, atau *.ttt nyerah*.')
    const toks = c.arg.split(/\s+/).filter(Boolean)
    const ctx = c.m?.extendedTextMessage?.contextInfo
    const hasMention = !!ctx?.mentionedJid?.length
    const hasReply = !!ctx?.participant
    if (!toks.length && !hasReply) {
      return c.reply(`⭕ *TIC TAC TOE*\n${api.THIN}\nPvP tic-tac-toe.\n*.ttt @user* — gratis murni, tanpa taruhan dan tanpa hadiah (semua bisa main, tanpa .daftar)\n*.ttt @user <taruhan>* — taruhan untuk pemain terdaftar (min ${api.rp(MIN_BET)})\nLawan: *.ttt terima* / *.ttt tolak*\nGiliran: *.ttt <1-9>* (kotak kiri ke kanan, atas ke bawah)\nSeri = tanpa hadiah (gratis) atau taruhan kembali (taruhan). Nyerah atau kehabisan waktu = kalah.`)
    }
    // Taruhan hanya dianggap ada kalau angkanya di posisi terakhir dan lawannya jelas (tag/reply),
    // supaya nomor HP target di mode gratis tidak salah dibaca sebagai taruhan.
    let bet = 0
    let firstTok = ''
    if (toks.length >= 2) {
      bet = api.parseAmount(toks[toks.length - 1])
      if (!toks[0].startsWith('@')) firstTok = toks[0]
    } else if (toks.length === 1) {
      const only = toks[0]
      const amt = api.parseAmount(only)
      if (!only.startsWith('@') && (hasMention || hasReply) && amt) bet = amt
      else if (!only.startsWith('@')) firstTok = only
    }
    if (bet && bet < MIN_BET) return c.reply(`❌ Taruhan minimal ${api.rp(MIN_BET)}. Contoh: .ttt @user ${MIN_BET}`)
    if (!firstTok && !hasMention && !hasReply) return c.reply('❌ Tag lawan atau tulis nomernya.\nContoh: .ttt @user atau .ttt @user 5000')
    const t = await api.findPlayerTarget(c, firstTok)
    if (t.error) return c.reply(t.error)
    if (t.none) return c.reply('❌ Tag lawan atau tulis nomernya.\nContoh: .ttt @user atau .ttt @user 5000')
    const oppKey = targetKey(t)
    if (!oppKey) return c.reply('❌ Lawan tidak dikenali.')
    if (oppKey === myKey || idsOf(me, c).includes(oppKey)) return c.reply('❌ Tidak bisa melawan diri sendiri.')
    if (targetBusy(t)) return c.reply('❌ Lawanmu masih bermain tic-tac-toe.')

    let holdA = null
    if (bet) {
      if (!me.key) return c.reply(api.NEED_DAFTAR + '\nMode taruhan hanya untuk pemain terdaftar. Untuk main gratis: *.ttt @user*.')
      if (!t.key) return c.reply('❌ Lawan belum terdaftar. Mode taruhan hanya untuk pemain terdaftar.\nUntuk main gratis: *.ttt @user*.')
      const prMe = api.pinjolSettle(me.key)
      if (api.pinjolAktif(me.key)) return c.reply('❌ Kamu masih punya utang pinjol aktif. Lunasi dulu dengan *.bayarpinjol* sebelum bertaruh.' + api.pinjolTail(prMe))
      const prOpp = api.pinjolSettle(t.key)
      if (api.pinjolAktif(t.key)) return c.reply('❌ Lawanmu masih punya utang pinjol aktif. Tantangan tidak bisa dimulai.' + api.pinjolTail(prOpp))
      if (api.judolGet(me.key)?.sudahmati) return c.reply(api.DEAD_TEXT.taruhan)
      if (api.judolGet(t.key)?.sudahmati) return c.reply('💀 Lawanmu sudah meninggal. Arwah tidak bisa diajak bertaruh.')
      const opp = api.userData[t.key]
      if (!opp || opp.wallet < bet) return c.reply('❌ Saldo lawan tidak cukup untuk taruhan itu.')
      if (me.rec.wallet < bet) return c.reply(`❌ Saldo tidak cukup. Saldo kamu ${api.rp(me.rec.wallet)}.`)
      if (!(await api.warnJudi(c, me.key, (ok) => {
        if (!ok) return c.reply('❎ Tantangan tic-tac-toe dibatalkan.')
        return onChallenge(c) // lanjutkan tantangan otomatis setelah peringatan disetujui
      }))) return
      if (me.rec.wallet < bet) return c.reply(`❌ Saldo tidak cukup. Saldo kamu ${api.rp(me.rec.wallet)}.`)
      if (api.userData[t.key].wallet < bet) return c.reply('❌ Saldo lawan tidak cukup untuk taruhan itu.')
      const ea = api.wager.enter(me.key, GAME)
      if (!ea.ok) return c.reply(ea.error === 'dead' ? api.DEAD_TEXT.taruhan : `❌ Kamu masih ada taruhan *${ea.game}* yang belum selesai.`)
      const eb = api.wager.enter(t.key, GAME)
      if (!eb.ok) {
        api.wager.leave(me.key, GAME)
        return c.reply(eb.error === 'dead' ? '💀 Lawanmu sudah meninggal. Arwah tidak bisa diajak bertaruh.' : `❌ Lawanmu masih ada taruhan *${eb.game}*.`)
      }
      const lock = api.wager.lock(me.key, bet, GAME)
      if (!lock.ok) {
        api.wager.leave(me.key, GAME); api.wager.leave(t.key, GAME)
        return c.reply(lock.error === 'saldo' ? `❌ Saldo tidak cukup. Saldo kamu ${api.rp(lock.balance)}.` : '❌ Taruhan tidak bisa dikunci.')
      }
      holdA = lock.id
    }

    const opp = t.key ? api.userData[t.key] : null
    const s = { id: `ttt:${seq++}`, a: myKey, b: oppKey, bet, holdA, holdB: null, phase: 'wait', board: Array(9).fill(null), turn: 'X', jid: c.jid, nameA: nameOf(me, c), nameB: targetName(t, opp), timer: null, warnPending: false }
    sessions.set(s.id, s); byUser.set(s.a, s); byUser.set(s.b, s)
    arm(s, WAIT_MS, () => { if (sessions.get(s.id) === s && s.phase === 'wait') { cancel(s); api.log(`⭕ ttt ${s.id} tidak diterima`) } })
    api.log(`⭕ ttt tantang ${s.a} -> ${s.b}${bet ? ` ${bet}` : ' gratis'}`)
    const mode = bet ? `taruhan ${api.rp(bet)}` : 'gratis, tanpa taruhan'
    return c.send({ text: `⭕ *TIC TAC TOE*\n${api.THIN}\n${s.nameA} (❌) menantang ${whoText(t, opp)} (⭕) (${mode}).\nLawan ketik *.ttt terima* atau *.ttt tolak* (60 detik).`, mentions: t.mention ? [t.mention] : [] }, { quoted: c.msg })
  }

  async function onVerb(c, sub) {
    const me = await api.playerSelf(c)
    const s = matchSession(me, c)
    const side = s ? sideOf(s, me, c) : null
    if (!s || !side) return c.reply('ℹ️ Kamu tidak sedang tic-tac-toe. Tantang dengan *.ttt @user* atau *.ttt @user <taruhan>*.')
    if (sub === 'nyerah') {
      if (s.phase === 'play') {
        const winKey = side === 'a' ? s.b : s.a
        const winName = side === 'a' ? s.nameB : s.nameA
        award(s, winKey)
        api.log(`⭕ ttt ${s.id} ${side === 'a' ? s.a : s.b} menyerah`)
        const body = `🏳️ Kamu menyerah. ${winName} menang.` + winTail(s)
        if (c.jid !== s.jid) groupSend(s, body)
        return c.reply(body)
      }
      cancel(s)
      api.log(`⭕ ttt ${s.id} dibatalkan`)
      const body = s.bet ? '❎ Tic-tac-toe dibatalkan. Taruhan dikembalikan.' : '❎ Tic-tac-toe dibatalkan.'
      if (c.jid !== s.jid) groupSend(s, body)
      return c.reply(body)
    }
    if (sub === 'tolak' || sub === 'batal') {
      if (s.phase !== 'wait') return c.reply('❌ Permainan sudah berjalan. Kalau ingin mengalah, ketik *.ttt nyerah*.')
      cancel(s)
      api.log(`⭕ ttt ${s.id} dibatalkan`)
      const body = s.bet ? '❎ Tic-tac-toe dibatalkan. Taruhan dikembalikan.' : '❎ Tic-tac-toe dibatalkan.'
      if (c.jid !== s.jid) groupSend(s, body)
      return c.reply(body)
    }
    if (sub === 'terima') {
      if (side !== 'b') return c.reply('❌ Hanya yang ditantang yang bisa menerima.')
      if (s.phase !== 'wait') return c.reply('ℹ️ Tic-tac-toe ini sudah lewat tahap menerima.')
      if (s.bet) {
        if (!me.key) { cancel(s); return c.reply('❌ Data pemain tidak ditemukan. Tantangan dibatalkan, taruhan dikembalikan.') }
        const pr = api.pinjolSettle(me.key)
        if (api.pinjolAktif(me.key) || api.pinjolAktif(s.a)) {
          cancel(s)
          return c.reply('❌ Ada pemain dengan utang pinjol aktif. Tantangan dibatalkan, taruhan dikembalikan.' + api.pinjolTail(pr))
        }
        if (api.judolGet(me.key)?.sudahmati) { cancel(s); return c.reply(api.DEAD_TEXT.taruhan) }
        if (!(await api.warnJudi(c, me.key, (ok) => {
          if (!ok) {
            if (sessions.get(s.id) === s) {
              cancel(s)
              return c.reply('❎ Tic-tac-toe dibatalkan. Taruhan dikembalikan.')
            }
            return
          }
          return startPlay(s, c, me)
        }))) {
          s.warnPending = true
          armWarnTimeout(s)
          return
        }
      }
      return startPlay(s, c, me)
    }
  }

  async function onMove(c, n) {
    const me = await api.playerSelf(c)
    const s = matchSession(me, c)
    const side = s ? sideOf(s, me, c) : null
    if (!s || !side || s.phase !== 'play') return c.reply('ℹ️ Tidak ada giliran tic-tac-toe. Tantang dengan *.ttt @user* atau *.ttt @user <taruhan>*.')
    const mark = side === 'a' ? 'X' : 'O'
    if (s.turn !== mark) return c.reply('⏳ Bukan giliranmu.')
    if (!applyMove(s.board, n, mark)) return c.reply('❌ Kotak itu tidak bisa diisi. Pilih nomor 1-9 yang masih kosong.')
    const w = winner(s.board)
    if (w === 'draw' || (!w && forcedDraw(s.board))) {
      cancel(s)
      return c.reply(`🤝 *SERI*\n${api.THIN}\n${draw(s.board)}` + drawTail(s))
    }
    if (w) {
      const winKey = w === 'X' ? s.a : s.b
      const winName = w === 'X' ? s.nameA : s.nameB
      payWin(s, w)
      api.log(`⭕ ttt ${s.id} menang ${winKey}`)
      return c.reply(`🏆 *${winName} MENANG*\n${api.THIN}\n${draw(s.board)}` + winTail(s))
    }
    s.turn = mark === 'X' ? 'O' : 'X'
    arm(s, TURN_MS, () => onTurnTimeout(s))
    const next = s.turn === 'X' ? s.nameA : s.nameB
    return c.reply(`${draw(s.board)}\nGiliran ${next} (${s.turn === 'X' ? '❌' : '⭕'}).`)
  }

  async function run(c) {
    const sub = c.arg.split(/\s+/)[0].toLowerCase()
    if (['terima', 'tolak', 'batal', 'nyerah'].includes(sub)) return onVerb(c, sub)
    if (/^[1-9]$/.test(sub)) return onMove(c, Number(sub))
    return onChallenge(c)
  }

  return {
    name: 'tictactoe',
    menuOrder: 30,
    menus: {
      game: `▸ *.ttt @user [taruhan]* — tic-tac-toe, isi kotak *.ttt <1-9>* (alias *.tictactoe*), nyerah/timeout = kalah
   Tanpa taruhan = gratis. Taruhan min Rp1.000 (perlu .daftar).`,
    },
    cmds: ['.ttt', '.tictactoe'],
    run,
    flush: () => { for (const s of [...sessions.values()]) cancel(s) },
    _sim: { winner, forcedDraw, draw, applyMove, LINES, sessions, byUser, cancel, startPlay },
  }
}
