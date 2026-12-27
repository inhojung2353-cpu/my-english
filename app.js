'use strict';

/* 보기 전용 화면. 내용은 data.js(window.CONTENT)에서 가져옵니다. */

const C = window.CONTENT || { words: [] };
const words = C.words || [];
const dialogs = C.dialogs || [];

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (s = '') => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function prettyDate(k) {
  if (!k) return '';
  const [y, m, d] = k.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return `${y}년 ${m}월 ${d}일 (${'일월화수목금토'[date.getDay()]})`;
}
const byDateDesc = (a, b) => (b.date || '').localeCompare(a.date || '');
const byDayDesc = (a, b) => (b.day || 0) - (a.day || 0) || byDateDesc(a, b);
const latestDate = () => [...words, ...dialogs].map(x => x.date || '').sort().pop();

/* ---------- 발음 듣기 ---------- */
// 기기에 있는 영어 목소리 중 자연스러운 것을 우선 선택. 홈 맨 아래 '읽어주는 목소리'에서 직접 고를 수도 있어요.
// 목소리는 기기마다 달라서 my-english- 로 시작하지 않는 키에 저장해요 (기록 코드로 옮겨지지 않게)
const VOICE_KEY = 'myeng-voice';
const canSpeak = 'speechSynthesis' in window;
// macOS·iOS의 장난감 목소리와 로봇 같은 목소리는 목록에서 빼요
const ODD_VOICES = /^(Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Wobble|Fred|Good News|Jester|Junior|Kathy|Organ|Superstar|Ralph|Trinoids|Whisper|Zarvox|Eddy|Flo|Grandma|Grandpa|Reed|Rocko|Sandy|Shelley)\b/i;
// Aaron · Nicky는 Siri 계열 미국 목소리. 컴퓨터에서만 우선하고, 폰은 소리가 확실한 기본 목소리(Samantha 등)를 먼저 써요
const onPhone = /iPhone|iPad|Android/i.test(navigator.userAgent) || navigator.maxTouchPoints > 1;
const voiceScore = v => {
  const n = `${v.name} ${v.voiceURI}`;
  if (!onPhone && /^(Nicky|Aaron)\b/i.test(v.name)) return /^Nicky/i.test(v.name) ? 36 : 35;
  return (/premium|프리미엄/i.test(n) ? 50 : /enhanced|고품질|고급|향상/i.test(n) ? 40 : /siri|natural|neural/i.test(n) ? 30 : 0)
    + (/Ava|Zoe|Allison|Samantha|Aria|Jenny/i.test(n) ? 10 : /Google/i.test(n) ? 8 : 0)
    + (/^en[-_]US/i.test(v.lang) ? 5 : 0) + (v.localService ? 1 : 0);
};
const enVoices = () => (canSpeak ? speechSynthesis.getVoices() : [])
  .filter(v => /^en([-_]|$)/i.test(v.lang) && !ODD_VOICES.test(v.name)).sort((a, b) => voiceScore(b) - voiceScore(a));
const savedVoice = () => { try { return localStorage.getItem(VOICE_KEY) || ''; } catch { return ''; } };
// 목소리 목록은 늦게 채워지거나 바뀔 수 있어서 누를 때마다 다시 찾아요
const pickVoice = () => { const vs = enVoices(); return vs.find(v => v.voiceURI === savedVoice()) || vs[0] || null; };
if (canSpeak) {
  speechSynthesis.getVoices();
  speechSynthesis.addEventListener?.('voiceschanged', () => fillVoices());
}

let speakingBtn = null;
let utter = null; // 재생 중에 지워지면 소리가 끊기는 기기가 있어서 붙잡아 둬요
let speakTimer = 0;
function speak(text, btn) {
  if (!canSpeak) return alert('이 브라우저는 발음 듣기를 지원하지 않아요.');
  clearTimeout(speakTimer);
  speakingBtn?.classList.remove('speaking');
  speakingBtn = btn || null;
  btn?.classList.add('speaking');
  // 아이폰: 가능하면 '미디어 재생'으로 알려 줘요 (지원하는 기기만)
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}

  const start = useVoice => {
    const u = utter = new SpeechSynthesisUtterance(text);
    const voice = useVoice ? pickVoice() : null;
    u.lang = voice ? voice.lang.replace('_', '-') : 'en-US';
    if (voice) u.voice = voice;
    u.rate = 0.9;
    let started = false;
    const done = () => { if (utter !== u) return; clearTimeout(speakTimer); btn?.classList.remove('speaking'); };
    // 소리가 시작되지 않으면 기기 기본 목소리로 한 번 더, 그래도 안 되면 안내
    const fail = () => {
      if (utter !== u || started) return;
      clearTimeout(speakTimer);
      speechSynthesis.cancel();
      if (useVoice) { speakTimer = setTimeout(() => start(false), 80); return; }
      utter = null;
      btn?.classList.remove('speaking');
      toast('소리가 나오지 않아요. 무음 모드와 음량을 확인하고 앱을 완전히 껐다 켜 보세요');
    };
    u.onstart = () => { started = true; if (utter === u) clearTimeout(speakTimer); };
    u.onend = done;
    u.onerror = () => (started ? done() : fail());
    speechSynthesis.resume(); // 앱이 뒤로 갔다 오면 멈춤 상태로 남는 경우가 있어요
    speechSynthesis.speak(u);
    // 시작 신호를 안 주는 기기도 있어서, 재생 중이라고 나오면 건드리지 않아요
    speakTimer = setTimeout(() => { if (!speechSynthesis.speaking) fail(); }, 2500);
  };

  // 폰에서는 cancel() 직후의 speak()가 무시될 수 있어요. 재생 중일 때만 멈추고 잠깐 뒤에 시작해요
  if (speechSynthesis.speaking || speechSynthesis.pending) {
    utter = null;
    speechSynthesis.cancel();
    speakTimer = setTimeout(() => start(true), 80);
  } else start(true);
}

// 홈 '읽어주는 목소리' 목록 채우기
function fillVoices() {
  const sel = $('#voice-pick'); if (!sel) return;
  const vs = enVoices(), cur = pickVoice();
  sel.innerHTML = vs.length
    ? vs.map(v => `<option value="${esc(v.voiceURI)}" ${v === cur ? 'selected' : ''}>${esc(v.name)} (${esc(v.lang.replace('_', '-'))})</option>`).join('')
    : '<option value="">기기 기본 목소리</option>';
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-speak]');
  if (b) { e.preventDefault(); e.stopPropagation(); speak(b.dataset.speak, b.closest('.word')?.querySelector('.speak') || b); }
});
// 품사 약어를 한글로 (n. → 명사, phrasal v. → 구동사 …). "n. / v."처럼 여러 개면 각각 바꿔요
const POS_KO = { 'n.': '명사', 'v.': '동사', 'adj.': '형용사', 'adv.': '부사', 'prep.': '전치사', 'conj.': '접속사',
  'phrasal v.': '구동사', 'phrase': '표현', 'pattern': '패턴' };
const posKo = pos => pos.split('/').map(p => POS_KO[p.trim()] || p.trim()).join(' · ');
const speakBtn = text => `<button class="speak" data-speak="${esc(text)}" aria-label="발음 듣기">🔊</button>`;

/* ---------- 라우터 ---------- */
const view = $('#view');
function route() {
  const [page, id, sub] = (location.hash.slice(1) || 'home').split('/');
  const tab = page === 'dialog' ? 'dialogs' : page;
  const speakDay = page === 'speaking' ? Number(id) || 0 : 0;
  const wordDay = page === 'words' ? Number(id) || 0 : 0;
  $$('.tabbar a').forEach(a => a.classList.toggle('active', a.dataset.tab === tab));
  $('#back').hidden = page !== 'dialog' && !speakDay && !wordDay;
  $('#back').dataset.to = speakDay ? '#speaking' : wordDay ? '#words' : '#dialogs';
  if (page === 'words') renderWords(wordDay);
  else if (page === 'speaking') renderSpeaking(speakDay);
  else if (page === 'dialogs') renderDialogs(id === 'mine' ? 'mine' : 'list');
  else if (page === 'dialog') renderDialog(decodeURIComponent(id || ''));
  else if (page === 'diary') renderDiary();
  else renderHome();
  window.scrollTo(0, 0);
}
const setTitle = t => { $('#page-title').textContent = t; document.title = t === 'My English' ? (C.title || t) : `${t} · My English`; };
$('#back').onclick = () => (history.length > 1 ? history.back() : (location.hash = $('#back').dataset.to));
window.addEventListener('hashchange', route);

/* ---------- 홈 ---------- */
// 날짜를 시드로 한 섞기: 같은 날에는 항상 같은 결과가 나와요
function seededShuffle(arr, seedStr) {
  let h = 1779033703 ^ seedStr.length;
  for (let i = 0; i < seedStr.length; i++) { h = Math.imul(h ^ seedStr.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  let t = h >>> 0;
  const rand = () => { t += 0x6D2B79F5; let r = Math.imul(t ^ (t >>> 15), 1 | t); r ^= r + Math.imul(r ^ (r >>> 7), 61 | r); return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// 오늘의 단어·문장 기록: { day, words, wn(단어 새로고침 횟수), sn(문장 새로고침 횟수) }
// 날짜가 바뀌면 처음부터 다시 골라요. 🔄를 누르면 횟수가 늘어 다른 6개가 나와요
const DAILY_KEY = 'my-english-daily';
function dailyState() {
  const saved = readJSON(DAILY_KEY, {});
  return saved.day === todayKey() ? saved : { day: todayKey() };
}
const dailySeed = (prefix, n) => prefix + todayKey() + (n ? '#' + n : '');

// 앱 ↔ 웹 기록 옮기기: my-english-* 기록을 코드 한 줄로 (오늘의 선택은 제외)
const SYNC_PREFIX = 'my-english-';
function exportCode() {
  const data = {};
  Object.keys(localStorage).filter(k => k.startsWith(SYNC_PREFIX) && k !== DAILY_KEY).forEach(k => { data[k] = localStorage.getItem(k); });
  return 'MYENG1:' + btoa(unescape(encodeURIComponent(JSON.stringify(data))));
}
function parseCode(code) {
  const m = code.replace(/\s+/g, '').match(/^MYENG1:(.+)$/);
  if (!m) throw new Error('bad');
  const data = JSON.parse(decodeURIComponent(escape(atob(m[1]))));
  if (!data || typeof data !== 'object') throw new Error('bad');
  return data;
}

// 오늘의 단어: 단어 탭에서 ✓ 외웠다고 체크한 Day의 단어에서만 6개 (복습용).
// 하루 동안은 같은 단어를 유지하고, 그사이 체크를 푼 Day의 단어는 빼고 다시 채워요
function todayWords(reroll = false) {
  const st = dailyState();
  const n = (st.wn || 0) + (reroll ? 1 : 0);
  const done = wordsDone();
  const pool = wordDays().filter(d => done.has(d.day)).flatMap(d => d.items);
  const prev = Array.isArray(st.words) ? st.words : [];
  const kept = reroll ? [] : prev.map(x => pool.find(w => w.word === x)).filter(Boolean);
  let fill = seededShuffle(pool, dailySeed('w', n)).filter(w => !kept.includes(w));
  // 새로고침할 때는 단어가 충분하면 방금 본 6개와 겹치지 않게
  if (reroll && pool.length - prev.length >= 6) fill = fill.filter(w => !prev.includes(w.word));
  const picked = [...kept, ...fill].slice(0, 6);
  writeJSON(DAILY_KEY, { ...st, wn: n, words: picked.map(w => w.word) });
  return picked;
}

// 오늘의 문장: Dialog 전체 문장 중 너무 짧거나 긴 문장을 빼고 매일 6개
function todaySentences(reroll = false) {
  const st = dailyState();
  const n = (st.sn || 0) + (reroll ? 1 : 0);
  if (reroll) writeJSON(DAILY_KEY, { ...st, sn: n });
  const pool = dialogs.flatMap(d => (d.lines || [])
    .filter(l => l.ko && l.en && l.en.length >= 15 && l.en.length <= 160)
    .map(l => ({ en: l.en, ko: l.ko, day: d.day, id: d.id, key: d.key })));
  return seededShuffle(pool, dailySeed('s', n)).slice(0, 6);
}

// 오늘의 질문: 스피킹 탭에서 ✓ 외웠다고 체크한 Day의 문장만 (복습용)
// 매일 최대 10개를 골라 보여주고, 🔄로 바꾸기
const ask = C.ask || []; // 예전 한글→영어 문장 모음 (지금은 홈에서 쓰지 않음)
function todayQuestions(reroll = false) {
  const st = dailyState();
  const n = (st.an || 0) + (reroll ? 1 : 0);
  if (reroll) writeJSON(DAILY_KEY, { ...st, an: n });
  const done = speakDone();
  const pool = speakDays().filter(d => done.has(d.day))
    .flatMap(d => d.items.map(x => ({ ...x, day: d.day, hints: (x.words || []).map(w => w[0]).slice(0, 3) })));
  return seededShuffle(pool, dailySeed('qs', n)).slice(0, 10);
}

// 오늘의 영작: Dialog 표현을 살짝 바꾼 문제(data.js writing) 중 6개.
// 날짜가 바뀌어도 그대로 두고, 🔄를 눌렀을 때만 새 6개로 바꿔요.
// 저장 형태: { ids: [문제 id 6개], since: 이 세트를 시작한 시각 }
const writing = C.writing || [];
const WRITE_SET_KEY = 'my-english-writing-set';
function todayWriting(reroll = false) {
  const saved = readJSON(WRITE_SET_KEY, null);
  const want = Math.min(6, writing.length);
  let ids = saved && Array.isArray(saved.ids) ? saved.ids.filter(id => writing.some(c => c.id === id)) : [];
  let since = saved && saved.since;
  if (!saved) {
    // 처음 한 번: 지금까지 보던 오늘 세트를 그대로 이어받고, 오늘 써 둔 답도 보이게
    const st = dailyState();
    ids = seededShuffle(writing, dailySeed('c', st.cn || 0)).slice(0, want).map(c => c.id);
    since = new Date(new Date().toDateString()).getTime();
  }
  if (reroll) {
    // 새로고침: 남은 문제가 충분하면 방금 본 6개와 겹치지 않게
    const fresh = writing.filter(c => !ids.includes(c.id));
    ids = seededShuffle(fresh.length >= want ? fresh : writing, 'c' + Date.now()).slice(0, want).map(c => c.id);
    since = Date.now();
  } else if (ids.length < want) {
    // 문제가 지워졌거나 모자라면 빈 자리만 채우기
    ids = [...ids, ...seededShuffle(writing.filter(c => !ids.includes(c.id)), 'c' + Date.now()).slice(0, want - ids.length).map(c => c.id)];
  }
  if (!saved || reroll || ids.length !== saved.ids.length) writeJSON(WRITE_SET_KEY, { ids, since });
  return ids.map(id => writing.find(c => c.id === id));
}
// 내가 쓴 영작은 날짜별로 계속 쌓여요 (이 기기에 저장). 키: '날짜|문제id'
const WRITE_LOG_KEY = 'my-english-writing-log';
function writingLog() {
  const log = readJSON(WRITE_LOG_KEY, null);
  if (log) return log;
  // 예전 방식(그날 하루만 저장)에 남아 있던 답을 옮겨 오기
  const old = readJSON('my-english-writing', {});
  const moved = {};
  Object.entries(old.answers || {}).forEach(([id, mine]) => {
    if (old.day && mine && mine.trim()) moved[`${old.day}|${id}`] = { date: old.day, id, mine, ts: Date.now() };
  });
  writeJSON(WRITE_LOG_KEY, moved);
  return moved;
}
// 지금 세트를 시작한 뒤에 쓴 답 중 문제마다 가장 최근 것을 칸에 채워 둬요 (며칠에 걸쳐 이어 쓰기 가능)
const writingSince = () => (readJSON(WRITE_SET_KEY, {}) || {}).since || 0;
const loadAnswers = () => {
  const since = writingSince(), out = {}, at = {};
  Object.values(writingLog()).forEach(e => {
    if ((e.ts || 0) >= since && !((at[e.id] || 0) > (e.ts || 0))) { out[e.id] = e.mine; at[e.id] = e.ts || 0; }
  });
  return out;
};
const saveAnswer = (id, text) => {
  const log = writingLog(), key = `${todayKey()}|${id}`;
  if (text.trim()) log[key] = { date: todayKey(), id, mine: text, ts: Date.now() };
  else {
    // 칸을 비우면 이 세트에서 쓴 그 문제의 답을 지워요 (다시 열어도 빈칸)
    const since = writingSince();
    Object.keys(log).forEach(k => { if (log[k].id === id && (log[k].ts || 0) >= since) delete log[k]; });
  }
  writeJSON(WRITE_LOG_KEY, log);
};
// 내 답 vs 모범 답안 비교 (둥근 따옴표·대소문자 차이는 무시)
function compareHtml(mine, model) {
  const a = normEn(mine), b = normEn(model);
  if (!a) return '';
  return a.toLowerCase() === b.toLowerCase()
    ? `<div class="comp-label">내 답과 비교</div><div class="comp-perfect">🎉 모범 답안과 똑같아요!</div>`
    : `<div class="comp-label">내 답과 비교 <span class="muted small"><del>내 답에만 있음</del> <ins>모범 답안</ins></span></div><div class="diff comp-mine">${diffHtml(a, b)}</div>`;
}
// 비교할 때 둥근 따옴표·대소문자 차이는 무시
const normEn = t => t.replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim();

function renderHome(reroll = {}) {
  setTitle('My English');
  const last = latestDate();
  const tw = todayWords(reroll.words);
  const ts = todaySentences(reroll.sents);
  const tq = todayQuestions(reroll.ask);
  const tc = todayWriting(reroll.write);
  const answers = loadAnswers();
  const dayOf = n => dialogs.find(d => d.day === n);
  const today = new Date();
  const todayLabel = `${today.getMonth() + 1}월 ${today.getDate()}일`;

  view.innerHTML = `
    <div class="hero">
      <h2>${esc(C.title || 'My English Notebook')}</h2>
      <p>${esc(C.subtitle || '')}</p>
      ${last ? `<p class="small">마지막 업데이트 · ${prettyDate(last)}</p>` : ''}
    </div>
    <div class="stats">
      <a class="stat" href="#words"><b>${words.length}</b><span>단어 · 표현${words.length ? ` (✓${wordsDone().size} Day)` : ''}</span></a>
      <a class="stat" href="#speaking"><b>🗣️</b><span>스피킹</span></a>
      <a class="stat" href="#dialogs"><b>${dialogs.length}</b><span>Dialog</span></a>
    </div>

    <div class="section-title">📚 오늘의 단어 <span class="title-right"><small>${todayLabel} · 외운 단어 복습</small>${tw.length ? `<button class="reroll" id="reroll-words" aria-label="다른 단어로 새로고침">🔄</button>` : ''}</span></div>
    ${tw.length ? `
      <div class="home-tools">${hideBtns()}<span class="muted small">단어를 누르면 보여요</span></div>
      <div class="card vlist ${hideClass()}" id="today-words">${tw.map(w => `
      <div class="vrow word">
        <div class="vhead-row"><div class="vhead"><span class="vw">${esc(w.word)}</span>${w.ipa ? `<span class="ipa">${esc(w.ipa)}</span>` : ''}${w.pos ? `<span class="pos">${esc(posKo(w.pos))}</span>` : ''}</div>${speakBtn(w.word)}</div>
        <div class="vm">${esc(w.meaning)}</div>
        ${w.example ? `<div class="vex"><div class="en">${esc(w.example)}</div>${w.exampleKo ? `<div class="ko">${esc(w.exampleKo)}</div>` : ''}</div>` : ''}
      </div>`).join('')}</div>
      <a class="more-link" href="#words">단어 탭에서 더 보기 ›</a>`
    : `<div class="card empty"><span class="big">📚</span>아직 외운 단어 Day가 없어요<br><span class="small"><a href="#words">단어 탭</a>에서 외운 Day에 ✓를 누르면 여기에 복습용으로 나와요</span></div>`}

    <div class="section-title">💬 오늘의 문장 <span class="title-right"><small>누르면 영어</small>${ts.length ? `<button class="reroll" id="reroll-sents" aria-label="다른 문장으로 새로고침">🔄</button>` : ''}</span></div>
    ${ts.length ? `
      <p class="muted small" style="margin:-2px 4px 8px">한글을 보고 영어로 먼저 말해 본 뒤 눌러서 확인해 보세요.</p>
      <div class="card vlist" id="sents">${ts.map((t, i) => `
        <div class="vrow sent" data-i="${i}" role="button" tabindex="0" aria-expanded="false">
          <div class="sent-ko"><span class="sent-no">${i + 1}</span><span class="grow">${esc(t.ko)}</span></div>
          <div class="sent-en">
            <div class="row-between"><div class="en grow">${esc(t.en)}</div>${speakBtn(t.en)}</div>
            <a class="sent-src" href="#dialog/${encodeURIComponent(t.id)}">Day ${t.day} · ${esc(t.key || '')} ›</a>
          </div>
        </div>`).join('')}</div>
      <button class="more-link" id="sents-all">모두 펼치기</button>`
    : `<div class="card empty"><span class="big">💬</span>아직 Dialog가 없어요</div>`}

    <div class="section-title">🗣️ 오늘의 질문 <span class="title-right"><small>외운 스피킹 복습</small>${tq.length ? `<button class="reroll" id="reroll-ask" aria-label="다른 문장으로 새로고침">🔄</button>` : ''}</span></div>
    ${tq.length ? `
      <p class="muted small" style="margin:-2px 4px 8px">한글 문장을 보고 소리 내어 영어로 말해 보세요. 막히면 💡 힌트, 다 말했으면 정답 보기!</p>
      <div class="card vlist" id="asks">${tq.map((q, i) => `
        <div class="vrow qa ask" data-id="${esc(q.id)}">
          <div class="ask-head"><span class="sent-no">${i + 1}</span><a class="ask-tag it" href="#speaking/${q.day}">🗣️ Day ${q.day}</a></div>
          <div class="ask-ko-main">${esc(q.ko)}</div>
          <div class="ask-btns">
            ${(q.hints || []).length ? `<button class="chip hint-toggle">💡 힌트 보기</button>` : ''}
            <button class="chip ask-toggle">정답 보기</button>
          </div>
          ${(q.hints || []).length ? `<div class="ask-hint">써 볼 표현: ${q.hints.map(h => `<span class="hint-chip">${esc(h)}</span>`).join(' ')}</div>` : ''}
          <div class="qa-a">
            <div class="row-between"><div class="en grow">${esc(q.en)}</div>${speakBtn(q.en)}</div>
          </div>
        </div>`).join('')}</div>`
    : `<div class="card empty"><span class="big">🗣️</span>아직 외운 스피킹 Day가 없어요<br><span class="small"><a href="#speaking">스피킹 탭</a>에서 외운 Day에 ✓를 누르면 여기에 복습용으로 나와요</span></div>`}

    <div class="section-title">✍️ 오늘의 영작 <span class="title-right"><small>Dialog 응용</small>${tc.length ? `<button class="reroll" id="reroll-write" aria-label="다른 문제로 새로고침">🔄</button>` : ''}</span></div>
    ${tc.length ? `
      <p class="muted small" style="margin:-2px 4px 8px">한글 문장을 영어로 써 보고 <b>정답 보기</b>로 확인하세요. 답은 하나가 아니에요. 뜻이 통하면 OK! 문제는 🔄를 누를 때만 바뀌어요.</p>
      <div class="card vlist" id="compose">${tc.map((c, i) => {
        const d = dayOf(c.day);
        return `
        <div class="vrow comp" data-id="${esc(c.id)}">
          <div class="sent-ko"><span class="sent-no">${i + 1}</span><span class="grow">${esc(c.ko)}</span></div>
          <textarea class="comp-input" rows="2" placeholder="영어로 써 보세요" autocapitalize="sentences" autocomplete="off" spellcheck="false">${esc(answers[c.id] || '')}</textarea>
          <button class="chip comp-toggle">정답 보기</button>
          <div class="comp-answer">
            <div class="comp-label">모범 답안</div>
            <div class="row-between"><div class="en grow">${esc(c.en)}</div>${speakBtn(c.en)}</div>
            <div class="comp-diff"></div>
            ${(c.tips || []).length ? `<div class="comp-label">알아 둘 것</div><ul class="note-subs comp-tips">${c.tips.map(t => `<li>${inlineCode(t)}</li>`).join('')}</ul>` : ''}
            ${d ? `<a class="sent-src" href="#dialog/${encodeURIComponent(d.id)}">Day ${d.day} · ${esc(d.key || '')} 복습하기 ›</a>` : ''}
          </div>
        </div>`;
      }).join('')}</div>
      <a class="more-link" href="#dialogs/mine">쓴 영작은 저장돼요 · 지난 영작 보기 ›</a>`
    : ''}

    <details class="card sync-box">
      <summary>🔊 읽어주는 목소리</summary>
      <p class="muted small">이 기기에 있는 영어 목소리 중에서 골라요. 기기마다 따로 저장돼요.</p>
      <div class="voice-row"><select id="voice-pick" aria-label="영어 목소리"></select><button class="chip" id="voice-test">들어보기</button></div>
    </details>
    <details class="card sync-box">
      <summary>📲 앱 ↔ 웹 기록 맞추기</summary>
      <p class="muted small">홈 화면 앱과 웹 브라우저는 기록(✓ 외운 단어, 일기, 영작)이 따로 저장돼요. 최신 기록이 있는 쪽에서 <b>코드 복사</b>를 누르고, 다른 쪽에서 붙여 넣은 뒤 <b>가져오기</b>를 누르세요.</p>
      <button class="chip" id="sync-export">📋 내 기록 코드 복사</button>
      <textarea id="sync-code" rows="3" placeholder="복사한 코드를 여기에 붙여 넣으세요" autocomplete="off" spellcheck="false"></textarea>
      <button class="chip" id="sync-import">⬇️ 가져오기</button>
    </details>
`;

  // 🔄 새로고침: 화면 위치는 그대로 두고 그 영역만 새 6개로
  const refresh = (opt, msg) => { const y = window.scrollY; renderHome(opt); window.scrollTo(0, y); toast(msg); };
  $('#reroll-words')?.addEventListener('click', () => refresh({ words: true }, '새 단어 6개를 골랐어요'));
  $('#reroll-sents')?.addEventListener('click', () => refresh({ sents: true }, '새 문장 6개를 골랐어요'));
  $('#reroll-write')?.addEventListener('click', () => refresh({ write: true }, '새 영작 문제 6개를 골랐어요'));
  $('#reroll-ask')?.addEventListener('click', () => refresh({ ask: true }, '새 문장 10개를 골랐어요'));

  // 앱 ↔ 웹 기록 옮기기 (코드 복사 / 붙여넣기)
  $('#sync-export')?.addEventListener('click', async () => {
    const code = exportCode();
    try { await navigator.clipboard.writeText(code); toast('코드를 복사했어요. 다른 쪽에 붙여 넣으세요'); }
    catch { const t = $('#sync-code'); t.value = code; t.select(); toast('코드를 길게 눌러 복사하세요'); }
  });
  $('#sync-import')?.addEventListener('click', () => {
    const code = $('#sync-code').value.trim();
    if (!code) return toast('먼저 코드를 붙여 넣어 주세요');
    let data;
    try { data = parseCode(code); } catch { return toast('코드가 올바르지 않아요'); }
    if (!confirm(`이 기기의 기록을 가져온 기록으로 바꿀까요?\n(✓ 외운 단어 Day ${(data['my-english-words-done'] ? JSON.parse(data['my-english-words-done']).length : 0)}개 등)`)) return;
    Object.keys(localStorage).filter(k => k.startsWith(SYNC_PREFIX) && k !== DAILY_KEY).forEach(k => localStorage.removeItem(k));
    Object.entries(data).forEach(([k, v]) => { if (k.startsWith(SYNC_PREFIX) && k !== DAILY_KEY) localStorage.setItem(k, v); });
    localStorage.removeItem(DAILY_KEY);
    location.reload();
  });

  // 오늘의 질문: 힌트·정답은 눌러서 보기
  const asks = $('#asks');
  if (asks) {
    asks.addEventListener('click', e => {
      const row = e.target.closest('.ask'); if (!row) return;
      if (e.target.closest('.hint-toggle')) {
        const on = row.classList.toggle('hint-open');
        e.target.closest('.hint-toggle').textContent = on ? '💡 힌트 접기' : '💡 힌트 보기';
      } else if (e.target.closest('.ask-toggle')) {
        const on = row.classList.toggle('open');
        e.target.closest('.ask-toggle').textContent = on ? '정답 접기' : '정답 보기';
      }
    });
  }

  // 오늘의 영작: 쓰는 대로 저장, 정답 보기에서 내 답과 비교
  const compose = $('#compose');
  if (compose) {
    compose.addEventListener('input', e => {
      const box = e.target.closest('.comp-input'); if (!box) return;
      saveAnswer(box.closest('.comp').dataset.id, box.value);
    });
    compose.addEventListener('click', e => {
      const btn = e.target.closest('.comp-toggle'); if (!btn) return;
      const row = btn.closest('.comp');
      const open = row.classList.toggle('open');
      btn.textContent = open ? '정답 접기' : '정답 보기';
      if (!open) return;
      row.querySelector('.comp-diff').innerHTML =
        compareHtml(row.querySelector('.comp-input').value, writing.find(c => c.id === row.dataset.id)?.en || '');
    });
  }

  // 오늘의 단어: 영어/한국어 가리기, 눌러서 보기
  const twBox = $('#today-words');
  if (twBox) { bindPeek(twBox); bindHide($('.home-tools'), twBox); }

  // 읽어주는 목소리 고르기
  fillVoices();
  const VOICE_SAMPLE = "Hi! Let's practice English together today.";
  $('#voice-pick')?.addEventListener('change', e => {
    try { localStorage.setItem(VOICE_KEY, e.target.value); } catch {}
    speak(VOICE_SAMPLE);
  });
  $('#voice-test')?.addEventListener('click', () => speak(VOICE_SAMPLE));

  // 오늘의 문장: 눌러서 영어 보기
  const sents = $('#sents');
  if (sents) {
    const toggle = row => { row.classList.toggle('open'); row.setAttribute('aria-expanded', row.classList.contains('open')); };
    sents.addEventListener('click', e => {
      if (e.target.closest('[data-speak]') || e.target.closest('a')) return;
      const row = e.target.closest('.sent'); if (row) toggle(row);
    });
    sents.addEventListener('keydown', e => {
      const row = e.target.closest('.sent');
      if (row && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggle(row); }
    });
    $('#sents-all').onclick = e => {
      const open = e.target.textContent === '모두 펼치기';
      $$('.sent', sents).forEach(r => { r.classList.toggle('open', open); r.setAttribute('aria-expanded', open); });
      e.target.textContent = open ? '모두 접기' : '모두 펼치기';
    };
  }
}

/* ---------- 단어 ---------- */
let wordQuery = '';
// 가리기: 'ko' 한국어(기본) · 'en' 영어 · '' 둘 다 보기. 홈과 단어 탭이 같은 설정을 써요
let hideMode = 'ko';
const hideClass = () => (hideMode ? `hide-${hideMode}` : '');
const hideBtns = () => [['en', '영어 가리기'], ['ko', '한국어 가리기']]
  .map(([m, label]) => `<button class="chip hide-btn ${hideMode === m ? 'on' : ''}" data-hide="${m}" aria-pressed="${hideMode === m}">🙈 ${label}</button>`).join('');
// 하나를 켜면 다른 하나는 꺼지고, 켜진 버튼을 다시 누르면 둘 다 보여요
function bindHide(box, list) {
  box.addEventListener('click', e => {
    const btn = e.target.closest('.hide-btn'); if (!btn) return;
    hideMode = hideMode === btn.dataset.hide ? '' : btn.dataset.hide;
    $$('.hide-btn', box).forEach(b => { const on = b.dataset.hide === hideMode; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    list.classList.toggle('hide-ko', hideMode === 'ko');
    list.classList.toggle('hide-en', hideMode === 'en');
    $$('.word.peek', list).forEach(x => x.classList.remove('peek'));
  });
}

const PREFS_KEY = 'my-english-prefs';
const readJSON = (k, fallback) => { try { return JSON.parse(localStorage.getItem(k)) ?? fallback; } catch { return fallback; } };
const writeJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

// Day 체크 (단어·스피킹 공통): key에 외운 Day 번호 배열을 저장
const doneSet = key => new Set(readJSON(key, []));
function toggleDone(key, day) {
  const done = doneSet(key);
  done.has(day) ? done.delete(day) : done.add(day);
  writeJSON(key, [...done].sort((a, b) => a - b));
  return done.has(day);
}

/* ---------- 단어 ----------
   data.js words 순서대로 20개씩 Day 1, Day 2 … 로 나눠요. 새 단어는 맨 뒤에 이어 붙어요.
   다 외운 Day는 ✓ → 홈 오늘의 단어에 복습으로 나와요. */
const WORDS_PER_DAY = 20;
const WORDS_DONE_KEY = 'my-english-words-done';
const wordDays = () => {
  const days = [];
  for (let i = 0; i < words.length; i += WORDS_PER_DAY) days.push({ day: days.length + 1, items: words.slice(i, i + WORDS_PER_DAY) });
  return days;
};
const wordsDone = () => doneSet(WORDS_DONE_KEY);
const dayCheckBtn = (day, on) => `<button class="check day-check ${on ? 'on' : ''}" data-day="${day}" aria-pressed="${on}" aria-label="Day ${day} 외웠어요">✓</button>`;

function wordCard(w) {
  return `
    <article class="card word">
      <div class="word-head">
        <div style="flex:1;min-width:0">
          <span class="w" data-speak="${esc(w.word)}" role="button" title="눌러서 발음 듣기">${esc(w.word)}</span>${w.ipa ? `<span class="ipa">${esc(w.ipa)}</span>` : ''}${w.pos ? `<span class="pos">${esc(posKo(w.pos))}</span>` : ''}
        </div>
        ${speakBtn(w.word)}
      </div>
      <div class="m">${esc(w.meaning)}</div>
      ${w.example ? `<div class="ex"><div class="en">${esc(w.example)}</div>${w.exampleKo ? `<div class="ko">${esc(w.exampleKo)}</div>` : ''}</div>` : ''}
      ${w.note ? `<div class="note">💡 ${esc(w.note)}</div>` : ''}
    </article>`;
}

// 가리기 상태에서 카드를 누르면 그 카드만 보기
function bindPeek(list) {
  list.addEventListener('click', e => {
    const card = e.target.closest('.word');
    if (card && hideMode && !e.target.closest('[data-speak]')) card.classList.toggle('peek');
  });
}

function renderWords(dayNo) {
  const days = wordDays();
  if (dayNo) return renderWordDay(days, dayNo);
  setTitle('단어');
  if (!days.length) { view.innerHTML = `<div class="card empty"><span class="big">📚</span>아직 단어가 없어요</div>`; return; }
  view.innerHTML = `
    <div class="tools">
      <input type="search" id="wq" placeholder="단어나 뜻으로 검색" value="${esc(wordQuery)}" autocomplete="off">
    </div>
    <div id="wbody"></div>`;
  const body = $('#wbody');
  const draw = () => {
    const q = wordQuery.trim().toLowerCase();
    if (q) {
      const hits = days.flatMap(d => d.items.filter(w => [w.word, w.meaning, w.example, w.exampleKo, w.note]
        .some(f => (f || '').toLowerCase().includes(q))).map(w => ({ w, day: d.day })));
      body.innerHTML = hits.length
        ? hits.map(h => `<a class="group-title day-link" href="#words/${h.day}">Day ${h.day} ›</a>${wordCard(h.w)}`).join('')
        : `<div class="empty">검색 결과가 없어요</div>`;
      return;
    }
    const done = wordsDone();
    body.innerHTML = `
      <p class="muted small" style="margin:2px 4px 10px">단어가 20개씩 하루치(Day)로 나뉘어 있어요. 다 외운 Day는 ✓를 눌러 두면 홈의 <b>오늘의 단어</b>에 복습으로 나와요. <b>✓ ${done.size}/${days.length} Day</b></p>
      <div id="wdays">${days.map(d => `
        <a class="card dialog-item day-card ${done.has(d.day) ? 'done' : ''}" href="#words/${d.day}">
          <div class="day">Day<b>${d.day}</b></div>
          <div class="grow">
            <h3>${d.items.slice(0, 3).map(w => esc(w.word)).join(' · ')}</h3>
            <div class="meta">${d.items.length < WORDS_PER_DAY ? `<span class="speak-progress">채우는 중 ${d.items.length}/${WORDS_PER_DAY}</span>` : `${d.items.length}단어`}${done.has(d.day) ? ' · <span class="spk-done-tag">외움</span>' : ''}</div>
          </div>
          ${dayCheckBtn(d.day, done.has(d.day))}
        </a>`).join('')}</div>`;
    $('#wdays').addEventListener('click', e => {
      const btn = e.target.closest('.day-check'); if (!btn) return;
      e.preventDefault(); e.stopPropagation();
      const on = toggleDone(WORDS_DONE_KEY, Number(btn.dataset.day));
      toast(on ? `Day ${btn.dataset.day}를 외웠어요! 홈에서 복습할 수 있어요` : `Day ${btn.dataset.day} 체크를 풀었어요`);
      const y = window.scrollY; draw(); window.scrollTo(0, y);
    });
  };
  draw();
  bindPeek(body);
  $('#wq').addEventListener('input', e => { wordQuery = e.target.value; draw(); });
}

function renderWordDay(days, dayNo) {
  const d = days.find(x => x.day === dayNo);
  if (!d) { location.hash = '#words'; return; }
  setTitle(`단어 Day ${d.day}`);
  const prev = days.find(x => x.day === d.day - 1), next = days.find(x => x.day === d.day + 1);
  view.innerHTML = `
    <div class="row-between" style="margin:2px 4px 10px">
      <span class="muted small">${d.items.length}단어${d.items.length < WORDS_PER_DAY ? ` · 채우는 중 ${d.items.length}/${WORDS_PER_DAY}` : ''}</span>
      <span class="spk-top-btns">${dayCheckBtn(d.day, wordsDone().has(d.day))}</span>
    </div>
    <div class="home-tools" id="hide-tools">${hideBtns()}</div>
    <div id="list" class="${hideClass()}">${d.items.map(wordCard).join('')}</div>
    <div class="pager">
      ${prev ? `<a class="card" href="#words/${prev.day}"><span class="muted small">‹ 이전</span><b>Day ${prev.day}</b></a>` : '<span></span>'}
      ${next ? `<a class="card right" href="#words/${next.day}"><span class="muted small">다음 ›</span><b>Day ${next.day}</b></a>` : '<span></span>'}
    </div>`;
  const list = $('#list');
  bindPeek(list);
  $('.spk-top-btns .day-check').addEventListener('click', e => {
    const btn = e.currentTarget;
    const on = toggleDone(WORDS_DONE_KEY, d.day);
    btn.classList.toggle('on', on); btn.setAttribute('aria-pressed', String(on));
    toast(on ? `Day ${d.day}를 외웠어요! 홈에서 복습할 수 있어요` : `Day ${d.day} 체크를 풀었어요`);
  });
  bindHide($('#hide-tools'), list);
}

/* ---------- 스피킹 ----------
   data.js speaking 문장을 순서대로 10개씩 묶어 Day 1, Day 2 … 로 보여줘요.
   한글을 먼저 보고 말해 본 뒤, 누르면 영어 + 단어 + 동사 변화 + 문법이 펼쳐져요. */
const speaking = C.speaking || [];
const SPEAK_PER_DAY = 10;
const SPEAK_DONE_KEY = 'my-english-speak-done';
const speakDone = () => doneSet(SPEAK_DONE_KEY);
const toggleSpeakDone = day => toggleDone(SPEAK_DONE_KEY, day);
const speakCheckBtn = (day, on) => `<button class="check spk-check ${on ? 'on' : ''}" data-day="${day}" aria-pressed="${on}" aria-label="Day ${day} 외웠어요">✓</button>`;
const speakDays = () => {
  const days = [];
  for (let i = 0; i < speaking.length; i += SPEAK_PER_DAY) days.push({ day: days.length + 1, items: speaking.slice(i, i + SPEAK_PER_DAY) });
  return days;
};

function renderSpeaking(dayNo) {
  const days = speakDays();
  if (dayNo) return renderSpeakDay(days, dayNo);
  setTitle('스피킹');
  if (!days.length) {
    view.innerHTML = `<div class="card empty"><span class="big">🗣️</span>아직 문장이 없어요<br><span class="small">문장을 보내 주시면 10개씩 Day로 정리돼요</span></div>`;
    return;
  }
  const done = speakDone();
  view.innerHTML = `
    <p class="muted small" style="margin:2px 4px 10px">보내 준 문장이 10개씩 모이면 하루치(Day)가 돼요. 다 외운 Day는 ✓를 눌러 두면 홈의 <b>오늘의 질문</b>에 복습으로 나와요.</p>
    <div id="spk-days">${days.map(d => `
      <a class="card dialog-item spk-day ${done.has(d.day) ? 'done' : ''}" href="#speaking/${d.day}">
        <div class="day">Day<b>${d.day}</b></div>
        <div class="grow">
          <h3>${esc(d.items[0].ko)}</h3>
          <div class="meta">${d.items.length < SPEAK_PER_DAY ? `<span class="speak-progress">채우는 중 ${d.items.length}/${SPEAK_PER_DAY}</span>` : `${d.items.length}문장`}${done.has(d.day) ? ' · <span class="spk-done-tag">외움</span>' : ''}</div>
        </div>
        ${speakCheckBtn(d.day, done.has(d.day))}
      </a>`).join('')}</div>`;
  $('#spk-days').addEventListener('click', e => {
    const btn = e.target.closest('.spk-check'); if (!btn) return;
    e.preventDefault(); e.stopPropagation();
    const on = toggleSpeakDone(Number(btn.dataset.day));
    toast(on ? `Day ${btn.dataset.day}를 외웠어요! 홈에서 복습할 수 있어요` : `Day ${btn.dataset.day} 체크를 풀었어요`);
    renderSpeaking();
  });
}

// 문장 하나의 분석 내용: 단어 · 동사 변화 · 문장 구조 · 문법 포인트 (스피킹과 Dialog 문장 분석이 같이 써요)
function grammarBody(x) {
  const words = x.words || [], verbs = x.verbs || [], grammar = x.grammar || [], parts = x.parts || [];
  return `
        ${words.length ? `
          <div class="spk-label">📖 단어 · 표현</div>
          <ul class="spk-words">${words.map(([w, m]) => `<li><b>${esc(w)}</b><span>${esc(m)}</span></li>`).join('')}</ul>` : ''}
        ${verbs.length ? `
          <div class="spk-label">⏱️ 동사 변화 (과거 · 현재 · 과거분사)</div>
          <div class="spk-table-wrap"><table class="spk-verbs">
            <thead><tr><th>동사</th><th>과거</th><th>현재</th><th>과거분사</th></tr></thead>
            <tbody>${verbs.map(v => `<tr><th>${esc(v.v)}</th><td>${esc(v.past)}</td><td>${esc(v.present)}</td><td>${esc(v.pp)}</td></tr>`).join('')}</tbody>
          </table></div>` : ''}
        ${parts.length ? `
          <div class="spk-label">🧩 문장 구조${x.form ? ` · <span class="spk-form">${esc(x.form)}</span>` : ''}</div>
          <div class="spk-parts">${parts.map(([t, r, d]) => `<span class="spk-part r-${esc(r)}"><span class="pt">${esc(t)}</span><span class="pr"><b>${esc(r)}</b> ${esc(d || '')}</span></span>`).join('')}</div>
          ${x.literal ? `<div class="spk-literal"><b>직역</b> ${esc(x.literal)}</div>` : ''}` : ''}
        ${grammar.length ? `
          <div class="spk-label">✏️ 문법 포인트</div>
          <div class="spk-grammar">${grammar.map(g => `<div class="spk-g"><b>${esc(g.t)}</b><p>${esc(g.d)}</p></div>`).join('')}</div>` : ''}`;
}

function speakItem(x, i) {
  return `
    <div class="card spk" data-i="${i}">
      <div class="spk-ko" role="button" tabindex="0" aria-expanded="false"><span class="sent-no">${i + 1}</span><span class="grow">${esc(x.ko)}</span><span class="spk-arrow">›</span></div>
      <div class="spk-body">
        <div class="row-between spk-en"><div class="en grow">${esc(x.en)}</div>${speakBtn(x.en)}</div>
        ${grammarBody(x)}
      </div>
    </div>`;
}

// Dialog 문장 분석: 영어 문장을 누르면 해석 + 구조 + 문법
function analysisItem(x, i) {
  return `
    <div class="card spk anal" data-i="${i}">
      <div class="spk-ko" role="button" tabindex="0" aria-expanded="false"><span class="sent-no">${i + 1}</span><span class="grow anal-en">${esc(x.en)}</span><span class="spk-arrow">›</span></div>
      <div class="spk-body">
        <div class="row-between spk-en"><div class="grow anal-ko">${esc(x.ko)}</div>${speakBtn(x.en)}</div>
        ${grammarBody(x)}
      </div>
    </div>`;
}

// 펼치기/접기 (스피킹 Day · Dialog 문장 분석 공통)
function bindFold(list, allBtn) {
  const toggle = (card, on) => { card.classList.toggle('open', on); card.querySelector('.spk-ko').setAttribute('aria-expanded', String(card.classList.contains('open'))); };
  list.addEventListener('click', e => {
    if (e.target.closest('.speak')) return;
    const head = e.target.closest('.spk-ko'); if (!head) return;
    toggle(head.closest('.spk'));
  });
  list.addEventListener('keydown', e => {
    const head = e.target.closest('.spk-ko');
    if (head && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggle(head.closest('.spk')); }
  });
  allBtn?.addEventListener('click', e => {
    const cards = $$('.spk', list);
    const open = !cards.every(c => c.classList.contains('open'));
    cards.forEach(c => toggle(c, open));
    e.currentTarget.textContent = open ? '모두 접기' : '모두 펼치기';
  });
}

function renderSpeakDay(days, dayNo) {
  const d = days.find(x => x.day === dayNo);
  if (!d) { location.hash = '#speaking'; return; }
  setTitle(`스피킹 Day ${d.day}`);
  const prev = days.find(x => x.day === d.day - 1), next = days.find(x => x.day === d.day + 1);
  view.innerHTML = `
    <div class="row-between" style="margin:2px 4px 10px">
      <span class="muted small">한글을 보고 영어로 말한 뒤 눌러서 확인${d.items.length < SPEAK_PER_DAY ? ` · 채우는 중 ${d.items.length}/${SPEAK_PER_DAY}` : ''}</span>
      <span class="spk-top-btns">${speakCheckBtn(d.day, speakDone().has(d.day))}<button class="chip" id="spk-all">모두 펼치기</button></span>
    </div>
    <div id="spk-list">${d.items.map(speakItem).join('')}</div>
    <div class="pager">
      ${prev ? `<a class="card" href="#speaking/${prev.day}"><span class="muted small">‹ 이전</span><b>Day ${prev.day}</b></a>` : '<span></span>'}
      ${next ? `<a class="card right" href="#speaking/${next.day}"><span class="muted small">다음 ›</span><b>Day ${next.day}</b></a>` : '<span></span>'}
    </div>`;
  $('.spk-top-btns .spk-check').addEventListener('click', e => {
    const btn = e.currentTarget;
    const on = toggleSpeakDone(d.day);
    btn.classList.toggle('on', on); btn.setAttribute('aria-pressed', String(on));
    toast(on ? `Day ${d.day}를 외웠어요! 홈에서 복습할 수 있어요` : `Day ${d.day} 체크를 풀었어요`);
  });
  bindFold($('#spk-list'), $('#spk-all'));
}

// Dialog 본문에서 표현 강조
function highlight(text, phrases) {
  let html = esc(text);
  const list = phrases.map(p => esc(p)).filter(Boolean).sort((a, b) => b.length - a.length);
  if (!list.length) return html;
  const re = new RegExp(`(${list.map(escRe).join('|')})`, 'gi');
  return html.replace(re, '<mark>$1</mark>');
}

const inlineCode = t => esc(t).replace(/`([^`]+)`/g, '<code>$1</code>');

/* ---------- Dialog ----------
   메신저처럼 말풍선으로 보여주고, 한쪽 역할을 가려서 말하기 연습을 할 수 있어요. */
function dialogCard(d) {
  return `
    <a class="card dialog-item" href="#dialog/${encodeURIComponent(d.id)}">
      ${d.day ? `<div class="day">Day<b>${d.day}</b></div>` : ''}
      <div class="grow">
        <h3>${esc(d.key || d.title)}</h3>
        ${d.keyMeaning ? `<div class="km">${esc(d.keyMeaning)}</div>` : ''}
        <div class="meta">${esc(d.key ? d.title : (d.situation || prettyDate(d.date)))}</div>
      </div>
    </a>`;
}

// Day 순서 (Day 번호가 없으면 날짜순)
const dialogOrder = () => [...dialogs].sort((a, b) => (a.day || 1e9) - (b.day || 1e9) || (a.date || '').localeCompare(b.date || ''));
let dialogQuery = '';

// Dialog 탭 위 [Dialog | 내 영작] 전환
function dialogSeg(mode) {
  const myCount = myWritingEntries().length;
  return `<div class="seg seg-2" role="tablist">
    <a href="#dialogs" role="tab" aria-selected="${mode === 'list'}" class="${mode === 'list' ? 'on' : ''}">Dialog <b>${dialogs.length}</b></a>
    <a href="#dialogs/mine" role="tab" aria-selected="${mode === 'mine'}" class="${mode === 'mine' ? 'on' : ''}">내 영작 <b>${myCount}</b></a>
  </div>`;
}

function renderDialogs(mode = 'list') { // 목록은 최신 Day가 위로 (내림차순)
  setTitle('Dialog');
  if (mode === 'mine') return renderMyWriting();
  if (!dialogs.length) {
    view.innerHTML = `<div class="tools">${dialogSeg(mode)}</div><div class="empty"><span class="big">💬</span>아직 Dialog가 없어요<br><span class="small">대화문을 보내 주시면 여기에 정리돼요</span></div>`;
    return;
  }
  view.innerHTML = `
    <div class="tools">${dialogSeg(mode)}<input type="search" id="dq" placeholder="표현이나 문장으로 검색 (예: make sure)" value="${esc(dialogQuery)}" autocomplete="off"></div>
    <div id="dlist"></div>`;
  const draw = () => {
    const q = dialogQuery.trim().toLowerCase().replace(/'/g, '’');
    const items = dialogOrder().reverse().filter(d => !q || [d.key, d.keyMeaning, d.title, d.situation, ...(d.lines || []).flatMap(l => [l.en, l.ko])]
      .some(f => (f || '').toLowerCase().includes(q)));
    $('#dlist').innerHTML = items.length ? items.map(dialogCard).join('') : `<div class="empty">검색 결과가 없어요</div>`;
  };
  draw();
  $('#dq').addEventListener('input', e => { dialogQuery = e.target.value; draw(); });
}

// 내 영작: 홈에서 쓴 답이 날짜별로 쌓여요 (최신 날짜가 위로)
function myWritingEntries() {
  return Object.entries(writingLog())
    .map(([key, e]) => ({ key, ...e, c: writing.find(c => c.id === e.id) }))
    .filter(e => e.c && e.mine && e.mine.trim())
    .sort((a, b) => b.date.localeCompare(a.date) || (b.ts || 0) - (a.ts || 0));
}

function renderMyWriting() {
  const entries = myWritingEntries();
  const groups = {};
  entries.forEach(e => (groups[e.date] ||= []).push(e));
  view.innerHTML = `<div class="tools">${dialogSeg('mine')}</div>` + (entries.length
    ? Object.keys(groups).map(date => `
      <div class="group-title">${prettyDate(date)} · ${groups[date].length}문장</div>
      <div class="card vlist">${groups[date].map(e => {
        const d = dialogs.find(x => x.day === e.c.day);
        return `
        <div class="vrow mine-item" data-key="${esc(e.key)}">
          <div class="vhead-row"><div class="mine-ko grow">${esc(e.c.ko)}</div><button class="video-del" data-del aria-label="이 영작 삭제">✕</button></div>
          <div class="comp-label">내 답</div>
          <div class="mine-text">${esc(e.mine)}</div>
          <div class="comp-label">모범 답안</div>
          <div class="row-between"><div class="en grow">${esc(e.c.en)}</div>${speakBtn(e.c.en)}</div>
          <button class="chip mine-toggle">비교 · 설명 보기</button>
          <div class="mine-more">
            ${compareHtml(e.mine, e.c.en)}
            ${(e.c.tips || []).length ? `<div class="comp-label">알아 둘 것</div><ul class="note-subs comp-tips">${e.c.tips.map(t => `<li>${inlineCode(t)}</li>`).join('')}</ul>` : ''}
            ${d ? `<a class="sent-src" href="#dialog/${encodeURIComponent(d.id)}">Day ${d.day} · ${esc(d.key || '')} 복습하기 ›</a>` : ''}
          </div>
        </div>`;
      }).join('')}</div>`).join('')
    : `<div class="empty"><span class="big">✍️</span>아직 저장된 영작이 없어요<br><span class="small">홈의 오늘의 영작에서 영어로 쓰면 여기에 날짜별로 쌓여요</span><br><a class="small" href="#home" style="color:var(--primary)">오늘의 영작 하러 가기 ›</a></div>`);

  view.addEventListener('click', onMyWritingClick);
}
function onMyWritingClick(e) {
  if (!location.hash.startsWith('#dialogs/mine')) { view.removeEventListener('click', onMyWritingClick); return; }
  const item = e.target.closest('.mine-item'); if (!item) return;
  if (e.target.closest('[data-del]')) {
    if (!confirm('이 영작을 삭제할까요?')) return;
    const log = writingLog(); delete log[item.dataset.key]; writeJSON(WRITE_LOG_KEY, log);
    view.removeEventListener('click', onMyWritingClick);
    const y = window.scrollY; renderMyWriting(); window.scrollTo(0, y); toast('삭제했어요');
    return;
  }
  const btn = e.target.closest('.mine-toggle'); if (!btn) return;
  const open = item.classList.toggle('open');
  btn.textContent = open ? '접기' : '비교 · 설명 보기';
}

let dlgShowKo = true;
let dlgHide = ''; // 가릴 화자 이름 ('' = 모두 보기)

function renderDialog(id) {
  const d = dialogs.find(x => x.id === id);
  if (!d) { setTitle('Dialog'); view.innerHTML = `<div class="empty"><span class="big">🔍</span>Dialog를 찾을 수 없어요<br><a class="small" href="#dialogs" style="color:var(--primary)">목록으로 ›</a></div>`; return; }
  setTitle(d.day ? `Day ${d.day}` : d.title);
  const lines = d.lines || [];
  const exprs = d.expressions || [];
  const marks = d.marks || exprs.map(e => e.phrase);
  const order = dialogOrder();
  const at = order.indexOf(d);
  const prev = order[at - 1], next = order[at + 1];
  const speakers = [...new Set(lines.map(l => l.speaker).filter(Boolean))];
  if (dlgHide && !speakers.includes(dlgHide)) dlgHide = '';
  const hasKo = lines.some(l => l.ko);
  const wide = speakers.some(sp => sp.length > 2) ? 'wide' : '';
  const whoW = Math.max(26, ...speakers.map(sp => Math.ceil(sp.length * 9.5))); // 가장 긴 이름에 맞춰 줄 맞춤
  const fullText = lines.map(l => l.en).join(' ');

  view.innerHTML = `
    <div class="card script-top">
      ${d.day ? `<div class="pill">Day ${d.day}</div>` : ''}
      <h2 style="margin-top:6px">${esc(d.key || d.title)}</h2>
      ${d.keyMeaning ? `<div class="km">${esc(d.keyMeaning)}</div>` : ''}
      <div class="meta" style="margin-top:6px">${[d.key ? d.title : '', d.situation].filter(Boolean).map(esc).join(' · ')}</div>
      ${d.summary ? `<p>${esc(d.summary)}</p>` : ''}
      <div class="toggle-row" style="flex-wrap:wrap">
        ${hasKo ? `<button class="chip ${dlgShowKo ? 'on' : ''}" id="dk">해석 보기</button>` : ''}
        <button class="chip" data-speak="${esc(fullText)}">🔊 전체 듣기</button>
      </div>
      ${speakers.length > 1 ? `
        <div class="muted small" style="margin:8px 2px 6px;font-weight:700">🎭 역할 연습 — 가릴 사람을 고르고, 먼저 말해 본 뒤 눌러서 확인하세요</div>
        <div class="chip-row" id="roles">
          <button class="chip ${!dlgHide ? 'on' : ''}" data-role="">모두 보기</button>
          ${speakers.map(sp => `<button class="chip ${dlgHide === sp ? 'on' : ''}" data-role="${esc(sp)}">${esc(sp)} 가리기</button>`).join('')}
        </div>` : ''}
    </div>

    <div class="section-title">Dialog</div>
    <div class="card dlg ${wide}" style="--who-w:${whoW}px" id="chat">
      ${lines.map(l => {
        const alt = speakers.indexOf(l.speaker) % 2 === 1;
        const hidden = dlgHide && l.speaker === dlgHide;
        return `
        <div class="dlg-line ${hidden ? 'masked' : ''}">
          <span class="who ${alt ? 'alt' : ''}">${esc(l.speaker || '')}</span>
          <div class="en">${highlight(l.en || '', marks)}</div>
          ${speakBtn(l.en || '')}
        </div>`;
      }).join('')}
    </div>

    ${hasKo ? `
      <div class="section-title" id="ko-title" ${dlgShowKo ? '' : 'hidden'}>해석</div>
      <div class="card dlg ko-block ${wide}" style="--who-w:${whoW}px" id="ko-block" ${dlgShowKo ? '' : 'hidden'}>
        ${lines.map(l => `
          <div class="dlg-line">
            <span class="who ${speakers.indexOf(l.speaker) % 2 === 1 ? 'alt' : ''}">${esc(l.speaker || '')}</span>
            <div class="ko">${esc(l.ko || '')}</div>
          </div>`).join('')}
      </div>` : ''}

    ${exprs.length ? `
      <div class="section-title">핵심 표현 <small>${exprs.length}개</small></div>
      <div class="card">${exprs.map(e => `<div class="expr"><b>${esc(e.phrase)}</b><span>${esc(e.meaning)}</span></div>`).join('')}</div>` : ''}

    ${(d.extras || []).length ? `
      <div class="section-title">추가 예문</div>
      <div class="card">${d.extras.map(x => `
        <div class="extra"><div class="row-between"><div class="grow"><div class="en">${highlight(x.en, marks)}</div>${x.ko ? `<div class="ko">${esc(x.ko)}</div>` : ''}</div>${speakBtn(x.en)}</div></div>`).join('')}</div>` : ''}

    ${(d.analysis || []).length ? `
      <div class="section-title row-between"><span>🔍 문장별 문법 분석 <small>문장을 누르면 펼쳐져요</small></span><button class="chip" id="anal-all">모두 펼치기</button></div>
      <div id="anal-list">${d.analysis.map(analysisItem).join('')}</div>` : ''}

    ${(d.notes || []).length ? `
      <div class="section-title">📐 문법 노트</div>
      <div class="card vlist">${d.notes.map(n => `
        <div class="vrow">
          <div class="vhead"><span class="vw">${esc(n.point)}</span></div>
          <div class="note-body">${inlineCode(n.explain)}</div>
          ${(n.subs || []).length ? `<ul class="note-subs">${n.subs.map(x => `<li>${inlineCode(x)}</li>`).join('')}</ul>` : ''}
        </div>`).join('')}</div>` : ''}

    ${(d.questions || []).length ? `
      <div class="section-title">💭 생각해 볼 질문 <small>먼저 영어로 답해 보세요</small></div>
      <div class="card vlist" id="dq-list">${d.questions.map((q, i) => `
        <div class="vrow qa">
          <div class="vhead-row"><div class="qa-q grow"><span class="sent-no">${i + 1}</span><span>${esc(q.q)}</span></div>${speakBtn(q.q)}</div>
          <button class="chip qa-toggle">예시 답 보기</button>
          <div class="qa-a">
            <div class="row-between"><div class="en grow">${esc(q.answer)}</div>${speakBtn(q.answer)}</div>
            ${q.answerKo ? `<div class="ko">${esc(q.answerKo)}</div>` : ''}
          </div>
        </div>`).join('')}</div>` : ''}

    ${prev || next ? `
      <div class="pager">
        ${prev ? `<a class="card" href="#dialog/${encodeURIComponent(prev.id)}"><span class="muted small">‹ 이전</span><b>${prev.day ? `Day ${prev.day} · ` : ''}${esc(prev.key || prev.title)}</b></a>` : '<span></span>'}
        ${next ? `<a class="card right" href="#dialog/${encodeURIComponent(next.id)}"><span class="muted small">다음 ›</span><b>${next.day ? `Day ${next.day} · ` : ''}${esc(next.key || next.title)}</b></a>` : '<span></span>'}
      </div>` : ''}`;

  $('#dk')?.addEventListener('click', e => {
    dlgShowKo = !dlgShowKo;
    e.target.classList.toggle('on', dlgShowKo);
    $('#ko-title').hidden = $('#ko-block').hidden = !dlgShowKo;
  });
  $('#roles')?.addEventListener('click', e => {
    const c = e.target.closest('[data-role]'); if (!c) return;
    dlgHide = c.dataset.role;
    const y = window.scrollY;
    renderDialog(id);
    window.scrollTo(0, y);
  });
  // 가린 말풍선을 누르면 그 줄만 보기
  $('#chat').addEventListener('click', e => {
    const m = e.target.closest('.dlg-line.masked, .dlg-line.peek');
    if (m && !e.target.closest('[data-speak]')) { m.classList.toggle('masked'); m.classList.toggle('peek'); }
  });
  if ($('#anal-list')) bindFold($('#anal-list'), $('#anal-all'));
  // 생각해 볼 질문: 예시 답 펼치기
  $('#dq-list')?.addEventListener('click', e => {
    const btn = e.target.closest('.qa-toggle'); if (!btn) return;
    const open = btn.closest('.qa').classList.toggle('open');
    btn.textContent = open ? '접기' : '예시 답 보기';
  });
}

/* ---------- 일기 ----------
   일기와 첨삭 결과는 이 기기의 브라우저에 저장됩니다.
   첨삭은 요청문을 복사해 Claude에 붙여 넣고, 받은 답을 다시 붙여 넣는 방식이에요. */
const DIARY_KEY = 'my-english-diaries';
const DRAFT_KEY = 'my-english-diary-draft';
let diaries = readJSON(DIARY_KEY, []);
let diaryId = null; // 지금 보고 있는 일기 (null이면 새 일기)
const saveDiaries = () => writeJSON(DIARY_KEY, diaries);

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function correctionPrompt(text) {
  return `You are my English tutor. I'm a Korean learner of English. Please correct my English diary below.

Reply ONLY in this exact format. Keep the [SECTION] labels exactly as written, and write the explanations in Korean.

[CORRECTED]
(my whole diary rewritten in natural English, keeping my meaning and tone)

[MISTAKES]
- (my original phrase) → (corrected phrase) :: (short explanation in Korean)

[EXPRESSIONS]
- (useful natural English expression related to my diary) :: (meaning in Korean)

[COMMENT]
(one or two encouraging sentences in Korean)

---
My diary:
${text}`;
}

// Claude 답변을 섹션별로 나누기. 형식이 조금 달라도(마크다운 굵게, 코드 블록 등) 최대한 읽어냄
function parseCorrection(raw) {
  const re = /^[\s*#>`_]*\[(CORRECTED|MISTAKES|EXPRESSIONS|COMMENT)\][\s*`_:]*$/gim;
  const marks = [...raw.matchAll(re)];
  if (!marks.length) return null;
  const out = {};
  marks.forEach((m, i) => {
    const end = i + 1 < marks.length ? marks[i + 1].index : raw.length;
    out[m[1].toUpperCase()] = raw.slice(m.index + m[0].length, end).replace(/^`{3}.*$/gm, '').trim();
  });
  const items = txt => (txt || '').split('\n')
    .map(l => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim())
    .filter(Boolean)
    .map(l => {
      const [a, ...b] = l.split('::');
      return { left: a.trim().replace(/\*\*/g, ''), right: b.join('::').trim() };
    });
  return {
    corrected: (out.CORRECTED || '').replace(/\*\*/g, ''),
    mistakes: items(out.MISTAKES).map(({ left, right }) => {
      const [from, ...to] = left.split(/\s*(?:→|->|=>)\s*/);
      return { from: from.replace(/^["“]|["”]$/g, ''), to: to.join(' → ').replace(/^["“]|["”]$/g, ''), why: right };
    }),
    expressions: items(out.EXPRESSIONS).map(({ left, right }) => ({ phrase: left, meaning: right })),
    comment: out.COMMENT || '',
  };
}

// 단어 단위 비교(LCS)로 고친 부분 표시
function diffHtml(a, b) {
  const A = a.split(/(\s+)/).filter(Boolean), B = b.split(/(\s+)/).filter(Boolean);
  if (A.length * B.length > 4e6) return esc(b);
  const n = A.length, m = B.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
    dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out = [];
  const push = (kind, t) => { const last = out[out.length - 1]; if (last && last.kind === kind) last.t += t; else out.push({ kind, t }); };
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (A[i] === B[j]) { push('same', A[i]); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) push('del', A[i++]);
    else push('ins', B[j++]);
  }
  while (i < n) push('del', A[i++]);
  while (j < m) push('ins', B[j++]);
  return out.map(p => p.kind === 'same' ? esc(p.t)
    : p.t.trim() ? `<${p.kind}>${esc(p.t)}</${p.kind}>` : (p.kind === 'ins' ? esc(p.t) : '')).join('');
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy'); ta.remove(); return ok;
  }
}

let toastTimer;
function toast(msg) {
  let t = $('#toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}

function resultHtml(text, raw) {
  const r = parseCorrection(raw);
  if (!r) return `
    <div class="section-title">첨삭 결과</div>
    <div class="card"><p class="muted small" style="margin:0 0 8px">정해진 형식이 아니라서 받은 내용을 그대로 보여드려요.</p><div class="prose">${esc(raw)}</div></div>`;
  return `
    ${r.corrected ? `
      <div class="section-title">바뀐 부분 <small><del>지운 곳</del> <ins>고친 곳</ins></small></div>
      <div class="card diff">${diffHtml(text, r.corrected)}</div>
      <div class="section-title">고친 글</div>
      <div class="card"><div class="row-between"><div class="prose grow">${esc(r.corrected)}</div>${speakBtn(r.corrected)}</div></div>` : ''}
    ${r.mistakes.length ? `
      <div class="section-title">고친 이유 <small>${r.mistakes.length}개</small></div>
      <div class="card">${r.mistakes.map(m => `
        <div class="mistake">
          <div><span class="from">${esc(m.from)}</span>${m.to ? ` → <span class="to">${esc(m.to)}</span>` : ''}</div>
          ${m.why ? `<div class="why">${esc(m.why)}</div>` : ''}
        </div>`).join('')}</div>` : ''}
    ${r.expressions.length ? `
      <div class="section-title">배울 표현</div>
      <div class="card">${r.expressions.map(e => `<div class="expr"><b>${esc(e.phrase)}</b><span>${esc(e.meaning)}</span></div>`).join('')}</div>` : ''}
    ${r.comment ? `<div class="card comment">💬 ${esc(r.comment)}</div>` : ''}`;
}

function renderDiary() {
  setTitle('일기');
  const cur = diaries.find(d => d.id === diaryId);
  if (!cur) diaryId = null;
  const draft = readJSON(DRAFT_KEY, {});
  const text = cur ? cur.text : (draft.text || '');
  const raw = cur ? (cur.result || '') : (draft.result || '');
  const date = cur ? cur.date : todayKey();
  const past = [...diaries].sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt - a.updatedAt);

  view.innerHTML = `
    <div class="card">
      <div class="row-between" style="margin-bottom:8px">
        <b>${cur ? prettyDate(date) + ' 일기' : '✍️ 오늘의 영어 일기'}</b>
        ${cur ? `<button class="chip" id="new-diary">＋ 새 일기</button>` : `<span class="muted small">${prettyDate(date)}</span>`}
      </div>
      <textarea id="d-text" rows="7" placeholder="Today I ...&#10;&#10;짧아도 괜찮아요. 오늘 있었던 일을 영어로 써 보세요." autocapitalize="sentences" spellcheck="false">${esc(text)}</textarea>
      <div class="muted small" id="d-count" style="text-align:right;margin:4px 2px 10px"></div>
      <button class="btn primary block" id="d-copy">📋 첨삭 요청문 복사</button>
      <a class="btn block" href="https://claude.ai/new" target="_blank" rel="noopener" style="margin-top:8px">Claude 열기 ↗</a>
      <p class="muted small" style="margin:10px 2px 0">복사한 요청문을 Claude에 붙여 넣고, 받은 답변을 <b>전부 복사</b>해서 아래 칸에 붙여 넣어 주세요.</p>
    </div>

    <div class="card">
      <b>첨삭 결과 붙여넣기</b>
      <textarea id="d-result" rows="4" placeholder="Claude 답변을 여기에 붙여 넣으세요" style="margin-top:8px">${esc(raw)}</textarea>
      <div class="row" style="margin-top:10px">
        ${cur ? `<button class="btn bad" id="d-del">삭제</button>` : ''}
        <button class="btn primary grow" id="d-show">첨삭 결과 보기</button>
      </div>
    </div>

    <div id="d-out">${text && raw ? resultHtml(text, raw) : ''}</div>

    ${past.length ? `
      <div class="section-title">지난 일기 <small>${past.length}개</small></div>
      ${past.map(d => `
        <button class="card diary-item ${d.id === diaryId ? 'on' : ''}" data-diary="${d.id}">
          <div class="row-between"><b>${prettyDate(d.date)}</b><span class="tag ${d.result ? 'done' : ''}">${d.result ? '첨삭 완료' : '첨삭 전'}</span></div>
          <p>${esc(d.text)}</p>
        </button>`).join('')}` : ''}`;

  const tText = $('#d-text'), tResult = $('#d-result');
  const count = () => {
    const w = tText.value.trim() ? tText.value.trim().split(/\s+/).length : 0;
    $('#d-count').textContent = `${w} words`;
  };
  count();
  // 새 일기는 쓰는 중에 임시 저장
  const saveDraft = () => { if (!diaryId) writeJSON(DRAFT_KEY, { text: tText.value, result: tResult.value }); };
  tText.addEventListener('input', () => { count(); saveDraft(); });
  tResult.addEventListener('input', saveDraft);

  $('#d-copy').onclick = async () => {
    const t = tText.value.trim();
    if (!t) { toast('먼저 일기를 써 주세요'); tText.focus(); return; }
    toast(await copyText(correctionPrompt(t)) ? '복사했어요! Claude에 붙여 넣으세요' : '복사에 실패했어요');
  };

  $('#d-show').onclick = () => {
    const t = tText.value.trim(), r = tResult.value.trim();
    if (!t) { toast('먼저 일기를 써 주세요'); tText.focus(); return; }
    if (!r) { toast('Claude 답변을 붙여 넣어 주세요'); tResult.focus(); return; }
    if (diaryId) {
      Object.assign(diaries.find(d => d.id === diaryId), { text: t, result: r, updatedAt: Date.now() });
    } else {
      diaryId = Date.now().toString(36);
      diaries.push({ id: diaryId, date: todayKey(), text: t, result: r, createdAt: Date.now(), updatedAt: Date.now() });
      writeJSON(DRAFT_KEY, {});
    }
    saveDiaries();
    renderDiary();
    $('#d-out').scrollIntoView({ behavior: 'smooth', block: 'start' });
    toast('저장했어요 ✍️');
  };

  $('#new-diary')?.addEventListener('click', () => { diaryId = null; renderDiary(); window.scrollTo(0, 0); });
  $('#d-del')?.addEventListener('click', () => {
    if (!confirm('이 일기를 삭제할까요?')) return;
    diaries = diaries.filter(d => d.id !== diaryId);
    diaryId = null;
    saveDiaries();
    renderDiary();
    toast('삭제했어요');
  });
  $$('[data-diary]').forEach(b => b.onclick = () => { diaryId = b.dataset.diary; renderDiary(); window.scrollTo(0, 0); });
}

route();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  // 새 버전이 올라오면 한 번 자동으로 새로고침해서 최신 내용을 보여줌
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController && !reloaded) { reloaded = true; location.reload(); }
  });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
    .then(reg => {
      reg.update();
      document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update(); });
      // 앱을 켜 둔 동안에도 5분마다 새 버전 확인
      setInterval(() => { if (!document.hidden) reg.update(); }, 5 * 60 * 1000);
    })
    .catch(() => {});
}
