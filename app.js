'use strict';
const APP_VERSION = 123; // sw.js の CACHE の番号とそろえる
// 成長ログ（第1段階）
// 記録はすべてこのスマホの中（IndexedDB）に保存する。外には送らない。

/* ---------- 保存（IndexedDB） ---------- */
const DB_NAME = 'seicho-log';
const KEYS = ['days', 'drinks', 'workouts', 'cardio', 'body', 'books', 'readLogs', 'engLogs', 'words', 'readQs', 'consults', 'treatments', 'labs', 'labTypes', 'cases', 'notes', 'noteCats', 'chores', 'papers', 'blog', 'biz', 'bigcases', 'labOrders', 'tools', 'reports', 'goals', 'mris', 'secret', 'settings'];
let db;
const S = {};

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 2);
    req.onupgradeneeded = () => {
      const d = req.result;
      if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
      if (!d.objectStoreNames.contains('photos')) d.createObjectStore('photos', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function dbGet(key) {
  return new Promise((resolve, reject) => {
    const r = db.transaction('kv').objectStore('kv').get(key);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
function dbPut(key, value) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('kv', 'readwrite');
    tx.objectStore('kv').put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
function save(key) {
  if (key === 'words') setTimeout(syncWordsToDrill, 0);
  return dbPut(key, S[key]).catch(() => toast('保存できませんでした'));
}

const DEFAULTS = {
  tools: [],
  mris: [],
  reports: [],
  goals: [],
  days: {},
  drinks: [],
  workouts: [],
  cardio: [],
  body: [],
  books: [
    { id: 'b1', title: '奔馬（豊饒の海 第2部）', genre: '小説', status: 'reading', progress: '' },
    { id: 'b2', title: '暁の寺（豊饒の海 第3部）', genre: '小説', status: 'want', progress: '' },
    { id: 'b3', title: '天人五衰（豊饒の海 第4部）', genre: '小説', status: 'want', progress: '' },
    { id: 'b4', title: 'Nexus（ハラリ）', genre: '洋書', status: 'reading', progress: '' },
  ],
  readLogs: [],
  engLogs: [],
  words: [],
  readQs: [],
  consults: [],
  treatments: [
    'ファイバーコア',
    'セラミックアンレー',
    'セラミッククラウン',
    'インプラント（単冠）',
    '抜歯即時インプラント（リカバリー）',
    '再生療法',
    'フルマウス',
    '全顎矯正（ワイヤー）',
    'マウスピース矯正',
    '部分矯正',
  ].map((name, i) => ({ id: 't' + i, name })),
  labs: [],
  labTypes: [
    { id: 'l0', name: 'プリント模型', steps: ['プリント', '仕上げ'] },
    { id: 'l1', name: '保定装置', steps: ['設計', 'プリント', '仕上げ'] },
    { id: 'l2', name: 'マウスピース矯正のマウスピース', steps: ['設計', 'プリント', '仕上げ'] },
    { id: 'l3', name: 'サージカルステント', steps: ['設計', 'プリント', '仕上げ'] },
    { id: 'l4', name: 'インハウススプリント', steps: ['設計', 'プリント', '仕上げ'] },
    { id: 'l5', name: 'コンサル用の資料作り', steps: ['写真・資料の準備', '資料作成', '見直し'] },
    { id: 'l6', name: 'インジェクションテクニックのトレー', steps: ['ワックスアップ', 'トレー作製', '注入口・仕上げ'] },
    { id: 'l7', name: 'モックアップ用の模型', steps: ['ワックスアップ・デザイン', 'プリント', '仕上げ'] },
  ],
  cases: [],
  notes: [],
  chores: [],
  papers: [],
  blog: [],
  biz: [],
  bigcases: [],
  labOrders: [],
  noteCats: ['破折器具の除去', 'スクリュー破折・緩み', 'ブラケット・装置の脱離', '補綴物の破損・脱離', '外科のトラブル', '材料・器具', '患者さんへの説明', 'その他'],
  secret: null,
  settings: { lastBackup: null, clinicDays: [1, 2, 3, 4, 5, 6] },
};

/* ---------- 定義 ---------- */
const DRINK_TYPES = ['ビール', 'ハイボール', 'レモンサワー', '日本酒', '焼酎', 'ワイン', 'その他'];
const MARKS = ['◎', '○', '△', '×'];
const AMOUNTS = ['ちょうどいい', '少し多い', '多すぎ'];
const DAWDLE = [['none', 'なし'], ['some', '少し'], ['lots', '多い']];
const SAVINGS = [['conbini', 'コンビニに行かなかった'], ['bottle', '水筒を持っていった'], ['bento', 'お弁当にした']];
// コンビニで寄付した回数（金額は記録しない）：S.days[日付].donate
const donateCount = (from, to) => Object.entries(S.days).filter(([d]) => d >= from && d <= to).reduce((a, [, r]) => a + (r.donate || 0), 0);
function donateLine(date) {
  const t = date;
  const yr = t.slice(0, 4);
  const all = donateCount('0000', '9999');
  return `今月${donateCount(t.slice(0, 8) + '01', t)}回・今年${donateCount(yr + '-01-01', yr + '-12-31')}回・これまで${all}回`;
}
const TEMPLATES = {
  sun: { name: '駒沢ジム（日曜・祝日 ＋Push）', place: 'gym', exercises: ['スクワット', 'ベンチプレス', 'オーバーヘッドプレス', 'インクラインベンチプレス', 'ディップス'] },
  tue: { name: '火曜 パーソナル（＋Pull）', place: 'gym', exercises: ['スクワット', 'ベンチプレス', 'デッドリフト', '懸垂', 'ラットプルダウン', 'アームカール'] },
  free: { name: 'ジム（自由）', place: 'gym', exercises: [] },
  cpush: { name: 'クリニック Push', place: 'clinic', ppl: 'push', exercises: ['ショルダープレス', 'サイドレイズ', '腕立て伏せ', 'フレンチプレス'] },
  cpull: { name: 'クリニック Pull', place: 'clinic', ppl: 'pull', exercises: ['斜め懸垂', 'ダンベルロウ', 'リアレイズ', 'ダンベルカール'] },
  clegs: { name: 'クリニック Legs', place: 'clinic', ppl: 'legs', exercises: ['ブルガリアンスクワット', 'ルーマニアンデッドリフト', 'カーフレイズ', 'アブローラー'] },
  crest: { name: 'クリニック 休養日（軽め）', place: 'clinic', rest: true, exercises: ['アブローラー', 'レッグレイズ', 'サイドレイズ'] },
};
const PPL = [['push', 'Push', '胸・肩・三頭'], ['pull', 'Pull', '背中・二頭'], ['legs', 'Legs', '脚・お尻']];
// 種目 → Push / Pull / Legs（腹筋などはどれにも入れない）
const EX_PPL = {
  ベンチプレス: 'push', インクラインベンチプレス: 'push', ダンベルプレス: 'push', 腕立て伏せ: 'push', 加重腕立て: 'push', ディップス: 'push',
  オーバーヘッドプレス: 'push', ショルダープレス: 'push', サイドレイズ: 'push', フレンチプレス: 'push',
  懸垂: 'pull', 斜め懸垂: 'pull', ラットプルダウン: 'pull', ダンベルロウ: 'pull', リアレイズ: 'pull', アームカール: 'pull', ダンベルカール: 'pull', デッドリフト: 'pull',
  スクワット: 'legs', ブルガリアンスクワット: 'legs', レッグプレス: 'legs', ルーマニアンデッドリフト: 'legs', カーフレイズ: 'legs',
};
function pplOf(name) {
  if (EX_PPL[name]) return EX_PPL[name];
  const p = partsOf(name)[0];
  return { 胸: 'push', 肩: 'push', 背中: 'pull', 脚: 'legs' }[p] || null;
}
// その週の Push / Pull / Legs のセット数
function weekPPL(ws) {
  const out = { push: 0, pull: 0, legs: 0 };
  for (const w of weekWorkouts(ws)) for (const e of w.exercises) {
    const k = pplOf(e.name);
    if (k) out[k] += e.sets.filter((s) => s.reps).length;
  }
  return out;
}
// クリニックの日のおすすめ：その週にいちばん少ないもの
function clinicPick(ws) {
  const c = weekPPL(ws);
  return ['pull', 'push', 'legs'].sort((a, b) => c[a] - c[b])[0];
}
// 週に何回やりたいか（ジムの高重量のメイン種目）
const LIFT_GOALS = [
  ['ベンチプレス', 2],
  ['スクワット', 2],
  ['デッドリフト', 1],
];
const placeOf = (w) => (w.tpl === 'clinic' ? 'clinic' : TEMPLATES[w.tpl]?.place || 'gym'); // 'clinic' は以前のメニュー
// その週に、その種目を1セット以上やった日数
// その週に、その種目を1セット以上やったトレーニングの回数（同じ日の2部練も別々に数える）
function liftDays(ws, name) {
  return weekWorkouts(ws).filter((w) => w.exercises.some((e) => e.name === name && e.sets.some((s) => s.reps))).length;
}
const EXTRA_EXERCISES = ['ダンベルプレス', 'ダンベルロウ', 'ショルダープレス', 'サイドレイズ', 'レッグプレス', '腕立て伏せ'];
const ENG_KINDS = [
  ['radio', 'ラジオ英会話', ['聞く']],
  ['video', '英語の動画・Netflix', ['聞く']],
  ['podcast', 'ポッドキャスト', ['聞く']],
  ['paper', '英語の論文', ['読む']],
  ['speak', '話す練習', ['話す']],
  ['write', '書く練習', ['書く']],
  ['other', 'その他', []],
];
const SKILLS = ['読む', '聞く', '話す', '書く'];
const GENRES_BASE = ['娘と共通', '教養', '小説', '児童書', '絵本', 'エッセイ', 'ビジネス・自己啓発', 'AI・テクノロジー', '歯科・医学', '歴史', '科学', '洋書', 'マンガ', 'そのほか'];
const GENRES = GENRES_BASE; // 前の呼び方のため
const allGenres = () => [...GENRES_BASE, ...(S.settings.extraGenres || [])];
// ジャンルは複数（b.genres）。前の記録の b.genre だけのものも読む
const bookGenres = (b) => (b?.genres && b.genres.length ? b.genres : [b?.genre].filter(Boolean));
const isYosho = (b) => bookGenres(b).includes('洋書');
// どこで読む本か：b.place = 'home'（家：娘たちと共通）/'clinic'（クリニック：教養）/なし
const PLACES = [['home', '🏠 家で'], ['clinic', '🏥 クリニックで'], ['', 'どちらでも']];
const bookPlace = (b) => b.place ?? (b.goalId || bookGenres(b).includes('娘と共通') ? 'home' : '');
const URGE_IDEAS = [
  '単語を3つ見直す（学び → 言葉）',
  '本を15分だけ読む',
  'アブローラーを1セット',
  '腕立て伏せを10回',
  'ラジオ英会話を1回分聞く',
  '今日の目標を見直す',
  '水を1杯飲んで、5分だけ散歩',
  '読む予定の記事を1本だけ開く',
];

/* ---------- 小道具 ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function ymd(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function parseYmd(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}
function addDays(s, n) {
  const d = parseYmd(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
}
const today = () => ymd(new Date());
const WD = ['日', '月', '火', '水', '木', '金', '土'];
function jpDate(s) {
  const d = parseYmd(s);
  return `${d.getMonth() + 1}/${d.getDate()}（${WD[d.getDay()]}）`;
}
function weekStart(s) {
  const d = parseYmd(s);
  const back = (d.getDay() + 6) % 7; // 月曜はじまり
  d.setDate(d.getDate() - back);
  return ymd(d);
}
const monthKey = (s) => s.slice(0, 7);
function minutesLabel(m) {
  if (m < 60) return `${m}分`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h}時間${m % 60}分` : `${h}時間`;
}

function toast(msg, ms = msg.includes('🏆') ? 4500 : 2200) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (t.hidden = true), ms);
}

function day(date) {
  if (!S.days[date]) S.days[date] = { saving: {} };
  return S.days[date];
}

function choicesHTML(name, options, current) {
  return `<div class="choices" data-choice="${name}">${options
    .map(([v, label]) => `<button type="button" class="choice${current === v ? ' on' : ''}" data-v="${esc(v)}">${esc(label)}</button>`)
    .join('')}</div>`;
}
// 選択ボタン：押すと選ばれ、もう一度押すと外れる
function bindChoices(root, name, onPick) {
  const box = $(`[data-choice="${name}"]`, root);
  if (!box) return;
  box.addEventListener('click', (e) => {
    const b = e.target.closest('.choice');
    if (!b) return;
    const wasOn = b.classList.contains('on');
    $$('.choice', box).forEach((x) => x.classList.remove('on'));
    if (!wasOn) b.classList.add('on');
    onPick(wasOn ? null : b.dataset.v);
  });
}
function picked(root, name) {
  const b = $(`[data-choice="${name}"] .choice.on`, root);
  return b ? b.dataset.v : null;
}
const marks = (list) => list.map((m) => [m, m]);

/* ---------- 音声入力 ---------- */
const Recog = window.SpeechRecognition || window.webkitSpeechRecognition;
function voiceBtn(targetId, lang = 'ja-JP') {
  return `<button type="button" class="btn sub sm voice" data-voice="${targetId}" data-lang="${lang}">🎤 話す</button>`;
}
let activeRec = null;
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-voice]');
  if (!b) return;
  if (!Recog) {
    toast('キーボードのマイクボタンで話してください');
    $('#' + b.dataset.voice)?.focus();
    return;
  }
  if (activeRec) {
    activeRec.stop();
    return;
  }
  const target = $('#' + b.dataset.voice);
  const rec = new Recog();
  rec.lang = b.dataset.lang;
  rec.interimResults = false;
  rec.continuous = true;
  activeRec = rec;
  b.classList.add('rec');
  b.textContent = '■ 止める';
  rec.onresult = (ev) => {
    let text = '';
    for (let i = ev.resultIndex; i < ev.results.length; i++) if (ev.results[i].isFinal) text += ev.results[i][0].transcript;
    if (text) {
      target.value = (target.value ? target.value + (b.dataset.lang === 'ja-JP' ? '' : ' ') : '') + text;
      target.dispatchEvent(new Event('input', { bubbles: true }));
      target.dispatchEvent(new Event('change', { bubbles: true }));
    }
  };
  rec.onend = () => {
    activeRec = null;
    b.classList.remove('rec');
    b.textContent = '🎤 話す';
  };
  rec.onerror = () => toast('うまく聞き取れませんでした');
  rec.start();
});

/* ---------- 下から出る画面 ---------- */
function openSheet(title, bodyHTML, { dark = false } = {}) {
  closeSheet();
  const bg = document.createElement('div');
  bg.className = 'sheet-bg';
  bg.innerHTML = `<div class="sheet${dark ? ' secret' : ''}"><h2><span>${title}</span><button class="icon-btn" data-close aria-label="閉じる">✕</button></h2>${bodyHTML}</div>`;
  bg.addEventListener('click', (e) => {
    // 閉じたら下の画面も最新にする（計測の開始・一時停止などを反映）
    if (e.target === bg || e.target.closest('[data-close]')) {
      closeSheet();
      render();
    }
  });
  document.body.appendChild(bg);
  return $('.sheet', bg);
}
function closeSheet() {
  $('.sheet-bg')?.remove();
  if (activeRec) activeRec.stop();
}

/* ---------- タブ ---------- */
let tab = 'today';
let viewDate = today();
let learnTab = 'eng';

$$('.tabs button').forEach((b) =>
  b.addEventListener('click', () => {
    tab = b.dataset.tab;
    $$('.tabs button').forEach((x) => x.classList.toggle('active', x === b));
    if (tab === 'today') viewDate = today();
    render();
    window.scrollTo(0, 0);
  })
);

function render() {
  const v = $('#view');
  ({ today: renderToday, drink: renderDrink, gym: renderGym, learn: renderLearn, consult: renderWork, review: renderReview })[tab](v);
  setTimeout(climbCelebrate, 300);
}

/* ========== 今日 ========== */
function pendingMorningChecks() {
  const t = today();
  return S.drinks.filter((d) => !d.morning?.done && d.date < t && d.date >= addDays(t, -3));
}

function renderToday(v) {
  const date = viewDate;
  const d = day(date);
  const isToday = date === today();
  const notices = [];

  if (isToday && !isInstalled()) {
    notices.push(`<div class="card good"><h2>ホーム画面に置きましょう</h2>
      <p class="small">アイコンから1回で開けるようになります。</p>
      <button class="btn" data-install>ホーム画面に追加</button></div>`);
  }
  if (isToday) {
    for (const dr of pendingMorningChecks()) {
      notices.push(`<div class="card notice"><h2>${jpDate(dr.date)}の飲み会、どうでしたか？</h2>
        <p class="small">翌朝のチェックをしておくと、あとで振り返りやすくなります。</p>
        <button class="btn" data-morning="${dr.id}">翌朝チェックをする</button></div>`);
    }
    const run = labRunning();
    if (run) notices.push(runningCardHTML(run));
    const waiting = S.labs.filter((j) => labState(j) === 'waiting');
    if (waiting.length) {
      const oldest = Math.max(...waiting.map((j) => daysBetween(j.ordered, today())));
      notices.push(`<div class="card${oldest >= LAB_LATE ? ' notice' : ''}"><h2>未着手の技工 ${waiting.length}件</h2>
        <p class="small">いちばん古いものは受注から${oldest}日です。${oldest >= LAB_LATE ? 'まず1件だけ、手をつけてみましょう。' : ''}</p>
        <button class="btn sub" data-golab>技工を見る</button></div>`);
    }
    const dueN = dueWords().length;
    if (dueN) {
      notices.push(`<div class="card good"><h2>今日の言葉の復習 ${dueN}語</h2>
        <button class="btn" data-wquiz>復習クイズを始める</button></div>`);
    }
    const late = chartPending();
    if (late.length) {
      notices.push(`<div class="card notice"><h2>書き終えていないカルテ ${late.length}日分</h2>
        ${late
          .map(
            (d) => `<div class="row" style="justify-content:space-between;padding:4px 0"><span>${jpDate(d)} <b style="color:var(--warn)">${daysBetween(d, today())}日たっています</b></span>
            <span class="row" style="gap:6px"><button class="btn sm" data-chartdone="${d}">書き終えた</button><button class="btn ghost sm" data-chartoff="${d}">休診</button></span></div>`
          )
          .join('')}</div>`);
    }
    for (const pa of paperTryAsks()) {
      notices.push(`<div class="card"><h2>臨床で試しましたか？</h2>
        <p class="small">${jpDate(pa.readOn)}に読んだ「${esc(pa.title.slice(0, 40))}」に「臨床にすぐ活かせる」を付けていました。</p>
        <div class="row"><button class="btn" data-tried="${pa.id}">試した</button><button class="btn ghost" data-trylater="${pa.id}">まだ（1週間後にまた聞く）</button></div></div>`);
    }
    for (const c of choreOpen().filter((x) => choreActive(x) && x.due !== today())) {
      notices.push(`<div class="card"><h2>${esc(c.title)}の期間です</h2>
        <p class="small">${jpDate(c.due)}までに終えましょう（あと${daysBetween(today(), c.due)}日）。</p>
        <div class="row"><button class="btn" data-chnow="${c.id}">終えた</button><button class="btn ghost" data-gochores>雑務を見る</button></div></div>`);
    }
    const chDue = choreOpen().filter((c) => c.due && c.due <= today());
    if (chDue.length) {
      const worst = Math.max(...chDue.map((c) => daysBetween(c.due, today())));
      notices.push(`<div class="card${worst > 0 ? ' notice' : ''}"><h2>期限の雑務 ${chDue.length}件</h2>
        <p class="small">${esc(chDue.slice(0, 3).map((c) => c.title).join('、'))}${chDue.length > 3 ? ' など' : ''}${worst > 0 ? `（いちばん古いものは期限から${worst}日）` : ''}</p>
        <button class="btn sub" data-gochores>雑務を見る</button></div>`);
    }
    for (const k of caseFollowUps()) {
      notices.push(`<div class="card"><h2>経過を見る日：${esc(k.area)}${k.mark ? ` ${esc(k.mark)}` : ''}</h2>
        <p class="small">${jpDate(k.date)}の症例です。${esc(k.procedure || '')}</p>
        <button class="btn sub" data-case="${k.id}">経過を追記する</button></div>`);
    }
    for (const c of []) { // 相談タブは廃止（版117）。前の記録は残す
      notices.push(`<div class="card notice"><h2>${jpDate(c.date)}に相談した方、その後どうなりましたか？</h2>
        <p class="small">${esc(c.items.filter((i) => i.status === 'pending').map((i) => treatmentName(i)).join('、'))}</p>
        <div class="row"><button class="btn" data-consult="${c.id}">結果を入れる</button><button class="btn ghost" data-later="${c.id}">まだ検討中</button></div></div>`);
    }
    const fd = figsDue();
    if (fd.length) {
      notices.push(`<div class="card notice"><h2>🧠 図・表のおさらい ${fd.length}枚</h2>
        <p class="small">忘れかけたころに見返すと、長く覚えていられます（1日→3日→1週→2週→1か月…と間をあけていきます）。臨床で使えたかも残せます。</p>
        <button class="btn" data-figreview>おさらいする</button></div>`);
    }
    notices.push(...monthNoticeHTML());
    const last = S.settings.lastBackup || S.settings.firstUse;
    const hasData = Object.keys(S.days).length > 0 || S.drinks.length > 0 || S.workouts.length > 0 || S.consults.length > 0 || S.labs.length > 0;
    if (hasData && (!last || (Date.now() - new Date(last).getTime()) / 864e5 >= 7)) {
      notices.push(`<div class="card notice"><h2>週1回のバックアップの日です</h2>
        <p class="small">「保存する」を押して、送り先にGoogleドライブを選んでください。</p>
        <button class="btn" data-backup>保存する</button></div>`);
    }
  }

  v.innerHTML = `
    <div class="nav">
      <button class="btn ghost sm" data-day="-1">◀ 前の日</button>
      <b>${isToday ? '今日 ' : ''}${jpDate(date)}</b>
      <button class="btn ghost sm" data-day="1" ${isToday ? 'disabled style="visibility:hidden"' : ''}>次の日 ▶</button>
    </div>
    ${notices.join('')}
    ${isToday ? climbTodayHTML() : ''}

    <div class="card">
      <h2>☀︎ 朝</h2>
      <div class="row">
        <label class="field grow"><span>寝た時刻</span><input type="time" id="bed" value="${esc(d.bed || '')}"></label>
        <label class="field grow"><span>起きた時刻</span><input type="time" id="wake" value="${esc(d.wake || '')}"></label>
      </div>
      <label class="field"><span class="row" style="justify-content:space-between">今日やりたいこと・目標 ${voiceBtn('goal')}</span>
        <textarea id="goal" placeholder="例：英語30分、昼休みに記事を1本、夜は10時に寝る">${esc(d.goal || '')}</textarea></label>
    </div>

    ${isToday ? focusCardHTML() : ''}
    <button class="big-urge" data-urge>📱 YouTube見たくなった</button>
    <p class="muted" style="margin:6px 4px 12px">押すと、代わりにすぐできることを1つ出します。${d.urges ? `今日は${d.urges}回がまんしました。` : ''}</p>

    <div class="card">
      <h2>✍︎ 記録する</h2>
      <div class="grid2">
        <button class="btn sub grow" data-go="eng">英語</button>
        <button class="btn sub grow" data-go="read">読書</button>
        <button class="btn sub grow" data-go="gym">筋トレ</button>
        <button class="btn sub grow" data-go="drink">飲み会</button>
      </div>
      ${todayDoneHTML(date)}
      <div class="row" style="gap:8px;margin-top:10px">
        <a class="btn sub grow" style="text-align:center;text-decoration:none" href="${DRILL_URL}">📘 単語ドリル</a>
        <a class="btn sub grow" style="text-align:center;text-decoration:none" href="${OPE_URL}">🦷 オペ共有</a>
      </div>
    </div>

    ${chartCardHTML(date)}
    ${routineCardHTML(date)}

    <div class="card">
      <h2>☾ 夜のふりかえり</h2>
      <h3>仕事の調子</h3>${choicesHTML('work', marks(MARKS), d.work)}
      <h3>だらだらした時間</h3>${choicesHTML('dawdle', DAWDLE, d.dawdle)}
      <h3>日記</h3>
      <label class="check"><input type="checkbox" id="diary" ${d.diary ? 'checked' : ''}> 3年日記を書いた</label>
      <p class="muted" style="margin:4px 0 0">${diaryStreakText()}</p>
      <h3>節約</h3>
      ${SAVINGS.map(([k, label]) => `<label class="check"><input type="checkbox" data-saving="${k}" ${d.saving?.[k] ? 'checked' : ''}> ${label}</label>`).join('')}
      <h3>寄付</h3>
      <div class="row" style="align-items:center;gap:10px"><button type="button" class="btn sub" data-donate="1">🪙 コンビニで寄付した ＋1</button><b style="font-size:20px">${d.donate || 0}回</b>${d.donate ? '<button type="button" class="btn ghost sm" data-donate="-1">−1</button>' : ''}</div>
      <p class="muted" style="margin:4px 0 0">${donateLine(date)}</p>
      <label class="field"><span class="row" style="justify-content:space-between">今日のひとこと ${voiceBtn('night')}</span>
        <textarea id="night" placeholder="できたこと、反省、明日はどうするか">${esc(d.night || '')}</textarea></label>
    </div>`;

  const persist = () => save('days');
  $('#bed').onchange = (e) => ((d.bed = e.target.value), persist());
  $('#wake').onchange = (e) => ((d.wake = e.target.value), persist());
  $('#goal').onchange = (e) => ((d.goal = e.target.value), persist());
  $('#night').onchange = (e) => ((d.night = e.target.value), persist());
  bindChoices(v, 'work', (x) => ((d.work = x), persist()));
  bindChoices(v, 'dawdle', (x) => ((d.dawdle = x), persist()));
  $('#stock', v)?.addEventListener('change', (e) => {
    d.stock = e.target.checked;
    persist();
    render();
  });
  $('[data-goblog]', v)?.addEventListener('click', () => {
    workTab = 'blog';
    $('.tabs [data-tab="consult"]').click();
  });
  $('#blog', v)?.addEventListener('change', (e) => {
    d.blog = e.target.checked;
    persist();
    if (d.blog) toast('投稿おつかれさまです！今週の分は達成です', 3000);
    render();
  });
  $('#diary').onchange = (e) => {
    d.diary = e.target.checked;
    persist();
    render();
  };
  $$('[data-donate]', v).forEach((b) =>
    b.addEventListener('click', () => {
      d.donate = Math.max(0, (d.donate || 0) + Number(b.dataset.donate));
      persist();
      if (Number(b.dataset.donate) > 0) toast(`寄付を記録しました（${donateLine(date)}）`);
      render();
    })
  );
  $$('[data-saving]', v).forEach((c) =>
    c.addEventListener('change', () => {
      d.saving = d.saving || {};
      d.saving[c.dataset.saving] = c.checked;
      persist();
    })
  );
  $$('[data-day]', v).forEach((b) =>
    b.addEventListener('click', () => {
      viewDate = addDays(viewDate, Number(b.dataset.day));
      render();
    })
  );
  $$('[data-morning]', v).forEach((b) => b.addEventListener('click', () => openMorningCheck(b.dataset.morning)));
  $('[data-backup]', v)?.addEventListener('click', doBackup);
  $$('[data-backup2]', v).forEach((b) => b.addEventListener('click', doBackup));
  $('[data-rpimport]', v)?.addEventListener('click', openReportImport);
  $('[data-figreview]', v)?.addEventListener('click', openFigReview);
  $('[data-install]', v)?.addEventListener('click', doInstall);
  bindRunningCard(v);
  $('[data-wquiz]', v)?.addEventListener('click', openQuizMenu);
  $$('[data-chartdone]', v).forEach((b) => b.addEventListener('click', () => setChart(b.dataset.chartdone, 'done')));
  $$('[data-chartoff]', v).forEach((b) => b.addEventListener('click', () => setChart(b.dataset.chartoff, 'off')));
  $$('[data-chartundo]', v).forEach((b) => b.addEventListener('click', () => setChart(b.dataset.chartundo, 'undo')));
  $$('[data-charton]', v).forEach((b) => b.addEventListener('click', () => setChart(b.dataset.charton, 'on')));
  $$('[data-place]', v).forEach((b) => (b.onclick = () => {
    S.settings.focusPlace = b.dataset.place;
    save('settings');
    render();
  }));
  $$('[data-focusgo]', v).forEach((b) => b.addEventListener('click', (e) => focusGo(e.currentTarget.dataset.focusgo)));
  $('[data-focusedit]', v)?.addEventListener('click', openFocusEdit);
  $('[data-golab]', v)?.addEventListener('click', () => {
    workTab = 'lab';
    $('.tabs [data-tab="consult"]').click();
  });
  $$('[data-case]', v).forEach((b) => b.addEventListener('click', () => openCase(b.dataset.case)));
  $$('[data-tried]', v).forEach((b) =>
    b.addEventListener('click', () => {
      const pa = S.papers.find((x) => x.id === b.dataset.tried);
      pa.tried = today();
      save('papers');
      toast('すばらしい！結果は文献のコメントに書き足しておきましょう', 4000);
      workTab = 'papers';
      $('.tabs [data-tab="consult"]').click();
      openPaper(pa.id);
    })
  );
  $$('[data-trylater]', v).forEach((b) =>
    b.addEventListener('click', () => {
      const pa = S.papers.find((x) => x.id === b.dataset.trylater);
      pa.askOn = addDays(today(), 7);
      save('papers');
      render();
    })
  );
  $$('[data-chnow]', v).forEach((b) => b.addEventListener('click', () => completeChore(S.chores.find((c) => c.id === b.dataset.chnow))));
  $$('[data-gochores]', v).forEach((b) =>
    b.addEventListener('click', () => {
      workTab = 'chores';
      $('.tabs [data-tab="consult"]').click();
    })
  );
  $$('[data-consult]', v).forEach((b) => b.addEventListener('click', () => openConsult(b.dataset.consult)));
  $$('[data-later]', v).forEach((b) =>
    b.addEventListener('click', () => {
      const c = S.consults.find((x) => x.id === b.dataset.later);
      c.followAt = addDays(today(), 14);
      save('consults');
      toast('2週間後にまた聞きます');
      render();
    })
  );
  $('[data-urge]', v).addEventListener('click', () => openUrge(date));
  $$('[data-hbgo]', v).forEach((b) => (b.onclick = () => habitGo(b.dataset.hbgo, date)));
  $$('[data-go]', v).forEach((b) =>
    b.addEventListener('click', () => {
      const g = b.dataset.go;
      if (g === 'eng') openEngLog(date);
      else if (g === 'read') openReadPicker(date);
      else if (g === 'gym') openWorkoutStart(date);
      else openDrinkSheet(null, date);
    })
  );
}

/* ---------- 祝日・年末年始 ---------- */
// 国民の祝日（振替休日・国民の休日を含む）。春分・秋分は計算式で出す。
const _hol = {};
function jpHolidays(y) {
  if (_hol[y]) return _hol[y];
  const pad = (n) => String(n).padStart(2, '0');
  const k = (m, d) => `${y}-${pad(m)}-${pad(d)}`;
  const nthMon = (m, n) => {
    const w = new Date(y, m - 1, 1).getDay();
    return k(m, 1 + ((8 - w) % 7) + (n - 1) * 7);
  };
  const q = Math.floor((y - 1980) / 4);
  const spring = Math.floor(20.8431 + 0.242194 * (y - 1980) - q);
  const autumn = Math.floor(23.2488 + 0.242194 * (y - 1980) - q);
  const set = new Set([k(1, 1), nthMon(1, 2), k(2, 11), k(2, 23), k(3, spring), k(4, 29), k(5, 3), k(5, 4), k(5, 5), nthMon(7, 3), k(8, 11), nthMon(9, 3), k(9, autumn), nthMon(10, 2), k(11, 3), k(11, 23)]);
  // 国民の休日：祝日にはさまれた平日
  [...set].forEach((d) => {
    const mid = addDays(d, 1);
    if (!set.has(mid) && set.has(addDays(d, 2)) && parseYmd(mid).getDay() !== 0) set.add(mid);
  });
  // 振替休日：日曜の祝日の次の、祝日でない日
  [...set].sort().forEach((d) => {
    if (parseYmd(d).getDay() !== 0) return;
    let x = addDays(d, 1);
    while (set.has(x)) x = addDays(x, 1);
    set.add(x);
  });
  return (_hol[y] = set);
}
// 年末年始のお休み（12/29〜1/3）
const isNewYearOff = (date) => { const md = date.slice(5); return md >= '12-29' || md <= '01-03'; };
const holidayName = (date) => (isNewYearOff(date) ? '年末年始' : jpHolidays(Number(date.slice(0, 4))).has(date) ? '祝日' : '');

/* ---------- カルテ ---------- */
// 診療した日に、その日のうちにカルテを書き終えたか。遅れたら何日後だったかを残す。
// 休みの日（診療日の曜日でない日・祝日・年末年始）はカルテのチェックを出さない。診療した日は「この日は診療した」で変えられる。
function isClinicDay(date) {
  const d = S.days[date];
  if (d?.chartOff) return false;
  if (d?.chartOn) return true;
  if (holidayName(date)) return false;
  return (S.settings.clinicDays || []).includes(parseYmd(date).getDay());
}
const isOffDay = (date) => !isClinicDay(date);
const chartDelay = (date) => (S.days[date]?.chartDone ? daysBetween(date, S.days[date].chartDone) : null);
// 書き終えていない診療日（カルテのチェックを使い始めた日以降、直近14日）
function chartPending() {
  const t = today();
  const from = [addDays(t, -14), S.settings.chartFrom || t].sort().pop();
  const out = [];
  for (let d = from; d < t; d = addDays(d, 1)) if (isClinicDay(d) && !S.days[d]?.chartDone) out.push(d);
  return out;
}
function setChart(date, action) {
  const d = day(date);
  if (action === 'done') d.chartDone = today();
  if (action === 'undo') delete d.chartDone;
  if (action === 'off') {
    d.chartOff = true;
    delete d.chartOn;
  }
  if (action === 'on') {
    d.chartOn = true;
    delete d.chartOff;
  }
  save('days');
  if (action === 'done') {
    const n = chartDelay(date);
    toast(n === 0 ? 'その日のうちに書き終えました！' : `${jpDate(date)}のカルテ、${n}日後に書き終えました`);
  }
  render();
}
function chartCardHTML(date) {
  if (date > today()) return '';
  const d = S.days[date] || {};
  if (!isClinicDay(date)) {
    return `<div class="card"><h2>🗂 カルテ <span class="muted small">休み${holidayName(date) ? `（${holidayName(date)}）` : ''}</span></h2>
      <button class="btn ghost sm" data-charton="${date}">この日は診療した</button></div>`;
  }
  if (d.chartDone) {
    const n = chartDelay(date);
    return `<div class="card${n === 0 ? ' good' : ''}"><h2>🗂 カルテ <span>${n === 0 ? '当日に書き終えた ✓' : `${n}日後に書き終えた`}</span></h2>
      <button class="btn ghost sm" data-chartundo="${date}">取り消す</button></div>`;
  }
  const n = daysBetween(date, today());
  return `<div class="card"><h2>🗂 カルテ ${n ? `<span style="color:var(--warn)">${n}日たっています</span>` : ''}</h2>
    <div class="row"><button class="btn grow" data-chartdone="${date}">この日のカルテを書き終えた</button><button class="btn ghost sm" data-chartoff="${date}">休みの日</button></div></div>`;
}
function chartWeekStatHTML(days) {
  const t = today();
  const clinic = days.filter((d) => d <= t && isClinicDay(d));
  if (!clinic.length) return '';
  const same = clinic.filter((d) => chartDelay(d) === 0).length;
  const lateDays = clinic.map(chartDelay).filter((n) => n > 0);
  const open = clinic.filter((d) => d < t && !S.days[d]?.chartDone).length;
  const avg = lateDays.length ? Math.round((lateDays.reduce((a, b) => a + b, 0) / lateDays.length) * 10) / 10 : null;
  return `<div class="stat"><div class="v">${same}/${clinic.length}日</div><div class="l">カルテを当日に書けた</div></div>
    <div class="stat"><div class="v">${lateDays.length}日${open ? `＋未${open}` : ''}</div><div class="l">遅れた日${avg != null ? `（平均${avg}日後）` : ''}</div></div>`;
}

// 今日まだ書いていなくても、昨日までつながっていれば続いている日数として数える
/* ---------- 毎日・毎週のチェック（株価レポート・ブログ） ---------- */
// 株価レポートは毎朝 Gmail に届くので、読んだ日にチェック。ブログは週1回の投稿が目標。
function dayStreak(key) {
  let d = today();
  if (!S.days[d]?.[key]) d = addDays(d, -1);
  let n = 0;
  while (S.days[d]?.[key]) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}
function blogWeek(date) {
  const ws = weekStart(date);
  return [...Array(7)].map((_, i) => addDays(ws, i)).filter((x) => S.days[x]?.blog);
}
function routineCardHTML(date) {
  const d = S.days[date] || {};
  const posted = blogWeek(date);
  const left = daysBetween(date, addDays(weekStart(date), 6));
  const streak = dayStreak('stock');
  return `<div class="card">
    <h2>✅ 毎日・毎週のチェック</h2>
    <label class="check"><input type="checkbox" id="stock" ${d.stock ? 'checked' : ''}> 📈 株価レポートを読んだ</label>
    <p class="muted" style="margin:0 0 6px 32px">${streak ? `${streak}日続いています` : '毎朝 Gmail に届くレポートを読んだらチェック'}</p>
    <label class="check"><input type="checkbox" id="blog" ${d.blog ? 'checked' : ''}> 📝 ブログを投稿した</label>
    <p class="muted" style="margin:0 0 0 32px">${
      posted.length
        ? `今週は投稿済み ✓（${posted.map(jpDate).join('、')}）`
        : `今週まだです。日曜まであと${left}日${S.blog.some((b) => b.stage !== 'posted') ? `（ネタ帳に${S.blog.filter((b) => b.stage !== 'posted').length}件）` : ''}`
    }</p>
    <button class="btn ghost sm" data-goblog style="margin:6px 0 0 32px">ブログのネタ帳を開く</button>
  </div>`;
}

function diaryStreak() {
  let d = today();
  if (!S.days[d]?.diary) d = addDays(d, -1);
  let n = 0;
  while (S.days[d]?.diary) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}
function diaryStreakText() {
  const n = diaryStreak();
  const t = today();
  let month = 0;
  for (let d = t.slice(0, 8) + '01'; d <= t; d = addDays(d, 1)) if (S.days[d]?.diary) month++;
  return n ? `${n}日続いています（今月${month}日）` : month ? `今月${month}日書きました。また今日から再開しましょう` : '書いたらチェックしましょう。書き忘れた日は「前の日」から付けられます';
}

function todayDoneHTML(date) {
  const items = [];
  const eng = englishMinutes(date, date);
  const rd = S.readLogs.filter((r) => r.date === date).reduce((a, r) => a + (r.minutes || 0), 0);
  const wo = S.workouts.filter((w) => w.date === date && !w.skipped);
  const dr = S.drinks.filter((x) => x.date === date);
  if (eng) items.push(`英語 ${minutesLabel(eng)}`);
  if (rd) items.push(`読書 ${minutesLabel(rd)}`);
  if (wo.length) items.push(`筋トレ ${wo.map((w) => w.name).join('・')}`);
  const cd = S.cardio.filter((c) => c.date === date);
  if (cd.length) items.push(`有酸素 ${cd.reduce((a, c) => a + c.min, 0)}分`);
  if (dr.length) items.push(`飲み会 ${dr.reduce((a, x) => a + totalCups(x), 0)}杯`);
  return items.length ? `<p class="small" style="margin:10px 0 0">この日の記録：${items.map(esc).join(' ／ ')}</p>` : '';
}

/* ---------- いまやること：場所と時間で決めておく（YouTubeに流れないように） ---------- */
const FOCUS_DEFAULT = { home: '娘たちと共通の本を読む', clinicDay: '臨床系の勉強', clinicAlone: '英語の勉強', from: '09:00', to: '18:00' };
const focusCfg = () => ({ ...FOCUS_DEFAULT, ...(S.settings.focus || {}) });
const focusPlace = () => S.settings.focusPlace || 'home';
function focusNow() {
  const f = focusCfg();
  const now = new Date();
  const hm2 = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  if (focusPlace() === 'home') return { key: 'home', what: f.home, act: 'read', when: '家にいる間' };
  if (hm2 >= f.from && hm2 < f.to) return { key: 'clinicDay', what: f.clinicDay, act: 'clinic', when: `クリニック ${f.from}〜${f.to}` };
  return { key: 'clinicAlone', what: f.clinicAlone, act: 'eng', when: 'クリニックで1人の時' };
}
const FOCUS_BTN = { read: '本を読んだら記録', eng: '英語を記録', clinic: '臨床ノート・文献へ' };
function focusCardHTML() {
  const f = focusCfg();
  const n = focusNow();
  const pl = focusPlace();
  return `<div class="card focus-card">
    <div class="row" style="justify-content:space-between;align-items:center"><h2 style="margin:0">いまやること</h2>
      <div class="row" style="gap:6px"><button type="button" class="choice${pl === 'home' ? ' on' : ''}" data-place="home">🏠 家</button><button type="button" class="choice${pl === 'clinic' ? ' on' : ''}" data-place="clinic">🏥 クリニック</button></div></div>
    <p class="small muted" style="margin:8px 0 2px">${esc(n.when)}は</p>
    <p style="font-size:24px;font-weight:700;margin:0 0 10px">${esc(n.what)}</p>
    <button class="btn wide" data-focusgo="${n.act}">${FOCUS_BTN[n.act]}</button>
    ${pl === 'clinic' ? '<button class="btn sub wide" data-focusgo="clinicread" style="margin-top:6px">📚 教養の本を読んだら記録</button>' : ''}
    <details style="margin-top:8px"><summary class="small">決めているルール</summary>
      <p class="small" style="margin:6px 0 0">🏠 家にいる間：${esc(f.home)}<br>🏥 クリニック ${esc(f.from)}〜${esc(f.to)}：${esc(f.clinicDay)}<br>🏥 クリニックで1人の時（それ以外の時間）：${esc(f.clinicAlone)}</p>
      <button class="btn ghost sm" data-focusedit style="margin-top:6px">ルールを変える</button></details>
  </div>`;
}
function focusGo(act) {
  if (act === 'eng') return openEngLog(today());
  if (act === 'clinic') {
    workTab = 'clinic';
    closeSheet();
    $('.tabs [data-tab="consult"]').click();
    return;
  }
  // 読書：目標の本（娘たちと共通）を優先
  const goalIds = new Set(readGoals().map((g) => g.id));
  const pick = S.books.filter((b) => b.status === 'reading' && bookPlace(b) === (act === 'clinicread' ? 'clinic' : 'home'));
  if (act === 'clinicread' && !pick.length) {
    closeSheet();
    learnTab = 'read';
    $('.tabs [data-tab="learn"]').click();
    toast('「クリニックで読む本」を「読んでいる」にすると、ここからすぐ記録できます', 4000);
    return;
  }
  if (pick.length === 1) return openReadLog(pick[0].id, today());
  if (pick.length > 1) {
    const sheet = openSheet('どの本を読みましたか？', pick.map((b) => `<button class="btn sub wide" style="margin-bottom:8px" data-log="${b.id}">${esc(b.title)}</button>`).join(''));
    $$('[data-log]', sheet).forEach((el) => (el.onclick = () => openReadLog(el.dataset.log, today())));
    return;
  }
  closeSheet();
  learnTab = 'read';
  $('.tabs [data-tab="learn"]').click();
  toast('読む本を「読んでいる」にすると、ここからすぐ記録できます', 4000);
}
function openFocusEdit() {
  const f = focusCfg();
  const sheet = openSheet('いまやること：ルール', `
    <label class="field"><span>🏠 家にいる間</span><input type="text" id="fc-home" value="${esc(f.home)}"></label>
    <div class="row" style="gap:10px">
      <label class="field grow"><span>クリニックの時間（から）</span><input type="time" id="fc-from" value="${esc(f.from)}"></label>
      <label class="field grow"><span>（まで）</span><input type="time" id="fc-to" value="${esc(f.to)}"></label>
    </div>
    <label class="field"><span>🏥 クリニックのその時間</span><input type="text" id="fc-day" value="${esc(f.clinicDay)}"></label>
    <label class="field"><span>🏥 クリニックで1人の時（それ以外の時間）</span><input type="text" id="fc-alone" value="${esc(f.clinicAlone)}"></label>
    <button class="btn wide" id="fc-save">保存</button>`);
  $('#fc-save', sheet).onclick = () => {
    S.settings.focus = { home: $('#fc-home', sheet).value.trim() || FOCUS_DEFAULT.home, from: $('#fc-from', sheet).value || '09:00', to: $('#fc-to', sheet).value || '18:00', clinicDay: $('#fc-day', sheet).value.trim() || FOCUS_DEFAULT.clinicDay, clinicAlone: $('#fc-alone', sheet).value.trim() || FOCUS_DEFAULT.clinicAlone };
    save('settings');
    closeSheet();
    render();
  };
}

function openUrge(date) {
  const d = day(date);
  d.urges = (d.urges || 0) + 1;
  save('days');
  let i = Math.floor(Math.random() * URGE_IDEAS.length);
  const fn = focusNow();
  const sheet = openSheet('代わりにこれをやってみませんか？', `
    <div class="card good"><p class="small" style="margin:0">${esc(fn.when)}は、決めたとおり</p><p style="font-size:22px;font-weight:700;margin:4px 0 10px">${esc(fn.what)}</p><button class="btn wide" id="urge-focus">${FOCUS_BTN[fn.act]}</button></div>
    <p class="small muted" style="margin:4px 0">すぐには無理なら、5分だけこちら：</p>
    <div class="card"><p id="idea" style="font-size:18px;font-weight:700;margin:0">${esc(URGE_IDEAS[i])}</p></div>
    <p class="muted">見たくなるのは自然なことです。5分だけ別のことをすると、気持ちが切り替わりやすくなります。</p>
    <div class="row"><button class="btn grow" data-close>やってみる</button><button class="btn sub grow" id="next-idea">別の案</button></div>`);
  $('#urge-focus', sheet).onclick = () => {
    closeSheet();
    focusGo(fn.act);
  };
  $('#next-idea', sheet).onclick = () => {
    i = (i + 1) % URGE_IDEAS.length;
    $('#idea', sheet).textContent = URGE_IDEAS[i];
  };
  sheet.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) render();
  });
}

/* ========== 飲み会 ========== */
const totalCups = (x) => Object.values(x.cups || {}).reduce((a, n) => a + n, 0);

function renderDrink(v) {
  const t = today();
  const thisMonth = S.drinks.filter((d) => monthKey(d.date) === monthKey(t));
  const sorted = [...S.drinks].sort((a, b) => (a.date < b.date ? 1 : -1));
  const months = [];
  for (let i = 0; i < 6; i++) {
    const d = parseYmd(t);
    d.setDate(1);
    d.setMonth(d.getMonth() - i);
    const k = ymd(d).slice(0, 7);
    months.push([k, S.drinks.filter((x) => monthKey(x.date) === k).length]);
  }
  const maxM = Math.max(1, ...months.map((m) => m[1]));

  v.innerHTML = `
    <div class="card">
      <h2>今月の飲み会 <span>${thisMonth.length}回</span></h2>
      <p class="muted">今月の合計 ${thisMonth.reduce((a, x) => a + totalCups(x), 0)}杯</p>
      <button class="btn wide" data-new>＋ 飲み会を記録する</button>
    </div>
    <div class="card">
      <h2>月ごとの回数</h2>
      ${months
        .map(
          ([k, n]) => `<div class="row small" style="margin:4px 0"><span style="width:64px">${Number(k.slice(5))}月</span>
          <div class="meter grow" style="margin:0"><i style="width:${(n / maxM) * 100}%"></i></div><span style="width:32px;text-align:right">${n}回</span></div>`
        )
        .join('')}
    </div>
    <div class="card">
      <h2>これまでの記録</h2>
      ${
        sorted.length
          ? sorted
              .slice(0, 30)
              .map(
                (d) => `<div class="list-item" data-open="${d.id}">
            <div class="row" style="justify-content:space-between"><b>${jpDate(d.date)}</b><span>${totalCups(d)}杯${d.nijikai ? '・二次会' : ''}</span></div>
            <div class="meta">${esc(cupsText(d))}</div>
            <div class="meta">${d.morning?.done ? `翌朝：頭${esc(d.morning.head || '-')} 体${esc(d.morning.body || '-')} ${esc(d.morning.amount || '')}` : '翌朝チェックまだ'}</div>
          </div>`
              )
              .join('')
          : '<p class="muted">まだ記録はありません。</p>'
      }
    </div>`;
  $('[data-new]', v).onclick = () => openDrinkSheet(null, t);
  $$('[data-open]', v).forEach((el) => (el.onclick = () => openDrinkSheet(el.dataset.open)));
}

function cupsText(d) {
  return Object.entries(d.cups || {})
    .filter(([, n]) => n > 0)
    .map(([k, n]) => `${k}${n}`)
    .join('、');
}

function openDrinkSheet(id, date) {
  const existing = id ? S.drinks.find((d) => d.id === id) : null;
  const rec = existing ? structuredClone(existing) : { id: uid(), date: date || today(), cups: {}, nijikai: false, memo: '' };
  const sheet = openSheet(existing ? '飲み会の記録' : '飲み会を記録', `
    <label class="field"><span>日付</span><input type="date" id="dr-date" value="${rec.date}"></label>
    <div class="card">
      ${DRINK_TYPES.map(
        (k) => `<div class="counter"><span>${k}</span><div class="ctl"><button type="button" data-minus="${k}">−</button><b id="c-${k}">${rec.cups[k] || 0}</b><button type="button" data-plus="${k}">＋</button></div></div>`
      ).join('')}
    </div>
    <label class="check"><input type="checkbox" id="dr-niji" ${rec.nijikai ? 'checked' : ''}> 二次会に行った</label>
    <label class="field"><span class="row" style="justify-content:space-between">メモ（誰と、どんな会か） ${voiceBtn('dr-memo')}</span>
      <textarea id="dr-memo">${esc(rec.memo)}</textarea></label>
    <div class="row">
      <button class="btn grow" id="dr-save">保存</button>
      ${existing ? `<button class="btn sub" id="dr-morning">翌朝チェック</button><button class="btn ghost" id="dr-del">削除</button>` : ''}
    </div>`);
  sheet.addEventListener('click', (e) => {
    const p = e.target.closest('[data-plus],[data-minus]');
    if (!p) return;
    const k = p.dataset.plus || p.dataset.minus;
    rec.cups[k] = Math.max(0, (rec.cups[k] || 0) + (p.dataset.plus ? 1 : -1));
    $(`#c-${CSS.escape(k)}`, sheet).textContent = rec.cups[k];
  });
  const collect = () => {
    rec.date = $('#dr-date', sheet).value || today();
    rec.nijikai = $('#dr-niji', sheet).checked;
    rec.memo = $('#dr-memo', sheet).value;
  };
  $('#dr-save', sheet).onclick = () => {
    collect();
    const i = S.drinks.findIndex((d) => d.id === rec.id);
    if (i >= 0) S.drinks[i] = rec;
    else S.drinks.push(rec);
    save('drinks');
    closeSheet();
    toast(existing ? '直しました' : '記録しました。明日の朝に振り返りましょう');
    render();
  };
  $('#dr-morning', sheet)?.addEventListener('click', () => {
    collect();
    const i = S.drinks.findIndex((d) => d.id === rec.id);
    S.drinks[i] = rec;
    save('drinks');
    openMorningCheck(rec.id);
  });
  $('#dr-del', sheet)?.addEventListener('click', () => {
    if (!confirm('この飲み会の記録を消しますか？')) return;
    S.drinks = S.drinks.filter((d) => d.id !== rec.id);
    save('drinks');
    closeSheet();
    render();
  });
}

function openMorningCheck(id) {
  const rec = S.drinks.find((d) => d.id === id);
  if (!rec) return;
  const next = addDays(rec.date, 1);
  const nd = day(next);
  const m = rec.morning || {};
  const sheet = openSheet(`${jpDate(rec.date)}の翌朝チェック`, `
    <p class="muted">${totalCups(rec)}杯（${esc(cupsText(rec)) || '記録なし'}）${rec.nijikai ? '・二次会あり' : ''}</p>
    <div class="row">
      <label class="field grow"><span>寝た時刻</span><input type="time" id="m-bed" value="${esc(nd.bed || '')}"></label>
      <label class="field grow"><span>起きた時刻</span><input type="time" id="m-wake" value="${esc(nd.wake || '')}"></label>
    </div>
    <h3>頭はすっきりしている？</h3>${choicesHTML('head', marks(MARKS), m.head)}
    <h3>胃腸・体のだるさ</h3>${choicesHTML('body', marks(MARKS), m.body)}
    <h3>飲んだ量は？</h3>${choicesHTML('amount', AMOUNTS.map((a) => [a, a]), m.amount)}
    <label class="field"><span class="row" style="justify-content:space-between">反省・よかったこと ${voiceBtn('m-note')}</span>
      <textarea id="m-note">${esc(m.note || '')}</textarea></label>
    <button class="btn wide" id="m-save">保存</button>`);
  $('#m-save', sheet).onclick = () => {
    rec.morning = {
      done: true,
      head: picked(sheet, 'head'),
      body: picked(sheet, 'body'),
      amount: picked(sheet, 'amount'),
      note: $('#m-note', sheet).value,
    };
    nd.bed = $('#m-bed', sheet).value || nd.bed;
    nd.wake = $('#m-wake', sheet).value || nd.wake;
    save('drinks');
    save('days');
    closeSheet();
    toast('おつかれさまです。今日も無理せずいきましょう');
    render();
  };
  ['head', 'body', 'amount'].forEach((n) => bindChoices(sheet, n, () => {}));
}

/* ========== 筋トレ ========== */
function weekWorkouts(ws) {
  return S.workouts.filter((w) => !w.skipped && w.date >= ws && w.date <= addDays(ws, 6));
}

/* ---------- 毎日の動き：船漕ぎ・四股・雑巾がけ（4年間、極力毎日） ---------- */
// S.days[日付].moves = { 船漕ぎ: true, ... }。項目と開始日は S.settings.dailyMoves / dailyMovesStart
const dailyMoves = () => S.settings.dailyMoves || ['船漕ぎ', '四股', '雑巾がけ'];
const movesStart = () => S.settings.dailyMovesStart || today();
const movesOf = (d) => S.days[d]?.moves || {};
const movesAll = (d) => dailyMoves().every((m) => movesOf(d)[m]);
// 雑巾がけは「範囲と時間」、それ以外は「回数とセット数」
const moveKind = (m) => (m.includes('雑巾') ? 'area' : 'reps');
const moveRec = (d, m) => (typeof movesOf(d)[m] === 'object' ? movesOf(d)[m] : {});
function moveText(r, m) {
  if (moveKind(m) === 'area') return [r.area, r.minutes ? `${r.minutes}分` : ''].filter(Boolean).join(' ');
  return r.reps ? `${r.reps}回${r.sets ? `×${r.sets}` : ''}` : '';
}
function lastMove(m, before) {
  for (let i = 1; i <= 90; i++) {
    const r = moveRec(addDays(before, -i), m);
    if (r.reps || r.area || r.minutes) return r;
  }
  return {};
}
function movesStreak() {
  let d = today();
  if (!movesAll(d)) d = addDays(d, -1);
  let n = 0;
  while (movesAll(d)) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}
function dailyMovesHTML() {
  const t = today();
  const list = dailyMoves();
  const st = movesStart();
  const end = addDays(st, 4 * 365);
  const span = daysBetween(st, end);
  const gone = Math.max(1, Math.min(span, daysBetween(st, t) + 1));
  const days = [...Array(gone)].map((_, i) => addDays(st, i));
  const full = days.filter(movesAll).length;
  const ms = t.slice(0, 8) + '01';
  const monthDays = days.filter((d) => d >= ms);
  const per = list.map((m) => [m, days.filter((d) => movesOf(d)[m]).length]);
  // 直近5週のカレンダー（月曜はじまり）
  const ws = addDays(weekStart(t), -28);
  const cells = [...Array(35)].map((_, i) => addDays(ws, i));
  const dot = (d) => {
    if (d > t) return '<span class="mv-cell future"></span>';
    const n = list.filter((m) => movesOf(d)[m]).length;
    const cls = n === list.length ? 'all' : n ? 'some' : d < st ? 'pre' : 'none';
    return `<span class="mv-cell ${cls}${d === t ? ' today' : ''}" title="${d}">${Number(d.slice(8))}</span>`;
  };
  return `<div class="card">
    <h2>毎日の3つ <span class="muted">${movesStreak()}日連続</span></h2>
    <div class="row" style="gap:8px;flex-wrap:wrap">${list
      .map((m) => `<button type="button" class="btn ${movesOf(t)[m] ? '' : 'sub '}grow" data-move="${esc(m)}" style="flex:1 1 0;font-size:15px;padding:10px 4px;line-height:1.35">${movesOf(t)[m] ? '✓ ' : ''}${esc(m)}${moveText(moveRec(t, m), m) ? `<br><span style="font-size:12px;font-weight:400">${esc(moveText(moveRec(t, m), m))}</span>` : ''}</button>`)
      .join('')}</div>
    <div class="mv-grid" style="margin-top:12px">${['月', '火', '水', '木', '金', '土', '日'].map((w) => `<span class="mv-head">${w}</span>`).join('')}${cells.map(dot).join('')}</div>
    <p class="muted" style="margin:6px 0 0">ボタンを押して回数・セット（雑巾がけは範囲・時間）を入れます。濃い色＝3つ全部、薄い色＝一部。日付を押すとその日の分を直せます。</p>
    <div class="stats" style="grid-template-columns:repeat(3,1fr);margin-top:10px">
      <div class="stat"><div class="v">${monthDays.filter(movesAll).length}/${monthDays.length}日</div><div class="l">今月 全部できた日</div></div>
      <div class="stat"><div class="v">${Math.round((full / gone) * 100)}%</div><div class="l">始めてから（${full}/${gone}日）</div></div>
      <div class="stat"><div class="v">${Math.round((gone / span) * 1000) / 10}%</div><div class="l">4年のうち経過</div></div>
    </div>
    <p class="small" style="margin:6px 0 0">${per
      .map(([m, n]) => {
        const recs = monthDays.map((d) => moveRec(d, m));
        const sum = moveKind(m) === 'area' ? `今月${recs.reduce((a, r) => a + (Number(r.minutes) || 0), 0)}分` : `今月${recs.reduce((a, r) => a + (Number(r.reps) || 0) * (Number(r.sets) || 1), 0)}回`;
        return `${esc(m)} ${n}日（${sum}）`;
      })
      .join('・')}　／　${jpDateY(st)}開始 〜 ${jpDateY(end)}</p>
    <button class="btn ghost sm" data-moveset style="margin-top:6px">項目・開始日を変える</button>
  </div>`;
}
function toggleMove(d, m) {
  const r = day(d);
  r.moves = r.moves || {};
  r.moves[m] = !r.moves[m];
  if (!S.settings.dailyMovesStart) {
    S.settings.dailyMovesStart = d < today() ? d : today();
    save('settings');
  }
  save('days');
}
function openMovesDay(d, focus) {
  const field = (m, i) => {
    const r = moveRec(d, m);
    const last = lastMove(m, d);
    if (moveKind(m) === 'area') {
      const areas = [...new Set(Object.keys(S.days).map((x) => moveRec(x, m).area).filter(Boolean))].slice(-6);
      return `<div class="row small" style="gap:8px;margin:4px 0 0 34px;align-items:center">
        <input type="text" data-mva="${i}" value="${esc(r.area ?? last.area ?? '')}" placeholder="範囲（例：廊下・リビング）" class="grow">
        <input type="number" inputmode="numeric" data-mvm="${i}" value="${esc(r.minutes ?? last.minutes ?? '')}" placeholder="分" style="width:70px;font-size:17px"> 分</div>
        ${areas.length ? `<div class="row" style="gap:6px;flex-wrap:wrap;margin:6px 0 0 34px">${areas.map((x) => `<button type="button" class="choice sm" data-mvarea="${i}" data-v="${esc(x)}">${esc(x)}</button>`).join('')}</div>` : ''}`;
    }
    return `<div class="row small" style="gap:8px;margin:4px 0 0 34px;align-items:center">
      <input type="number" inputmode="numeric" data-mvr="${i}" value="${esc(r.reps ?? last.reps ?? '')}" placeholder="回数" style="width:80px;font-size:17px"> 回 ×
      <input type="number" inputmode="numeric" data-mvs="${i}" value="${esc(r.sets ?? last.sets ?? '')}" placeholder="セット" style="width:70px;font-size:17px"> セット</div>`;
  };
  const list = dailyMoves();
  const sheet = openSheet(`${jpDate(d)}の毎日の3つ`, `${list
    .map(
      (m, i) => `<div style="padding:8px 0;border-bottom:1px solid var(--line)"><label class="row" style="gap:10px;font-size:18px"><input type="checkbox" data-mvd="${i}" ${movesOf(d)[m] || m === focus ? 'checked' : ''} style="width:26px;height:26px;accent-color:var(--accent)"> <b>${esc(m)}</b></label>${field(m, i)}</div>`
    )
    .join('')}<p class="muted" style="margin:8px 0">前回の数字が入っています。変わったところだけ直して保存してください。</p><button class="btn wide" id="mvd-save">保存</button>`);
  $$('[data-mvarea]', sheet).forEach((b) => (b.onclick = () => ($(`[data-mva="${b.dataset.mvarea}"]`, sheet).value = b.dataset.v)));
  $$('[data-mvr],[data-mvs],[data-mva],[data-mvm]', sheet).forEach((el) => (el.oninput = () => ($(`[data-mvd="${el.dataset.mvr ?? el.dataset.mvs ?? el.dataset.mva ?? el.dataset.mvm}"]`, sheet).checked = true)));
  $('#mvd-save', sheet).onclick = () => {
    const r = day(d);
    r.moves = {};
    list.forEach((m, i) => {
      if (!$(`[data-mvd="${i}"]`, sheet).checked) return;
      const num = (sel) => ($(sel, sheet)?.value ? Number($(sel, sheet).value) : '');
      r.moves[m] = moveKind(m) === 'area' ? { done: true, area: $(`[data-mva="${i}"]`, sheet).value.trim(), minutes: num(`[data-mvm="${i}"]`) } : { done: true, reps: num(`[data-mvr="${i}"]`), sets: num(`[data-mvs="${i}"]`) };
    });
    if (!S.settings.dailyMovesStart || d < S.settings.dailyMovesStart) S.settings.dailyMovesStart = d;
    save('days');
    save('settings');
    closeSheet();
    if (d === today() && movesAll(d)) toast(`今日の3つ完了！${movesStreak()}日連続です`);
    render();
  };
}
function openMovesSettings() {
  const sheet = openSheet('毎日の3つ：設定', `
    <label class="field"><span>項目（1行に1つ）</span><textarea id="mvs-list" style="min-height:120px">${esc(dailyMoves().join('\n'))}</textarea></label>
    <label class="field"><span>始めた日（ここから4年間）</span><input type="date" id="mvs-start" value="${movesStart()}"></label>
    <button class="btn wide" id="mvs-save">保存</button>`);
  $('#mvs-save', sheet).onclick = () => {
    const list = $('#mvs-list', sheet).value.split('\n').map((x) => x.trim()).filter(Boolean);
    if (!list.length) return toast('項目を1つ以上入れてください');
    S.settings.dailyMoves = list;
    S.settings.dailyMovesStart = $('#mvs-start', sheet).value || today();
    save('settings');
    closeSheet();
    render();
  };
}

function renderGym(v) {
  const t = today();
  const ws = weekStart(t);
  const isRest = (w) => !!TEMPLATES[w.tpl]?.rest;
  const nRest = weekWorkouts(ws).filter(isRest).length;
  const n = weekWorkouts(ws).length - nRest;
  const nGym = weekWorkouts(ws).filter((w) => placeOf(w) === 'gym').length;
  const nClinic = n - nGym;
  const pick = clinicPick(ws);
  const ppl = weekPPL(ws);
  const tplBtns = (place) =>
    Object.entries(TEMPLATES)
      .filter(([, t2]) => t2.place === place)
      .map(([k, t2]) => `<button class="btn ${t2.ppl === pick ? '' : 'sub '}grow" data-tpl="${k}">${t2.name}${t2.ppl === pick ? ' ★' : ''}</button>`)
      .join('');
  const sorted = [...S.workouts].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.created - a.created));
  const lastBody = [...S.body].sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  const msg = n >= 5 ? '最高の週です！' : n >= 3 ? 'いいペースです' : n >= 2 ? '今週は合格ライン達成' : `あと${2 - n}回で合格ライン`;

  v.innerHTML = `
    ${dailyMovesHTML()}
    <div class="card">
      <h2>今週のメイン種目</h2>
      ${LIFT_GOALS.map(([name, goal]) => {
        const d = liftDays(ws, name);
        return `<div class="row" style="justify-content:space-between;padding:4px 0"><span>${name}</span>
          <span>${[...Array(goal)].map((_, i) => (i < d ? '●' : '○')).join(' ')} <b style="color:${d >= goal ? 'var(--accent)' : 'inherit'}">${d}/${goal}${d >= goal ? ' ✓' : ''}</b></span></div>`;
      }).join('')}
      <h3>今週の Push / Pull / Legs（セット数）</h3>
      <div class="stats" style="grid-template-columns:repeat(3,1fr)">${PPL.map(([k, l, d]) => `<div class="stat"><div class="v">${ppl[k]}</div><div class="l">${l}（${d}）</div></div>`).join('')}</div>
    </div>
    <div class="card">
      <h2>今週の筋トレ <span>${n}回</span></h2>
      <p class="small" style="margin:0 0 4px">🏋️ ジム ${nGym}回 ・ 🏥 クリニック ${nClinic}回${nRest ? ` ・ 🧘 休養日 ${nRest}回` : ''}</p>
      <div class="meter"><i style="width:${Math.min(100, (n / 5) * 100)}%"></i></div>
      <div class="meter-marks"><span>0</span><span>2 合格</span><span>3 良い</span><span>5 最高</span></div>
      <p class="small" style="margin:8px 0 0">${msg}</p>
    </div>
    ${ropeWeekHTML(ws)}
    ${cardioWeekHTML(ws)}
    ${balanceHTML()}
    <div class="card">
      <h2>トレーニングを始める</h2>
      <h3>🏋️ ジム（バーベル高重量・駒沢は日曜祝日90分／パーソナルは火曜60分）</h3>
      <div class="row">${tplBtns('gym')}</div>
      <h3>🏥 クリニック（ダンベル・30分）</h3>
      <div class="row">${tplBtns('clinic')}</div>
      <p class="muted" style="margin:6px 0 0">★ 今週いちばん少ない ${PPL.find((x) => x[0] === pick)[1]} がおすすめです。</p>
      <button class="btn ghost wide" style="margin-top:8px" data-skip>飲み会などで行けなかった日を記録</button>
    </div>
    <div class="card">
      <h2>体の感覚 <button class="btn sub sm" data-body>記録</button></h2>
      <p class="muted">${lastBody ? `前回 ${jpDate(lastBody.date)}：お腹 ${esc(lastBody.feel || '-')}${lastBody.weight ? `・${lastBody.weight}kg` : ''}${lastBody.fat ? `・${lastBody.fat}%` : ''}` : 'お腹をつまんだ感覚を、週1回くらい記録しましょう。'}</p>
    </div>
    <div class="card">
      <h2>これまでの記録</h2>
      ${
        sorted.length
          ? sorted
              .slice(0, 30)
              .map((w) =>
                w.skipped
                  ? `<div class="list-item" data-open="${w.id}"><b>${jpDate(w.date)}</b> <span class="muted">行けなかった（${esc(w.reason || '')}）</span></div>`
                  : `<div class="list-item" data-open="${w.id}"><div class="row" style="justify-content:space-between"><b>${jpDate(w.date)}</b><span>${placeOf(w) === 'clinic' ? '🏥' : '🏋️'} ${esc(w.name)}</span></div>
                     <div class="meta">${esc(w.exercises.filter((e) => e.sets.length).map((e) => `${e.name} ${bestSet(e)}`).join('、'))}${w.stretch ? ` ・ ストレッチ${w.stretch}分` : ''}</div>
                     ${w.exercises.some((e) => exVolume(e)) ? `<div class="meta">ボリューム ${fmtKg(w.exercises.reduce((a, e) => a + exVolume(e), 0))}</div>` : ''}</div>`
              )
              .join('')
          : '<p class="muted">まだ記録はありません。</p>'
      }
    </div>`;
  $$('[data-tpl]', v).forEach((b) => (b.onclick = () => openWorkout(null, b.dataset.tpl, t)));
  $$('[data-move]', v).forEach((b) => (b.onclick = () => openMovesDay(t, b.dataset.move)));
  $$('.mv-cell[title]', v).forEach((c) => (c.onclick = () => openMovesDay(c.title)));
  $('[data-moveset]', v).onclick = openMovesSettings;
  $('[data-skip]', v).onclick = () => openSkip(t);
  bindBalance(v);
  $('[data-cardio]', v).onclick = () => openCardio(null);
  $('[data-rope]', v).onclick = () => openCardio(null, 'rope');
  $('[data-ropegoal]', v).onclick = () => {
    const n = Number(prompt('縄跳びの目標（1週間に何回）', String(ropeGoal())));
    if (n >= 1) S.settings.ropeGoal = Math.round(n);
    const g = Number(prompt('二重跳び 連続の目標（回）', String(duGoal())));
    if (g >= 1) S.settings.duGoal = Math.round(g);
    save('settings');
    render();
  };
  $$('[data-cd]', v).forEach((el) => (el.onclick = () => openCardio(el.dataset.cd)));
  $('[data-body]', v).onclick = openBody;
  $$('[data-open]', v).forEach((el) => {
    el.onclick = () => {
      const w = S.workouts.find((x) => x.id === el.dataset.open);
      if (w.skipped) {
        if (confirm('この「行けなかった」記録を消しますか？')) {
          S.workouts = S.workouts.filter((x) => x.id !== w.id);
          save('workouts');
          render();
        }
      } else openWorkout(w.id);
    };
  });
}

// 自重で始める種目（記録するときに「自重」が最初から選ばれる）
const BW_DEFAULT = new Set(['懸垂', '斜め懸垂', 'ディップス', '腕立て伏せ', 'アブローラー', 'レッグレイズ']);
const RPE_LIST = ['6', '6.5', '7', '7.5', '8', '8.5', '9', '9.5', '10'];
function setText(s) {
  const load = s.bw ? (s.kg ? `自重+${s.kg}kg` : '自重') : s.kg ? `${s.kg}kg` : '';
  return `${load ? `${load}×${s.reps || 0}` : `${s.reps || 0}回`}${s.rpe ? ` @${s.rpe}` : ''}${s.fail ? '🔥' : ''}`;
}
function bestSet(e) {
  const sets = e.sets.filter((s) => s.reps);
  if (!sets.length) return '';
  const best = sets.reduce((a, s) => (Number(s.kg || 0) > Number(a.kg || 0) || (Number(s.kg || 0) === Number(a.kg || 0) && Number(s.reps) > Number(a.reps)) ? s : a));
  return `${setText(best)}（${sets.length}セット）`;
}
function prevOf(name, beforeId, date) {
  const list = S.workouts
    .filter((w) => !w.skipped && w.id !== beforeId && w.date <= date)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.created - a.created));
  for (const w of list) {
    const e = w.exercises.find((x) => x.name === name && x.sets.some((s) => s.reps));
    if (e) return { date: w.date, sets: e.sets.filter((s) => s.reps) };
  }
  return null;
}

function openWorkoutStart(date) {
  const sheet = openSheet('どのメニュー？', `<div class="row">${Object.entries(TEMPLATES)
    .map(([k, t]) => `<button class="btn sub grow" data-tpl="${k}">${t.name}</button>`)
    .join('')}</div><button class="btn wide" data-cardio2 style="margin-top:10px">🏃 有酸素（ウォーキング・ジョギング）</button><button class="btn wide sub" data-rope2 style="margin-top:8px">🪢 縄跳び</button>`);
  $$('[data-tpl]', sheet).forEach((b) => (b.onclick = () => openWorkout(null, b.dataset.tpl, date)));
  $('[data-cardio2]', sheet).onclick = () => openCardio(null);
  $('[data-rope2]', sheet).onclick = () => openCardio(null, 'rope');
}

function openWorkout(id, tplKey, date) {
  const existing = id ? S.workouts.find((w) => w.id === id) : null;
  const w = existing
    ? structuredClone(existing)
    : {
        id: uid(),
        created: Date.now(),
        date: date || today(),
        tpl: tplKey,
        name: TEMPLATES[tplKey].name,
        exercises: TEMPLATES[tplKey].exercises.map((name) => ({ name, sets: [] })),
        note: '',
      };

  const xpOpen = new Set(); // 部位を編集中の種目
  const draw = () => {
    const sheet = openSheet(esc(w.name), `
      <label class="field"><span>日付</span><input type="date" id="w-date" value="${w.date}"></label>
      <p class="muted">自重の種目は「自重」を押します。加重するときは、付けた重りの重さをkgに入れます。RPEは 10＝限界、9＝あと1回、8＝あと2回、7＝あと3回。出し切ったセットには🔥。</p>
      <div class="card" id="ex-list">
        ${w.exercises
          .map((e, ei) => {
            const prev = prevOf(e.name, w.id, w.date);
            return `<div class="exercise">
              <div class="row" style="justify-content:space-between"><b>${esc(e.name)}</b><button class="btn ghost sm" data-rmex="${ei}">外す</button></div>
              <button type="button" class="ptag-row" data-xpopen="${ei}">${partsOf(e.name)
                .map((pt) => `<span class="pt"><i style="background:${PART_COLOR[pt]}"></i>${pt}</span>`)
                .join('')}<span class="muted small">${partsOf(e.name)[0] === 'その他' ? '部位を決める ✎' : '✎'}</span></button>
              ${xpOpen.has(ei) ? `<div class="choices" style="margin:4px 0 6px">${PARTS.filter(([pt]) => pt !== 'その他')
                .map(([pt]) => `<button type="button" class="choice sm${partsOf(e.name).includes(pt) ? ' on' : ''}" data-xpt="${ei}" data-pt="${pt}">${pt}</button>`)
                .join('')}</div>` : ''}
              <div class="prev">${prev ? `前回 ${jpDate(prev.date)}：${prev.sets.map(setText).join(' / ')}` : '前回の記録なし'}</div>
              ${e.sets
                .map(
                  (s, si) => `<div class="set-box">
                  <div class="set-row"><span class="no">${si + 1}</span>
                    <button type="button" class="choice sm${s.bw ? ' on' : ''}" data-bw="${ei}-${si}">自重</button>
                    ${s.bw ? '<span class="small">＋</span>' : ''}<input class="num" type="number" inputmode="decimal" placeholder="${s.bw ? '0' : 'kg'}" value="${esc(s.kg ?? '')}" data-kg="${ei}-${si}"> kg ×
                    <input class="num" type="number" inputmode="numeric" placeholder="回" value="${esc(s.reps ?? '')}" data-reps="${ei}-${si}"> 回</div>
                  <div class="set-row" style="padding-left:28px">
                    <select class="rpe" data-rpe="${ei}-${si}"><option value="">RPE</option>${RPE_LIST.map((r) => `<option ${String(s.rpe) === r ? 'selected' : ''}>${r}</option>`).join('')}</select>
                    <button type="button" class="choice sm${s.fail ? ' on' : ''}" data-fail="${ei}-${si}">🔥 出し切った</button>
                    <button class="btn ghost sm" data-rmset="${ei}-${si}" style="margin-left:auto">✕</button></div>
                  </div>`
                )
                .join('')}
              <button class="btn sub sm" data-addset="${ei}" style="margin-top:4px">＋ セット</button>
            </div>`;
          })
          .join('')}
      </div>
      <div class="row">
        <select id="add-ex" class="grow">
          <option value="">＋ 種目を追加</option>
          ${[...new Set([...Object.values(TEMPLATES).flatMap((t) => t.exercises), ...EXTRA_EXERCISES, ...knownExercises()])]
            .filter((n) => !w.exercises.some((e) => e.name === n))
            .map((n) => `<option>${esc(n)}</option>`)
            .join('')}
          <option value="__new">（自分で入力）</option>
        </select>
      </div>
      <label class="field"><span>🧘 ストレッチ（任意）</span><span class="row"><input type="number" inputmode="numeric" class="num" id="w-stretch" value="${esc(w.stretch ?? '')}" placeholder="分"> 分</span></label>
      <label class="field"><span class="row" style="justify-content:space-between">メモ（調子、フォームで気づいたこと） ${voiceBtn('w-note')}</span>
        <textarea id="w-note">${esc(w.note)}</textarea></label>
      <div class="row">
        <button class="btn grow" id="w-save">保存</button>
        ${existing ? '<button class="btn ghost" id="w-del">削除</button>' : ''}
      </div>`);

    const sync = () => {
      w.date = $('#w-date', sheet).value || w.date;
      w.note = $('#w-note', sheet).value;
      w.stretch = $('#w-stretch', sheet).value === '' ? '' : Number($('#w-stretch', sheet).value);
      $$('[data-kg]', sheet).forEach((i) => {
        const [ei, si] = i.dataset.kg.split('-').map(Number);
        if (!w.exercises[ei]?.sets[si]) return;
        w.exercises[ei].sets[si].kg = i.value === '' ? '' : Number(i.value);
      });
      $$('[data-reps]', sheet).forEach((i) => {
        const [ei, si] = i.dataset.reps.split('-').map(Number);
        if (!w.exercises[ei]?.sets[si]) return;
        w.exercises[ei].sets[si].reps = i.value === '' ? '' : Number(i.value);
      });
      $$('[data-rpe]', sheet).forEach((i) => {
        const [ei, si] = i.dataset.rpe.split('-').map(Number);
        if (!w.exercises[ei]?.sets[si]) return;
        w.exercises[ei].sets[si].rpe = i.value === '' ? '' : Number(i.value);
      });
    };
    const scroll = sheet.scrollTop;
    // 画面の読み取りは、呼ぶ側が変更の前に済ませておく（消したあとに古い画面を読むと番号がずれる）
    const redraw = () => {
      const top = $('.sheet').scrollTop;
      draw();
      $('.sheet').scrollTop = top;
    };
    sheet.scrollTop = scroll;

    sheet.addEventListener('click', (e) => {
      const t = e.target;
      if (t.dataset.addset !== undefined) {
        sync();
        const ex = w.exercises[Number(t.dataset.addset)];
        const last = ex.sets[ex.sets.length - 1] || prevOf(ex.name, w.id, w.date)?.sets[0] || { kg: '', reps: '', bw: BW_DEFAULT.has(ex.name) };
        ex.sets.push({ kg: last.kg ?? '', reps: last.reps ?? '', bw: !!last.bw });
        redraw();
      } else if (t.dataset.bw || t.dataset.fail) {
        sync();
        const [ei, si] = (t.dataset.bw || t.dataset.fail).split('-').map(Number);
        const st = w.exercises[ei].sets[si];
        if (t.dataset.bw) st.bw = !st.bw;
        else st.fail = !st.fail;
        redraw();
      } else if (t.dataset.rmset) {
        sync();
        const [ei, si] = t.dataset.rmset.split('-').map(Number);
        w.exercises[ei].sets.splice(si, 1);
        redraw();
      } else if (t.dataset.rmex !== undefined) {
        sync();
        xpOpen.clear();
        w.exercises.splice(Number(t.dataset.rmex), 1);
        redraw();
      } else if (t.closest('[data-xpopen]')) {
        sync();
        const ei = Number(t.closest('[data-xpopen]').dataset.xpopen);
        xpOpen.has(ei) ? xpOpen.delete(ei) : xpOpen.add(ei);
        redraw();
      } else if (t.dataset.xpt !== undefined) {
        sync();
        setExParts(w.exercises[Number(t.dataset.xpt)].name, t.dataset.pt);
        redraw();
      }
    });
    $('#add-ex', sheet).onchange = (e) => {
      let name = e.target.value;
      if (name === '__new') name = (prompt('種目の名前') || '').trim();
      if (!name) return;
      sync();
      w.exercises.push({ name, sets: [] });
      redraw();
    };
    $('#w-save', sheet).onclick = () => {
      sync();
      w.exercises.forEach((e) => (e.sets = e.sets.filter((s) => s.reps !== '' || s.kg !== '')));
      const i = S.workouts.findIndex((x) => x.id === w.id);
      if (i >= 0) S.workouts[i] = w;
      else S.workouts.push(w);
      save('workouts');
      closeSheet();
      const n = weekWorkouts(weekStart(today())).length;
      toast(existing ? '直しました' : `おつかれさまでした！今週${n}回目です`);
      render();
    };
    $('#w-del', sheet)?.addEventListener('click', () => {
      if (!confirm('このトレーニングの記録を消しますか？')) return;
      S.workouts = S.workouts.filter((x) => x.id !== w.id);
      save('workouts');
      closeSheet();
      render();
    });
  };
  draw();
}

function knownExercises() {
  return S.workouts.flatMap((w) => (w.exercises || []).map((e) => e.name));
}

function openSkip(date) {
  const sheet = openSheet('行けなかった日', `
    <label class="field"><span>日付</span><input type="date" id="s-date" value="${date}"></label>
    <h3>どのトレーニング？</h3>${choicesHTML('tpl', Object.entries(TEMPLATES).filter(([k]) => k !== 'free').map(([k, t]) => [k, t.name]), null)}
    <h3>理由</h3>${choicesHTML('reason', ['飲み会', '仕事', '体調', 'そのほか'].map((r) => [r, r]), '飲み会')}
    <button class="btn wide" id="s-save" style="margin-top:12px">記録</button>`);
  bindChoices(sheet, 'tpl', () => {});
  bindChoices(sheet, 'reason', () => {});
  $('#s-save', sheet).onclick = () => {
    const tk = picked(sheet, 'tpl');
    S.workouts.push({ id: uid(), created: Date.now(), date: $('#s-date', sheet).value || date, skipped: true, tpl: tk, name: tk ? TEMPLATES[tk].name : '', reason: picked(sheet, 'reason') || '', exercises: [] });
    save('workouts');
    closeSheet();
    toast('記録しました。次の機会にいきましょう');
    render();
  };
}

/* ---------- 有酸素（ウォーキング・ジョギング） ---------- */
// 消費カロリーは「(METs − 1) × 体重kg × 時間」で、安静にしていた分を引いた“運動で増えた分”の目安。
// 脂肪の重さは「体脂肪1kg ≒ 7,200kcal」で換算した目安。
const CARDIO = [
  ['walk', 'ウォーキング', 3.5],
  ['brisk', '早歩き', 4.3],
  ['jog', 'ジョギング', 7.0],
  ['run', 'ランニング', 9.0],
  ['rope', '縄跳び', 11.8],
];
// 縄跳び：続けて跳ぶ（ゆっくり、METs 8.8）／休み休み（30秒跳ぶ・30秒休む、跳んだ時間だけ 11.8 で数える）
// 縄跳びの種類（c.rope）。新しい記録は前回の種類から始める
const ROPE_TYPES = [['vinyl', 'ビニール'], ['cord', '縄']];
const ropeTypeLabel = (k) => ROPE_TYPES.find((x) => x[0] === k)?.[1] || '';
const lastRopeType = () => [...S.cardio].filter((c) => c.kind === 'rope' && c.rope).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.created - a.created))[0]?.rope || 'vinyl';
const ROPE_STYLE = [['int', '休み休み'], ['cont', '続けて跳ぶ']];
const ropeGoal = () => Number(S.settings.ropeGoal) || 2;
const ropeJumpMin = (c) => (c.jumpSec ? c.jumpSec / 60 : c.style === 'cont' ? c.min : c.min / 2);
// 回数だけのときの、跳んだ秒数の目安（1分に120回＝1秒に2回）
const ROPE_PER_SEC = 2;
// 跳び方の中身 → 跳んだ回数・跳んだ秒数・休みも入れた合計秒数
function ropeSetCalc(x) {
  if (x.style === 'cont') {
    const reps = Number(x.cReps) || 0, sec = Number(x.cSec) || (reps ? Math.round(reps / ROPE_PER_SEC) : 0);
    return { reps, jumpSec: sec, totalSec: sec };
  }
  const v = Number(x.sVal) || 0, rest = Number(x.sRest) || 0, n = Number(x.sN) || 0;
  if (!v || !n) return { reps: 0, jumpSec: 0, totalSec: 0 };
  const one = x.sUnit === 'sec' ? v : Math.round(v / ROPE_PER_SEC);
  return { reps: x.sUnit === 'sec' ? 0 : v * n, jumpSec: one * n, totalSec: one * n + rest * Math.max(0, n - 1) };
}
function ropeSetText(c) {
  if (c.style === 'cont') return c.cReps || c.cSec ? `続けて ${[c.cReps ? `${c.cReps}回` : '', c.cSec ? secLabel(c.cSec) : ''].filter(Boolean).join('・')}` : '続けて';
  return c.sVal && c.sN ? `${c.sVal}${c.sUnit === 'sec' ? '秒' : '回'}跳ぶ・${c.sRest || 0}秒休み×${c.sN}本` : '休み休み';
}
function cardioKcalOf(c, kg) {
  if (c.kind !== 'rope') return cardioKcal(c.kind, c.min, kg);
  return c.style === 'cont' ? Math.round((8.8 - 1) * kg * (c.min / 60)) : Math.round((11.8 - 1) * kg * (ropeJumpMin(c) / 60));
}
// 山登りの上乗せ：縄跳び1分ごと1m（休み休みでも合計の時間で数える）＋二重跳び10回ごと1m
const ropeClimbM = (c) => Math.round(c.min || 0) + Math.floor((Number(c.du) || 0) / 10);
// 二重跳びの連続の最高記録（c.duBest）。目標は S.settings.duGoal（最初は50回）
const duGoal = () => Number(S.settings.duGoal) || 50;
function duBestInfo() {
  const list = S.cardio.filter((c) => c.kind === 'rope' && Number(c.duBest) > 0).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.created - b.created));
  let best = 0;
  const ups = []; // 記録を更新した日
  list.forEach((c) => {
    if (Number(c.duBest) > best) {
      best = Number(c.duBest);
      ups.push({ date: c.date, n: best });
    }
  });
  return { best, ups, last: list[list.length - 1] };
}
function duBestHTML() {
  const { best, ups, last } = duBestInfo();
  const goal = duGoal();
  const pct = Math.min(100, Math.round((best / goal) * 100));
  const per = ROPE_TYPES.map(([k, l]) => [l, Math.max(0, ...S.cardio.filter((c) => c.kind === 'rope' && c.rope === k).map((c) => Number(c.duBest) || 0))]).filter(([, n]) => n > 0);
  return `<div class="du-best">
    <div class="row" style="justify-content:space-between;align-items:baseline"><b>🏆 二重跳び 連続の最高</b><span><b class="du-n">${best}</b>回 / ${goal}回</span></div>
    <div class="meter"><i style="width:${pct}%"></i></div>
    <p class="small" style="margin:4px 0 0">${best >= goal ? '🎉 目標達成！' : `達成率 <b>${pct}%</b> ・ あと${goal - best}回`}${last && Number(last.duBest) < best ? ` ・ 前回 ${last.duBest}回` : ''}${per.length ? ` ・ ${per.map(([l, n]) => `${l} ${n}回`).join('／')}` : ''}${ups.length > 1 ? ` ・ 更新 ${ups.slice(-4).map((u) => `${Number(u.date.slice(5, 7))}/${Number(u.date.slice(8))} ${u.n}回`).join(' → ')}` : ''}</p>
  </div>`;
}
function ropeWeekHTML(ws) {
  const list = S.cardio.filter((c) => c.kind === 'rope' && c.date >= ws && c.date <= addDays(ws, 6));
  const days = new Set(list.map((c) => c.date)).size;
  const goal = ropeGoal();
  const min = list.reduce((a, c) => a + (c.min || 0), 0);
  const du = list.reduce((a, c) => a + (Number(c.du) || 0), 0);
  const m = list.reduce((a, c) => a + ropeClimbM(c), 0);
  return `<div class="card${days >= goal ? ' good' : ''}">
    <h2>🪢 縄跳び <span>${days} / ${goal}回</span></h2>
    <div class="meter"><i style="width:${Math.min(100, (days / goal) * 100)}%"></i></div>
    <p class="small" style="margin:6px 0 0">${days >= goal ? '今週の目標達成！' : `今週あと${goal - days}回`} ・ 合計${min}分${du ? `・二重跳び${du}回` : ''}${m ? ` ・ 山登り +${m}m` : ''}</p>
    ${duBestHTML()}
    <div class="row" style="margin-top:8px"><button class="btn grow" data-rope>＋ 縄跳びを記録</button><button class="btn ghost sm" data-ropegoal>目標を変える</button></div>
  </div>`;
}
function bodyWeight() {
  const last = [...S.body].filter((b) => b.weight).sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  return last?.weight || S.settings.weight || null;
}
const cardioKcal = (kind, min, kg) => Math.round((CARDIO.find((c) => c[0] === kind)[2] - 1) * kg * (min / 60));
const fatGrams = (kcal) => Math.round(kcal / 7.2);

function cardioWeekHTML(ws) {
  const list = S.cardio.filter((c) => c.date >= ws && c.date <= addDays(ws, 6));
  const min = list.reduce((a, c) => a + c.min, 0);
  const kcal = list.reduce((a, c) => a + (c.kcal || 0), 0);
  const recent = [...S.cardio].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.created - a.created)).slice(0, 5);
  return `<div class="card">
    <h2>有酸素 <button class="btn sub sm" data-cardio>＋ 記録</button></h2>
    <div class="stats" style="grid-template-columns:repeat(3,1fr)">
      <div class="stat"><div class="v">${minutesLabel(min)}</div><div class="l">今週の合計</div></div>
      <div class="stat"><div class="v">${kcal}</div><div class="l">kcal（目安）</div></div>
      <div class="stat"><div class="v">${fatGrams(kcal)}g</div><div class="l">脂肪に換算</div></div>
    </div>
    ${recent.map((c) => `<div class="list-item" data-cd="${c.id}"><div class="row" style="justify-content:space-between"><b>${jpDate(c.date)} ${c.kind === 'rope' ? '🪢 ' : ''}${esc(CARDIO.find((x) => x[0] === c.kind)?.[1] || '')} ${c.min}分</b><span class="small">${c.kcal}kcal・脂肪${fatGrams(c.kcal)}g</span></div>
      <div class="meta">${[c.kind === 'rope' && c.rope ? ropeTypeLabel(c.rope) : '', c.kind === 'rope' ? ropeSetText(c) : '', c.reps && c.style !== 'cont' ? `計${c.reps}回` : '', c.du ? `二重跳び${c.du}回` : '', c.duBest ? `連続${c.duBest}回` : '', c.kind === 'rope' ? `山登り+${ropeClimbM(c)}m` : '', c.fasted ? '空腹時' : '', c.km ? `${c.km}km` : ''].filter(Boolean).join('・')}</div></div>`).join('')}
  </div>`;
}

function openCardio(id, kind0) {
  const existing = id ? S.cardio.find((c) => c.id === id) : null;
  const c = existing ? { ...existing } : { id: uid(), created: Date.now(), date: today(), kind: kind0 || 'jog', min: kind0 === 'rope' ? 10 : 20, fasted: new Date().getHours() < 10, km: '' };
  if (c.kind === 'rope' && !c.style) c.style = 'int';
  const kg0 = bodyWeight();
  const sheet = openSheet(existing ? '有酸素' : '有酸素を記録', `
    <label class="field"><span>日付</span><input type="date" id="cd-date" value="${c.date}"></label>
    <h3>種類</h3>${choicesHTML('cdkind', CARDIO.map(([k, l]) => [k, l]), c.kind)}
    <div id="cd-rope"${c.kind === 'rope' ? '' : ' hidden'}>
      <h3>縄跳びの種類</h3>${choicesHTML('cdrope', ROPE_TYPES, c.rope || lastRopeType())}
      <h3>跳び方</h3>${choicesHTML('cdstyle', ROPE_STYLE, c.style || 'int')}
      <div id="cd-sint" class="rope-set"${c.style === 'cont' ? ' hidden' : ''}>
        <div class="row" style="align-items:center;gap:6px;flex-wrap:wrap">1本 <input type="number" inputmode="numeric" class="num" id="cd-sval" value="${esc(c.sVal || '')}" placeholder="30">${choicesHTML('cdsunit', [['rep', '回'], ['sec', '秒']], c.sUnit || 'rep')} 跳ぶ</div>
        <div class="row" style="align-items:center;gap:6px;flex-wrap:wrap;margin-top:6px">休み <input type="number" inputmode="numeric" class="num" id="cd-srest" value="${esc(c.sRest ?? 30)}"> 秒 × <input type="number" inputmode="numeric" class="num" id="cd-sn" value="${esc(c.sN || '')}" placeholder="5"> 本</div>
      </div>
      <div id="cd-scont" class="rope-set"${c.style === 'cont' ? '' : ' hidden'}>
        <div class="row" style="align-items:center;gap:6px;flex-wrap:wrap"><input type="number" inputmode="numeric" class="num" id="cd-creps" value="${esc(c.cReps || '')}" placeholder="0"> 回 ・ <input type="number" inputmode="numeric" class="num" id="cd-csec" value="${esc(c.cSec || '')}" placeholder="0"> 秒 <span class="small muted">（わかる方だけでOK）</span></div>
      </div>
      <p class="small" id="cd-ssum" style="margin:6px 0 0"></p>
    </div>
    <h3>時間</h3>
    <div class="row">${choicesHTML('cdmin', [5, 10, 15, 20, 30, 45, 60].map((m) => [String(m), `${m}分`]), String(c.min))}
      <input type="number" inputmode="numeric" class="num" id="cd-min" value="${c.min}"> 分</div>
    <div id="cd-rope2"${c.kind === 'rope' ? '' : ' hidden'}>
      <p class="small muted" style="margin:4px 0 0">時間は休みも入れた合計です。上の本数などを入れると自動で入ります。</p>
      <div class="row" style="align-items:center;gap:6px;margin-top:6px"><span>二重跳び 合計（任意）</span><input type="number" inputmode="numeric" class="num" id="cd-du" value="${esc(c.du || '')}" placeholder="0"> 回</div>
      <div class="row" style="align-items:center;gap:6px;margin-top:6px"><span>🏆 二重跳び 連続で何回跳べた？（いちばんよかった1本）</span><input type="number" inputmode="numeric" class="num" id="cd-dub" value="${esc(c.duBest || '')}" placeholder="0"> 回</div>
      <p class="small muted" style="margin:2px 0 0" id="cd-dubinfo"></p>
    </div>
    <label class="check"><input type="checkbox" id="cd-fast" ${c.fasted ? 'checked' : ''}> 空腹時（朝食の前）</label>
    <div class="row">
      <label class="field grow"><span>距離（任意）</span><input type="number" inputmode="decimal" id="cd-km" value="${esc(c.km)}" placeholder="km"></label>
      <label class="field grow"><span>体重（計算用）</span><input type="number" inputmode="decimal" id="cd-kg" value="${esc(kg0 ?? '')}" placeholder="kg"></label>
    </div>
    <div class="card good" id="cd-est"></div>
    <div class="row"><button class="btn grow" id="cd-save">保存</button>${existing ? '<button class="btn ghost" id="cd-del">削除</button>' : ''}</div>
    <p class="muted">消費カロリーと脂肪の量は、運動の強さ（METs）と体重から出した目安です。</p>`);
  const setIn = () => ({ style: picked(sheet, 'cdstyle') || c.style || 'int', sVal: Number($('#cd-sval', sheet).value) || 0, sUnit: picked(sheet, 'cdsunit') || 'rep', sRest: Number($('#cd-srest', sheet).value) || 0, sN: Number($('#cd-sn', sheet).value) || 0, cReps: Number($('#cd-creps', sheet).value) || 0, cSec: Number($('#cd-csec', sheet).value) || 0 });
  const onSet = (auto) => {
    const x = setIn();
    $('#cd-sint', sheet).hidden = x.style === 'cont';
    $('#cd-scont', sheet).hidden = x.style !== 'cont';
    const r = ropeSetCalc(x);
    $('#cd-ssum', sheet).innerHTML = r.totalSec ? `跳んだ ${r.reps ? `<b>${r.reps}回</b>・` : ''}${secLabel(r.jumpSec)}${x.style === 'cont' ? '' : `（休みも入れて ${secLabel(r.totalSec)}）`}${r.reps && !(x.style === 'cont' ? x.cSec : x.sUnit === 'sec') ? '<span class="muted">　※秒は1秒2回の目安</span>' : ''}` : '';
    if (auto && r.totalSec) {
      const m = Math.max(1, Math.round(r.totalSec / 60));
      $('#cd-min', sheet).value = m;
      $$('[data-choice="cdmin"] .choice', sheet).forEach((b) => b.classList.toggle('on', b.dataset.v === String(m)));
    }
    est();
  };
  const cur = () => ({ kind: picked(sheet, 'cdkind') || c.kind, min: Number($('#cd-min', sheet).value) || 0, style: picked(sheet, 'cdstyle') || c.style || 'int', jumpSec: ropeSetCalc(setIn()).jumpSec, du: Number($('#cd-du', sheet).value) || 0 });
  const est = () => {
    const x = cur();
    $('#cd-rope', sheet).hidden = x.kind !== 'rope';
    $('#cd-rope2', sheet).hidden = x.kind !== 'rope';
    const kg = Number($('#cd-kg', sheet).value) || 0;
    const climb = x.kind === 'rope' ? `<br><span class="small">⛰ 山登り +${ropeClimbM(x)}m（1分ごと1m${x.du ? '＋二重跳び10回ごと1m' : ''}）</span>` : '';
    if (!kg) return ($('#cd-est', sheet).innerHTML = `<p class="small" style="margin:0">体重を入れると、消費カロリーの目安が出ます。</p>${climb}`);
    const kcal = cardioKcalOf(x, kg);
    $('#cd-est', sheet).innerHTML = `<b>約${kcal}kcal</b>（脂肪に換算すると約${fatGrams(kcal)}g）${climb}`;
  };
  bindChoices(sheet, 'cdkind', (k) => {
    if (k === 'rope' && !existing && Number($('#cd-min', sheet).value) === 20) $('#cd-min', sheet).value = 10;
    est();
  });
  bindChoices(sheet, 'cdstyle', () => onSet(true));
  bindChoices(sheet, 'cdsunit', () => onSet(true));
  ['#cd-sval', '#cd-srest', '#cd-sn', '#cd-creps', '#cd-csec'].forEach((q) => ($(q, sheet).oninput = () => onSet(true)));
  onSet(false);
  $('#cd-du', sheet).oninput = est;
  const prevBest = Math.max(0, ...S.cardio.filter((x) => x.kind === 'rope' && x.id !== c.id).map((x) => Number(x.duBest) || 0));
  const typeBest = (k) => Math.max(0, ...S.cardio.filter((x) => x.kind === 'rope' && x.id !== c.id && x.rope === k).map((x) => Number(x.duBest) || 0));
  const dubInfo = () => {
    const n = Number($('#cd-dub', sheet).value) || 0;
    const k = picked(sheet, 'cdrope') || c.rope || lastRopeType();
    const tb = typeBest(k);
    $('#cd-dubinfo', sheet).textContent = `これまでの最高 ${prevBest}回（${ropeTypeLabel(k)}では${tb}回） ・ 目標 ${duGoal()}回${n ? `（達成率 ${Math.min(100, Math.round((n / duGoal()) * 100))}%${n > prevBest ? ' 🎉 最高記録の更新！' : n > tb ? ` 🎉 ${ropeTypeLabel(k)}での最高を更新！` : ''}）` : ''}`;
  };
  $('#cd-dub', sheet).oninput = dubInfo;
  bindChoices(sheet, 'cdrope', dubInfo);
  dubInfo();
  bindChoices(sheet, 'cdmin', (m) => {
    if (m) $('#cd-min', sheet).value = m;
    est();
  });
  $('#cd-min', sheet).oninput = est;
  $('#cd-kg', sheet).oninput = est;
  est();
  $('#cd-save', sheet).onclick = () => {
    const kg = Number($('#cd-kg', sheet).value) || 0;
    c.date = $('#cd-date', sheet).value || c.date;
    c.kind = picked(sheet, 'cdkind') || c.kind;
    c.min = Number($('#cd-min', sheet).value) || 0;
    c.fasted = $('#cd-fast', sheet).checked;
    c.km = $('#cd-km', sheet).value;
    if (c.kind === 'rope') {
      c.style = picked(sheet, 'cdstyle') || c.style || 'int';
      c.du = Number($('#cd-du', sheet).value) || 0;
      c.duBest = Number($('#cd-dub', sheet).value) || 0;
      c.rope = picked(sheet, 'cdrope') || c.rope || lastRopeType();
      const x = setIn();
      ['sVal', 'sUnit', 'sRest', 'sN', 'cReps', 'cSec'].forEach((k) => delete c[k]);
      if (c.style === 'cont') Object.assign(c, x.cReps ? { cReps: x.cReps } : {}, x.cSec ? { cSec: x.cSec } : {});
      else if (x.sVal && x.sN) Object.assign(c, { sVal: x.sVal, sUnit: x.sUnit, sRest: x.sRest, sN: x.sN });
      const r = ropeSetCalc({ ...x, style: c.style });
      if (r.jumpSec) c.jumpSec = r.jumpSec;
      else delete c.jumpSec;
      if (r.reps) c.reps = r.reps;
      else delete c.reps;
      if (c.duBest > c.du) c.du = c.duBest;
    } else {
      delete c.style;
      delete c.du;
      delete c.duBest;
      delete c.rope;
    }
    c.kcal = kg ? cardioKcalOf(c, kg) : 0;
    if (!c.min) return toast('時間を入れてください');
    if (kg && kg !== bodyWeight()) {
      S.settings.weight = kg;
      save('settings');
    }
    const i = S.cardio.findIndex((x) => x.id === c.id);
    if (i >= 0) S.cardio[i] = c;
    else S.cardio.push(c);
    save('cardio');
    closeSheet();
    if (c.kind === 'rope' && c.duBest > prevBest) toast(`🎉 二重跳び ${c.duBest}回！最高記録の更新です（目標${duGoal()}回の${Math.min(100, Math.round((c.duBest / duGoal()) * 100))}%）`, 4000);
    else if (c.kind === 'rope' && c.duBest && c.duBest > typeBest(c.rope)) toast(`🎉 ${ropeTypeLabel(c.rope)}で二重跳び ${c.duBest}回！${ropeTypeLabel(c.rope)}での最高を更新です`, 4000);
    else toast((c.kcal ? `おつかれさまです！約${c.kcal}kcal、脂肪約${fatGrams(c.kcal)}g分です` : '記録しました') + (c.kind === 'rope' ? `（山登り +${ropeClimbM(c)}m）` : ''));
    render();
  };
  $('#cd-del', sheet)?.addEventListener('click', () => {
    if (!confirm('この記録を消しますか？')) return;
    S.cardio = S.cardio.filter((x) => x.id !== c.id);
    save('cardio');
    closeSheet();
    render();
  });
}

function openBody() {
  const sheet = openSheet('体の感覚', `
    <h3>お腹をつまんだ感じ（前と比べて）</h3>${choicesHTML('feel', ['薄くなった', '同じ', '厚くなった'].map((x) => [x, x]), null)}
    <div class="row">
      <label class="field grow"><span>体重（任意）</span><input type="number" inputmode="decimal" id="b-w" placeholder="kg"></label>
      <label class="field grow"><span>体脂肪（任意）</span><input type="number" inputmode="decimal" id="b-f" placeholder="%"></label>
    </div>
    <button class="btn wide" id="b-save">記録</button>
    <p class="muted">お腹の写真の記録は、次の段階で追加します。</p>`);
  bindChoices(sheet, 'feel', () => {});
  $('#b-save', sheet).onclick = () => {
    const w = $('#b-w', sheet).value;
    const f = $('#b-f', sheet).value;
    S.body.push({ id: uid(), date: today(), feel: picked(sheet, 'feel'), weight: w ? Number(w) : null, fat: f ? Number(f) : null });
    save('body');
    closeSheet();
    toast('記録しました');
    render();
  };
}

/* ---------- 部位のバランス（1か月） ---------- */
// 部位ごとの色。色だけに頼らず、カレンダーにも棒にも部位の文字を必ず添える。
const PARTS = [
  ['胸', '#2a78d6'],
  ['背中', '#eb6834'],
  ['脚', '#1baf7a'],
  ['肩', '#eda100'],
  ['腕', '#e87ba4'],
  ['腹', '#6250d6'],
  ['その他', '#9aa39f'],
];
const PART_COLOR = Object.fromEntries(PARTS);
// 種目 → 鍛える部位（複数あれば両方に数える）。分からない種目は設定で決められる。
const EX_PARTS = {
  ベンチプレス: ['胸'],
  インクラインベンチプレス: ['胸'],
  ダンベルプレス: ['胸'],
  腕立て伏せ: ['胸'],
  加重腕立て: ['胸'],
  ディップス: ['胸', '腕'],
  懸垂: ['背中'],
  斜め懸垂: ['背中'],
  ラットプルダウン: ['背中'],
  ダンベルロウ: ['背中'],
  デッドリフト: ['背中', '脚'],
  スクワット: ['脚'],
  ブルガリアンスクワット: ['脚'],
  レッグプレス: ['脚'],
  ショルダープレス: ['肩'],
  サイドレイズ: ['肩'],
  アームカール: ['腕'],
  アブローラー: ['腹'],
  オーバーヘッドプレス: ['肩'],
  リアレイズ: ['肩'],
  フレンチプレス: ['腕'],
  ダンベルカール: ['腕'],
  ルーマニアンデッドリフト: ['脚'],
  カーフレイズ: ['脚'],
  レッグレイズ: ['腹'],
};
const partsOf = (name) => S.settings.exParts?.[name] || EX_PARTS[name] || ['その他'];
function setExParts(name, pt) {
  const cur = partsOf(name).filter((x) => x !== 'その他');
  const next = cur.includes(pt) ? cur.filter((x) => x !== pt) : [...cur, pt];
  S.settings.exParts = S.settings.exParts || {};
  S.settings.exParts[name] = next.length ? next : ['その他'];
  save('settings');
}
let balanceMonth = null;

// その月の、日ごと・部位ごとのセット数
// 1セットのボリューム（重量×回数）。自重の種目は、体重が分かれば体重＋付けた重りで数える
function setVolume(st) {
  const reps = Number(st.reps) || 0;
  const load = st.bw ? (Number(bodyWeight()) || 0) + (Number(st.kg) || 0) : Number(st.kg) || 0;
  return load * reps;
}
const exVolume = (e) => e.sets.reduce((a, st) => a + setVolume(st), 0);
const fmtKg = (n) => `${Math.round(n).toLocaleString()}kg`;
let balanceMode = 'sets';

function monthParts(ym) {
  const days = {};
  const total = Object.fromEntries(PARTS.map(([p]) => [p, 0]));
  const vol = Object.fromEntries(PARTS.map(([p]) => [p, 0]));
  let sum = 0; // 2つの部位に効く種目も1回だけ数えた合計
  for (const w of S.workouts) {
    if (w.skipped || monthKey(w.date) !== ym) continue;
    for (const e of w.exercises) {
      const n = e.sets.filter((s) => s.reps).length;
      if (!n) continue;
      const v = exVolume(e);
      sum += v;
      for (const p of partsOf(e.name)) {
        total[p] += n;
        vol[p] += v;
        days[w.date] = days[w.date] || {};
        days[w.date][p] = (days[w.date][p] || 0) + n;
      }
    }
  }
  return { days, total, vol, sum };
}
const prevMonth = (ym) => {
  const d = parseYmd(ym + '-01');
  d.setMonth(d.getMonth() - 1);
  return ymd(d).slice(0, 7);
};

function balanceHTML() {
  const ym = balanceMonth || today().slice(0, 7);
  const cur = monthParts(ym);
  const lastAll = monthParts(prevMonth(ym));
  const last = lastAll.total;
  const isVol = balanceMode === 'vol';
  const curV = isVol ? cur.vol : cur.total;
  const lastV = isVol ? lastAll.vol : last;
  const fmtV = (n) => (isVol ? fmtKg(n) : n);
  const first = parseYmd(ym + '-01');
  const lead = (first.getDay() + 6) % 7; // 月曜はじまり
  const nDays = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push('<div class="cal-d empty"></div>');
  for (let d = 1; d <= nDays; d++) {
    const date = `${ym}-${String(d).padStart(2, '0')}`;
    const ps = cur.days[date] || {};
    const tags = PARTS.filter(([p]) => ps[p]).map(([p, c]) => `<span class="pt"><i style="background:${c}"></i>${p === 'その他' ? '他' : p === '背中' ? '背' : p}</span>`);
    cells.push(`<button type="button" class="cal-d${date === today() ? ' today' : ''}${tags.length ? ' has' : ''}" data-cal="${date}"><b>${d}</b>${tags.join('')}</button>`);
  }
  const shown = PARTS.filter(([p]) => p !== 'その他' || cur.total[p] || last[p]);
  const max = Math.max(1, ...shown.map(([p]) => Math.max(curV[p], lastV[p])));
  const trained = shown.filter(([p]) => p !== 'その他');
  const low = trained.filter(([p]) => cur.total[p] === Math.min(...trained.map(([q]) => cur.total[q])));
  const isNow = ym === today().slice(0, 7);
  const unknown = [...new Set(S.workouts.flatMap((w) => (w.skipped ? [] : w.exercises.filter((e) => e.sets.length && partsOf(e.name)[0] === 'その他').map((e) => e.name))))];
  return `<div class="card">
    <h2>部位のバランス</h2>
    <div class="nav"><button class="btn ghost sm" data-bm="-1">◀</button><b>${first.getFullYear()}年${first.getMonth() + 1}月</b><button class="btn ghost sm" data-bm="1" ${isNow ? 'style="visibility:hidden"' : ''}>▶</button></div>
    <div class="cal">${['月', '火', '水', '木', '金', '土', '日'].map((w) => `<div class="cal-h">${w}</div>`).join('')}${cells.join('')}</div>
    <div class="row" style="justify-content:space-between;margin-top:12px"><h3 style="margin:0">部位ごとの${isVol ? 'ボリューム' : 'セット数'}</h3>${choicesHTML('bmode', [['sets', 'セット数'], ['vol', 'ボリューム']], balanceMode)}</div>
    <div class="bars${isVol ? ' vol' : ''}" style="margin-top:8px">
      ${shown
        .map(
          ([p, c]) => `<div class="bar-row"><span class="bar-l"><i style="background:${c}"></i>${p}</span>
          <span class="bar-t"><span class="bar" style="width:${(curV[p] / max) * 100}%;background:${c}"></span><span class="bar ghost" style="width:${(lastV[p] / max) * 100}%"></span></span>
          <span class="bar-v"><b>${fmtV(curV[p])}</b><span class="muted">／${fmtV(lastV[p])}</span></span></div>`
        )
        .join('')}
    </div>
    ${isVol ? `<p class="small" style="margin:6px 0 0">${isNow ? '今月' : 'この月'}の合計 <b>${fmtKg(cur.sum)}</b></p>` : ''}
    <p class="muted" style="margin:6px 0 0">色の棒＝${isNow ? '今月' : 'この月'}、灰色の棒＝前の月（数字は ${isVol ? 'ボリューム' : 'セット数'}／前の月）${
      isVol ? `<br>ボリューム＝重量×回数を全セット足したもの。2つの部位に効く種目は両方に入ります。自重の種目は${bodyWeight() ? `体重${bodyWeight()}kg＋重りで計算` : '体重が未入力のため重りの分だけで計算（「体の感覚」で体重を入れると反映）'}。` : ''
    }</p>
    ${isNow && low.length && Object.values(cur.total).some(Boolean) ? `<p class="small" style="margin:8px 0 0">今月まだ少ないのは <b>${low.map(([p]) => p).join('・')}</b> です。次のトレーニングで足してみましょう。</p>` : ''}
    <p class="muted" style="margin:6px 0 0">「その他」は、効く部位をまだ決めていない種目の分です。</p>
    <button class="btn ghost sm" data-parts style="margin-top:8px">種目と効く部位を確認・変更${unknown.length ? `（未設定 ${unknown.length}つ：${esc(unknown.slice(0, 3).join('、'))}${unknown.length > 3 ? ' など' : ''}）` : ''}</button>
  </div>`;
}

function bindBalance(v) {
  bindChoices(v, 'bmode', (x) => {
    balanceMode = x || 'sets';
    render();
  });
  $$('[data-bm]', v).forEach(
    (b) =>
      (b.onclick = () => {
        balanceMonth = (Number(b.dataset.bm) < 0 ? prevMonth : (ym) => {
          const d = parseYmd(ym + '-01');
          d.setMonth(d.getMonth() + 1);
          return ymd(d).slice(0, 7);
        })(balanceMonth || today().slice(0, 7));
        render();
      })
  );
  $$('[data-cal]', v).forEach(
    (b) =>
      (b.onclick = () => {
        const list = S.workouts.filter((w) => w.date === b.dataset.cal && !w.skipped);
        if (list.length === 1) openWorkout(list[0].id);
        else if (list.length > 1) {
          const sheet = openSheet(jpDate(b.dataset.cal), list.map((w) => `<button class="btn sub wide" style="margin-bottom:8px" data-w="${w.id}">${esc(w.name)}</button>`).join(''));
          $$('[data-w]', sheet).forEach((x) => (x.onclick = () => openWorkout(x.dataset.w)));
        }
      })
  );
  $('[data-parts]', v)?.addEventListener('click', openExParts);
}

// 部位が決まっていない種目に部位を付ける
function openExParts() {
  const used = S.workouts.flatMap((w) => (w.skipped ? [] : w.exercises.map((e) => e.name)));
  const all = [...new Set([...Object.values(TEMPLATES).flatMap((t) => t.exercises), ...used, ...Object.keys(EX_PARTS), ...EXTRA_EXERCISES])];
  const names = [...all.filter((n) => partsOf(n)[0] === 'その他'), ...all.filter((n) => partsOf(n)[0] !== 'その他')];
  const sheet = openSheet('種目と効く部位', `
    <p class="muted">種目ごとに、効く部位を選んでください（いくつでも）。どれも選ばないと「その他」になります。トレーニングの記録画面で種目名の下を押しても変えられます。</p>
    ${names
      .map(
        (n, i) => `<h3>${esc(n)}${partsOf(n)[0] === 'その他' ? ' <span style="color:var(--warn)">（未設定）</span>' : ''}</h3>${multiHTML('xp' + i, PARTS.map(([pt]) => pt).filter((pt) => pt !== 'その他'), partsOf(n).filter((pt) => pt !== 'その他'))}`
      )
      .join('')}
    <button class="btn wide" id="xp-save" style="margin-top:12px">保存</button>`);
  $('#xp-save', sheet).onclick = () => {
    S.settings.exParts = S.settings.exParts || {};
    names.forEach((n, i) => {
      const ps = readMulti(sheet, 'xp' + i);
      const def = EX_PARTS[n] || ['その他'];
      const val = ps.length ? ps : ['その他'];
      if (val.join() === def.join()) delete S.settings.exParts[n];
      else S.settings.exParts[n] = val;
    });
    save('settings');
    closeSheet();
    toast('部位を保存しました');
    render();
  };
}

/* ========== 学び（英語・読書・言葉） ========== */
// 単語ドリル（同じ住所の別アプリ）の記録を、このスマホの中で読むだけ。書きかえはしない。
const DRILL_KEY = 'c-drill-v1';
const DRILL_URL = '../c-drill-km27/';
const OPE_URL = '../ope-share/'; // 接続先（#k=）はオペ共有がこのスマホに覚えている
function drillData() {
  try {
    const o = JSON.parse(localStorage.getItem(DRILL_KEY) || 'null');
    return o && Array.isArray(o.words) ? o : null;
  } catch (e) {
    return null;
  }
}
// 手帳の英単語を単語ドリルにも入れる（まだ送っていない語だけ。ドリルで消した語は送り直さない）
const DRILL_SET = '手帳';
function syncWordsToDrill() {
  try {
    const raw = localStorage.getItem(DRILL_KEY);
    if (!raw) return 0; // このスマホでまだ単語ドリルを使っていない
    const o = JSON.parse(raw);
    if (!o || !Array.isArray(o.words)) return 0;
    const sent = new Set(S.settings.drillSent || []);
    const norm = (x) => String(x || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const have = new Set(o.words.map((w) => norm(w.w)));
    let n = 0;
    const ipaOf = (w) => String(w.reading || '').trim().replace(/^\/+|\/+$/g, '');
    const byId = new Map(o.words.map((x) => [x.id, x]));
    for (const w of S.words) {
      if (w.lang !== 'en') continue;
      if (sent.has(w.id)) {
        // 前に送った語に、発音記号とメモがまだなければ足す
        const d = byId.get('k' + w.id);
        if (d && ((!d.ipa && ipaOf(w)) || (!d.note && w.note))) {
          if (!d.ipa && ipaOf(w)) d.ipa = ipaOf(w);
          if (!d.note && w.note) d.note = w.note;
          n++;
        }
        continue;
      }
      const meaning = String(w.meaning || '').split('\n')[0].trim();
      if (!w.word || !meaning) continue; // 意味が入ってから送る
      sent.add(w.id);
      if (have.has(norm(w.word))) continue;
      const ex = w.sentence || (w.sentences || [])[0] || '';
      const nw = { id: 'k' + w.id, set: DRILL_SET, w: w.word.trim(), ja: meaning.slice(0, 80), ex, stage: 0, due: null, ok: 0, ng: 0, learned: null };
      if (ipaOf(w)) nw.ipa = ipaOf(w);
      if (w.note) nw.note = w.note;
      o.words.push(nw);
      have.add(norm(w.word));
      n++;
    }
    if (n) localStorage.setItem(DRILL_KEY, JSON.stringify(o));
    if (sent.size !== (S.settings.drillSent || []).length) {
      S.settings.drillSent = [...sent];
      save('settings');
    }
    return n;
  } catch (e) {
    return 0;
  }
}
function drillDays(from, to) {
  const o = drillData();
  if (!o || !o.days) return { min: 0, n: 0, c: 0 };
  let ms = 0, n = 0, c = 0;
  for (const [d, x] of Object.entries(o.days)) {
    if (d < from || d > to || !x) continue;
    ms += x.t || 0;
    n += x.n || 0;
    c += x.c || 0;
  }
  return { min: Math.round(ms / 60000), n, c };
}
function drillStreak(o) {
  let d = today();
  const has = (k) => o.days?.[k]?.n;
  if (!has(d)) d = addDaysYmd(d, -1);
  let n = 0;
  while (has(d)) {
    n++;
    d = addDaysYmd(d, -1);
  }
  return n;
}
function addDaysYmd(s, n) {
  const d = parseYmd(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
}
function englishMinutes(from, to) {
  const inRange = (x) => x.date >= from && x.date <= to;
  const eng = S.engLogs.filter(inRange).reduce((a, x) => a + (x.minutes || 0), 0);
  const yosho = S.readLogs.filter((r) => inRange(r) && isYosho(bookOf(r.bookId))).reduce((a, x) => a + (x.minutes || 0), 0);
  return eng + yosho + drillDays(from, to).min;
}
function drillCardHTML(t, ws) {
  const o = drillData();
  if (!o) return `<div class="card"><h2>単語ドリル</h2><p class="muted">このスマホで単語ドリルを使うと、勉強した時間と問題数がここに自動で入ります。</p><a class="btn sub wide" style="display:block;text-align:center;text-decoration:none;box-sizing:border-box" href="${DRILL_URL}">単語ドリルを開く</a></div>`;
  const td = drillDays(t, t), wk = drillDays(ws, t);
  const learned = o.words.filter((w) => (w.stage || 0) > 0).length;
  const fixed = o.words.filter((w) => (w.stage || 0) >= 6).length;
  return `<div class="card"><h2>単語ドリル <span>自動で記録</span></h2>
    <div class="stats">
      <div class="stat"><div class="v">${minutesLabel(td.min)}</div><div class="l">今日</div></div>
      <div class="stat"><div class="v">${td.n}問</div><div class="l">今日の問題</div></div>
      <div class="stat"><div class="v">${minutesLabel(wk.min)}</div><div class="l">今週</div></div>
      <div class="stat"><div class="v">${drillStreak(o)}日</div><div class="l">連続</div></div>
    </div>
    <p class="small">学んだ単語 ${learned}語 ・ 定着 ${fixed}語${wk.n ? ` ・ 今週の正解率 ${Math.round((wk.c / wk.n) * 100)}%` : ''}</p>
    <p class="muted">単語ドリルの時間は、今日の英語の時間に自動で入っています。言葉の手帳の英単語も、単語ドリルの「${DRILL_SET}」セットに自動で入ります。</p>
    <a class="btn sub wide" style="display:block;text-align:center;text-decoration:none;box-sizing:border-box" href="${DRILL_URL}">単語ドリルを開く</a></div>`;
}
function readingMinutes(from, to) {
  return S.readLogs.filter((r) => r.date >= from && r.date <= to && !isYosho(bookOf(r.bookId))).reduce((a, x) => a + (x.minutes || 0), 0);
}
const bookOf = (id) => S.books.find((b) => b.id === id);

function renderLearn(v) {
  v.innerHTML = `
    <div class="subtabs">${choicesHTML('learn', [['eng', '英語'], ['read', '読書'], ['words', '言葉の手帳']], learnTab)}</div>
    <div id="learn-body"></div>`;
  bindChoices(v, 'learn', (x) => {
    learnTab = x || learnTab;
    render();
  });
  const body = $('#learn-body', v);
  if (learnTab === 'eng') renderEng(body);
  else if (learnTab === 'read') renderRead(body);
  else renderWords(body);
}

// 英語の週ごとのグラフ（直近12週）：合計時間、週の目標（最低ライン45分×7日）に届いた日数
function engWeeklyHTML() {
  const t = today();
  const weeks = last12Weeks();
  const mins = weeks.map((w) => englishMinutes(w, addDays(w, 6)));
  const done = mins.filter((m, i) => weeks[i] !== weekStart(t));
  const avg = done.length ? Math.round(done.reduce((a, b) => a + b, 0) / done.length) : 0;
  const best = Math.max(0, ...mins);
  const okDays = (w) => [...Array(7)].map((_, i) => addDays(w, i)).filter((d) => d <= t && englishMinutes(d, d) >= 45).length;
  const h = (m) => (m ? `${Math.round((m / 60) * 10) / 10}` : '');
  return `<div class="card"><h2>週ごとの英語</h2>
    <div class="stats" style="grid-template-columns:repeat(3,1fr)">
      <div class="stat"><div class="v">${minutesLabel(avg) || '0分'}</div><div class="l">1週の平均（先週まで）</div></div>
      <div class="stat"><div class="v">${minutesLabel(best) || '0分'}</div><div class="l">いちばん多い週</div></div>
      <div class="stat"><div class="v">${minutesLabel(englishMinutes(t.slice(0, 4) + '-01-01', t)) || '0分'}</div><div class="l">今年の合計</div></div>
    </div>
    <h3>週ごとの英語の時間（時間）</h3>
    ${weekBarsHTML((a, b) => englishMinutes(a, b), h)}
    <h3>45分以上できた日（週7日のうち）</h3>
    ${weekBarsHTML((a) => okDays(a))}
    ${WEEK_NOTE}
    <p class="muted" style="margin:2px 0 0">英語の記録・単語ドリル・洋書の読書を合わせた時間です。</p></div>`;
}

function renderEng(v) {
  const t = today();
  const ws = weekStart(t);
  const todayMin = englishMinutes(t, t);
  const weekMin = englishMinutes(ws, t);
  const skills = {};
  S.engLogs.filter((x) => x.date >= ws).forEach((x) => (x.skills || []).forEach((s) => (skills[s] = (skills[s] || 0) + (x.minutes || 0))));
  S.readLogs.filter((r) => r.date >= ws && isYosho(bookOf(r.bookId))).forEach((r) => (skills['読む'] = (skills['読む'] || 0) + (r.minutes || 0)));
  const recent = [...S.engLogs].sort((a, b) => b.created - a.created).slice(0, 20);

  v.innerHTML = `
    <div class="card">
      <h2>今日の英語 <span>${minutesLabel(todayMin)}</span></h2>
      <div class="meter"><i style="width:${Math.min(100, (todayMin / 180) * 100)}%"></i></div>
      <div class="meter-marks"><span>0</span><span>45分 最低ライン</span><span>3時間</span></div>
      <p class="small">${todayMin >= 45 ? '最低ラインを超えました。いい調子です！' : `あと${45 - todayMin}分で最低ライン`}</p>
      <button class="btn wide" data-add>＋ 英語を記録する</button>
      <button class="btn sub wide" data-cap style="margin-top:8px">📷 洋書のページを取り込む（線を引いた単語）</button>
      <p class="muted">洋書は「読書」の本棚から記録すると、英語の時間にも入ります。</p>
    </div>
    ${drillCardHTML(t, ws)}
    <div class="card">
      <h2>今週 <span>${minutesLabel(weekMin)}</span></h2>
      <div class="stats">${SKILLS.map((s) => `<div class="stat"><div class="v">${minutesLabel(skills[s] || 0)}</div><div class="l">${s}</div></div>`).join('')}</div>
      ${SKILLS.filter((s) => !skills[s]).length ? `<p class="small">今週まだ：${SKILLS.filter((s) => !skills[s]).join('・')}</p>` : ''}
    </div>
    ${engWeeklyHTML()}
    <div class="card"><h2>最近の記録</h2>
      ${recent.length ? recent.map((x) => `<div class="list-item" data-open="${x.id}"><div class="row" style="justify-content:space-between"><b>${esc(x.kindLabel)}</b><span>${minutesLabel(x.minutes)}</span></div><div class="meta">${jpDate(x.date)} ${esc((x.skills || []).join('・'))} ${esc(x.memo || '')}</div></div>`).join('') : '<p class="muted">まだ記録はありません。</p>'}
    </div>`;
  $('[data-add]', v).onclick = () => openEngLog(t);
  $('[data-cap]', v).onclick = () => openPageCapture('en');
  $$('[data-open]', v).forEach((el) => (el.onclick = () => openEngLog(null, el.dataset.open)));
}

function openEngLog(date, id) {
  const existing = id ? S.engLogs.find((x) => x.id === id) : null;
  const rec = existing ? structuredClone(existing) : { id: uid(), created: Date.now(), date: date || today(), kind: null, minutes: 15, skills: [], memo: '' };
  const sheet = openSheet('英語を記録', `
    <label class="field"><span>日付</span><input type="date" id="e-date" value="${rec.date}"></label>
    <h3>何をした？</h3>${choicesHTML('kind', ENG_KINDS.map(([k, l]) => [k, l]), rec.kind)}
    <h3>時間</h3>
    <div class="row">${choicesHTML('min', [15, 30, 45, 60, 90, 120].map((m) => [String(m), minutesLabel(m)]), String(rec.minutes))}
      <input type="number" inputmode="numeric" class="num" id="e-min" value="${rec.minutes}"> 分</div>
    <h3>使った力</h3>
    <div class="choices" id="e-skills">${SKILLS.map((s) => `<button type="button" class="choice${rec.skills.includes(s) ? ' on' : ''}" data-s="${s}">${s}</button>`).join('')}</div>
    <label class="field"><span class="row" style="justify-content:space-between">気になった表現・メモ <span>${voiceBtn('e-memo', 'en-US')} ${voiceBtn('e-memo')}</span></span>
      <textarea id="e-memo" placeholder="英語のまま話すときは左の🎤">${esc(rec.memo)}</textarea></label>
    <div class="row"><button class="btn grow" id="e-save">保存</button>${existing ? '<button class="btn ghost" id="e-del">削除</button>' : ''}</div>`);
  bindChoices(sheet, 'kind', (k) => {
    rec.kind = k;
    const def = ENG_KINDS.find((x) => x[0] === k);
    if (def && !rec.skills.length) {
      rec.skills = [...def[2]];
      $$('#e-skills .choice', sheet).forEach((b) => b.classList.toggle('on', rec.skills.includes(b.dataset.s)));
    }
  });
  bindChoices(sheet, 'min', (m) => m && ($('#e-min', sheet).value = m));
  $('#e-skills', sheet).onclick = (e) => {
    const b = e.target.closest('.choice');
    if (!b) return;
    b.classList.toggle('on');
    rec.skills = $$('#e-skills .choice.on', sheet).map((x) => x.dataset.s);
  };
  $('#e-save', sheet).onclick = () => {
    if (!rec.kind) return toast('何をしたかを選んでください');
    rec.date = $('#e-date', sheet).value || rec.date;
    rec.minutes = Number($('#e-min', sheet).value) || 0;
    rec.kindLabel = ENG_KINDS.find((x) => x[0] === rec.kind)[1];
    rec.memo = $('#e-memo', sheet).value;
    const i = S.engLogs.findIndex((x) => x.id === rec.id);
    if (i >= 0) S.engLogs[i] = rec;
    else S.engLogs.push(rec);
    save('engLogs');
    closeSheet();
    toast(`記録しました。今日の英語は${minutesLabel(englishMinutes(today(), today()))}`);
    render();
  };
  $('#e-del', sheet)?.addEventListener('click', () => {
    if (!confirm('この記録を消しますか？')) return;
    S.engLogs = S.engLogs.filter((x) => x.id !== rec.id);
    save('engLogs');
    closeSheet();
    render();
  });
}

const STATUS = [['reading', '読んでいる'], ['want', '読みたい'], ['done', '読み終えた']];
// 本：title, author, genre, status, pages（全ページ）, page（今のページ）, progress（メモ）, startDate, doneDate, goalId
const bookPct = (b) => (b.status === 'done' ? 100 : Number(b.pages) && Number(b.page) ? Math.min(100, Math.round((Number(b.page) / Number(b.pages)) * 100)) : null);
// 1冊を読むのにかかった時間：記録の合計。本の画面で直した値（b.totalMinutes）があればそちら
const loggedMin = (b) => S.readLogs.filter((r) => r.bookId === b.id).reduce((a, r) => a + (r.minutes || 0), 0);
const bookTotalMin = (b) => (b.totalMinutes !== undefined && b.totalMinutes !== '' && b.totalMinutes !== null ? Number(b.totalMinutes) || 0 : loggedMin(b));
const allReadMin = (from, to) => S.readLogs.filter((r) => r.date >= from && r.date <= to).reduce((a, x) => a + (x.minutes || 0), 0);
const readGoals = () => S.settings.readGoals || [];
const jpDateY = (d) => `${d.slice(0, 4)}年${jpDate(d)}`;

// 週ごとの棒（直近12週、月曜はじまり）。fn(週の始まり, 週の終わり) が値、fmt が棒の上の表示
const last12Weeks = () => {
  const ws = weekStart(today());
  return [...Array(12)].map((_, i) => addDays(ws, -7 * (11 - i)));
};
function weekBarsHTML(fn, fmt = (x) => x || '') {
  const weeks = last12Weeks();
  const vals = weeks.map((w) => fn(w, addDays(w, 6)));
  const max = Math.max(1, ...vals);
  const cur = weekStart(today());
  return `<div class="dbars" style="grid-template-columns:repeat(12,1fr);height:104px">${weeks
    .map((w, i) => `<div class="dbar${w === cur ? ' today' : ''}"><span class="n">${fmt(vals[i])}</span><i style="height:${(vals[i] / max) * 60}px"></i><span class="d">${i % 2 === 1 || w === cur ? `${Number(w.slice(5, 7))}/${Number(w.slice(8))}` : ''}</span></div>`)
    .join('')}</div>`;
}
const WEEK_NOTE = '<p class="muted" style="margin:2px 0 0">下の日付は週の始まり（月曜）。いちばん右が今週です。</p>';

// 本のジャンルのかたより。「娘と共通」「洋書」は内容のジャンルではないので外す
const BOOK_META_GENRES = ['娘と共通', '洋書'];
let bookGenreSpan = 'year';
function bookGenreHTML() {
  const t = today();
  const from = bookGenreSpan === '3m' ? addDays(t, -91) : bookGenreSpan === 'year' ? t.slice(0, 4) + '-01-01' : '';
  const gs = allGenres().filter((g) => !BOOK_META_GENRES.includes(g));
  const inSpan = (d) => d && (!from || d >= from);
  const done = S.books.filter((b) => b.status === 'done' && inSpan(b.doneDate));
  const mins = {};
  S.readLogs.filter((r) => inSpan(r.date) && Number(r.minutes)).forEach((r) => {
    const b = bookOf(r.bookId);
    bookGenres(b).forEach((g) => (mins[g] = (mins[g] || 0) + Number(r.minutes)));
  });
  const rows = gs.map((g) => {
    const has = (b) => bookGenres(b).includes(g);
    const last = S.books.filter((b) => b.status === 'done' && has(b)).map((b) => b.doneDate || '').filter(Boolean).sort().pop() || '';
    return { g, n: done.filter(has).length, now: S.books.filter((b) => b.status === 'reading' && has(b)).length, want: S.books.filter((b) => b.status === 'want' && has(b)).length, min: mins[g] || 0, last };
  });
  const total = rows.reduce((a, r) => a + r.n, 0);
  const max = Math.max(1, ...rows.map((r) => r.n + r.now));
  const sorted = [...rows].sort((a, b) => b.n - a.n || b.min - a.min || b.now - a.now);
  const zero = rows.filter((r) => !r.n && !r.now);
  const top = sorted[0];
  const none = S.books.filter((b) => !bookGenres(b).filter((g) => !BOOK_META_GENRES.includes(g)).length);
  const label = bookGenreSpan === '3m' ? '直近3か月' : bookGenreSpan === 'year' ? '今年' : 'これまで';
  const ago = (d) => (d ? `${Math.max(0, daysBetween(d, t))}日前` : 'まだ');
  return `<div class="card"><h2>本のジャンルのかたより <span class="small">${label}に読み終えた本</span></h2>
    ${choicesHTML('bgspan', [['3m', '直近3か月'], ['year', '今年'], ['all', 'これまで']], bookGenreSpan)}
    <p class="small" style="margin:8px 0 4px">${total && top.n ? `いちばん多いのは<b>${esc(top.g)}</b>（${Math.round((top.n / total) * 100)}%）。` : `${label}に読み終えた本はまだありません。`}${zero.length ? `読んでいない・読みかけもないジャンルが<b>${zero.length}</b>あります。` : ''}</p>
    <div class="g-bars">${sorted
      .map((r) => `<div class="g-row b${r.n || r.now ? '' : ' zero'}"><span class="g-name">${esc(r.g)}</span><span class="g-bar"><i style="width:${(r.n / max) * 100}%"></i>${r.now ? `<s style="left:${(r.n / max) * 100}%;width:${(r.now / max) * 100}%"></s>` : ''}</span><b>${r.n}</b></div>`)
      .join('')}</div>
    <div class="row small" style="gap:12px;margin-top:6px"><span><i class="lg" style="background:#2f8f5e"></i>読み終えた</span><span><i class="lg" style="background:#cfe8da"></i>いま読んでいる</span></div>
    <table class="biz-t g-t"><tr><th>ジャンル</th><th>読了</th><th>割合</th><th>時間</th><th>積読</th><th>最後</th></tr>
      ${sorted.map((r) => `<tr${r.n || r.now ? '' : ' class="zero"'}><td>${esc(r.g)}</td><td>${r.n}</td><td>${total ? Math.round((r.n / total) * 100) + '%' : '-'}</td><td>${r.min ? minutesLabel(r.min) : '-'}</td><td>${r.want || '-'}</td><td>${ago(r.last)}</td></tr>`).join('')}
    </table>
    <p class="muted" style="margin:6px 0 0">1冊に2つのジャンルがあれば両方に数えます。「娘と共通」「洋書」は内容のジャンルではないので外しています。読んだ時間は「読んだ」で残した分です。</p>
    ${none.length ? `<button class="btn sub wide" data-bgfix style="margin-top:8px">🏷 ジャンルが付いていない本にジャンルを付ける（${none.length}冊）</button>` : ''}
  </div>`;
}
function openBookGenreFix() {
  const gs = allGenres();
  const list = S.books.filter((b) => !bookGenres(b).filter((g) => !BOOK_META_GENRES.includes(g)).length);
  const sheet = openSheet('本にジャンルを付ける', `<p class="small">当てはまるものを押してください（いくつでも）。</p>
    ${list.map((b) => `<div class="list-item"><b>${esc(b.title)}</b><div class="meta">${esc(b.author || '')}</div>${multiHTML('bg-' + b.id, gs, bookGenres(b))}</div>`).join('')}
    <button class="btn wide" id="bg-save">保存</button>`);
  $('#bg-save', sheet).onclick = () => {
    list.forEach((b) => {
      const g = readMulti(sheet, 'bg-' + b.id);
      if (g.length) {
        b.genres = g;
        b.genre = g[0];
      }
    });
    save('books');
    closeSheet();
    toast('ジャンルを付けました');
    render();
  };
}

function readStatsHTML() {
  const t = today();
  const yr = t.slice(0, 4);
  const ms = t.slice(0, 8) + '01';
  const ws = weekStart(t);
  const done = S.books.filter((b) => b.status === 'done' && b.doneDate);
  const doneYear = done.filter((b) => b.doneDate.startsWith(yr));
  const doneMonth = done.filter((b) => b.doneDate >= ms);
  const monthsGone = Number(t.slice(5, 7)) - 1 + Number(t.slice(8, 10)) / 31;
  const perMonth = monthsGone > 0.2 ? Math.round((doneYear.length / monthsGone) * 10) / 10 : null;
  const spans = done.filter((b) => b.startDate).map((b) => Math.max(1, daysBetween(b.startDate, b.doneDate) + 1));
  const avgDays = spans.length ? Math.round(spans.reduce((a, b) => a + b, 0) / spans.length) : null;
  const tms = done.map(bookTotalMin).filter((x) => x > 0);
  const avgTime = tms.length ? Math.round(tms.reduce((a, b) => a + b, 0) / tms.length) : null;
  const months = [...Array(12)].map((_, i) => {
    const d = parseYmd(ms);
    d.setMonth(d.getMonth() - (11 - i));
    return ymd(d).slice(0, 7);
  });
  const rows = months.map((m) => ({ m, n: done.filter((b) => monthKey(b.doneDate) === m).length, min: S.readLogs.filter((r) => monthKey(r.date) === m).reduce((a, r) => a + (r.minutes || 0), 0) }));
  const maxN = Math.max(1, ...rows.map((r) => r.n));
  const noDate = S.books.filter((b) => b.status === 'done' && !b.doneDate).length;
  return `<div class="card">
    <h2>読書の記録</h2>
    <div class="stats" style="grid-template-columns:repeat(3,1fr)">
      <div class="stat"><div class="v">${doneYear.length}冊</div><div class="l">今年読み終えた</div></div>
      <div class="stat"><div class="v">${doneMonth.length}冊</div><div class="l">今月（今週${done.filter((x) => x.doneDate >= ws).length}冊）</div></div>
      <div class="stat"><div class="v">${perMonth ?? '-'}冊</div><div class="l">月あたり（今年）</div></div>
      <div class="stat"><div class="v">${minutesLabel(allReadMin(ws, t))}</div><div class="l">今週の読書</div></div>
      <div class="stat"><div class="v">${minutesLabel(allReadMin(ms, t))}</div><div class="l">今月の読書</div></div>
      <div class="stat"><div class="v">${avgDays ?? '-'}日</div><div class="l">1冊にかかる日数</div></div>
      <div class="stat"><div class="v">${avgTime != null ? minutesLabel(avgTime) : '-'}</div><div class="l">1冊の読書時間（平均）</div></div>
      <div class="stat"><div class="v">${minutesLabel(allReadMin(t.slice(0, 4) + '-01-01', t))}</div><div class="l">今年の読書時間</div></div>
      <div class="stat"><div class="v">${S.books.filter((b) => b.status === 'reading').length}冊</div><div class="l">読んでいる本</div></div>
    </div>
    <h3>週ごとに読み終えた冊数</h3>
    ${weekBarsHTML((a, b) => done.filter((x) => x.doneDate >= a && x.doneDate <= b).length)}
    <h3>週ごとの読書時間（時間）</h3>
    ${weekBarsHTML((a, b) => allReadMin(a, b), (m) => (m ? `${Math.round((m / 60) * 10) / 10}` : ''))}
    ${WEEK_NOTE}
    <h3>月ごとに読み終えた冊数</h3>
    <div class="dbars" style="grid-template-columns:repeat(12,1fr);height:110px">${rows
      .map((r) => `<div class="dbar${r.m === t.slice(0, 7) ? ' today' : ''}"><span class="n">${r.n || ''}</span><i style="height:${(r.n / maxN) * 70}px"></i><span class="d">${Number(r.m.slice(5))}月</span></div>`)
      .join('')}</div>
    <p class="muted" style="margin:6px 0 0">読書時間：${rows.slice(-3).map((r) => `${Number(r.m.slice(5))}月 ${minutesLabel(r.min)}`).join('・')}${noDate ? `。読み終えた日のない本が${noDate}冊あります（本を開いて日付を入れると集計に入ります）` : ''}</p>
  </div>`;
}

function goalCardHTML(g) {
  const t = today();
  const books = S.books.filter((b) => b.goalId === g.id);
  const total = books.length;
  const done = books.filter((b) => b.status === 'done').length;
  const span = Math.max(1, daysBetween(g.start, g.end) + 1);
  const gone = Math.min(span, Math.max(0, daysBetween(g.start, t) + 1));
  const expected = total ? Math.round((total * gone) / span) : 0;
  const left = total - done;
  const weeksLeft = Math.max(1, (span - gone) / 7);
  const perWeek = left > 0 ? Math.round((left / weeksLeft) * 10) / 10 : 0;
  let finish = '';
  if (done > 0 && gone > 0 && left > 0) finish = jpDate(addDays(g.start, Math.round((total * gone) / done) - 1));
  const diff = done - expected;
  const pct = total ? Math.round((done / total) * 100) : 0;
  const expPct = total ? Math.round((expected / total) * 100) : 0;
  const order = { reading: 0, want: 1, done: 2 };
  return `<div class="card">
    <h2>🎯 ${esc(g.name)} <button class="btn ghost sm" data-goaledit="${g.id}">編集</button></h2>
    <p class="muted" style="margin:0 0 8px">${jpDateY(g.start)} 〜 ${jpDateY(g.end)}（残り${Math.max(0, span - gone)}日）</p>
    <div class="row" style="justify-content:space-between;align-items:baseline"><b style="font-size:28px">${done} <span class="small">/ ${total}冊</span></b><span class="small" style="color:${diff < 0 ? 'var(--warn)' : 'var(--accent)'}">${total ? (diff >= 0 ? `予定より${diff}冊先` : `予定より${-diff}冊遅れ`) : '本を登録してください'}</span></div>
    <div class="meter" style="height:14px"><i style="width:${pct}%"></i><b style="position:absolute;top:-3px;bottom:-3px;left:${expPct}%;width:2px;background:var(--ink)"></b></div>
    <p class="small" style="margin:4px 0 0">黒い線＝今日までに読み終えていたい冊数（${expected}冊）。${left > 0 ? `残り${left}冊、週${perWeek}冊のペースで期限に間に合います。` : total ? '全部読み終えました！' : ''}${finish ? ` このペースなら${finish}ごろ読み終わります。` : ''}</p>
    ${books
      .slice()
      .sort((a, b) => order[a.status] - order[b.status])
      .map((b) => `<div class="list-item" data-book="${b.id}"><div class="row" style="justify-content:space-between"><span>${b.status === 'done' ? '✓ ' : ''}${esc(b.title)}</span><span class="small muted">${STATUS.find((s) => s[0] === b.status)?.[1] || ''}</span></div></div>`)
      .join('')}
    <div class="row" style="margin-top:8px"><button class="btn sub grow" data-goaladd="${g.id}">＋ 本をまとめて追加</button><button class="btn sub grow" data-goalphoto="${g.id}">📷 本棚の写真から</button></div>
  </div>`;
}

/* ---------- 今読んでいる本：読んだところをその都度、声でメモ ---------- */
const rnKey = (r) => `${r.date || ''} ${r.time || ''} ${String(r.created || 0).padStart(15, '0')}`;
const rnSorted = (bookId) => S.readLogs.filter((r) => r.bookId === bookId && r.note).sort((x, y) => (rnKey(x) < rnKey(y) ? 1 : -1));
const rnHead = (r) => `${jpDate(r.date)}${r.time ? ` ${r.time}` : ''}${r.page ? ` ・ ${r.page}p` : ''}${r.minutes ? ` ・ ${r.minutes}分` : ''}`;
const nowHM = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const RN_MINS = [5, 10, 15, 20, 30, 45, 60];
// 読書メモの評価（複数選べる）：気持ちと、だいたいの内容
const RN_FEEL = ['😆 面白い', '✨ ワクワク', '💡 参考になる', '🥹 感動', '🤔 考えさせられる', '😌 ほっこり', '😵 難しい', '😐 ふつう', '🥱 つまらない', '🙃 自分では選ばない本'];
const RN_KIND = ['知識・情報', '考え方・生き方', '仕事・臨床に使える', 'お金・経営', '物語', '歴史', '子育て・家族', '英語'];
const rnTags = (r) => [...(r.feel || []), ...(r.kind || [])];
const rnTagsHTML = (r) => (rnTags(r).length ? `<div class="rn-tags">${rnTags(r).map((t) => `<span>${esc(t)}</span>`).join('')}</div>` : '');
// 今読んでいる本は、ふだんは題名だけ。押すとメモを書く欄と詳しい内容がひらく
const rnOpen = new Set();
let readFoldOpen = false;
function readNowHTML(b) {
  const logs = rnSorted(b.id);
  const pct = bookPct(b);
  const isEn = isYosho(b);
  const lastLog = logs[0];
  return `<details class="rn-book" data-rnid="${b.id}"${rnOpen.has(b.id) ? ' open' : ''}>
    <summary><div class="grow"><b>${esc(b.title)}</b>
      <div class="meta small">${esc(b.author || '')}${b.pages ? ` ・ ${b.page || 0}/${b.pages}p` : ''}${logs.length ? ` ・ メモ${logs.length}件` : ''}${lastLog ? ` ・ 最後 ${jpDate(lastLog.date)}` : ''}</div>
      ${pct != null ? `<div class="meter" style="margin:5px 0 0"><i style="width:${pct}%"></i></div>` : ''}</div>
      <span class="rn-open-btn"><span class="o">✏️ 書く</span><span class="c">閉じる</span></span></summary>
    <div class="read-now">
    <button type="button" class="btn ghost sm" data-book="${b.id}">📘 本の情報・読了にする</button>
    <label class="field" style="margin-top:8px"><span class="row" style="justify-content:space-between">読んだところ・感想 <span>${isEn ? voiceBtn('rn-' + b.id, 'en-US') + ' ' : ''}${voiceBtn('rn-' + b.id)}</span></span>
      <textarea id="rn-${b.id}" rows="4" style="min-height:110px;line-height:1.7" placeholder="🎤 話す を押して、読んだところや感じたことをそのまま話してください"></textarea></label>
    <div class="row rn-when" style="gap:8px">
      <label class="field grow" style="margin:0"><span>読んだ日</span><input type="date" id="rnd-${b.id}" value="${today()}" max="${today()}"></label>
      <label class="field" style="width:118px;margin:0"><span>時刻（任意）</span><input type="time" id="rnt-${b.id}" value="${nowHM()}"></label>
    </div>
    <div class="field" style="margin:8px 0 0"><span>だいたい何分読んだ？</span>
      <div class="rn-mins">${RN_MINS.map((m) => `<button type="button" class="chip" data-rnmin="${b.id}:${m}">${m}分</button>`).join('')}</div></div>
    <div class="field" style="margin:8px 0 0"><span>どうだった？（いくつでも）</span>
      <div class="rn-mins">${RN_FEEL.map((t) => `<button type="button" class="chip" data-rntag="${b.id}|feel|${esc(t)}">${esc(t)}</button>`).join('')}</div></div>
    <div class="field" style="margin:8px 0 0"><span>どんな内容？（大まかに・いくつでも）</span>
      <div class="rn-mins">${RN_KIND.map((t) => `<button type="button" class="chip kind" data-rntag="${b.id}|kind|${esc(t)}">${esc(t)}</button>`).join('')}</div></div>
    <div class="row" style="gap:8px;align-items:flex-end;margin-top:8px">
      <label class="field" style="width:90px;margin:0"><span>分</span><input type="number" inputmode="numeric" id="rnm-${b.id}" placeholder="例 15"></label>
      <label class="field" style="width:90px;margin:0"><span>ページ</span><input type="number" inputmode="numeric" id="rnp-${b.id}" placeholder="${b.page || '例 52'}"></label>
      <button class="btn grow" data-rnsave="${b.id}">残す</button>
    </div>
    ${logs.length ? `<div class="rn-list">${logs.slice(0, 3).map((r) => `<div class="rn-item"><span class="muted small">${rnHead(r)}</span>${rnTagsHTML(r)}<div>${esc(r.note).replace(/\n/g, '<br>')}</div></div>`).join('')}${logs.length > 3 ? `<button class="btn ghost sm" data-rnall="${b.id}">これまでのメモをすべて見る（${logs.length}件）</button>` : ''}</div>` : ''}
  </div></details>`;
}
function bindReadNow(v) {
  $$('.rn-book', v).forEach((d) => d.addEventListener('toggle', () => (d.open ? rnOpen.add(d.dataset.rnid) : rnOpen.delete(d.dataset.rnid))));
  $('.read-fold', v)?.addEventListener('toggle', (e) => (readFoldOpen = e.target.open));
  $$('[data-rnsave]', v).forEach((el) => (el.onclick = () => {
    const id = el.dataset.rnsave;
    const b = bookOf(id);
    const note = $('#rn-' + id, v).value.trim();
    const pg = Number($('#rnp-' + id, v).value) || '';
    const min = Number($('#rnm-' + id, v).value) || 0;
    const date = $('#rnd-' + id, v).value || today();
    const time = $('#rnt-' + id, v).value || '';
    const pick = (k) => $$(`[data-rntag^="${id}|${k}|"].on`, v).map((x) => x.dataset.rntag.split('|')[2]);
    const feel = pick('feel');
    const kind = pick('kind');
    if (!note && !pg && !min && !feel.length) return toast('話すか書いてから「残す」を押してください');
    if (date > today()) return toast('先の日付は選べません');
    if (activeRec) activeRec.stop();
    S.readLogs.push({ id: uid(), created: Date.now(), date, time, bookId: id, minutes: min, page: pg, note: note || (feel.length ? feel.join('・') : ''), feel, kind });
    if (pg) b.page = pg;
    save('readLogs');
    save('books');
    toast(date === today() ? '残しました' : `${jpDate(date)}の分として残しました`);
    render();
  }));
  $$('[data-rnmin]', v).forEach((el) => (el.onclick = () => {
    const [id, m] = el.dataset.rnmin.split(':');
    $('#rnm-' + id, v).value = m;
    $$(`[data-rnmin^="${id}:"]`, v).forEach((x) => x.classList.toggle('on', x === el));
  }));
  $$('[data-rntag]', v).forEach((el) => (el.onclick = () => el.classList.toggle('on')));
  $$('[data-rnall]', v).forEach((el) => (el.onclick = () => {
    const b = bookOf(el.dataset.rnall);
    const logs = rnSorted(b.id);
    const cnt = {};
    logs.forEach((r) => rnTags(r).forEach((t) => (cnt[t] = (cnt[t] || 0) + 1)));
    const top = Object.entries(cnt).sort((a, b2) => b2[1] - a[1]);
    const mins = logs.reduce((a, r) => a + (Number(r.minutes) || 0), 0);
    openSheet(`${b.title}のメモ`, `${top.length || mins ? `<div class="rn-sum">${mins ? `<b>合計 ${minutesLabel(mins)}</b>` : ''}${top.length ? `<div class="rn-tags">${top.map(([t, n]) => `<span>${esc(t)} ${n}</span>`).join('')}</div>` : ''}</div>` : ''}` + logs.map((r) => `<div class="rn-item"><span class="muted small">${rnHead(r)}</span>${rnTagsHTML(r)}<div>${esc(r.note).replace(/\n/g, '<br>')}</div></div>`).join(''));
  }));
}

function renderRead(v) {
  const t = today();
  const group = (st) => S.books.filter((b) => b.status === st && (st !== 'want' || (!b.goalId && bookPlace(b) !== 'clinic')));
  const clinicBooks = S.books.filter((b) => bookPlace(b) === 'clinic' && b.status !== 'done');
  const clinicDone = S.books.filter((b) => bookPlace(b) === 'clinic' && b.status === 'done');
  const bookRow = (b) => {
    const total = bookTotalMin(b);
    const pct = bookPct(b);
    const goal = readGoals().find((g) => g.id === b.goalId);
    return `<div class="list-item"><div class="row" style="justify-content:space-between;align-items:center">
      <div class="grow" data-book="${b.id}"><b>${esc(b.title)}</b><div class="meta">${bookPlace(b) === 'clinic' ? '🏥 ' : bookPlace(b) === 'home' ? '🏠 ' : ''}${esc(bookGenres(b).join('・'))}${goal ? ` ・ 🎯${esc(goal.name)}` : ''}${b.pages && b.status !== 'done' ? ` ・ ${b.page || 0}/${b.pages}p` : ''}${total ? ` ・ 合計${minutesLabel(total)}` : ''}${b.status === 'done' && b.doneDate ? ` ・ ${jpDate(b.doneDate)}読了` : ''}</div>
      ${pct != null && b.status === 'reading' ? `<div class="meter" style="margin-top:6px"><i style="width:${pct}%"></i></div>` : ''}${b.review && b.status === 'done' ? `<div class="small" style="margin-top:4px;color:var(--ink)">「${esc(b.review.split('\n')[0].slice(0, 40))}${b.review.length > 40 ? '…' : ''}」</div>` : ''}</div>
      ${b.status === 'reading' ? `<button class="btn sm" data-log="${b.id}" style="margin-left:8px">読んだ</button>` : ''}</div></div>`;
  };
  const doneList = S.books.filter((b) => b.status === 'done').sort((a, b) => ((a.doneDate || '') < (b.doneDate || '') ? 1 : -1));
  const nowBooks = S.books.filter((b) => b.status === 'reading').sort((a, b) => (bookPlace(a) === 'home' ? -1 : 0) - (bookPlace(b) === 'home' ? -1 : 0));
  v.innerHTML = `
    ${nowBooks.length ? `<div class="card rn-card"><h2>📖 今読んでいる本 <span class="small">${nowBooks.length}冊</span></h2>
      <p class="muted small" style="margin:-4px 0 4px">題名を押すと、メモを書く欄とこれまでのメモがひらきます。</p>
      ${nowBooks.map(readNowHTML).join('')}</div>` : '<div class="card"><p class="muted" style="margin:0">今読んでいる本がありません。下の「＋ 本を追加」で本を入れて「読んでいる」にすると、ここに出て、読んだところを声でメモできます。</p></div>'}
    <details class="read-fold"${readFoldOpen ? ' open' : ''}><summary class="card fold-h"><b>📊 読書の記録・ジャンルのグラフ</b><span class="small muted"><span class="o">ひらく ▼</span><span class="c">閉じる ▲</span></span></summary>
      ${readStatsHTML()}
      ${S.books.length ? bookGenreHTML() : ''}
    </details>
    ${readGoals().map(goalCardHTML).join('')}
    <button class="btn sub wide" data-addbook style="margin-bottom:12px">＋ 本を追加（表紙の写真も）</button>
    <div class="card"><h2>🏥 クリニックで読む本（教養） <span class="muted">読了${clinicDone.length}冊</span></h2>
      <p class="muted" style="margin:0 0 6px">AI・テクノロジーなど、自分の興味で読む本。写真から何冊でもまとめて登録できます。</p>
      ${clinicBooks.map(bookRow).join('') || '<p class="muted">まだありません</p>'}
      <button class="btn wide" data-clinicphoto style="margin-top:8px">📷 写真からまとめて登録</button></div>
    <div class="card"><h2>読みたい</h2>${group('want').map(bookRow).join('') || '<p class="muted">なし</p>'}</div>
    <div class="card"><h2>読み終えた <span class="muted">${doneList.length}冊</span></h2>${doneList.slice(0, 30).map(bookRow).join('') || '<p class="muted">なし</p>'}</div>
    <button class="btn ghost wide" data-newgoal style="margin-bottom:16px">🎯 読書の目標をつくる（本棚を1年で読む など）</button>`;
  $('[data-addbook]', v).onclick = () => openBook(null);
  bindReadNow(v);
  bindChoices(v, 'bgspan', (x) => {
    bookGenreSpan = x || bookGenreSpan;
    render();
  });
  $('[data-bgfix]', v)?.addEventListener('click', openBookGenreFix);
  $('[data-clinicphoto]', v).onclick = () => openBookPhotos('clinic');
  $('[data-newgoal]', v).onclick = () => openReadGoal(null);
  $$('[data-book]', v).forEach((el) => (el.onclick = () => openBook(el.dataset.book)));
  $$('[data-log]', v).forEach((el) => (el.onclick = () => openReadLog(el.dataset.log, t)));
  $$('[data-goaledit]', v).forEach((el) => (el.onclick = () => openReadGoal(el.dataset.goaledit)));
  $$('[data-goaladd]', v).forEach((el) => (el.onclick = () => openGoalBulkAdd(el.dataset.goaladd)));
  $$('[data-goalphoto]', v).forEach((el) => (el.onclick = () => openGoalPhoto(el.dataset.goalphoto)));
}

function openReadGoal(id) {
  const t = today();
  const existing = readGoals().find((g) => g.id === id);
  const g = existing ? { ...existing } : { id: uid(), name: '娘たちの本棚', start: t, end: addDays(t, 364) };
  const sheet = openSheet(existing ? '目標を編集' : '読書の目標をつくる', `
    <label class="field"><span>目標の名前</span><input type="text" id="gl-name" value="${esc(g.name)}" placeholder="例：娘たちの本棚"></label>
    <div class="row">
      <label class="field grow"><span>始める日</span><input type="date" id="gl-start" value="${g.start}"></label>
      <label class="field grow"><span>読み終える日</span><input type="date" id="gl-end" value="${g.end}"></label>
    </div>
    <p class="muted">保存したら「＋ 本をまとめて追加」か「📷 本棚の写真から」で、対象の本を登録します。冊数と期限から、今日までに読み終えていたい冊数と、必要なペースを出します。</p>
    <div class="row"><button class="btn grow" id="gl-save">保存</button>${existing ? '<button class="btn ghost" id="gl-del">目標を消す</button>' : ''}</div>`);
  $('#gl-save', sheet).onclick = () => {
    g.name = $('#gl-name', sheet).value.trim() || '読書の目標';
    g.start = $('#gl-start', sheet).value || t;
    g.end = $('#gl-end', sheet).value || addDays(g.start, 364);
    if (g.end < g.start) return toast('読み終える日を始める日より後にしてください');
    const list = readGoals().filter((x) => x.id !== g.id);
    S.settings.readGoals = [...list, g];
    save('settings');
    closeSheet();
    toast('目標を保存しました');
    render();
  };
  $('#gl-del', sheet)?.addEventListener('click', () => {
    if (!confirm('この目標を消しますか？（本と読書の記録は残ります）')) return;
    S.settings.readGoals = readGoals().filter((x) => x.id !== g.id);
    S.books.forEach((b) => b.goalId === g.id && delete b.goalId);
    save('settings');
    save('books');
    closeSheet();
    render();
  });
}

function addGoalBooks(goalId, items, genre) {
  const have = new Set(S.books.map((b) => b.title.trim()));
  let n = 0;
  for (const it of items) {
    const title = it.title.trim();
    if (!title) continue;
    const same = S.books.find((b) => b.title.trim() === title);
    if (same) {
      same.goalId = goalId;
      continue;
    }
    if (have.has(title)) continue;
    const gs = Array.isArray(genre) ? genre : [genre];
    S.books.push({ id: uid(), title, author: it.author || '', genre: gs[0], genres: gs, status: 'want', progress: '', goalId });
    have.add(title);
    n++;
  }
  save('books');
  return n;
}

function openGoalBulkAdd(goalId) {
  const g = readGoals().find((x) => x.id === goalId);
  const sheet = openSheet(`${esc(g.name)}に本を追加`, `
    <p class="muted">1行に1冊、タイトルを書いてください。すでに登録してある本は、この目標に入るだけで重複しません。</p>
    <textarea id="ga-text" style="min-height:220px" placeholder="例：&#10;ハリー・ポッターと賢者の石&#10;モモ&#10;星の王子さま"></textarea>
    <h3>ジャンル（いくつでも）</h3>${multiHTML('ga-genre', allGenres(), ['娘と共通'])}
    <button class="btn wide" id="ga-save" style="margin-top:10px">追加</button>`);
  $('#ga-save', sheet).onclick = () => {
    const items = $('#ga-text', sheet).value.split('\n').map((x) => ({ title: x }));
    const n = addGoalBooks(goalId, items, readMulti(sheet, 'ga-genre').length ? readMulti(sheet, 'ga-genre') : ['娘と共通']);
    closeSheet();
    toast(`${n}冊を追加しました`);
    render();
  };
}

function openGoalPhoto(goalId) {
  const g = readGoals().find((x) => x.id === goalId);
  const PROMPT = `この写真は家の本棚です。背表紙から本のタイトル（わかれば著者も）を読み取って、JSONだけを \`\`\`json のコードブロック1つで出してください。シリーズは巻ごとに1冊ずつ。読み取れないものは入れないでください。\n\n[{"title":"","author":""}]`;
  let rows = [];
  const draw = () => {
    const sheet = openSheet(`${esc(g.name)}：写真から追加`, `
      <div class="card">
        <p class="muted" style="margin:0 0 8px">① を押してClaudeのアプリに本棚の写真と一緒に送り、返事のコード欄をコピーして ② を押します。何枚かに分けて撮っても大丈夫です（重複は追加されません）。</p>
        <div class="row"><button type="button" class="btn sub grow" id="gp-copy">① 頼む文章をコピー</button><button type="button" class="btn grow" id="gp-paste">② 貼り付ける</button></div>
      </div>
      ${
        rows.length
          ? `<h3>追加する本（${rows.length}冊）</h3>${rows
              .map((r, i) => `<label class="row" style="gap:8px;padding:4px 0"><input type="checkbox" data-gp="${i}" checked style="width:22px;height:22px;accent-color:var(--accent)"> <input type="text" data-gpt="${i}" value="${esc(r.title)}" class="grow"></label>`)
              .join('')}<button class="btn wide" id="gp-save" style="margin-top:8px">チェックした本を追加</button>`
          : ''
      }`);
    $('#gp-copy', sheet).onclick = async () => {
      try {
        await navigator.clipboard.writeText(PROMPT);
        toast('コピーしました。Claudeのアプリに写真と一緒に貼り付けてください', 4000);
      } catch {
        toast('自動でコピーできませんでした', 3000);
      }
    };
    $('#gp-paste', sheet).onclick = async () => {
      let text = '';
      try {
        text = await navigator.clipboard.readText();
      } catch {
        text = prompt('Claudeの返事を貼り付けてください') || '';
      }
      try {
        const block = text.match(/```(?:json)?\s*([\s\S]*?)```/);
        const body = block ? block[1] : text;
        const arr = JSON.parse(body.slice(body.indexOf('['), body.lastIndexOf(']') + 1));
        rows = arr.map((x) => ({ title: String(x.title || '').trim(), author: String(x.author || '').trim() })).filter((x) => x.title);
        if (!rows.length) return toast('本が見つかりませんでした');
        draw();
      } catch {
        toast('まとめの部分が見つかりませんでした。返事の最後のコード欄をコピーしてください', 5000);
      }
    };
    $('#gp-save', sheet)?.addEventListener('click', () => {
      const items = rows.map((r, i) => ({ ...r, title: $(`[data-gpt="${i}"]`, sheet).value })).filter((_, i) => $(`[data-gp="${i}"]`, sheet).checked);
      const n = addGoalBooks(goalId, items, '娘と共通');
      closeSheet();
      toast(`${n}冊を追加しました`);
      render();
    });
  };
  draw();
}

function openBookPhotos(place) {
  const gl = allGenres().filter((g) => g !== '娘と共通');
  const PROMPT = `この写真（何枚か）は本の表紙か背表紙です。1冊ずつ本の情報を読み取って、JSONの配列だけを \`\`\`json のコードブロック1つで出してください。同じ本が何枚かに写っていたら1冊にまとめてください。読み取れないものは入れない。分からない項目は空。
[{"title":"書名（副題があれば「書名 副題」）","author":"著者（訳者がいれば「著者／訳者」）","pages":ページ数の数字か空,"genres":["次から当てはまるもの（いくつでも）：${gl.join('、')}"],"lang":"ja か en"}]`;
  let rows = [];
  let status = 'want';
  const draw = () => {
    const sheet = openSheet(place === 'clinic' ? 'クリニックで読む本：写真から登録' : '写真から本を登録', `
      <div class="card">
        <p class="muted" style="margin:0 0 8px">本の表紙（背表紙でも）を何冊分か撮っておき、① を押してClaudeのアプリに写真をまとめて送ります。返事のコード欄をコピーして ② を押すと、書名と著者が入ります。</p>
        <div class="row"><button type="button" class="btn sub grow" id="bp-copy">① 頼む文章をコピー</button><button type="button" class="btn grow" id="bp-paste">② 貼り付ける</button></div>
      </div>
      ${
        rows.length
          ? `<h3>登録する本（${rows.length}冊）</h3>${rows
              .map(
                (r, i) => `<div class="exercise"><label class="row" style="gap:8px"><input type="checkbox" data-bp="${i}" ${r.on ? 'checked' : ''} style="width:22px;height:22px;accent-color:var(--accent)"> <input type="text" data-bpt="${i}" value="${esc(r.title)}" class="grow"></label>
              <p class="small muted" style="margin:4px 0 0 30px">${esc([r.author, r.pages ? `${r.pages}ページ` : '', r.genres.join('・')].filter(Boolean).join(' ／ '))}${r.dup ? ' ／ ⚠ もう登録済み' : ''}</p></div>`
              )
              .join('')}
            <h3>状態</h3>${choicesHTML('bp-st', [['want', '読みたい'], ['reading', '読んでいる'], ['done', '読み終えた']], status)}
            <button class="btn wide" id="bp-save" style="margin-top:8px">チェックした本を登録</button>`
          : ''
      }`);
    const keep = () => {
      $$('[data-bpt]', sheet).forEach((el) => (rows[el.dataset.bpt].title = el.value));
      $$('[data-bp]', sheet).forEach((el) => (rows[el.dataset.bp].on = el.checked));
      status = picked(sheet, 'bp-st') || status;
    };
    bindChoices(sheet, 'bp-st', () => {});
    $('#bp-copy', sheet).onclick = async () => {
      try {
        await navigator.clipboard.writeText(PROMPT);
        toast('コピーしました。Claudeのアプリに写真と一緒に貼り付けてください', 4000);
      } catch {
        toast('自動でコピーできませんでした', 3000);
      }
    };
    $('#bp-paste', sheet).onclick = async () => {
      let text = '';
      try {
        text = await navigator.clipboard.readText();
      } catch {
        text = prompt('Claudeの返事を貼り付けてください') || '';
      }
      try {
        keep();
        const block = text.match(/```(?:json)?\s*([\s\S]*?)```/);
        const body = block ? block[1] : text;
        const a = body.indexOf('[');
        const arr = a >= 0 ? JSON.parse(body.slice(a, body.lastIndexOf(']') + 1)) : [parseCover(text)];
        const have = new Set(S.books.map((b) => b.title.trim()));
        const got = arr
          .map((x) => {
            const gs = (Array.isArray(x.genres) ? x.genres : []).filter((g) => gl.includes(g));
            if (x.lang === 'en' && !gs.includes('洋書')) gs.push('洋書');
            if (place === 'clinic' && !gs.includes('教養')) gs.unshift('教養');
            const title = String(x.title || '').trim();
            return { title, author: String(x.author || '').trim(), pages: Number(x.pages) > 0 ? Number(x.pages) : '', genres: gs.length ? gs : ['そのほか'], dup: have.has(title), on: !have.has(title) };
          })
          .filter((x) => x.title && !rows.some((r) => r.title === x.title));
        if (!got.length) return toast('新しい本が見つかりませんでした');
        rows = [...rows, ...got];
        draw();
      } catch {
        toast('まとめの部分が見つかりませんでした。返事の最後のコード欄をコピーしてください', 5000);
      }
    };
    $('#bp-save', sheet)?.addEventListener('click', () => {
      keep();
      const t = today();
      let n = 0;
      rows.forEach((r) => {
        if (!r.on || !r.title.trim()) return;
        const same = S.books.find((b) => b.title.trim() === r.title.trim());
        if (same) {
          same.place = place;
          return;
        }
        S.books.push({ id: uid(), title: r.title.trim(), author: r.author, pages: r.pages, genre: r.genres[0], genres: r.genres, status, progress: '', place, startDate: status !== 'want' ? t : '', doneDate: status === 'done' ? t : '' });
        n++;
      });
      save('books');
      closeSheet();
      toast(`${n}冊を登録しました`);
      render();
    });
  };
  draw();
}

function openReadPicker(date) {
  const reading = S.books.filter((b) => b.status === 'reading');
  if (!reading.length) return openBook(null);
  const sheet = openSheet('どの本を読みましたか？', reading.map((b) => `<button class="btn sub wide" style="margin-bottom:8px" data-log="${b.id}">${esc(b.title)}</button>`).join(''));
  $$('[data-log]', sheet).forEach((el) => (el.onclick = () => openReadLog(el.dataset.log, date)));
}

function openReadLog(bookId, date) {
  const b = bookOf(bookId);
  const isEn = isYosho(b);
  const big = 'font-size:20px;padding:10px 12px';
  const sheet = openSheet(esc(b.title), `
    <label class="field"><span>日付</span><input type="date" id="r-date" value="${date || today()}"></label>
    <h3>読んだ時間</h3>
    ${choicesHTML('rmin', [10, 15, 20, 30, 45, 60, 90, 120].map((m) => [String(m), m >= 60 ? `${m / 60}時間` : `${m}分`]), '15')}
    <div class="row" style="align-items:center;gap:8px;margin-top:8px"><input type="number" inputmode="numeric" id="r-min" value="15" style="width:120px;${big}"><span>分</span></div>
    <h3>どこまで読んだ？</h3>
    <div class="row" style="gap:10px">
      <label class="field grow"><span>今のページ</span><input type="number" inputmode="numeric" id="r-page" value="${esc(b.page || '')}" placeholder="例 120" style="${big}"></label>
      <label class="field grow"><span>全ページ</span><input type="number" inputmode="numeric" id="r-pages" value="${esc(b.pages || '')}" placeholder="例 350" style="${big}"></label>
    </div>
    <div class="meter" style="height:12px"><i id="r-bar" style="width:${bookPct(b) || 0}%"></i></div>
    <p class="small" id="r-left" style="margin:2px 0 8px"></p>
    <label class="field"><span>章・メモ（任意）</span><input type="text" id="r-prog" value="${esc(b.progress || '')}" placeholder="例：第3章まで"></label>
    <label class="field"><span class="row" style="justify-content:space-between">ひとこと（心に残ったこと） <span>${isEn ? voiceBtn('r-note', 'en-US') + ' ' : ''}${voiceBtn('r-note')}</span></span>
      <textarea id="r-note" rows="8" style="min-height:200px;line-height:1.7" placeholder="心に残ったこと、感じたこと、気づいたこと（何行でも）"></textarea></label>
    <label class="row" style="gap:10px;margin:6px 0 4px"><input type="checkbox" id="r-done" style="width:24px;height:24px;accent-color:var(--accent)"> <b>この本を読み終えた</b></label>
    <label class="field" id="r-revbox" style="display:none"><span>読み終えての感想（本全体）</span><textarea id="r-review" rows="8" style="min-height:200px;line-height:1.7" placeholder="この本で一番心に残ったこと、娘たちと話したいこと など">${esc(b.review || '')}</textarea></label>
    <div style="height:8px"></div>
    <button class="btn wide" id="r-save">記録</button>
    <button class="btn sub wide" id="r-cap" style="margin-top:8px">📷 線を引いたページを取り込む</button>
    ${isEn ? '<p class="muted">洋書の時間は英語の時間にも入ります。</p>' : ''}`);
  const upd = () => {
    const pg = Number($('#r-page', sheet).value);
    const all = Number($('#r-pages', sheet).value);
    const pct = pg && all ? Math.min(100, Math.round((pg / all) * 100)) : 0;
    $('#r-bar', sheet).style.width = pct + '%';
    $('#r-left', sheet).textContent = pg && all ? `${pct}%・あと${Math.max(0, all - pg)}ページ` : 'ページを入れると、進み具合が出ます';
    if (pg && all && pg >= all) $('#r-done', sheet).checked = true;
    $('#r-revbox', sheet).style.display = $('#r-done', sheet).checked ? '' : 'none';
  };
  $('#r-done', sheet).onchange = upd;
  $('#r-page', sheet).oninput = upd;
  $('#r-pages', sheet).oninput = upd;
  upd();
  $('#r-cap', sheet).onclick = () => openPageCapture(isEn ? 'en' : 'ja', bookId);
  bindChoices(sheet, 'rmin', (m) => m && ($('#r-min', sheet).value = m));
  $('#r-save', sheet).onclick = () => {
    const d = $('#r-date', sheet).value || today();
    const pg = $('#r-page', sheet).value;
    S.readLogs.push({ id: uid(), created: Date.now(), date: d, bookId, minutes: Number($('#r-min', sheet).value) || 0, page: pg ? Number(pg) : '', note: $('#r-note', sheet).value });
    b.progress = $('#r-prog', sheet).value;
    if (pg) b.page = Number(pg);
    if ($('#r-pages', sheet).value) b.pages = Number($('#r-pages', sheet).value);
    if (!b.startDate) b.startDate = d;
    const fin = $('#r-done', sheet).checked;
    if (fin) {
      b.status = 'done';
      b.doneDate = d;
      b.review = $('#r-review', sheet).value;
    }
    save('readLogs');
    save('books');
    closeSheet();
    toast(fin ? `読み終えました！今年${S.books.filter((x) => x.status === 'done' && (x.doneDate || '').startsWith(d.slice(0, 4))).length}冊目です` : '記録しました。積み重なっています');
    render();
  };
}

// 表紙の写真から本の情報を読み取る（Claudeのアプリにコピペ）
const coverPrompt = () => `この写真は本の表紙（または背表紙・裏表紙・奥付）です。本の情報を読み取って、次の形のJSONだけを \`\`\`json のコードブロック1つで出してください。分からない項目は空にしてください。
{"title":"書名（副題があれば「書名 副題」）","author":"著者名（訳者がいれば「著者／訳者」）","pages":ページ数の数字か空,"genres":["次から当てはまるもの（いくつでも）：${allGenres().filter((g) => g !== '娘と共通').join('、')}"],"lang":"ja か en"}`;
function parseCover(text) {
  const block = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = block ? block[1] : text;
  const a = body.indexOf('{');
  const z = body.lastIndexOf('}');
  if (a < 0 || z <= a) throw new Error('nojson');
  const d = JSON.parse(body.slice(a, z + 1));
  return d.book || d;
}

function openBook(id) {
  const existing = id ? bookOf(id) : null;
  const b = existing ? structuredClone(existing) : { id: uid(), title: '', genre: '小説', status: 'reading', progress: '' };
  const logs = existing ? S.readLogs.filter((r) => r.bookId === id).sort((a, c) => (a.date < c.date ? 1 : a.date > c.date ? -1 : c.created - a.created)) : [];
  const total = logs.reduce((a, r) => a + (r.minutes || 0), 0);
  const goals = readGoals();
  const sheet = openSheet(existing ? '本の記録' : '本を追加', `
    <div class="card" style="margin-bottom:10px">
      <p class="small" style="margin:0 0 8px">📷 表紙の写真から入れる：① を押して、Claudeのアプリに表紙の写真と一緒に貼り付けて送ります。返事のコード欄をコピーして ② を押してください。</p>
      <div class="row"><button type="button" class="btn sub grow" id="bk-cvcopy">① 頼む文章をコピー</button><button type="button" class="btn grow" id="bk-cvpaste">② 貼り付ける</button></div>
    </div>
    <label class="field"><span>タイトル</span><input type="text" id="bk-title" value="${esc(b.title)}"></label>
    <label class="field"><span>著者（任意）</span><input type="text" id="bk-author" value="${esc(b.author || '')}"></label>
    <h3>ジャンル（いくつでも選べます）</h3>${multiHTML('genre', [...new Set([...allGenres(), ...bookGenres(b)])], bookGenres(b))}
    <div class="row" style="gap:8px;margin-top:6px"><input type="text" id="bk-newgenre" placeholder="ほかのジャンルを追加（例：哲学）" class="grow"><button type="button" class="btn sub sm" id="bk-addgenre">追加</button></div>
    <h3>どこで読む本？</h3>${choicesHTML('bk-place', PLACES, bookPlace(b))}
    <h3>状態</h3>${choicesHTML('status', STATUS, b.status)}
    <div class="row" style="gap:10px">
      <label class="field grow"><span>今のページ</span><input type="number" inputmode="numeric" id="bk-page" value="${esc(b.page || '')}"></label>
      <label class="field grow"><span>全ページ</span><input type="number" inputmode="numeric" id="bk-pages" value="${esc(b.pages || '')}"></label>
    </div>
    <div class="row" style="gap:10px">
      <label class="field grow"><span>読み始めた日</span><input type="date" id="bk-start" value="${esc(b.startDate || '')}"></label>
      <label class="field grow"><span>読み終えた日</span><input type="date" id="bk-done" value="${esc(b.doneDate || '')}"></label>
    </div>
    <label class="field"><span>章・メモ</span><input type="text" id="bk-prog" value="${esc(b.progress || '')}"></label>
    <h3>読むのにかかった時間</h3>
    <div class="row" style="align-items:center;gap:8px"><input type="number" inputmode="numeric" id="bk-th" value="${Math.floor(bookTotalMin(b) / 60) || ''}" placeholder="0" style="width:90px;font-size:20px;padding:10px"> 時間 <input type="number" inputmode="numeric" id="bk-tm" value="${bookTotalMin(b) % 60 || ''}" placeholder="0" style="width:90px;font-size:20px;padding:10px"> 分</div>
    <p class="muted" style="margin:4px 0 8px">「読んだ」で記録した時間の合計は${minutesLabel(loggedMin(b)) || '0分'}です。記録していない分があれば、ここで合計を直してください。</p>
    <label class="field"><span>感想（本全体）</span><textarea id="bk-review" rows="8" style="min-height:200px;line-height:1.7" placeholder="読み終えての感想、心に残ったこと、娘たちと話したいこと">${esc(b.review || '')}</textarea></label>
    ${goals.length ? `<label class="field"><span>目標</span><select id="bk-goal"><option value="">（なし）</option>${goals.map((g) => `<option value="${g.id}" ${b.goalId === g.id ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select></label>` : ''}
    <div class="row"><button class="btn grow" id="bk-save">保存</button>${existing ? '<button class="btn ghost" id="bk-del">削除</button>' : ''}</div>
    ${
      logs.length
        ? `<div class="card" style="margin-top:12px"><h2>読んだ記録 <span class="muted">${logs.length}回・${minutesLabel(total)}</span></h2>${logs
            .map(
              (r) => `<div class="list-item"><div class="row" style="justify-content:space-between"><b>${jpDate(r.date)}</b><span class="small">${r.minutes}分${r.page ? `・p.${r.page}まで` : ''}</span></div>${r.note ? `<p style="margin:6px 0 0;white-space:pre-wrap;line-height:1.7">${esc(r.note)}</p>` : '<p class="muted" style="margin:4px 0 0">（ひとことなし）</p>'}</div>`
            )
            .join('')}</div>`
        : ''
    }`);
  bindChoices(sheet, 'status', () => {});
  bindChoices(sheet, 'bk-place', () => {});
  $('#bk-cvcopy', sheet).onclick = async () => {
    try {
      await navigator.clipboard.writeText(coverPrompt());
      toast('コピーしました。Claudeのアプリに表紙の写真と一緒に貼り付けてください', 4000);
    } catch {
      toast('自動でコピーできませんでした', 3000);
    }
  };
  $('#bk-cvpaste', sheet).onclick = async () => {
    let text = '';
    try {
      text = await navigator.clipboard.readText();
    } catch {
      text = prompt('Claudeの返事を貼り付けてください') || '';
    }
    try {
      const d = parseCover(text);
      if (d.title) $('#bk-title', sheet).value = String(d.title);
      if (d.author) $('#bk-author', sheet).value = String(d.author);
      if (Number(d.pages) > 0) $('#bk-pages', sheet).value = Number(d.pages);
      const gs = (Array.isArray(d.genres) ? d.genres : []).filter((g) => allGenres().includes(g));
      if (d.lang === 'en' && !gs.includes('洋書')) gs.push('洋書');
      if (gs.length) {
        const box = $('[data-multi="genre"]', sheet);
        // 新しく追加する本は、読み取ったジャンルに置きかえ（「娘と共通」など自分で付けたものは残す）
        if (!existing) $$('.choice', box).forEach((c) => c.dataset.v !== '娘と共通' && c.classList.remove('on'));
        $$('.choice', box).forEach((c) => gs.includes(c.dataset.v) && c.classList.add('on'));
      }
      toast('読み取った内容を入れました。確認して「保存」を押してください', 4000);
    } catch {
      toast('まとめの部分が見つかりませんでした。返事の最後のコード欄をコピーしてください', 5000);
    }
  };
  $('#bk-addgenre', sheet).onclick = () => {
    const g = $('#bk-newgenre', sheet).value.trim();
    if (!g) return;
    if (!allGenres().includes(g)) {
      S.settings.extraGenres = [...(S.settings.extraGenres || []), g];
      save('settings');
    }
    const box = $('[data-multi="genre"]', sheet);
    if (!$$('.choice', box).some((x) => x.dataset.v === g)) box.insertAdjacentHTML('beforeend', `<button type="button" class="choice on" data-v="${esc(g)}">${esc(g)}</button>`);
    else $$('.choice', box).find((x) => x.dataset.v === g).classList.add('on');
    $('#bk-newgenre', sheet).value = '';
  };
  $('#bk-save', sheet).onclick = () => {
    b.title = $('#bk-title', sheet).value.trim();
    if (!b.title) return toast('タイトルを入れてください');
    b.author = $('#bk-author', sheet).value.trim();
    b.genres = readMulti(sheet, 'genre');
    if (!b.genres.length) b.genres = ['そのほか'];
    b.genre = b.genres[0];
    b.review = $('#bk-review', sheet).value;
    const tot = (Number($('#bk-th', sheet).value) || 0) * 60 + (Number($('#bk-tm', sheet).value) || 0);
    if (tot === loggedMin(b)) delete b.totalMinutes;
    else b.totalMinutes = tot;
    b.status = picked(sheet, 'status') || 'reading';
    b.place = picked(sheet, 'bk-place') || '';
    b.progress = $('#bk-prog', sheet).value;
    b.page = $('#bk-page', sheet).value ? Number($('#bk-page', sheet).value) : '';
    b.pages = $('#bk-pages', sheet).value ? Number($('#bk-pages', sheet).value) : '';
    b.startDate = $('#bk-start', sheet).value;
    b.doneDate = $('#bk-done', sheet).value;
    if (b.status === 'done' && !b.doneDate) b.doneDate = today();
    if (b.status === 'reading' && !b.startDate) b.startDate = today();
    if ($('#bk-goal', sheet)) b.goalId = $('#bk-goal', sheet).value || undefined;
    const i = S.books.findIndex((x) => x.id === b.id);
    if (i >= 0) S.books[i] = b;
    else S.books.push(b);
    save('books');
    closeSheet();
    render();
  };
  $('#bk-del', sheet)?.addEventListener('click', () => {
    if (!confirm('この本を本棚から消しますか？（読んだ記録は残ります）')) return;
    S.books = S.books.filter((x) => x.id !== b.id);
    save('books');
    closeSheet();
    render();
  });
}

/* ========== ふりかえり ========== */
let reviewWeek = null;
/* ---------- 3年つづける4つ（英語・筋トレ・文献・読書）：始めた日からのカレンダーと数字 ---------- */
const HABITS = [
  { k: 'eng', name: '英語', color: '#2f6fb5', unit: '分' },
  { k: 'gym', name: '筋トレ', color: '#c0532b', unit: '回' },
  { k: 'paper', name: '文献', color: '#7b4fb0', unit: '件' },
  { k: 'read', name: '読書', color: '#2f8f5e', unit: '分' },
];
let habitMonth = '';
const habitStart = () => {
  const f = S.settings.firstUse ? ymd(new Date(S.settings.firstUse)) : today();
  return S.settings.habitStart || f;
};
// 日付ごとの量をまとめて数える（英語＝分、筋トレ＝回（ジムか毎日の3つ）、文献＝読了件数、読書＝分）
function habitData() {
  const m = { eng: {}, gym: {}, paper: {}, read: {} };
  const add = (k, d, n) => d && (m[k][d] = (m[k][d] || 0) + n);
  S.engLogs.forEach((x) => add('eng', x.date, x.minutes || 0));
  S.readLogs.forEach((r) => add(isYosho(bookOf(r.bookId)) ? 'eng' : 'read', r.date, r.minutes || (r.note ? 0.001 : 0)));
  const dr = drillData();
  if (dr && dr.days) Object.entries(dr.days).forEach(([d, x]) => add('eng', d, Math.round((x.t || 0) / 60000)));
  S.workouts.filter((w) => !w.skipped).forEach((w) => add('gym', w.date, 1));
  Object.entries(S.days).forEach(([d, r]) => r.moves && Object.values(r.moves).some(Boolean) && !m.gym[d] && add('gym', d, 1));
  S.cardio.filter((c) => c.kind === 'rope' && c.min).forEach((c) => !m.gym[c.date] && add('gym', c.date, 1));
  S.papers.filter((x) => x.status === 'done' && x.readOn).forEach((x) => add('paper', x.readOn, 1));
  S.papers.filter((x) => x.absOn).forEach((x) => add('paper', x.absOn, 0.001));
  const from = S.settings.habitFrom || {};
  const out = {};
  Object.keys(m).forEach((k) => (out[k] = Object.fromEntries(Object.entries(m[k]).filter(([d]) => !from[k] || d >= from[k]))));
  return out;
}
function habitStats(map, start, t) {
  const total = daysBetween(start, t) + 1;
  let did = 0, cur = 0, best = 0, run = 0, sum = 0;
  for (let i = 0; i < total; i++) {
    const d = addDays(start, i);
    if (map[d] > 0) {
      did++;
      run++;
      best = Math.max(best, run);
      sum += map[d];
    } else run = 0;
  }
  // 今日まだでも、昨日まで続いていれば連続として数える
  let d = map[t] > 0 ? t : addDays(t, -1);
  while (d >= start && map[d] > 0) {
    cur++;
    d = addDays(d, -1);
  }
  return { total, did, cur, best, sum, rate: Math.round((did / total) * 100) };
}
function habitsHTML() {
  const t = today();
  const start = habitStart();
  const end = addDays(start, 365 * 3);
  const m = habitData();
  const span = daysBetween(start, end);
  const gone = Math.min(span, daysBetween(start, t) + 1);
  const mon = habitMonth || t.slice(0, 7);
  const first = parseYmd(`${mon}-01`);
  const lead = (first.getDay() + 6) % 7;
  const dim = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const cells = [...Array(lead).fill(''), ...[...Array(dim)].map((_, i) => `${mon}-${String(i + 1).padStart(2, '0')}`)];
  const prev = ymd(new Date(first.getFullYear(), first.getMonth() - 1, 1)).slice(0, 7);
  const next = ymd(new Date(first.getFullYear(), first.getMonth() + 1, 1)).slice(0, 7);
  const cell = (d) => {
    if (!d) return '<span></span>';
    const on = HABITS.filter((h) => m[h.k][d] > 0);
    const out = d < start || d > t;
    return `<span class="hb-cell${out ? ' out' : ''}${d === t ? ' today' : ''}${on.length === 4 ? ' all' : ''}"><b>${Number(d.slice(8))}</b><i>${HABITS.map((h) => `<em style="background:${m[h.k][d] > 0 ? h.color : 'transparent'}"></em>`).join('')}</i></span>`;
  };
  const monDays = cells.filter((d) => d && d >= start && d <= t);
  const hFrom = (k) => {
    const f = (S.settings.habitFrom || {})[k];
    return f && f > start ? (f > t ? t : f) : start;
  };
  const st = HABITS.map((h) => ({ ...h, ...habitStats(m[h.k], hFrom(h.k), t), from: hFrom(h.k), month: monDays.filter((d) => m[h.k][d] > 0).length }));
  const all4 = (() => {
    let n = 0;
    for (let i = 0; i < gone; i++) {
      const d = addDays(start, i);
      if (HABITS.every((h) => m[h.k][d] > 0)) n++;
    }
    return n;
  })();
  const sumText = (h) => (h.unit === '分' ? minutesLabel(Math.round(h.sum)) || '0分' : `${Math.round(h.sum)}${h.unit}`);
  return `<div class="card">
    <h2>3年つづける4つ <span class="muted">${gone}日目</span></h2>
    <p class="small" style="margin:0 0 4px">${start.slice(0, 4)}年${jpDate(start)} 〜 ${end.slice(0, 4)}年${jpDate(end)}（あと${Math.max(0, span - gone)}日）</p>
    <div class="meter"><i style="width:${(gone / span) * 100}%"></i></div>
    <p class="muted" style="margin:2px 0 10px">3年のうち ${Math.round((gone / span) * 1000) / 10}% 経過 ・ 4つ全部できた日 ${all4}日</p>
    <table class="hb-table"><tr><th></th><th>やった日</th><th>続けた率</th><th>連続</th><th>最長</th><th>合計</th></tr>
      ${st.map((h) => `<tr><td><em style="background:${h.color}"></em>${h.name}${h.from !== start ? `<br><small class="muted" style="font-weight:400">${jpDate(h.from)}から</small>` : ''}</td><td>${h.did}日</td><td>${h.rate}%</td><td>${h.cur}日</td><td>${h.best}日</td><td>${sumText(h)}</td></tr>`).join('')}
    </table>
    <div class="nav" style="margin-top:12px"><button class="btn ghost sm" data-hbm="${prev}" ${prev < start.slice(0, 7) ? 'style="visibility:hidden"' : ''}>◀</button><b>${first.getFullYear()}年${first.getMonth() + 1}月</b><button class="btn ghost sm" data-hbm="${next}" ${next > t.slice(0, 7) ? 'style="visibility:hidden"' : ''}>▶</button></div>
    <div class="hb-grid">${['月', '火', '水', '木', '金', '土', '日'].map((w) => `<span class="hb-head">${w}</span>`).join('')}${cells.map(cell).join('')}</div>
    <div class="row small" style="gap:10px;flex-wrap:wrap;margin-top:6px">${st.map((h) => `<span><em class="hb-dot" style="background:${h.color}"></em>${h.name} ${h.month}日</span>`).join('')}<span class="muted">（この月）</span></div>
    <p class="muted" style="margin:6px 0 0">英語は英語の記録・単語ドリル・洋書、筋トレはジムか毎日の3つ、文献は読み終えた日、読書は「読んだ」の記録で数えます。枠が濃い日は4つ全部できた日です。</p>
    <button class="btn ghost sm" data-hbstart style="margin-top:6px">始めた日・数え始める日を変える</button>
  </div>`;
}

/* ---------- 山登り：4つの積み重ねを標高に（1つやった日＝8m、4つ全部の日は＋4m） ---------- */
// 剱岳 → 富士山 → モンブラン → キリマンジャロ → アコンカグア → エベレスト。1つ登りきると次の山を0mから
const PEAKS = [
  { name: '剱岳', area: 'ふるさと富山', h: 2999, pts: [['富山湾', 0], ['馬場島', 760], ['早月小屋', 2224], ['山頂', 2999]] },
  { name: '富士山', area: '日本一', h: 3776, pts: [['ふもと', 0], ['五合目', 2305], ['八合目', 3100], ['剣ヶ峰（山頂）', 3776]] },
  { name: 'モンブラン', area: 'ヨーロッパ', h: 4806, pts: [['シャモニー', 1035], ['グーテ小屋', 3835], ['山頂', 4806]] },
  { name: 'キリマンジャロ', area: 'アフリカ', h: 5895, pts: [['マラングゲート', 1870], ['キボハット', 4703], ['ウフルピーク（山頂）', 5895]] },
  { name: 'アコンカグア', area: '南米', h: 6961, pts: [['プラサ・デ・ムーラス', 4300], ['キャンプ・コレラ', 5970], ['山頂', 6961]] },
  { name: 'エベレスト', area: '世界一', h: 8849, pts: [['ベースキャンプ', 5364], ['キャンプ2', 6400], ['サウスコル', 7900], ['山頂', 8849]] },
];
const CLIMB_PER = 8;
const CLIMB_BONUS = 4;
// 休みの日は文献なしでOK：英語・筋トレ・読書の3つで「全部」。文献の分（8m）もボーナスと一緒にもらえる
const OFF_NEED = ['eng', 'gym', 'read'];
function climbDayM(d, m, ex) {
  const did = (k) => m[k][d] > 0;
  const n = HABITS.filter((h) => did(h.k)).length;
  const off = isOffDay(d);
  const all = off ? OFF_NEED.every(did) : n === 4;
  const gift = off && all && !did('paper') ? CLIMB_PER : 0; // 休みの日に文献をしなくても満点
  return n * CLIMB_PER + (all ? CLIMB_BONUS : 0) + gift + HABITS.reduce((a, h) => a + (did(h.k) ? ex[h.k][d] || 0 : 0), 0);
}
// 日付ごとの登った高さ
// やった分だけ上乗せ：英語10分ごと1m、筋トレ1セットごと1m、読書・文献はコメント1つごと2m
const CLIMB_UNIT = { eng: 1, gym: 1, read: 2, paper: 2 };
function climbExtra() {
  const x = { eng: {}, gym: {}, read: {}, paper: {} };
  const from = S.settings.habitFrom || {};
  const add = (k, d, n) => d && n > 0 && !(from[k] && d < from[k]) && (x[k][d] = (x[k][d] || 0) + n);
  // 英語：分を日ごとに足してから10分ごとに1m
  const engMin = {};
  S.engLogs.forEach((e) => e.date && (engMin[e.date] = (engMin[e.date] || 0) + (e.minutes || 0)));
  S.readLogs.forEach((r) => isYosho(bookOf(r.bookId)) && r.date && (engMin[r.date] = (engMin[r.date] || 0) + (r.minutes || 0)));
  const dr = drillData();
  if (dr && dr.days) Object.entries(dr.days).forEach(([d, v]) => (engMin[d] = (engMin[d] || 0) + Math.round((v.t || 0) / 60000)));
  Object.entries(engMin).forEach(([d, mi]) => add('eng', d, Math.floor(mi / 10) * CLIMB_UNIT.eng));
  // 筋トレ：ジムのセット＋毎日の3つのセット
  S.workouts.filter((w) => !w.skipped).forEach((w) => add('gym', w.date, (w.exercises || []).reduce((a, e) => a + (e.sets || []).filter((st) => st.reps || st.done).length, 0) * CLIMB_UNIT.gym));
  Object.entries(S.days).forEach(([d, r]) => {
    if (!r.moves) return;
    const n = Object.values(r.moves).reduce((a, v) => a + (!v ? 0 : typeof v === 'object' ? (v.done || v.reps || v.area || v.minutes ? Number(v.sets) || 1 : 0) : 1), 0);
    add('gym', d, n * CLIMB_UNIT.gym);
  });
  // 縄跳び：1分ごと1m＋二重跳び10回ごと1m
  S.cardio.filter((c) => c.kind === 'rope').forEach((c) => add('gym', c.date, ropeClimbM(c)));
  // 読書：メモ（ひとこと）1つごと、読み終えた本の感想
  S.readLogs.forEach((r) => !isYosho(bookOf(r.bookId)) && r.note && r.note.trim() && add('read', r.date, CLIMB_UNIT.read));
  S.books.forEach((b) => !isYosho(b) && b.review && b.review.trim() && add('read', b.doneDate, CLIMB_UNIT.read));
  // 文献：コメントを入れた文献1つごと、図・表のメモ1つごと
  S.papers.forEach((pa) => {
    const d = pa.readOn || pa.absOn || (pa.created ? ymd(new Date(pa.created)) : '');
    if (pa.comment && pa.comment.trim()) add('paper', d, CLIMB_UNIT.paper);
    if (pa.feedback && String(pa.feedback).trim()) add('paper', d, CLIMB_UNIT.paper);
  });
  return x;
}
function climbDays() {
  const m = habitData();
  const ex = climbExtra();
  // 今までの蓄積もすべて入れる：いちばん古い記録の日から数える
  const first = HABITS.flatMap((h) => Object.keys(m[h.k]).filter((d) => m[h.k][d] > 0)).sort()[0];
  const start = first && first < habitStart() ? first : habitStart();
  const t = today();
  const out = [];
  for (let d = start; d <= t; d = addDays(d, 1)) {
    out.push([d, climbDayM(d, m, ex)]);
  }
  return out;
}
// 合計の高さ → 今の山と、その山での標高
function climbAt(total) {
  let rest = total;
  for (let i = 0; i < PEAKS.length; i++) {
    if (rest < PEAKS[i].h) return { i, e: rest, done: false };
    rest -= PEAKS[i].h;
  }
  return { i: PEAKS.length - 1, e: PEAKS[PEAKS.length - 1].h, done: true, extra: rest };
}
// 合計の高さ → 通った地点（[山の番号, 地点の番号]）を順に
const marksUpTo = (total) => {
  const out = [];
  let base = 0;
  PEAKS.forEach((pk, i) => {
    pk.pts.forEach((pt, j) => pt[1] > 0 && base + pt[1] <= total && out.push([i, j, base + pt[1]]));
    base += pk.h;
  });
  return out;
};
function climbInfo() {
  const days = climbDays();
  let total = 0;
  const reached = {}; // "i-j" → その地点に着いた日
  let k = 0;
  const marks = marksUpTo(Infinity);
  days.forEach(([d, m]) => {
    total += m;
    while (k < marks.length && marks[k][2] <= total) {
      reached[`${marks[k][0]}-${marks[k][1]}`] = d;
      k++;
    }
  });
  const todayM = days.length ? days[days.length - 1][1] : 0;
  const recent = days.slice(-14);
  const pace = recent.reduce((a, x) => a + x[1], 0) / Math.max(1, recent.length);
  return { total, todayM, pace, reached, at: climbAt(total) };
}
function mountainSVG(pk, e) {
  // 左のふもとから山頂までの尾根（少しぎざぎざ）
  const ridge = [[8, 196], [40, 172], [62, 158], [80, 128], [96, 118], [118, 84], [132, 70], [150, 40], [166, 14]];
  const right = [[166, 14], [184, 44], [200, 52], [222, 96], [246, 120], [272, 168], [300, 196]];
  const yAt = (h) => 196 - (h / pk.h) * 182;
  const ptAt = (h) => {
    const y = yAt(h);
    for (let i = 1; i < ridge.length; i++) {
      const [x1, y1] = ridge[i - 1], [x2, y2] = ridge[i];
      if (y <= y1 && y >= y2) return [x1 + ((y1 - y) / (y1 - y2 || 1)) * (x2 - x1), y];
    }
    return ridge[ridge.length - 1];
  };
  const [cx, cy] = ptAt(e);
  const snow = pk.h >= 3500 ? `<path d="M150 40 L166 14 L184 44 L174 40 L166 48 L158 38 Z" fill="#fff" opacity=".9"/>` : '';
  const done = ridge.filter(([, y]) => y >= cy).concat([[cx, cy]]);
  return `<svg class="mt-svg" viewBox="0 0 308 206" width="308" height="206" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg">
    <rect width="308" height="206" fill="#dcecf6" rx="10"/>
    <path d="M${ridge.map((p) => p.join(' ')).join(' L')} L${right.slice(1).map((p) => p.join(' ')).join(' L')} Z" fill="#7d8a80"/>
    ${snow}
    <polyline points="${done.map((p) => p.join(',')).join(' ')}" fill="none" stroke="#f2b632" stroke-width="3" stroke-linecap="round"/>
    ${pk.pts.filter((x) => x[1] > 0).map(([n, h]) => { const [x, y] = ptAt(h); return `<g><circle cx="${x}" cy="${y}" r="3.5" fill="${h <= e ? '#f2b632' : '#fff'}" stroke="#333" stroke-width="1"/><text x="${x - 6}" y="${y + 3}" font-size="9" text-anchor="end" fill="#223">${n} ${h.toLocaleString()}m</text></g>`; }).join('')}
    <text x="${cx}" y="${cy - 4}" font-size="18" text-anchor="middle">🧗</text>
    <text x="166" y="10" font-size="9" text-anchor="middle" fill="#223">🚩</text>
  </svg>`;
}
function climbHTML() {
  const c = climbInfo();
  const { i, e, done } = c.at;
  const pk = PEAKS[i];
  const nextPt = pk.pts.find((x) => x[1] > e);
  const left = nextPt ? nextPt[1] - e : 0;
  const daysLeft = c.pace > 0 ? Math.ceil(left / c.pace) : null;
  const badges = PEAKS.map((x, k) => {
    const d = c.reached[`${k}-${x.pts.length - 1}`];
    return `<span class="peak-badge${d ? ' on' : ''}">${d ? '🚩' : '⛰'} ${x.name}<small>${d ? `${d.slice(0, 4)}/${Number(d.slice(5, 7))}/${Number(d.slice(8))}登頂` : `${x.h.toLocaleString()}m`}</small></span>`;
  }).join('');
  return `<div class="card">
    <h2>⛰ ${done ? '全山制覇！' : `${pk.name}に挑戦中`} <span class="muted">${pk.area}</span></h2>
    ${mountainSVG(pk, e)}
    <p style="margin:8px 0 2px;font-size:20px;font-weight:700">${Math.floor(e).toLocaleString()}m <span class="small muted">/ ${pk.h.toLocaleString()}m</span></p>
    <p class="small" style="margin:0">${done ? `エベレストの上をさらに ${Math.floor(c.at.extra).toLocaleString()}m 積み重ねています。` : `次は「${esc(nextPt[0])}」まであと${Math.ceil(left)}m${daysLeft ? `（今のペースで約${daysLeft}日）` : ''}`}</p>
    <p class="muted" style="margin:4px 0 8px">今日 +${c.todayM}m ・ 最近の1日平均 ${Math.round(c.pace)}m ・ これまでの合計 ${Math.floor(c.total).toLocaleString()}m</p>
    <div class="peak-row">${badges}</div>
    <button class="btn ghost sm wide" data-climbhist style="margin-top:8px">📈 これまでの記録とペース</button>
    <p class="muted" style="margin:6px 0 0">英語・筋トレ・文献・読書を1つやった日は${CLIMB_PER}m、4つ全部の日はさらに${CLIMB_BONUS}m（休みの日は文献なしでOK：英語・筋トレ・読書の3つで、文献の${CLIMB_PER}mとボーナスももらえます）。そのうえ、やった分だけ上乗せ：英語10分ごとに1m、筋トレ1セットごとに1m、縄跳び1分ごとに1m（二重跳びは10回ごとにさらに1m）、読書のメモ・文献のコメント1つごとに2m。</p>
  </div>`;
}
// 今日の画面：ひとこと＋着いた地点のお祝い
function climbTodayHTML() {
  const c = climbInfo();
  const { i, e, done } = c.at;
  const pk = PEAKS[i];
  const t = today();
  const y = addDays(t, -1);
  const fresh = Object.entries(c.reached).filter(([, d]) => d === t || d === y).map(([key]) => key.split('-').map(Number));
  const party = fresh.length
    ? fresh
        .map(([a, b]) => {
          const P = PEAKS[a];
          const top = b === P.pts.length - 1;
          return `<div class="card good"><h2>${top ? `🎉 ${P.name} 登頂！` : `🚩 ${P.name}・${P.pts[b][0]}に到着`}</h2><p class="small" style="margin:0">${top ? `${P.h.toLocaleString()}mの頂上です。${a < PEAKS.length - 1 ? `次は${PEAKS[a + 1].name}（${PEAKS[a + 1].h.toLocaleString()}m）に挑みます。` : '世界一の山、制覇です！'}` : `標高${P.pts[b][1].toLocaleString()}m。この調子で山頂を目指しましょう。`}</p></div>`;
        })
        .join('')
    : '';
  const nextPt = pk.pts.find((x) => x[1] > e);
  const m = habitData();
  const ex = climbExtra();
  const off = isOffDay(t);
  const btns = HABITS.map((h) => {
    const on = m[h.k][t] > 0;
    const free = off && h.k === 'paper' && !on;
    return `<button class="hb-btn${on ? ' on' : ''}${free ? ' off' : ''}" data-hbgo="${h.k}" style="--hc:${h.color}"><b>${on ? '✓' : free ? '休' : '＋'}</b>${h.name}<small>${on ? `今日 +${CLIMB_PER + (ex[h.k][t] || 0)}m` : free ? '休みの日はなしでOK' : `記録して+${CLIMB_PER}m〜`}</small></button>`;
  }).join('');
  const need = off ? OFF_NEED : HABITS.map((h) => h.k);
  const left = need.filter((k) => !(m[k][t] > 0)).length;
  const anyDone = HABITS.some((h) => m[h.k][t] > 0);
  return `${party}<div class="card climb-top">
    <h2>⛰ ${done ? '全山制覇！' : `${pk.name}に挑戦中`} <span class="muted">${Math.floor(e).toLocaleString()}m / ${pk.h.toLocaleString()}m</span></h2>
    ${off ? `<p class="small" style="margin:0 0 4px">🌴 今日は休みの日${holidayName(t) ? `（${holidayName(t)}）` : ''}：英語・筋トレ・読書の3つで満点です</p>` : ''}
    ${mountainSVG(pk, e)}
    <p class="small" style="margin:6px 0 8px">${nextPt ? `次は「${esc(nextPt[0])}」まであと${Math.ceil(nextPt[1] - e)}m` : 'エベレストの上をさらに積み重ね中'}・今日 +${c.todayM}m${left === 0 ? (off ? `（休みの日の3つ全部！ボーナス+${CLIMB_BONUS + (m.paper[t] > 0 ? 0 : CLIMB_PER)}m）` : '（4つ全部！ボーナス+' + CLIMB_BONUS + 'm）') : anyDone ? `（あと${left}つで${off ? '休みの日の満点' : '4つ全部のボーナス'}）` : ''}</p>
    <div class="hb-btns">${btns}</div>
    <button class="btn ghost sm wide" data-climbhist style="margin-top:8px">📈 これまでの記録とペース</button>
  </div>`;
}
// 今日の画面の4つのボタン
function habitGo(k, date) {
  if (k === 'eng') return openEngLog(date);
  if (k === 'read') return openReadPicker(date);
  if (k === 'gym') {
    const sheet = openSheet('筋トレ', `<button class="btn wide" data-g="moves" style="margin-bottom:8px">船漕ぎ・四股・雑巾がけ（毎日の3つ）</button><button class="btn sub wide" data-g="wo">ジムの記録</button>`);
    $('[data-g="moves"]', sheet).onclick = () => openMovesDay(date);
    $('[data-g="wo"]', sheet).onclick = () => openWorkoutStart(date);
    return;
  }
  const todo = S.papers.filter((x) => x.status !== 'done' && !x.fromRef).slice(0, 8);
  const sheet = openSheet('文献', `<button class="btn wide" data-g="new" style="margin-bottom:8px">読み終えた文献を登録する</button>
    ${todo.length ? `<p class="muted" style="margin:4px 0">読みかけ・これから読む文献を「読み終えた」にする</p>${todo.map((x) => `<button class="btn sub wide" style="margin-bottom:6px;text-align:left" data-done="${x.id}">${esc(x.title || '（題名なし）')}</button>`).join('')}` : ''}
    <button class="btn ghost wide" data-g="list">文献の一覧を開く</button>`);
  $('[data-g="new"]', sheet).onclick = () => openPaper(null);
  $$('[data-done]', sheet).forEach((b) => (b.onclick = () => {
    const x = S.papers.find((y) => y.id === b.dataset.done);
    x.status = 'done';
    x.readOn = date;
    save('papers');
    closeSheet();
    render();
    toast(`文献を読み終えました。+${CLIMB_PER}m`);
  }));
  $('[data-g="list"]', sheet).onclick = () => {
    closeSheet();
    workTab = 'papers';
    $('.tabs [data-tab="consult"]').click();
  };
}

function renderReview(v) {
  const t = today();
  const ws = reviewWeek || weekStart(t);
  const we = addDays(ws, 6);
  const days = [...Array(7)].map((_, i) => addDays(ws, i));
  const wos = weekWorkouts(ws);
  const drinksWeek = S.drinks.filter((d) => d.date >= ws && d.date <= we);
  const savingCount = days.reduce((a, d) => a + Object.values(S.days[d]?.saving || {}).filter(Boolean).length, 0);
  const wakes = days.map((d) => S.days[d]?.wake).filter(Boolean);
  const avgWake = wakes.length
    ? (() => {
        const m = Math.round(wakes.map((w) => Number(w.slice(0, 2)) * 60 + Number(w.slice(3))).reduce((a, b) => a + b, 0) / wakes.length);
        return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
      })()
    : '-';
  const lots = days.filter((d) => S.days[d]?.dawdle === 'lots').length;
  const urges = days.reduce((a, d) => a + (S.days[d]?.urges || 0), 0);

  v.innerHTML = `
    ${goalsHTML()}
    ${climbHTML()}
    ${habitsHTML()}
    <div class="nav">
      <button class="btn ghost sm" data-wk="-7">◀ 前の週</button>
      <b>${jpDate(ws)} 〜 ${jpDate(we)}</b>
      <button class="btn ghost sm" data-wk="7" ${ws >= weekStart(t) ? 'style="visibility:hidden"' : ''}>次の週 ▶</button>
    </div>
    <div class="card">
      <div class="week">${days
        .map((d) => {
          const dd = S.days[d] || {};
          const dots = [];
          if (S.workouts.some((w) => w.date === d && !w.skipped)) dots.push('💪');
          if (S.drinks.some((x) => x.date === d)) dots.push('🍺');
          const e = englishMinutes(d, d);
          if (e) dots.push(`英${e}`);
          const r = readingMinutes(d, d);
          if (r) dots.push(`本${r}`);
          if (dd.diary) dots.push('📔');
          if (dd.dawdle === 'lots') dots.push('📱');
          const lj = S.labs.filter((j) => j.finished === d).length;
          if (lj) dots.push(`🦷${lj}`);
          const ch = S.chores.filter((c) => c.done === d).length;
          if (ch) dots.push(`✓${ch}`);
          return `<div class="d${d === t ? ' today' : ''}"><div>${WD[parseYmd(d).getDay()]}</div><div class="dots">${dots.join('<br>')}</div></div>`;
        })
        .join('')}</div>
      <p class="muted" style="margin:8px 0 0">💪筋トレ 🍺飲み会 英=英語(分) 本=読書(分) 📔日記 📱だらだら多め 🦷院内技工の完成 ✓雑務を終えた件数</p>
    </div>
    <div class="card">
      <h2>この週のまとめ</h2>
      <div class="stats">
        <div class="stat"><div class="v">${wos.length}回</div><div class="l">筋トレ（2回で合格）</div></div>
        <div class="stat"><div class="v">${minutesLabel(englishMinutes(ws, we))}</div><div class="l">英語</div></div>
        <div class="stat"><div class="v">${minutesLabel(readingMinutes(ws, we))}</div><div class="l">読書</div></div>
        <div class="stat"><div class="v">${drinksWeek.length}回</div><div class="l">飲み会（${drinksWeek.reduce((a, x) => a + totalCups(x), 0)}杯）</div></div>
        <div class="stat"><div class="v">${avgWake}</div><div class="l">平均の起きた時刻</div></div>
        <div class="stat"><div class="v">${hLabel(avgOf(days.map(sleepMin).filter((x) => x != null)))}</div><div class="l">平均の睡眠時間</div></div>
        <div class="stat"><div class="v">${savingCount}回</div><div class="l">節約できた行動</div></div>
        <div class="stat"><div class="v">${donateCount(ws, we)}回</div><div class="l">コンビニで寄付</div></div>
        <div class="stat"><div class="v">${lots}日</div><div class="l">だらだら多めの日</div></div>
        <div class="stat"><div class="v">${urges}回</div><div class="l">YouTubeをがまん</div></div>
        <div class="stat"><div class="v">${days.filter((d) => S.days[d]?.diary).length}日</div><div class="l">日記を書いた</div></div>
        ${chartWeekStatHTML(days)}
        <div class="stat"><div class="v">${days.filter((x) => S.days[x]?.stock).length}/7日</div><div class="l">株価レポートを読んだ</div></div>
        <div class="stat"><div class="v">${days.some((x) => S.days[x]?.blog) ? '✓' : '—'}</div><div class="l">ブログの投稿（週1回）</div></div>
      </div>
    </div>
    ${weekWorkHTML(ws, we)}
    ${sleepCardHTML()}
    ${afterDrinkHTML()}`;
  bindGoals(v);
  $$('[data-hbm]', v).forEach((b) => (b.onclick = () => {
    habitMonth = b.dataset.hbm;
    render();
  }));
  $('[data-hbstart]', v)?.addEventListener('click', () => {
    const hf = S.settings.habitFrom || {};
    const sheet = openSheet('3年つづける4つ：始めた日', `<label class="field"><span>始めた日（ここから3年）</span><input type="date" id="hb-start" value="${habitStart()}"></label>
      <h3>項目ごとに数え始める日（任意）</h3>
      <p class="muted" style="margin:0 0 6px">決意した日などから数え直したいときに入れます。その日より前の記録は、表・カレンダー・山登りに数えません（記録そのものは消えません）。</p>
      ${HABITS.map((h) => `<label class="field"><span>${h.name}</span><input type="date" data-hbfrom="${h.k}" value="${hf[h.k] || ''}"></label>`).join('')}
      <button class="btn wide" id="hb-save">保存</button>`);
    $('#hb-save', sheet).onclick = () => {
      S.settings.habitFrom = {};
      $$('[data-hbfrom]', sheet).forEach((el) => el.value && (S.settings.habitFrom[el.dataset.hbfrom] = el.value));
      S.settings.habitStart = $('#hb-start', sheet).value || habitStart();
      save('settings');
      closeSheet();
      render();
    };
  });
  $$('[data-wk]', v).forEach((b) =>
    b.addEventListener('click', () => {
      reviewWeek = addDays(ws, Number(b.dataset.wk));
      render();
    })
  );
}

/* ---------- 睡眠：寝た時刻と起きた時刻から ---------- */
// その日の記録の「寝た時刻」は前の晩、「起きた時刻」はその朝。日付をまたぐ分は24時間足す。
const hm = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
function sleepMin(d) {
  const r = S.days[d];
  if (!r?.bed || !r?.wake) return null;
  const m = (hm(r.wake) - hm(r.bed) + 1440) % 1440;
  return m >= 60 && m <= 16 * 60 ? m : null;
}
const hLabel = (m) => (m == null ? '-' : `${Math.floor(m / 60)}時間${m % 60 ? `${m % 60}分` : ''}`);
const avgOf = (a) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null);
const clockAvg = (list, night) => {
  // 寝た時刻は昼12時より前を翌日扱いにして平均する
  const ms = list.map((t) => hm(t) + (night && hm(t) < 720 ? 1440 : 0));
  const a = avgOf(ms);
  return a == null ? '-' : `${Math.floor((a % 1440) / 60)}:${String(a % 60).padStart(2, '0')}`;
};
const SLEEP_GOAL = 7 * 60;
function sleepCardHTML() {
  const t = today();
  const days = [...Array(14)].map((_, i) => addDays(t, i - 13));
  const per = days.map(sleepMin);
  const last = (n) => [...Array(n)].map((_, i) => addDays(t, -i)).map(sleepMin).filter((x) => x != null);
  const d30 = [...Array(30)].map((_, i) => addDays(t, -i));
  const l7 = last(7);
  const l30 = last(30);
  if (!l30.length && !per.some((x) => x != null)) {
    return `<div class="card"><h2>睡眠</h2><p class="muted">「今日」の画面の「寝た時刻」「起きた時刻」を入れると、ここに睡眠時間のグラフが出ます。</p></div>`;
  }
  const max = Math.max(9 * 60, ...per.filter((x) => x != null));
  const goalPx = (SLEEP_GOAL / max) * 80;
  // 月ごとの平均（直近6か月）
  const ms = t.slice(0, 8) + '01';
  const months = [...Array(6)].map((_, i) => {
    const d = parseYmd(ms);
    d.setMonth(d.getMonth() - (5 - i));
    return ymd(d).slice(0, 7);
  });
  const perMonth = months.map((m) => {
    const vals = Object.keys(S.days).filter((d) => monthKey(d) === m).map(sleepMin).filter((x) => x != null);
    return { m, avg: avgOf(vals), n: vals.length, short: vals.filter((x) => x < 360).length };
  });
  const maxM = Math.max(9 * 60, ...perMonth.map((x) => x.avg || 0));
  const beds = d30.map((d) => S.days[d]?.bed).filter(Boolean);
  const wakes = d30.map((d) => S.days[d]?.wake).filter(Boolean);
  return `<div class="card">
    <h2>睡眠</h2>
    <div class="stats">
      <div class="stat"><div class="v">${hLabel(avgOf(l7))}</div><div class="l">直近7日の平均</div></div>
      <div class="stat"><div class="v">${hLabel(avgOf(l30))}</div><div class="l">直近30日の平均（${l30.length}日分）</div></div>
      <div class="stat"><div class="v" style="color:${l30.filter((x) => x < 360).length ? 'var(--warn)' : 'inherit'}">${l30.filter((x) => x < 360).length}日</div><div class="l">6時間未満（30日）</div></div>
      <div class="stat"><div class="v">${l30.filter((x) => x >= SLEEP_GOAL).length}日</div><div class="l">7時間以上（30日）</div></div>
      <div class="stat"><div class="v">${clockAvg(beds, true)}</div><div class="l">平均の寝た時刻</div></div>
      <div class="stat"><div class="v">${clockAvg(wakes, false)}</div><div class="l">平均の起きた時刻</div></div>
    </div>
    <h3>この2週間（時間）</h3>
    <div style="position:relative">
      <div class="dbars" style="height:110px">${days
        .map((d, i) => {
          const m = per[i];
          return `<div class="dbar${d === t ? ' today' : ''}"><span class="n">${m == null ? '' : Math.round((m / 60) * 10) / 10}</span><i style="height:${m == null ? 0 : (m / max) * 80}px;${m != null && m < 360 ? 'background:var(--warn)' : ''}"></i><span class="d">${Number(d.slice(8))}</span></div>`;
        })
        .join('')}</div>
      <div style="position:absolute;left:0;right:0;bottom:${goalPx + 16}px;border-top:1px dashed var(--muted)"></div>
    </div>
    <p class="muted" style="margin:4px 0 0">点線は7時間。6時間未満の日はオレンジ。月ごとの「短」は6時間未満の日数。</p>
    <h3>月ごとの平均</h3>
    ${perMonth
      .map(
        (x) => `<div class="row small" style="margin:3px 0"><span style="width:44px">${Number(x.m.slice(5))}月</span>
        <div class="meter grow" style="margin:0"><i style="width:${x.avg ? (x.avg / maxM) * 100 : 0}%"></i></div><span style="width:150px;text-align:right;white-space:nowrap">${x.avg ? hLabel(x.avg) : '-'}${x.short ? ` <span class="muted">短${x.short}日</span>` : ''}</span></div>`
      )
      .join('')}
  </div>`;
}

// 振り返り：その週の院内技工と雑務
function weekWorkHTML(ws, we) {
  const inW = (d) => d && d >= ws && d <= we;
  const end = we < today() ? we : today();
  // 院内技工
  const fin = S.labs.filter((j) => inW(j.finished));
  const got = S.labs.filter((j) => inW(j.ordered));
  const sec = S.labs.reduce((a, j) => a + (j.sessions || []).filter((x) => inW(x.date)).reduce((b, x) => b + sessSec(x), 0), 0);
  const left = S.labs.filter((j) => j.ordered && j.ordered <= end && (!j.finished || j.finished > end));
  const stale = left.filter((j) => (!j.started || j.started > end) && daysBetween(j.ordered, end) >= LAB_LATE);
  const byType = {};
  for (const j of fin) byType[labTypeName(j)] = (byType[labTypeName(j)] || 0) + 1;
  const toFin = fin.map((j) => daysBetween(j.ordered, j.finished));
  const avg = (a) => (a.length ? Math.round((a.reduce((x, y) => x + y, 0) / a.length) * 10) / 10 : null);
  // 雑務
  const done = S.chores.filter((c) => inW(c.done));
  const late = done.filter((c) => c.due && c.done > c.due);
  const spans = done.map((c) => Math.max(0, daysBetween(choreAdded(c), c.done)));
  const openAt = S.chores.filter((c) => choreAdded(c) <= end && (!c.done || c.done > end));
  const overAt = openAt.filter((c) => c.due && c.due < end);
  const prevDone = S.chores.filter((c) => c.done && c.done >= addDays(ws, -7) && c.done <= addDays(we, -7)).length;
  const prevFin = S.labs.filter((j) => j.finished && j.finished >= addDays(ws, -7) && j.finished <= addDays(we, -7)).length;
  const diff = (n, p) => (n - p ? `<span class="small">（前の週${n - p > 0 ? '＋' : ''}${n - p}）</span>` : '');
  // 外注のセラミック
  const cer = allLabOrders().filter((m) => inW(loDate(m)) && LO_CERAMIC(m.item)).reduce((a, m) => a + (Number(m.units) || 1), 0);
  return `<div class="card">
    <h2>仕事の処理</h2>
    <h3>🦷 院内技工</h3>
    <div class="stats">
      <div class="stat"><div class="v">${fin.length}件${diff(fin.length, prevFin)}</div><div class="l">完成</div></div>
      <div class="stat"><div class="v">${got.length}件</div><div class="l">受注</div></div>
      <div class="stat"><div class="v">${sec ? secLabel(sec) : '-'}</div><div class="l">作業時間</div></div>
      <div class="stat"><div class="v" style="color:${stale.length ? 'var(--warn)' : 'inherit'}">${left.length}件</div><div class="l">週末の残り${stale.length ? `（うち${LAB_LATE}日以上手つかず${stale.length}）` : ''}</div></div>
    </div>
    ${fin.length ? `<p class="small" style="margin:6px 0 0">${Object.entries(byType).map(([k, n]) => `${esc(k)} ${n}`).join('・')}${avg(toFin) != null ? ` ・ 受注から完成まで平均${avg(toFin)}日` : ''}</p>` : ''}
    <h3>✓ 雑務</h3>
    <div class="stats">
      <div class="stat"><div class="v">${done.length}件${diff(done.length, prevDone)}</div><div class="l">終えた</div></div>
      <div class="stat"><div class="v">${avg(spans) ?? '-'}日</div><div class="l">追加から終えるまで</div></div>
      <div class="stat"><div class="v">${late.length}件</div><div class="l">期限に遅れて終えた</div></div>
      <div class="stat"><div class="v" style="color:${overAt.length ? 'var(--warn)' : 'inherit'}">${overAt.length}件</div><div class="l">週末に期限切れで残った</div></div>
    </div>
    ${done.length ? `<p class="small" style="margin:6px 0 0">${Object.entries(done.reduce((o, c) => ((o[c.cat || 'その他'] = (o[c.cat || 'その他'] || 0) + 1), o), {})).map(([k, n]) => `${esc(k)} ${n}`).join('・')}</p>` : ''}
    ${cer ? `<h3>外注のセラミック</h3><p class="small" style="margin:0">${cer}本入りました</p>` : ''}
  </div>`;
}

// 飲み会の翌日と、それ以外の日の比べっこ（直近60日）
function afterDrinkHTML() {
  const t = today();
  const from = addDays(t, -60);
  const drinkDates = new Set(S.drinks.map((d) => d.date));
  const after = [];
  const normal = [];
  for (let d = from; d < t; d = addDays(d, 1)) {
    const rec = S.days[d];
    if (!rec || (!rec.work && !rec.dawdle)) continue;
    (drinkDates.has(addDays(d, -1)) ? after : normal).push(d);
  }
  if (after.length < 2 || normal.length < 2) {
    return `<div class="card"><h2>飲み会の翌日はどう違う？</h2><p class="muted">夜のふりかえりと飲み会の記録が貯まると、ここに比べた結果が出ます。</p></div>`;
  }
  const score = { '◎': 4, '○': 3, '△': 2, '×': 1 };
  const summary = (list) => {
    const works = list.map((d) => score[S.days[d].work]).filter(Boolean);
    const avg = works.length ? works.reduce((a, b) => a + b, 0) / works.length : null;
    const lotsRate = Math.round((list.filter((d) => S.days[d].dawdle === 'lots').length / list.length) * 100);
    const study = Math.round(list.reduce((a, d) => a + englishMinutes(d, d) + readingMinutes(d, d), 0) / list.length);
    const sl = avgOf(list.map(sleepMin).filter((x) => x != null));
    return { avg, lotsRate, study, sl };
  };
  const a = summary(after);
  const n = summary(normal);
  const mark = (x) => (x == null ? '-' : x >= 3.5 ? '◎' : x >= 2.5 ? '○' : x >= 1.5 ? '△' : '×');
  return `<div class="card"><h2>飲み会の翌日はどう違う？</h2>
    <p class="muted">直近60日（翌日${after.length}日 ／ ふだん${normal.length}日）</p>
    <table style="width:100%;font-size:14px;border-collapse:collapse">
      <tr><td></td><th>翌日</th><th>ふだん</th></tr>
      <tr><td>仕事の調子</td><td align="center">${mark(a.avg)}</td><td align="center">${mark(n.avg)}</td></tr>
      <tr><td>だらだら多め</td><td align="center">${a.lotsRate}%</td><td align="center">${n.lotsRate}%</td></tr>
      <tr><td>英語＋読書</td><td align="center">${a.study}分</td><td align="center">${n.study}分</td></tr>
      <tr><td>睡眠</td><td align="center">${hLabel(a.sl)}</td><td align="center">${hLabel(n.sl)}</td></tr>
    </table></div>`;
}

/* ========== 設定・バックアップ ========== */
$('#btn-settings').onclick = () => {
  const last = S.settings.lastBackup;
  const sheet = openSheet('設定', `
    ${otherAppsHTML()}
    <div class="card">
      <h2>バックアップ</h2>
      <p class="small">前回：${last ? jpDate(ymd(new Date(last))) : 'まだ'}</p>
      <p class="muted">「保存する」を押すと、送り先を選ぶ画面が出ます。Googleドライブを選んでください。</p>
      <button class="btn wide" id="bk-out">保存する</button>
      <label class="btn sub wide" style="display:block;text-align:center;margin-top:8px">バックアップから戻す<input type="file" id="bk-in" accept=".json,.txt,application/json,text/plain" hidden></label>
    </div>
    <div class="card">
      <h2>保存している量</h2>
      <div id="usage"><p class="muted">計算しています…</p></div>
    </div>
    <div class="card">
      <h2>AIの鍵</h2>
      <p class="muted">今はClaudeのアプリで読み取る形にしているので、入れなくても大丈夫です（将来、アプリから直接AIを呼ぶときに使います）。</p>
      <div class="row"><input type="password" id="ai-key" class="grow" placeholder="sk-ant-..." autocomplete="off"><button class="btn sm" id="ai-save">保存</button></div>
      <p class="small" id="ai-state"></p>
    </div>
    <div class="card">
      <h2>診療日</h2>
      <p class="muted">カルテのチェックは、この曜日だけ出します。</p>
      <div class="choices" id="cdays">${WD.map((w, i) => `<button type="button" class="choice${S.settings.clinicDays.includes(i) ? ' on' : ''}" data-wd="${i}">${w}</button>`).join('')}</div>
    </div>
    <p class="muted">成長ログ 版${APP_VERSION} ・ 記録はこのスマホの中だけに保存されています。</p>`);
  showUsage($('#usage', sheet));
  aiKey().then((k) => ($('#ai-state', sheet).textContent = k ? `保存済み（…${k.slice(-4)}）` : 'まだ入っていません'));
  $('#ai-save', sheet).onclick = async () => {
    const k = $('#ai-key', sheet).value.trim();
    if (!k) return toast('キーを貼り付けてください');
    await setAiKey(k);
    $('#ai-key', sheet).value = '';
    $('#ai-state', sheet).textContent = `保存済み（…${k.slice(-4)}）`;
    toast('AIの鍵を保存しました');
  };
  $('#cdays', sheet).onclick = (e) => {
    const b = e.target.closest('[data-wd]');
    if (!b) return;
    b.classList.toggle('on');
    S.settings.clinicDays = $$('#cdays .choice.on', sheet).map((x) => Number(x.dataset.wd));
    save('settings');
  };
  $('#bk-out', sheet).onclick = doBackup;
  $('#bk-in', sheet).onchange = (e) => restore(e.target.files[0]);
};

// 設定画面の「保存している量」
async function showUsage(box) {
  const mb = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)}GB` : n >= 1e6 ? `${(n / 1e6).toFixed(1)}MB` : n ? `${Math.max(1, Math.round(n / 1e3))}KB` : "0KB");
  const text = new Blob([JSON.stringify(KEYS.map((k) => S[k]))]).size;
  let photoN = 0;
  let photoSize = 0;
  try {
    for (const p of await photoAll()) {
      photoN++;
      photoSize += (p.blob?.size || 0) + (p.thumb?.size || 0);
    }
  } catch {}
  const est = await navigator.storage?.estimate?.().catch(() => null);
  const kept = await navigator.storage?.persisted?.().catch(() => false);
  const from = S.settings.firstUse ? jpDate(ymd(new Date(S.settings.firstUse))) : '';
  box.innerHTML = `
    <div class="row small" style="justify-content:space-between"><span>文字の記録${from ? `（${from}から）` : ''}</span><b>${mb(text)}</b></div>
    <div class="row small" style="justify-content:space-between"><span>写真 ${photoN}枚</span><b>${mb(photoSize)}</b></div>
    ${est?.quota ? `<div class="row small" style="justify-content:space-between"><span>このアプリ全体／使える上限</span><b>${mb(est.usage || 0)}／${mb(est.quota)}</b></div>
    <div class="meter"><i style="width:${Math.max(1, Math.min(100, ((est.usage || 0) / est.quota) * 100))}%"></i></div>` : ''}
    <p class="muted" style="margin:6px 0 0">${kept ? '容量が足りなくなっても、勝手に消されない設定になっています。' : 'スマホの容量が足りなくなると消される可能性があります。ホーム画面に追加すると守られやすくなります。'}週1回のバックアップは続けてください。</p>`;
}

// バックアップ：①ファイルを作る → ②もう一度押して共有（Googleドライブ）またはダウンロード
// ・Androidの共有は .json を受け付けないので、中身はJSONのまま .txt（text/plain）にする
// ・共有は「押した直後」でないと断られるので、作るのと送るのを2回の押下に分ける
let backupFile = null;
async function makeBackupFile() {
  const data = { app: 'seicho-log', version: 1, savedAt: new Date().toISOString() };
  KEYS.forEach((k) => (data[k] = S[k]));
  data.photos = await photosForBackup();
  const name = `seicho-log-backup-${today()}.txt`;
  return new File([JSON.stringify(data)], name, { type: 'text/plain' });
}
function markBackedUp() {
  S.settings.lastBackup = new Date().toISOString();
  save('settings');
}
function downloadBackup(file) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
async function doBackup() {
  const sheet = openSheet('バックアップ', `<p class="small" id="bk-msg">ファイルを作っています…</p><div id="bk-btns"></div>`);
  try {
    backupFile = await makeBackupFile();
  } catch (e) {
    $('#bk-msg', sheet).textContent = 'ファイルを作れませんでした：' + (e?.message || e);
    return;
  }
  const mb = (backupFile.size / 1e6).toFixed(1);
  const canShare = navigator.canShare?.({ files: [backupFile] });
  $('#bk-msg', sheet).innerHTML = `ファイルができました（${mb}MB）。<br>${
    canShare ? '「Googleドライブに保存」を押して、送り先に<b>ドライブ</b>を選んでください。' : 'このスマホでは共有が使えないので、「ダウンロード」で保存してください。'
  }`;
  $('#bk-btns', sheet).innerHTML = `
    ${canShare ? '<button class="btn wide" id="bk-share">Googleドライブに保存（共有）</button>' : ''}
    <button class="btn sub wide" id="bk-dl" style="margin-top:8px">スマホにダウンロード</button>
    <p class="muted" style="margin-top:8px">ダウンロードしたファイルは「Files」アプリの「ダウンロード」に入ります。そこからGoogleドライブにアップロードもできます。</p>`;
  $('#bk-share', sheet)?.addEventListener('click', async () => {
    try {
      await navigator.share({ files: [backupFile], title: backupFile.name });
      markBackedUp();
      closeSheet();
      toast('バックアップしました');
      render();
    } catch (err) {
      if (err?.name === 'AbortError') return;
      toast('共有できませんでした。「スマホにダウンロード」を試してください', 5000);
    }
  });
  $('#bk-dl', sheet).onclick = () => {
    downloadBackup(backupFile);
    markBackedUp();
    toast('ダウンロードしました（Files →ダウンロード）', 5000);
  };
}

async function restore(file) {
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (data.app !== 'seicho-log') throw new Error('not ours');
    if (!confirm(`${data.savedAt ? jpDate(ymd(new Date(data.savedAt))) : ''}のバックアップに戻します。今の記録は置きかわります。よろしいですか？`)) return;
    for (const k of KEYS) {
      S[k] = data[k] ?? structuredClone(DEFAULTS[k]);
      await save(k);
    }
    await restorePhotos(data.photos);
    closeSheet();
    toast('戻しました');
    render();
  } catch {
    toast('このファイルは読み込めませんでした');
  }
}

/* ========== 鍵付きメモ（タイトル長押しで開く） ========== */
// 中身は暗証番号から作った鍵で暗号化して保存する。暗証番号そのものは保存しない。
let secretKey = null;
let secretItems = null;

async function deriveKey(pin, salt) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 200000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function sealSecret() {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, secretKey, new TextEncoder().encode(JSON.stringify(secretItems)));
  S.secret = { salt: S.secret.salt, iv: b64(iv), ct: b64(ct) };
  await save('secret');
}

function lockSecret() {
  secretKey = null;
  secretItems = null;
  if ($('.sheet.secret')) closeSheet();
  if (tab === 'consult') render();
}
document.addEventListener('visibilitychange', () => document.hidden && lockSecret());

let pressTimer;
const title = $('#title');
title.addEventListener('pointerdown', () => (pressTimer = setTimeout(openSecretGate, 900)));
['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => title.addEventListener(ev, () => clearTimeout(pressTimer)));
title.addEventListener('contextmenu', (e) => e.preventDefault());

async function setupPin(pin) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  secretKey = await deriveKey(pin, salt);
  secretItems = [];
  S.secret = { salt: b64(salt) };
  await sealSecret();
}
async function unlockPin(pin) {
  try {
    secretKey = await deriveKey(pin, unb64(S.secret.salt));
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(S.secret.iv) }, secretKey, unb64(S.secret.ct));
    secretItems = JSON.parse(new TextDecoder().decode(pt));
    return true;
  } catch {
    secretKey = null;
    return false;
  }
}
async function encJSON(obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, secretKey, new TextEncoder().encode(JSON.stringify(obj)));
  return { iv: b64(iv), ct: b64(ct) };
}
async function decJSON(enc) {
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(enc.iv) }, secretKey, unb64(enc.ct));
  return JSON.parse(new TextDecoder().decode(pt));
}

function openSecretGate() {
  const first = !S.secret;
  const sheet = openSheet(first ? '暗証番号を決める' : '暗証番号', `
    ${first ? '<p class="small">ここに書いたことは暗号化され、この暗証番号でしか開けません。<b>忘れると誰にも開けなくなります。</b></p>' : ''}
    <label class="field"><span>暗証番号（4けた以上）</span><input type="password" inputmode="numeric" id="pin1" autocomplete="off"></label>
    ${first ? '<label class="field"><span>もう一度</span><input type="password" inputmode="numeric" id="pin2" autocomplete="off"></label>' : ''}
    <button class="btn wide" id="pin-ok">${first ? '決める' : '開く'}</button>`, { dark: true });
  $('#pin1', sheet).focus();
  $('#pin-ok', sheet).onclick = async () => {
    const p1 = $('#pin1', sheet).value;
    if (p1.length < 4) return toast('4けた以上にしてください');
    if (first) {
      if (p1 !== $('#pin2', sheet).value) return toast('2回の入力が違います');
      await setupPin(p1);
    } else if (!(await unlockPin(p1))) {
      return toast('違います');
    }
    renderSecret();
  };
}

function renderSecret() {
  const items = [...secretItems].sort((a, b) => (a.date < b.date ? 1 : -1));
  const byMonth = {};
  items.forEach((x) => {
    const k = monthKey(x.date);
    byMonth[k] = byMonth[k] || { n: 0, yen: 0 };
    byMonth[k].n++;
    byMonth[k].yen += Number(x.yen) || 0;
  });
  const sheet = openSheet('自分だけのメモ', `
    <button class="btn wide" id="sc-new">＋ 書く</button>
    ${Object.keys(byMonth).length ? `<div class="card" style="margin-top:12px"><h2>月ごと</h2>${Object.entries(byMonth).sort((a, b) => (a[0] < b[0] ? 1 : -1)).slice(0, 6).map(([k, m]) => `<div class="row small" style="justify-content:space-between"><span>${k.slice(0, 4)}年${Number(k.slice(5))}月</span><span>${m.n}回・${m.yen.toLocaleString()}円</span></div>`).join('')}</div>` : ''}
    <div class="card">${items.length ? items.map((x) => `<div class="list-item" data-sc="${x.id}"><div class="row" style="justify-content:space-between"><b>${jpDate(x.date)}</b><span>${x.yen ? Number(x.yen).toLocaleString() + '円' : ''}</span></div><div class="meta">${esc(x.what || '')}</div>${x.next ? `<div class="meta">次は：${esc(x.next)}</div>` : ''}</div>`).join('') : '<p class="muted">まだありません。</p>'}</div>
    <p class="muted">アプリを閉じると自動で鍵がかかります。</p>`, { dark: true });
  $('#sc-new', sheet).onclick = () => openSecretEntry(null);
  $$('[data-sc]', sheet).forEach((el) => (el.onclick = () => openSecretEntry(el.dataset.sc)));
}

function openSecretEntry(id) {
  const existing = id ? secretItems.find((x) => x.id === id) : null;
  const x = existing ? { ...existing } : { id: uid(), date: today(), what: '', yen: '', reflect: '', next: '' };
  const prev = [...secretItems].filter((i) => i.id !== x.id && i.next).sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  const sheet = openSheet(existing ? '自分だけのメモ' : '書く', `
    ${prev ? `<div class="card"><p class="muted" style="margin:0">前回（${jpDate(prev.date)}）決めたこと</p><p style="margin:4px 0 0">${esc(prev.next)}</p></div>` : ''}
    <label class="field"><span>日付</span><input type="date" id="sc-date" value="${x.date}"></label>
    <label class="field"><span class="row" style="justify-content:space-between">何があったか ${voiceBtn('sc-what')}</span><textarea id="sc-what">${esc(x.what)}</textarea></label>
    <label class="field"><span>使った金額（任意）</span><input type="number" inputmode="numeric" id="sc-yen" value="${esc(x.yen)}" placeholder="円"></label>
    <label class="field"><span class="row" style="justify-content:space-between">反省 ${voiceBtn('sc-ref')}</span><textarea id="sc-ref">${esc(x.reflect)}</textarea></label>
    <label class="field"><span class="row" style="justify-content:space-between">次はどうする ${voiceBtn('sc-next')}</span><textarea id="sc-next">${esc(x.next)}</textarea></label>
    <div class="row"><button class="btn grow" id="sc-save">保存</button>${existing ? '<button class="btn ghost" id="sc-del">削除</button>' : ''}<button class="btn ghost" id="sc-back">戻る</button></div>`, { dark: true });
  $('#sc-back', sheet).onclick = renderSecret;
  $('#sc-save', sheet).onclick = async () => {
    Object.assign(x, {
      date: $('#sc-date', sheet).value || today(),
      what: $('#sc-what', sheet).value,
      yen: $('#sc-yen', sheet).value,
      reflect: $('#sc-ref', sheet).value,
      next: $('#sc-next', sheet).value,
    });
    const i = secretItems.findIndex((s) => s.id === x.id);
    if (i >= 0) secretItems[i] = x;
    else secretItems.push(x);
    await sealSecret();
    toast('書き留めました。気づけたことが一歩です');
    renderSecret();
  };
  $('#sc-del', sheet)?.addEventListener('click', async () => {
    if (!confirm('消しますか？')) return;
    secretItems = secretItems.filter((s) => s.id !== x.id);
    await sealSecret();
    renderSecret();
  });
}

/* ========== コンサルテーション ========== */
// 患者さんの名前は入れない。金額は暗証番号から作った鍵で暗号化して保存する（単位は万円）。
const AGES = ['10代以下', '20代', '30代', '40代', '50代', '60代', '70代以上'];
const SEXES = ['女性', '男性'];
const PATIENT = ['新患', '通院中'];
const SOURCES = ['紹介', 'ホームページ', 'SNS', '通院中に提案', '看板・通りがかり', 'その他'];
const TOOLS = ['口の中の写真', 'レントゲン・CT', '模型', 'シミュレーション', '症例写真', '見積書'];
const REASONS = ['説明が分かりやすい', '症例写真', '見た目を良くしたい', '長持ちさせたい', '紹介者の安心感', '費用', '期間', '家族と相談', '痛み・不安', '時期を見て', '他院と比較'];
const C_STATUS = [['won', '決まった'], ['pending', '検討中'], ['lost', '見送り']];
let consultRange = 'month';

const treatmentName = (it) => S.treatments.find((t) => t.id === it.tid)?.name || it.name;
function consultOutcome(c) {
  if (c.items.some((i) => i.status === 'won')) return 'won';
  if (c.items.some((i) => i.status === 'pending')) return 'pending';
  return 'lost';
}
// 検討中のまま2週間たった相談
function followUps() {
  const t = today();
  return S.consults.filter((c) => c.items.some((i) => i.status === 'pending') && (c.followAt || addDays(c.date, 14)) <= t);
}
function consultFrom() {
  const t = today();
  if (consultRange === 'month') return t.slice(0, 8) + '01';
  if (consultRange === '3m') {
    const d = parseYmd(t);
    d.setDate(1);
    d.setMonth(d.getMonth() - 2);
    return ymd(d);
  }
  return '0000-00-00';
}
const man = (n) => `${Math.round(n * 10) / 10}万円`;

function multiHTML(name, options, selected = []) {
  return `<div class="choices" data-multi="${name}">${options
    .map((o) => `<button type="button" class="choice${selected.includes(o) ? ' on' : ''}" data-v="${esc(o)}">${esc(o)}</button>`)
    .join('')}</div>`;
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-multi] .choice');
  if (b) b.classList.toggle('on');
});
const readMulti = (root, name) => $$(`[data-multi="${name}"] .choice.on`, root).map((b) => b.dataset.v);

function pinRowHTML(px = 'cp') {
  const first = !S.secret;
  return `<div class="row">
      <input type="password" inputmode="numeric" id="${px}1" class="grow" placeholder="${first ? '暗証番号を決める（4けた以上）' : '暗証番号'}" autocomplete="off">
      ${first ? `<input type="password" inputmode="numeric" id="${px}2" class="grow" placeholder="もう一度" autocomplete="off">` : ''}
      <button type="button" class="btn sm" id="${px}-ok">${first ? '決める' : '開く'}</button>
    </div>
    ${first ? '<p class="muted">金額はこの暗証番号で暗号化します。忘れると、金額は誰にも開けなくなります。</p>' : ''}`;
}
function bindPinRow(root, done, px = 'cp') {
  const ok = $(`#${px}-ok`, root);
  if (!ok) return;
  ok.onclick = async () => {
    const p = $(`#${px}1`, root).value;
    if (p.length < 4) return toast('4けた以上にしてください');
    if (!S.secret) {
      if (p !== $(`#${px}2`, root).value) return toast('2回の入力が違います');
      await setupPin(p);
    } else if (!(await unlockPin(p))) {
      return toast('違います');
    }
    done();
  };
}

function renderConsult(v) {
  const from = consultFrom();
  const list = S.consults.filter((c) => c.date >= from);
  const cnt = { won: 0, pending: 0, lost: 0 };
  list.forEach((c) => cnt[consultOutcome(c)]++);
  const per = {};
  list.forEach((c) =>
    c.items.forEach((i) => {
      const n = treatmentName(i);
      per[n] = per[n] || { won: 0, pending: 0, lost: 0, all: 0 };
      per[n][i.status]++;
      per[n].all++;
    })
  );
  const reasons = {};
  list.forEach((c) => (c.reasons || []).forEach((r) => (reasons[r] = (reasons[r] || 0) + 1)));
  const sources = {};
  list.forEach((c) => {
    if (!c.source) return;
    sources[c.source] = sources[c.source] || { all: 0, won: 0 };
    sources[c.source].all++;
    if (consultOutcome(c) === 'won') sources[c.source].won++;
  });
  const sorted = [...S.consults].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.created - a.created));
  const td = 'style="text-align:center;padding:4px 2px"';

  v.innerHTML = `
    <div class="subtabs">${choicesHTML('crange', [['month', '今月'], ['3m', '3か月'], ['all', 'すべて']], consultRange)}</div>
    <div class="card">
      <h2>相談 <span>${list.length}件</span></h2>
      <div class="stats">
        <div class="stat"><div class="v">${cnt.won}件</div><div class="l">決まった</div></div>
        <div class="stat"><div class="v">${cnt.pending}件</div><div class="l">検討中</div></div>
        <div class="stat"><div class="v">${cnt.lost}件</div><div class="l">見送り</div></div>
        <div class="stat"><div class="v">${list.length ? Math.round((cnt.won / list.length) * 100) : 0}%</div><div class="l">決まった割合</div></div>
      </div>
      <button class="btn wide" data-new style="margin-top:10px">＋ 相談を記録する</button>
    </div>
    <div class="card" id="money"><h2>金額 <span>🔒</span></h2>${secretKey ? '<p class="muted">計算しています…</p>' : pinRowHTML()}</div>
    <div class="card"><h2>治療ごと</h2>
      ${
        Object.keys(per).length
          ? `<table style="width:100%;font-size:14px;border-collapse:collapse">
          <tr class="muted"><td></td><td ${td}>提案</td><td ${td}>決</td><td ${td}>検討</td><td ${td}>見送</td></tr>
          ${Object.entries(per)
            .sort((a, b) => b[1].all - a[1].all)
            .map(([n, x]) => `<tr style="border-top:1px solid var(--line)"><td style="padding:6px 0">${esc(n)}</td><td ${td}>${x.all}</td><td ${td}><b>${x.won}</b></td><td ${td}>${x.pending}</td><td ${td}>${x.lost}</td></tr>`)
            .join('')}</table>`
          : '<p class="muted">まだ記録はありません。</p>'
      }
    </div>
    ${
      Object.keys(sources).length
        ? `<div class="card"><h2>きっかけ</h2>${Object.entries(sources)
            .sort((a, b) => b[1].all - a[1].all)
            .map(([k, x]) => `<div class="row small" style="justify-content:space-between;padding:3px 0"><span>${esc(k)}</span><span>${x.all}件中 ${x.won}件 決まった</span></div>`)
            .join('')}</div>`
        : ''
    }
    ${
      Object.keys(reasons).length
        ? `<div class="card"><h2>決め手・見送りの理由</h2>${Object.entries(reasons)
            .sort((a, b) => b[1] - a[1])
            .map(([k, n]) => `<div class="row small" style="justify-content:space-between;padding:3px 0"><span>${esc(k)}</span><span>${n}件</span></div>`)
            .join('')}</div>`
        : ''
    }
    <div class="card"><h2>これまでの相談 <button class="btn ghost sm" data-menu>治療メニューを編集</button></h2>
      ${
        sorted.length
          ? sorted
              .slice(0, 40)
              .map((c) => {
                const o = consultOutcome(c);
                return `<div class="list-item" data-open="${c.id}"><div class="row" style="justify-content:space-between"><b>${jpDate(c.date)}</b><span>${C_STATUS.find((s) => s[0] === o)[1]}</span></div>
                  <div class="meta">${esc([c.age, c.sex, c.patient].filter(Boolean).join('・'))}</div>
                  <div class="meta">${esc(c.items.map((i) => `${treatmentName(i)}（${C_STATUS.find((s) => s[0] === i.status)[1]}）`).join('、'))}</div></div>`;
              })
              .join('')
          : '<p class="muted">まだ記録はありません。</p>'
      }
    </div>`;

  bindChoices(v, 'crange', (x) => {
    consultRange = x || consultRange;
    render();
  });
  $('[data-new]', v).onclick = () => openConsult(null);
  $('[data-menu]', v).onclick = openTreatmentMenu;
  $$('[data-open]', v).forEach((el) => (el.onclick = () => openConsult(el.dataset.open)));
  bindPinRow(v, render);
  if (secretKey) fillMoney($('#money', v), list);
}

async function fillMoney(box, list) {
  let won = 0;
  let pending = 0;
  let proposed = 0;
  let wonCount = 0;
  for (const c of list) {
    if (!c.enc) continue;
    let a;
    try {
      a = await decJSON(c.enc);
    } catch {
      continue;
    }
    let w = 0;
    c.items.forEach((i) => {
      const y = Number(a[i.id]) || 0;
      proposed += y;
      if (i.status === 'won') w += y;
      if (i.status === 'pending') pending += y;
    });
    won += w;
    if (w) wonCount++;
  }
  box.innerHTML = `<h2>金額 <span>🔓</span></h2>
    <div class="stats">
      <div class="stat"><div class="v">${man(won)}</div><div class="l">決まった合計</div></div>
      <div class="stat"><div class="v">${man(pending)}</div><div class="l">検討中の合計</div></div>
      <div class="stat"><div class="v">${man(proposed)}</div><div class="l">提案した合計</div></div>
      <div class="stat"><div class="v">${wonCount ? man(won / wonCount) : '-'}</div><div class="l">決まった相談1件あたり</div></div>
    </div>
    <p class="muted">アプリを閉じると、また鍵がかかります。</p>`;
}

async function openConsult(id) {
  const existing = id ? S.consults.find((c) => c.id === id) : null;
  const c = existing
    ? structuredClone(existing)
    : { id: uid(), created: Date.now(), date: today(), age: null, sex: null, patient: null, source: null, complaint: '', items: [], tools: [], reasons: [], score: null, note: '', enc: null };
  let amounts = {};
  if (existing?.enc && secretKey) {
    try {
      amounts = await decJSON(existing.enc);
    } catch {
      amounts = {};
    }
  }
  // 暗証番号を入れていないときに直した場合でも、前に入れた金額は消さない
  const keepOldEnc = () => existing?.enc && !secretKey;

  const draw = () => {
    const unlocked = !!secretKey;
    const sheet = openSheet(existing ? '相談の記録' : '相談を記録', `
      <label class="field"><span>日付</span><input type="date" id="c-date" value="${c.date}"></label>
      <h3>年代</h3>${choicesHTML('age', AGES.map((x) => [x, x]), c.age)}
      <h3>性別</h3>${choicesHTML('sex', SEXES.map((x) => [x, x]), c.sex)}
      <h3>新患・通院中</h3>${choicesHTML('patient', PATIENT.map((x) => [x, x]), c.patient)}
      <h3>きっかけ</h3>${choicesHTML('source', SOURCES.map((x) => [x, x]), c.source)}
      <label class="field"><span class="row" style="justify-content:space-between">相談の内容（主訴） ${voiceBtn('c-comp')}</span>
        <textarea id="c-comp" placeholder="例：前歯の見た目が気になる、奥歯でかめない">${esc(c.complaint)}</textarea></label>

      <div class="card">
        <h2>提案した治療</h2>
        ${c.items
          .map(
            (it, i) => `<div class="exercise">
            <div class="row" style="justify-content:space-between"><b>${esc(treatmentName(it))}</b><button type="button" class="btn ghost sm" data-rmit="${i}">外す</button></div>
            ${choicesHTML('st' + i, C_STATUS, it.status)}
            ${unlocked ? `<div class="row" style="margin-top:6px">金額 <input type="number" inputmode="decimal" class="num" style="width:110px" data-amt="${it.id}" value="${esc(amounts[it.id] ?? '')}"> 万円</div>` : ''}
          </div>`
          )
          .join('') || '<p class="muted">下から選んで追加してください（いくつでも）。</p>'}
        <select id="c-add" style="margin-top:10px">
          <option value="">＋ 治療を追加</option>
          ${S.treatments.map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join('')}
          <option value="__new">（自分で入力）</option>
        </select>
        ${unlocked ? '' : `<h3>🔒 金額を入れるときは暗証番号</h3>${pinRowHTML('cs')}`}
      </div>

      <h3>説明に使ったもの</h3>${multiHTML('tools', TOOLS, c.tools)}
      <h3>決め手・見送りの理由</h3>${multiHTML('reasons', REASONS, c.reasons)}
      <h3>自分の説明の手ごたえ</h3>${choicesHTML('score', ['1', '2', '3', '4', '5'].map((x) => [x, x]), c.score)}
      <label class="field"><span class="row" style="justify-content:space-between">ふりかえり（うまくいった点・次に変えること） ${voiceBtn('c-note')}</span>
        <textarea id="c-note">${esc(c.note)}</textarea></label>
      <div class="row"><button class="btn grow" id="c-save">保存</button>${existing ? '<button class="btn ghost" id="c-del">削除</button>' : ''}</div>`);

    const sync = () => {
      c.date = $('#c-date', sheet).value || c.date;
      c.age = picked(sheet, 'age');
      c.sex = picked(sheet, 'sex');
      c.patient = picked(sheet, 'patient');
      c.source = picked(sheet, 'source');
      c.complaint = $('#c-comp', sheet).value;
      c.items.forEach((it, i) => (it.status = picked(sheet, 'st' + i) || 'pending'));
      $$('[data-amt]', sheet).forEach((inp) => (amounts[inp.dataset.amt] = inp.value === '' ? '' : Number(inp.value)));
      c.tools = readMulti(sheet, 'tools');
      c.reasons = readMulti(sheet, 'reasons');
      c.score = picked(sheet, 'score');
      c.note = $('#c-note', sheet).value;
    };
    // 画面の読み取りは、呼ぶ側が変更の前に済ませておく（消したあとに古い画面を読むと番号がずれる）
    const redraw = () => {
      const top = $('.sheet').scrollTop;
      draw();
      $('.sheet').scrollTop = top;
    };

    ['age', 'sex', 'patient', 'source', 'score', ...c.items.map((_, i) => 'st' + i)].forEach((n) => bindChoices(sheet, n, () => {}));
    $('#c-add', sheet).onchange = (e) => {
      let tid = e.target.value;
      if (!tid) return;
      if (tid === '__new') {
        const name = (prompt('治療の名前（メニューにも追加されます）') || '').trim();
        if (!name) return (e.target.value = '');
        tid = uid();
        S.treatments.push({ id: tid, name });
        save('treatments');
      }
      sync();
      c.items.push({ id: uid(), tid, name: S.treatments.find((t) => t.id === tid).name, status: 'pending' });
      redraw();
    };
    $$('[data-rmit]', sheet).forEach(
      (b) =>
        (b.onclick = () => {
          sync();
          const [it] = c.items.splice(Number(b.dataset.rmit), 1);
          delete amounts[it.id];
          redraw();
        })
    );
    bindPinRow(sheet, async () => {
      sync();
      if (existing?.enc) {
        try {
          amounts = { ...(await decJSON(existing.enc)), ...Object.fromEntries(Object.entries(amounts).filter(([, y]) => y !== '')) };
        } catch {}
      }
      redraw();
    }, 'cs');
    $('#c-save', sheet).onclick = async () => {
      sync();
      if (!c.items.length) return toast('提案した治療を1つ以上選んでください');
      const hasAmount = Object.values(amounts).some((y) => y !== '' && y != null);
      if (secretKey) {
        const clean = Object.fromEntries(c.items.map((it) => [it.id, amounts[it.id]]).filter(([, y]) => y !== '' && y != null));
        c.enc = Object.keys(clean).length ? await encJSON(clean) : null;
      } else if (hasAmount) {
        return toast('鍵がかかりました。暗証番号を入れ直してから保存してください');
      } else if (!keepOldEnc()) {
        c.enc = null;
      }
      if (existing && c.items.some((i) => i.status === 'pending') && existing.items.some((i) => i.status !== 'pending')) c.followAt = null;
      const i = S.consults.findIndex((x) => x.id === c.id);
      if (i >= 0) S.consults[i] = c;
      else S.consults.push(c);
      await save('consults');
      closeSheet();
      toast(existing ? '直しました' : 'おつかれさまでした。記録しました');
      render();
    };
    $('#c-del', sheet)?.addEventListener('click', () => {
      if (!confirm('この相談の記録を消しますか？')) return;
      S.consults = S.consults.filter((x) => x.id !== c.id);
      save('consults');
      closeSheet();
      render();
    });
  };
  draw();
}

function openTreatmentMenu() {
  const sheet = openSheet('治療メニュー', `
    <p class="muted">名前を直すと、これまでの記録の表示も変わります。消しても、これまでの記録は残ります。</p>
    <div class="card" id="tm-list">
      ${S.treatments
        .map(
          (t) => `<div class="row" style="margin:6px 0"><input type="text" class="grow" data-tm="${t.id}" value="${esc(t.name)}">
          <button type="button" class="btn ghost sm" data-up="${t.id}">↑</button><button type="button" class="btn ghost sm" data-tmdel="${t.id}">✕</button></div>`
        )
        .join('')}
    </div>
    <div class="row"><input type="text" id="tm-new" class="grow" placeholder="新しい治療の名前"><button class="btn sub sm" id="tm-add">追加</button></div>
    <button class="btn wide" id="tm-save" style="margin-top:12px">保存</button>`);
  const syncNames = () =>
    $$('[data-tm]', sheet).forEach((inp) => {
      const t = S.treatments.find((x) => x.id === inp.dataset.tm);
      if (t && inp.value.trim()) t.name = inp.value.trim();
    });
  sheet.addEventListener('click', (e) => {
    const up = e.target.dataset.up;
    const del = e.target.dataset.tmdel;
    if (!up && !del) return;
    syncNames();
    const i = S.treatments.findIndex((x) => x.id === (up || del));
    if (del) {
      if (!confirm(`「${S.treatments[i].name}」をメニューから消しますか？`)) return;
      S.treatments.splice(i, 1);
    } else if (i > 0) {
      [S.treatments[i - 1], S.treatments[i]] = [S.treatments[i], S.treatments[i - 1]];
    }
    save('treatments');
    openTreatmentMenu();
  });
  $('#tm-add', sheet).onclick = () => {
    const name = $('#tm-new', sheet).value.trim();
    if (!name) return;
    syncNames();
    S.treatments.push({ id: uid(), name });
    save('treatments');
    openTreatmentMenu();
  };
  $('#tm-save', sheet).onclick = () => {
    syncNames();
    save('treatments');
    closeSheet();
    toast('メニューを保存しました');
    render();
  };
}

/* ========== 仕事（相談・院内技工） ========== */
let workTab = 'chores';
function renderWork(v) {
  v.innerHTML = `<div class="subtabs">${choicesHTML('work', [['chores', '雑務'], ['lab', '院内技工'], ['biz', '経営'], ['blog', 'ブログ'], ['clinic', '臨床ノート'], ['papers', '文献'], ['tools', '道具']], workTab)}</div><div id="work-body"></div>`;
  bindChoices(v, 'work', (x) => {
    workTab = x || workTab;
    render();
  });
  const body = $('#work-body', v);
  if (workTab === 'consult') workTab = 'chores';
  if (workTab === 'lab') renderLab(body);
  else if (workTab === 'clinic') renderClinic(body);
  else if (workTab === 'chores') renderChores(body);
  else if (workTab === 'papers') renderPapers(body);
  else if (workTab === 'blog') renderBlog(body);
  else if (workTab === 'biz') renderBiz(body);
  else if (workTab === 'tools') renderTools(body);
  else renderChores(body);
}

/* ========== 院内技工 ========== */
// 受注 → 着手 → 作業 → 完成 を記録して、ためている件数と日数を見えるようにする。患者さんの名前は入れない。
// 作業時間は工程ごとにストップウォッチで計り、種類×工程ごとの最速を「自己ベスト」として残す。
const LAB_LATE = 3; // 受注からこの日数たっても未着手なら「先送り」として目立たせる
const daysBetween = (a, b) => Math.round((parseYmd(b) - parseYmd(a)) / 864e5);
const labType = (j) => S.labTypes.find((t) => t.id === j.typeId);
const labTypeName = (j) => labType(j)?.name || j.typeName;
const sessSec = (s) => s.sec ?? (s.min || 0) * 60; // 以前の記録は分単位
const runSec = (j) => (j.running ? Math.max(0, Math.round((Date.now() - j.running) / 1000)) : 0);
const jobSec = (j) => (j.sessions || []).reduce((a, s) => a + sessSec(s), 0);
const stepSec = (j, i) => (j.sessions || []).filter((s) => s.step === i).reduce((a, s) => a + sessSec(s), 0);
const labMinutes = (j) => Math.round(jobSec(j) / 60);
function labState(j) {
  if (j.finished) return 'done';
  if (j.started) return 'doing';
  return 'waiting';
}
const labRunning = () => S.labs.find((j) => j.running);

function fmtSec(sec) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}
function secLabel(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  if (m >= 60) return minutesLabel(m);
  return m ? `${m}分${s ? `${s}秒` : ''}` : `${s}秒`;
}
// data-tick を付けた表示を1秒ごとに進める（画面を描き直さずに数字だけ変える）
setInterval(() => {
  $$('[data-left]').forEach((el) => (el.textContent = fmtSec(Math.max(0, Math.round((Number(el.dataset.left) - Date.now()) / 1000)))));
  $$('[data-tick]').forEach((el) => {
    el.textContent = fmtSec(Number(el.dataset.base || 0) + Math.max(0, Math.round((Date.now() - Number(el.dataset.tick)) / 1000)));
  });
}, 1000);
const tickHTML = (j, base, big = false) =>
  `<span class="${big ? 'clock' : 'mono'}" ${j.running ? `data-tick="${j.running}" data-base="${base}"` : ''}>${fmtSec(base + runSec(j))}</span>`;

// 自己ベスト（同じ種類・同じ工程で、計測して完了した中でいちばん短い時間）
function bestStep(typeId, name, excludeId) {
  let best = null;
  for (const j of S.labs) {
    if (j.typeId !== typeId || j.id === excludeId) continue;
    j.steps.forEach((s, i) => {
      if (s.name !== name || !s.done) return;
      const sec = stepSec(j, i);
      if (sec > 0 && (!best || sec < best.sec)) best = { sec, date: s.doneAt || j.finished };
    });
  }
  return best;
}
function bestTotal(typeId, excludeId) {
  let best = null;
  for (const j of S.labs) {
    if (j.typeId !== typeId || j.id === excludeId || !j.finished) continue;
    // 工程ごとに全部計ったものだけを比べる
    if (!j.steps.every((s, i) => stepSec(j, i) > 0)) continue;
    const sec = j.steps.reduce((a, s, i) => a + stepSec(j, i), 0);
    if (!best || sec < best.sec) best = { sec, date: j.finished };
  }
  return best;
}

function labStats(list) {
  const done = list.filter((j) => j.finished);
  const avg = (arr) => (arr.length ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10 : null);
  return {
    n: done.length,
    toStart: avg(done.map((j) => daysBetween(j.ordered, j.started))),
    toFinish: avg(done.map((j) => daysBetween(j.ordered, j.finished))),
    toDone: avg(done.filter((j) => j.started).map((j) => daysBetween(j.started, j.finished))),
    late: done.filter((j) => daysBetween(j.ordered, j.started) >= LAB_LATE).length,
  };
}

// 計測中の大きな表示（技工の画面と「今日」の画面で使う）
function runningCardHTML(run) {
  const i = run.runningStep;
  const step = run.steps[i];
  const best = step ? bestStep(run.typeId, step.name, run.id) : null;
  return `<div class="card good">
    <div class="small">⏱ ${esc(labTypeName(run))}${run.mark ? ` ${esc(run.mark)}` : ''}・${esc(step?.name || '作業')}</div>
    <div style="text-align:center;margin:6px 0">${tickHTML(run, step ? stepSec(run, i) : 0, true)}</div>
    ${best ? `<div class="small" style="text-align:center">🏆 自己ベスト ${fmtSec(best.sec)}</div>` : ''}
    <div class="row" style="margin-top:10px">
      <button class="btn sub grow" data-pause="${run.id}">⏸ 一時停止</button>
      ${step ? `<button class="btn grow" data-stepdone="${run.id}">✓ ${esc(step.name)}を完了</button>` : ''}
    </div></div>`;
}
function bindRunningCard(v) {
  $$('[data-pause]', v).forEach((b) =>
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      stopLabTimer(S.labs.find((j) => j.id === b.dataset.pause));
      render();
    })
  );
  $$('[data-stepdone]', v).forEach((b) =>
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      const j = S.labs.find((x) => x.id === b.dataset.stepdone);
      completeStep(j, j.runningStep);
      render();
    })
  );
}

function renderLab(v) {
  const t = today();
  const waiting = S.labs.filter((j) => labState(j) === 'waiting').sort((a, b) => (a.ordered < b.ordered ? -1 : 1));
  const doing = S.labs.filter((j) => labState(j) === 'doing').sort((a, b) => (a.ordered < b.ordered ? -1 : 1));
  const done = S.labs.filter((j) => j.finished).sort((a, b) => (a.finished < b.finished ? 1 : -1));
  const monthDone = done.filter((j) => monthKey(j.finished) === monthKey(t));
  const st = labStats(monthDone);
  const run = labRunning();
  const lateNow = waiting.filter((j) => daysBetween(j.ordered, t) >= LAB_LATE).length;

  const jobRow = (j) => {
    const age = daysBetween(j.ordered, t);
    const stepsDone = j.steps.filter((s) => s.done).length;
    const due = j.due ? `・使う日 ${jpDate(j.due)}${j.due < t ? '（過ぎています）' : j.due === t ? '（今日）' : ''}` : '';
    let right;
    if (j.finished) right = `${daysBetween(j.ordered, j.finished)}日で完成`;
    else if (j.started) right = `着手から${daysBetween(j.started, t)}日・${stepsDone}/${j.steps.length}`;
    else right = `<span style="color:${age >= LAB_LATE ? 'var(--warn)' : 'inherit'};font-weight:700">受注から${age}日</span>`;
    const sub = j.finished
      ? `受注→着手 ${daysBetween(j.ordered, j.started)}日・着手→完成 ${daysBetween(j.started, j.finished)}日`
      : `${jpDate(j.ordered)}受注${due}${j.started ? `・${jpDate(j.started)}着手` : ''}`;
    return `<div class="list-item" data-job="${j.id}"><div class="row" style="justify-content:space-between"><b>${j.group ? '🔗 ' : ''}${esc(labTypeName(j))}${j.mark ? ` <span class="muted">${esc(j.mark)}</span>` : ''}</b><span class="small">${right}</span></div>
      <div class="meta">${sub}</div>${
        j.finished
          ? ''
          : `<div class="row" style="gap:6px;flex-wrap:wrap;margin-top:6px">${j.steps
              .map((x, i) => `<button type="button" class="choice sm${x.done ? ' on' : ''}" data-lstep="${j.id}:${i}">${x.done ? '✓ ' : ''}${esc(x.name)}</button>`)
              .join('')}</div>`
      }</div>`;
  };

  v.innerHTML = `
    ${run ? runningCardHTML(run) : ''}
    <div class="card">
      <h2>院内技工</h2>
      <div class="stats">
        <div class="stat"><div class="v" style="color:${lateNow ? 'var(--warn)' : 'inherit'}">${waiting.length}件</div><div class="l">未着手${lateNow ? `（うち${LAB_LATE}日以上 ${lateNow}件）` : ''}</div></div>
        <div class="stat"><div class="v">${doing.length}件</div><div class="l">作業中</div></div>
      </div>
      <button class="btn wide" data-new style="margin-top:10px">＋ 受注を記録する</button>
      <button class="btn sub wide" data-labimport style="margin-top:8px">📷 メモの写真から取り込む</button>
    </div>
    <div class="card"><h2>未着手 <span class="muted">古い順</span></h2>${waiting.map(jobRow).join('') || '<p class="muted">ためている技工はありません。すばらしい！</p>'}</div>
    ${doing.length ? `<div class="card"><h2>作業中</h2>${doing.map(jobRow).join('')}</div>` : ''}
    <div class="card">
      <h2>今月の完成 <span>${st.n}件</span></h2>
      <div class="stats">
        <div class="stat"><div class="v">${st.toStart ?? '-'}日</div><div class="l">受注から着手まで（平均）</div></div>
        <div class="stat"><div class="v">${st.toFinish ?? '-'}日</div><div class="l">受注から完成まで（平均）</div></div>
        <div class="stat"><div class="v">${st.toDone ?? '-'}日</div><div class="l">着手から完成まで（平均）</div></div>
        <div class="stat"><div class="v">${st.late}件</div><div class="l">${LAB_LATE}日以上 先送りした</div></div>
      </div>
    </div>
    ${labMonthlyHTML()}
    ${recordsHTML()}
    ${labTypeTable()}
    <div class="card"><h2>完成した技工 <button class="btn ghost sm" data-types>種類を編集</button></h2>${done.slice(0, 20).map(jobRow).join('') || '<p class="muted">まだありません。</p>'}</div>`;

  $('[data-new]', v).onclick = () => openLabJob(null);
  $('[data-labimport]', v).onclick = openLabImport;
  $('[data-types]', v).onclick = openLabTypes;
  $$('[data-job]', v).forEach((el) => (el.onclick = () => openLabJob(el.dataset.job)));
  $$('[data-lstep]', v).forEach(
    (b) =>
      (b.onclick = (e) => {
        e.stopPropagation();
        const [id, i] = b.dataset.lstep.split(':');
        const j = S.labs.find((x) => x.id === id);
        const st = j.steps[Number(i)];
        if (st.done) {
          st.done = false;
          st.doneAt = null;
          save('labs');
        } else completeStep(j, Number(i));
        render();
      })
  );
  bindRunningCard(v);
}

// 自己ベストの一覧（種類ごと・工程ごと）
function recordsHTML() {
  const blocks = S.labTypes
    .map((t) => {
      const rows = t.steps.map((name) => [name, bestStep(t.id, name, null)]).filter(([, b]) => b);
      const total = bestTotal(t.id, null);
      if (!rows.length) return '';
      return `<h3>${esc(t.name)}</h3>${rows
        .map(([name, b]) => `<div class="row small" style="justify-content:space-between;padding:2px 0"><span>${esc(name)}</span><span><b class="mono">${fmtSec(b.sec)}</b> <span class="muted">${jpDate(b.date)}</span></span></div>`)
        .join('')}${total ? `<div class="row small" style="justify-content:space-between;padding:2px 0;border-top:1px solid var(--line)"><span>全工程の合計</span><span><b class="mono">${fmtSec(total.sec)}</b> <span class="muted">${jpDate(total.date)}</span></span></div>` : ''}`;
    })
    .join('');
  return blocks ? `<div class="card"><h2>🏆 自己ベスト</h2>${blocks}</div>` : '';
}

// 種類ごとの平均（これまでの完成分すべて）
// 月ごとの完成件数（直近12か月の棒）と、年ごとの集計・累計
/* ---------- 院内技工：スタッフのメモの写真から受注を取り込む ---------- */
// ① 頼む文章をコピー → Claudeのアプリに写真と送る → ② 返事を貼り付け → 確認して取り込む。患者さんの名前はイニシャルだけにする。
const labImportPrompt = () => `この写真は、歯科医院の院内技工の依頼メモ（付箋）です。1枚ずつ読み取って、JSONだけを \`\`\`json のコードブロック1つで出してください。

・患者さんの名前は書かず、ローマ字のイニシャル（姓.名. の順、例 T.K.）だけにしてください。読みが分からないときは姓だけ（例 T.）
・no：カルテ番号（数字）
・due：期限・使う日。YYYY-MM-DD。年がなければ${today().slice(0, 4)}年として、過ぎて2か月以上たつ日付なら翌年に
・type：次のどれか1つ（いちばん近いもの）：${S.labTypes.map((t) => t.name).join('、')}
・detail：上下（㊤㊦）、#番号、そのほかの書き込み（例「上下」「上 #2」「#7〜」）
・自信のない読み取りは uncertain に一言

[{"no":"","initials":"","due":"","type":"","detail":"","uncertain":""}]`;
function parseLabImport(text) {
  const block = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = block ? block[1] : text;
  const a = body.indexOf('[');
  const b = body.lastIndexOf(']');
  if (a < 0 || b <= a) throw new Error('nojson');
  const arr = JSON.parse(body.slice(a, b + 1));
  if (!Array.isArray(arr)) throw new Error('nojson');
  return arr.map((x) => ({
    no: String(x.no ?? '').trim(),
    initials: String(x.initials ?? '').trim().slice(0, 12),
    due: /^\d{4}-\d{2}-\d{2}$/.test(String(x.due || '')) ? x.due : '',
    type: String(x.type || ''),
    detail: String(x.detail || '').trim(),
    uncertain: String(x.uncertain || '').trim(),
  }));
}
function openLabImport() {
  let rows = [];
  const draw = () => {
    const sheet = openSheet('メモの写真から取り込む', `
      <div class="card">
        <p class="muted" style="margin:0 0 8px">① を押してClaudeのアプリに付箋の写真と一緒に送り、返事のコード欄をコピーして ② を押します。名前はイニシャルにして読み取ります。</p>
        <div class="row"><button type="button" class="btn sub grow" id="li-copy">① 頼む文章をコピー</button><button type="button" class="btn grow" id="li-paste">② 貼り付ける</button></div>
      </div>
      ${
        rows.length
          ? `<h3>取り込む内容（直せます）</h3>${rows
              .map(
                (r, i) => `<div class="exercise">
            <label class="row" style="gap:8px"><input type="checkbox" data-lion="${i}" ${r.on !== false ? 'checked' : ''} style="width:22px;height:22px;accent-color:var(--accent)"> <b>取り込む</b></label>
            <div class="row" style="margin-top:6px"><input type="text" data-li="${i}-no" value="${esc(r.no)}" placeholder="番号" style="width:90px"><input type="text" data-li="${i}-initials" value="${esc(r.initials)}" placeholder="イニシャル" class="grow"></div>
            <div class="row" style="margin-top:6px"><select data-li="${i}-type" class="grow"><option value="">種類を選ぶ</option>${S.labTypes.map((t) => `<option value="${t.id}" ${t.name === r.type || t.id === r.typeId ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></div>
            <div class="row small" style="margin-top:6px"><label class="grow">使う日（期限）<input type="date" data-li="${i}-due" value="${esc(r.due)}"></label></div>
            <input type="text" data-li="${i}-detail" value="${esc(r.detail)}" placeholder="内容（上下・#番号など）" style="margin-top:6px">
            ${r.uncertain ? `<p class="small" style="color:var(--warn);margin:4px 0 0">要確認：${esc(r.uncertain)}</p>` : ''}
          </div>`
              )
              .join('')}
          <button class="btn wide" id="li-save" style="margin-top:8px">${rows.filter((r) => r.on !== false).length}件を受注として取り込む</button>`
          : '<p class="muted">まだ読み取った内容はありません。</p>'
      }`);
    const sync = () => {
      $$('[data-li]', sheet).forEach((el) => {
        const [i, k] = el.dataset.li.split('-');
        if (k === 'type') rows[i].typeId = el.value;
        else rows[i][k] = el.value.trim();
      });
      $$('[data-lion]', sheet).forEach((el) => (rows[el.dataset.lion].on = el.checked));
    };
    $('#li-copy', sheet).onclick = async () => {
      try {
        await navigator.clipboard.writeText(labImportPrompt());
        toast('コピーしました。Claudeのアプリに写真と一緒に貼り付けてください', 4000);
      } catch {
        toast('自動でコピーできませんでした', 3000);
      }
    };
    $('#li-paste', sheet).onclick = async () => {
      let text = '';
      try {
        text = await navigator.clipboard.readText();
      } catch {
        text = prompt('Claudeの返事を貼り付けてください') || '';
      }
      try {
        rows = parseLabImport(text).map((r) => ({ ...r, typeId: S.labTypes.find((t) => t.name === r.type)?.id || '' }));
        if (!rows.length) return toast('読み取った内容がありませんでした');
        draw();
      } catch {
        toast('まとめの部分が見つかりませんでした。返事の最後のコード欄をコピーしてください', 5000);
      }
    };
    $$('[data-lion]', sheet).forEach((el) => (el.onchange = () => (sync(), ($('#li-save', sheet).textContent = `${rows.filter((r) => r.on !== false).length}件を受注として取り込む`))));
    $('#li-save', sheet)?.addEventListener('click', () => {
      sync();
      const use = rows.filter((r) => r.on !== false);
      if (use.some((r) => !r.typeId)) return toast('種類が決まっていないものがあります');
      const t = today();
      for (const r of use) {
        const tp = S.labTypes.find((x) => x.id === r.typeId);
        S.labs.push({ id: uid(), created: Date.now(), typeId: tp.id, typeName: tp.name, ordered: t, due: r.due, mark: [r.no, r.initials].filter(Boolean).join(' '), note: r.detail, steps: tp.steps.map((n) => ({ name: n, done: false })), sessions: [], started: null, finished: null, running: null });
      }
      save('labs');
      closeSheet();
      toast(`${use.length}件の受注を取り込みました`);
      render();
    });
  };
  draw();
}

function labMonthlyHTML() {
  const done = S.labs.filter((j) => j.finished);
  if (!done.length) return '';
  const t = today();
  const months = [...Array(12)].map((_, i) => {
    const d = parseYmd(t.slice(0, 8) + '01');
    d.setMonth(d.getMonth() - (11 - i));
    return ymd(d).slice(0, 7);
  });
  const per = months.map((m) => done.filter((j) => monthKey(j.finished) === m).length);
  const max = Math.max(1, ...per);
  const years = [...new Set(done.map((j) => j.finished.slice(0, 4)))].sort().reverse();
  const yrow = (y) => {
    const list = done.filter((j) => j.finished.startsWith(y));
    const spans = list.filter((j) => j.started).map((j) => daysBetween(j.started, j.finished));
    const avgSpan = spans.length ? Math.round((spans.reduce((a, b) => a + b, 0) / spans.length) * 10) / 10 : null;
    const by = {};
    for (const j of list) by[labTypeName(j)] = (by[labTypeName(j)] || 0) + 1;
    const mCount = y === t.slice(0, 4) ? Number(t.slice(5, 7)) : 12;
    return `<tr><td>${y}年</td><td>${list.length}件</td><td>${Math.round((list.length / mCount) * 10) / 10}件</td><td>${avgSpan ?? '-'}日</td></tr>
      <tr><td colspan="4" class="small muted" style="padding-top:0">${Object.entries(by).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${esc(k)} ${n}`).join('・')}</td></tr>`;
  };
  const allSpans = done.filter((j) => j.started).map((j) => daysBetween(j.started, j.finished));
  const allAvg = allSpans.length ? Math.round((allSpans.reduce((a, b) => a + b, 0) / allSpans.length) * 10) / 10 : null;
  const first = done.map((j) => j.finished).sort()[0];
  return `<div class="card">
    <h2>月ごとの完成件数</h2>
    <div class="dbars" style="grid-template-columns:repeat(12,1fr)">${months
      .map((m, i) => `<div class="dbar${m === t.slice(0, 7) ? ' today' : ''}"><span class="n">${per[i] || ''}</span><i style="height:${(per[i] / max) * 70}px"></i><span class="d">${Number(m.slice(5))}月</span></div>`)
      .join('')}</div>
    <h3>年ごとの集計</h3>
    <table class="biz-t"><tr><th>年</th><th>完成</th><th>月平均</th><th>着手→完成</th></tr>${years.map(yrow).join('')}</table>
    <div class="stats" style="grid-template-columns:repeat(2,1fr);margin-top:10px">
      <div class="stat"><div class="v">${done.length}件</div><div class="l">累計の完成（${jpDate(first)}から）</div></div>
      <div class="stat"><div class="v">${allAvg ?? '-'}日</div><div class="l">着手から完成まで（これまでの平均）</div></div>
    </div>
  </div>`;
}

function labTypeTable() {
  const rows = S.labTypes
    .map((t) => [t.name, labStats(S.labs.filter((j) => j.finished && j.typeId === t.id))])
    .filter(([, s]) => s.n);
  if (!rows.length) return '';
  const td = 'style="text-align:center;padding:4px 2px"';
  return `<div class="card"><h2>種類ごとの平均（これまで）</h2>
    <table style="width:100%;font-size:13px;border-collapse:collapse">
      <tr class="muted"><td></td><td ${td}>件数</td><td ${td}>着手まで</td><td ${td}>着手→完成</td><td ${td}>受注→完成</td></tr>
      ${rows
        .map(
          ([n, s]) => `<tr style="border-top:1px solid var(--line)"><td style="padding:6px 0">${esc(n)}</td><td ${td}>${s.n}</td><td ${td}>${s.toStart}日</td><td ${td}>${s.toDone ?? '-'}日</td><td ${td}>${s.toFinish}日</td></tr>`
        )
        .join('')}
    </table></div>`;
}

function markStarted(j, date) {
  if (!j.started || date < j.started) j.started = date;
}
function startLabTimer(j, step) {
  const other = labRunning();
  if (other) stopLabTimer(other, true);
  j.running = Date.now();
  j.runningStep = step;
  markStarted(j, today());
  save('labs');
}
function stopLabTimer(j, quiet = false) {
  if (!j?.running) return;
  const sec = Math.max(1, runSec(j));
  j.sessions = j.sessions || [];
  j.sessions.push({ date: ymd(new Date(j.running)), sec, step: j.runningStep ?? null });
  j.running = null;
  j.runningStep = null;
  save('labs');
  if (!quiet) toast(`${secLabel(sec)}作業しました`);
}

// 工程を完了にする。計測していれば自己ベストと比べる
function completeStep(j, i) {
  if (j.running && j.runningStep === i) stopLabTimer(j, true);
  const s = j.steps[i];
  s.done = true;
  s.doneAt = today();
  markStarted(j, today());
  const sec = stepSec(j, i);
  let msg = `${s.name}が終わりました`;
  if (sec > 0) {
    const prev = bestStep(j.typeId, s.name, j.id);
    if (!prev) msg = `${s.name} ${fmtSec(sec)}。初めての記録です`;
    else if (sec < prev.sec) {
      msg = `🏆 新記録！ ${s.name} ${fmtSec(sec)}（これまで ${fmtSec(prev.sec)}）`;
      s.record = true;
    } else msg = `${s.name} ${fmtSec(sec)}（自己ベスト ${fmtSec(prev.sec)}）`;
  }
  if (j.steps.every((x) => x.done) && !j.finished) return finishJob(j, msg);
  save('labs');
  toast(msg);
}

function openLabJob(id) {
  const existing = id ? S.labs.find((j) => j.id === id) : null;
  if (!existing && !S.labTypes.length) return toast('先に技工の種類を登録してください');
  const j = existing || { id: uid(), created: Date.now(), typeId: S.labTypes[0].id, typeName: S.labTypes[0].name, ordered: today(), due: '', mark: '', note: '', steps: S.labTypes[0].steps.map((name) => ({ name, done: false })), sessions: [], started: null, finished: null, running: null };
  const isNew = !existing;

  const draw = () => {
    const t = today();
    const stepRow = (s, i) => {
      const best = bestStep(j.typeId, s.name, j.id);
      const runningHere = j.running && j.runningStep === i;
      const sec = stepSec(j, i);
      let btn = '';
      if (runningHere) btn = `<button type="button" class="btn sub sm" data-spause>⏸ 止める</button><button type="button" class="btn sm" data-sdone="${i}">✓ 完了</button>`;
      else if (!s.done) btn = `<button type="button" class="btn sm" data-sgo="${i}">▶ ${sec ? '再開' : '開始'}</button>`;
      return `<div class="step${runningHere ? ' on' : ''}">
        <label class="row" style="gap:8px"><input type="checkbox" data-step="${i}" ${s.done ? 'checked' : ''} style="width:22px;height:22px;accent-color:var(--accent)"> <b>${esc(s.name)}</b>${s.record ? ' 🏆' : ''}</label>
        <div class="row" style="justify-content:space-between;margin-top:4px">
          <span>${runningHere ? tickHTML(j, sec) : `<span class="mono">${sec ? fmtSec(sec) : '--:--'}</span>`} <span class="muted small">${best ? `ベスト ${fmtSec(best.sec)}` : ''}</span></span>
          <span class="row" style="gap:6px">${btn}</span>
        </div></div>`;
    };
    const bestAll = bestTotal(j.typeId, j.id);
    const sheet = openSheet(isNew ? '受注を記録' : esc(labTypeName(j)), `
      ${
        isNew
          ? `<h3>種類（同時に作るものは、いくつでも選べます）</h3>${multiHTML('ltypes', S.labTypes.map((x) => x.name), [labTypeName(j)])}`
          : `<h3>種類</h3>${choicesHTML('ltype', S.labTypes.map((x) => [x.id, x.name]), j.typeId)}${
              j.group ? `<p class="small" style="margin:4px 0 0">🔗 同時製作：${esc(S.labs.filter((x) => x.group === j.group && x.id !== j.id).map(labTypeName).join('、'))}</p>` : ''
            }`
      }
      <div class="row">
        <label class="field grow"><span>受注日</span><input type="date" id="l-ord" value="${j.ordered}"></label>
        <label class="field grow"><span>使う日（装着・手術など。任意）</span><input type="date" id="l-due" value="${esc(j.due || '')}"></label>
      </div>
      <label class="field"><span>目印（部位やカルテ番号の下2けたなど。名前は入れない）</span><input type="text" id="l-mark" value="${esc(j.mark)}"></label>
      ${
        isNew
          ? ''
          : `<div class="card">
        <h2>着手と完成</h2>
        <div class="row">
          <label class="field grow"><span>着手日</span><input type="date" id="l-start" value="${esc(j.started || '')}"></label>
          <label class="field grow"><span>完成日</span><input type="date" id="l-fin" value="${esc(j.finished || '')}"></label>
        </div>
        ${!j.started ? '<button type="button" class="btn sub wide" id="l-startnow">今日着手した</button>' : ''}
        <h3>工程</h3>
        ${j.steps
          .map(
            (x, i) => `<label class="row" style="gap:10px;padding:6px 0"><input type="checkbox" data-step="${i}" ${x.done ? 'checked' : ''} style="width:24px;height:24px;accent-color:var(--accent)"> <b>${esc(x.name)}</b>${x.done && x.doneAt ? ` <span class="muted small">${jpDate(x.doneAt)}</span>` : ''}</label>`
          )
          .join('')}
        <p class="muted" style="margin:4px 0 0">工程にチェックすると着手、全部チェックすると完成になります。</p>
        <p class="muted" style="margin:6px 0 0">作業時間は計らず、日付だけで「何日かかったか」を記録します。</p>
      </div>
      <p class="small">${
        j.finished
          ? `受注から着手まで${daysBetween(j.ordered, j.started)}日、着手から完成まで${daysBetween(j.started, j.finished)}日（受注から${daysBetween(j.ordered, j.finished)}日）でした。`
          : j.started
            ? `${jpDate(j.started)}に着手（受注から${daysBetween(j.ordered, j.started)}日）`
            : `受注から${daysBetween(j.ordered, t)}日、まだ着手していません。`
      }</p>`
      }
      <label class="field"><span class="row" style="justify-content:space-between">メモ ${voiceBtn('l-note')}</span><textarea id="l-note">${esc(j.note)}</textarea></label>
      <div class="row">
        <button class="btn grow" id="l-save">${isNew ? '記録' : '保存'}</button>
        ${isNew ? '<button class="btn sub" id="l-now">記録して今日着手</button>' : j.finished ? '<button class="btn sub" id="l-reopen">完成を取り消す</button>' : '<button class="btn sub" id="l-done">完成！</button>'}
        ${isNew ? '' : '<button class="btn ghost" id="l-del">削除</button>'}
      </div>`);

    const sync = () => {
      if (isNew) {
        const names = readMulti(sheet, 'ltypes');
        const first = S.labTypes.find((x) => x.name === names[0]);
        if (first && first.id !== j.typeId) {
          j.typeId = first.id;
          j.steps = first.steps.map((name) => ({ name, done: false }));
        }
      }
      const tid = (isNew ? j.typeId : picked(sheet, 'ltype')) || j.typeId;
      if (tid !== j.typeId && !j.steps.some((s) => s.done) && !jobSec(j) && !j.running) {
        const tp = S.labTypes.find((x) => x.id === tid);
        j.steps = tp.steps.map((name) => ({ name, done: false }));
        j.typeId = tid;
      } else if (tid !== j.typeId) {
        toast('作業を始めたあとは種類を変えられません');
      }
      j.typeName = labType(j)?.name || j.typeName;
      j.ordered = $('#l-ord', sheet).value || j.ordered;
      j.due = $('#l-due', sheet).value;
      j.mark = $('#l-mark', sheet).value;
      j.note = $('#l-note', sheet).value;
      if ($('#l-start', sheet)) {
        const st = $('#l-start', sheet).value;
        const fi = $('#l-fin', sheet).value;
        j.started = st || (fi ? fi : null);
        if (fi && !j.finished) {
          j.steps.forEach((x) => {
            x.done = true;
            x.doneAt = x.doneAt || fi;
          });
        }
        j.finished = fi || null;
        if (j.finished && j.started && j.finished < j.started) j.started = j.finished;
      }
    };
    const commit = () => {
      sync();
      if (!S.labs.includes(j)) {
        S.labs.push(j);
        // 2つ目以降の種類は、同じ受注日・使う日・目印で別の記録にする
        const others = isNew ? readMulti(sheet, 'ltypes').slice(1) : [];
        if (others.length) {
          j.group = j.group || uid();
          for (const name of others) {
            const tp = S.labTypes.find((x) => x.name === name);
            if (!tp) continue;
            S.labs.push({ id: uid(), created: Date.now(), typeId: tp.id, typeName: tp.name, ordered: j.ordered, due: j.due, mark: j.mark, note: j.note, steps: tp.steps.map((n) => ({ name: n, done: false })), sessions: [], started: null, finished: null, running: null, group: j.group });
          }
        }
      }
      save('labs');
    };
    const redraw = () => {
      if (!$('.sheet')) return render();
      const top = $('.sheet').scrollTop;
      draw();
      $('.sheet').scrollTop = top;
    };
    bindChoices(sheet, 'ltype', () => {});
    $$('[data-sgo]', sheet).forEach(
      (b) =>
        (b.onclick = () => {
          commit();
          startLabTimer(j, Number(b.dataset.sgo));
          redraw();
        })
    );
    $('[data-spause]', sheet)?.addEventListener('click', () => {
      commit();
      stopLabTimer(j);
      redraw();
    });
    $$('[data-sdone]', sheet).forEach(
      (b) =>
        (b.onclick = () => {
          commit();
          completeStep(j, Number(b.dataset.sdone));
          redraw();
        })
    );
    $$('[data-addmin]', sheet).forEach(
      (b) =>
        (b.onclick = () => {
          commit();
          j.sessions.push({ date: today(), sec: Number(b.dataset.addmin) * 60, step: null });
          markStarted(j, today());
          save('labs');
          redraw();
        })
    );
    $$('[data-step]', sheet).forEach((c) =>
      c.addEventListener('change', () => {
        commit();
        const i = Number(c.dataset.step);
        if (c.checked) completeStep(j, i);
        else {
          j.steps[i].done = false;
          j.steps[i].doneAt = null;
          j.steps[i].record = false;
          save('labs');
        }
        redraw();
      })
    );
    $('#l-save', sheet).onclick = () => {
      if (isNew && !readMulti(sheet, 'ltypes').length) return toast('種類を選んでください');
      const n = isNew ? readMulti(sheet, 'ltypes').length : 1;
      commit();
      closeSheet();
      toast(isNew ? (n > 1 ? `${n}件の受注を記録しました（同時製作）` : '受注を記録しました。早めに着手しましょう') : '保存しました');
      render();
    };
    $('#l-now', sheet)?.addEventListener('click', () => {
      if (!readMulti(sheet, 'ltypes').length) return toast('種類を選んでください');
      commit();
      // 同時製作のものも含めて、今日着手にする
      for (const x of S.labs.filter((y) => y === j || (j.group && y.group === j.group))) if (!x.started) x.started = today();
      save('labs');
      closeSheet();
      toast('今日着手として記録しました');
      render();
    });
    $('#l-startnow', sheet)?.addEventListener('click', () => {
      commit();
      j.started = today();
      save('labs');
      redraw();
    });
    $('#l-done', sheet)?.addEventListener('click', () => {
      commit();
      finishJob(j);
    });
    $('#l-reopen', sheet)?.addEventListener('click', () => {
      commit();
      j.finished = null;
      save('labs');
      redraw();
    });
    $('#l-del', sheet)?.addEventListener('click', () => {
      if (!confirm('この技工の記録を消しますか？')) return;
      S.labs = S.labs.filter((x) => x.id !== j.id);
      save('labs');
      closeSheet();
      render();
    });
  };
  draw();
}

function finishJob(j, stepMsg) {
  if (j.running) stopLabTimer(j, true);
  const t = today();
  j.steps.forEach((s) => {
    if (!s.done) {
      s.done = true;
      s.doneAt = t;
    }
  });
  markStarted(j, t);
  // 全工程の合計タイムが自己ベストか（工程を全部計ったときだけ）
  const prev = bestTotal(j.typeId, j.id);
  const allTimed = j.steps.every((s, i) => stepSec(j, i) > 0);
  const total = j.steps.reduce((a, s, i) => a + stepSec(j, i), 0);
  j.record = allTimed && (!prev || total < prev.sec);
  j.finished = t;
  save('labs');
  closeSheet();
  const d = daysBetween(j.ordered, j.finished);
  let msg = d <= 1 ? `完成！受注から${d}日、すばやいです` : `完成！受注から${d}日でした`;
  if (allTimed && prev && total < prev.sec) msg = `🏆 合計タイムの新記録！ ${fmtSec(total)}（これまで ${fmtSec(prev.sec)}）`;
  else if (stepMsg?.startsWith('🏆')) msg = stepMsg + '／完成！';
  toast(msg);
  render();
}

function openLabTypes() {
  const sheet = openSheet('技工の種類', `
    <p class="muted">工程は「、」で区切って入れます。例：設計、プリント、仕上げ</p>
    ${S.labTypes
      .map(
        (t) => `<div class="card" style="padding:10px">
        <div class="row"><input type="text" class="grow" data-tn="${t.id}" value="${esc(t.name)}"><button type="button" class="btn ghost sm" data-tdel="${t.id}">✕</button></div>
        <input type="text" data-ts="${t.id}" value="${esc(t.steps.join('、'))}" style="margin-top:6px"></div>`
      )
      .join('')}
    <div class="card" style="padding:10px"><input type="text" id="tn-new" placeholder="新しい種類の名前"><input type="text" id="ts-new" placeholder="工程（例：設計、プリント、仕上げ）" style="margin-top:6px"></div>
    <button class="btn wide" id="t-save">保存</button>
    <p class="muted">これまでの記録の工程は変わりません。</p>`);
  const splitSteps = (s) => s.split(/[、,，\s]+/).map((x) => x.trim()).filter(Boolean);
  const syncAll = () => {
    S.labTypes.forEach((t) => {
      const n = $(`[data-tn="${t.id}"]`, sheet)?.value.trim();
      const st = splitSteps($(`[data-ts="${t.id}"]`, sheet)?.value || '');
      if (n) t.name = n;
      if (st.length) t.steps = st;
    });
    const nn = $('#tn-new', sheet).value.trim();
    if (nn) S.labTypes.push({ id: uid(), name: nn, steps: splitSteps($('#ts-new', sheet).value).length ? splitSteps($('#ts-new', sheet).value) : ['作業'] });
  };
  $$('[data-tdel]', sheet).forEach(
    (b) =>
      (b.onclick = () => {
        const t = S.labTypes.find((x) => x.id === b.dataset.tdel);
        if (!confirm(`「${t.name}」を消しますか？（これまでの記録は残ります）`)) return;
        syncAll();
        S.labTypes = S.labTypes.filter((x) => x.id !== t.id);
        save('labTypes');
        openLabTypes();
      })
  );
  $('#t-save', sheet).onclick = () => {
    syncAll();
    save('labTypes');
    closeSheet();
    toast('保存しました');
    render();
  };
}

/* ========== 臨床ノート ========== */
// 症例（術前診断 → 術式 → 結果 → 振り返り → 経過）と、日々の気づき・トラブル対処を貯める。患者さんの名前は入れない。
const CASE_AREAS = ['歯周', 'インプラント', '根管', '補綴・修復', '矯正', '外科', 'その他'];
// 分野ごとの診断項目（国際的な分類に合わせる。どれも任意）
const DIAG = {
  歯周: [
    ['ステージ（2017 AAP/EFP）', ['I', 'II', 'III', 'IV']],
    ['グレード', ['A', 'B', 'C']],
    ['範囲', ['限局型', '広汎型', '臼歯・切歯型']],
    ['分岐部（Hamp）', ['なし', '1度', '2度', '3度']],
    ['骨欠損の形態', ['水平性', '1壁性', '2壁性', '3壁性', '複合型', 'クレーター状']],
    ['歯肉退縮（Cairo）', ['なし', 'RT1', 'RT2', 'RT3']],
  ],
  インプラント: [
    ['埋入のタイミング（ITI）', ['Type 1 即時', 'Type 2 早期（軟組織治癒）', 'Type 3 早期（部分的な骨治癒）', 'Type 4 遅延']],
    ['抜歯窩（Elian）', ['Type I', 'Type II', 'Type III']],
    ['骨量（Lekholm & Zarb）', ['A', 'B', 'C', 'D', 'E']],
    ['骨質（Lekholm & Zarb）', ['1', '2', '3', '4']],
    ['骨造成', ['なし', 'GBR 同時', 'GBR 段階', 'サイナス（ラテラル）', 'サイナス（クレスタル）', 'ソケットプリザベーション']],
    ['軟組織の処置', ['なし', 'CTG', 'FGG', 'その他']],
    ['荷重', ['即時', '早期', '通常']],
    ['難易度（ITI SAC）', ['S', 'A', 'C']],
  ],
  根管: [
    ['歯髄の診断（AAE）', ['正常', '可逆性歯髄炎', '不可逆性歯髄炎（症状あり）', '不可逆性歯髄炎（症状なし）', '歯髄壊死', '根管治療済み', '治療開始済み']],
    ['根尖の診断（AAE）', ['正常', '症状のある根尖性歯周炎', '症状のない根尖性歯周炎', '急性根尖膿瘍', '慢性根尖膿瘍', '硬化性骨炎']],
    ['難易度（AAE）', ['低', '中', '高']],
  ],
  '補綴・修復': [],
  矯正: [],
  外科: [],
  その他: [],
};
const CASE_RESULTS = [['good', '予定どおり'], ['partial', '一部課題あり'], ['bad', 'うまくいかなかった']];
let clinicTab = 'cases';
let clinicQuery = '';

function caseFollowUps() {
  const t = today();
  return S.cases.filter((c) => c.nextCheck && c.nextCheck <= t);
}

function renderClinic(v) {
  const q = clinicQuery.trim().toLowerCase();
  const hit = (obj) => !q || JSON.stringify(obj).toLowerCase().includes(q);
  const cases = S.cases.filter(hit).sort((a, b) => (a.date < b.date ? 1 : -1));
  const notes = S.notes.filter(hit).sort((a, b) => (a.date < b.date ? 1 : -1));
  const count = (list, key) => {
    const m = {};
    list.forEach((x) => (m[x[key]] = (m[x[key]] || 0) + 1));
    return Object.entries(m).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${esc(k)} ${n}`).join('・');
  };
  const resLabel = (r) => CASE_RESULTS.find((x) => x[0] === r)?.[1] || '';

  v.innerHTML = `
    <input type="text" id="cl-q" placeholder="🔍 探す（例：分岐部、ファイル、スクリュー）" value="${esc(clinicQuery)}" style="margin-bottom:10px">
    <div class="subtabs">${choicesHTML('cltab', [['cases', `症例 ${cases.length}`], ['notes', `気づき・トラブル ${notes.length}`]], clinicTab)}</div>
    ${
      clinicTab === 'cases'
        ? `<div class="card"><button class="btn wide" data-newcase>＋ 症例を記録する</button>
            <p class="muted" style="margin:8px 0 0">${count(S.cases, 'area') || '術前の診断・術式・結果・課題を残していきます。'}</p></div>
          <div class="card">${
            cases
              .map(
                (c) => `<div class="list-item" data-case="${c.id}"><div class="row" style="justify-content:space-between"><b>${esc(c.area)}${c.mark ? ` ${esc(c.mark)}` : ''}</b><span class="small">${jpDate(c.date)}</span></div>
              <div class="meta">${esc(c.procedure || '')}</div>
              <div class="meta">${esc(resLabel(c.result))}${c.next ? ` ・次は：${esc(c.next)}` : ''}</div></div>`
              )
              .join('') || '<p class="muted">なし</p>'
          }</div>`
        : `<div class="card"><button class="btn wide" data-newnote>＋ 気づき・トラブルを記録する</button>
            <p class="muted" style="margin:8px 0 0">${count(S.notes, 'cat') || '同じ失敗や苦労をくり返さないために、対処の手順を残します。'}</p></div>
          <div class="card">${
            notes
              .map(
                (n) => `<div class="list-item" data-note="${n.id}"><div class="row" style="justify-content:space-between"><b>${esc(n.title || n.cat)}</b><span class="small">${jpDate(n.date)}</span></div>
              <div class="meta">${esc(n.cat)}</div>${n.prevent ? `<div class="meta">次から：${esc(n.prevent)}</div>` : ''}</div>`
              )
              .join('') || '<p class="muted">なし</p>'
          }<button class="btn ghost sm" data-cats style="margin-top:8px">分類を編集</button></div>`
    }`;
  const qi = $('#cl-q', v);
  qi.oninput = () => {
    clinicQuery = qi.value;
    render();
    const again = $('#cl-q');
    again.focus();
    again.setSelectionRange(again.value.length, again.value.length);
  };
  bindChoices(v, 'cltab', (x) => {
    clinicTab = x || clinicTab;
    render();
  });
  $('[data-newcase]', v)?.addEventListener('click', () => openCase(null));
  $('[data-newnote]', v)?.addEventListener('click', () => openNote(null));
  $('[data-cats]', v)?.addEventListener('click', openNoteCats);
  $$('[data-case]', v).forEach((el) => (el.onclick = () => openCase(el.dataset.case)));
  $$('[data-note]', v).forEach((el) => (el.onclick = () => openNote(el.dataset.note)));
}

function openCase(id) {
  const existing = id ? S.cases.find((c) => c.id === id) : null;
  const c = existing ? structuredClone(existing) : { id: uid(), created: Date.now(), date: today(), area: null, mark: '', diag: {}, diagNote: '', procedure: '', result: null, good: '', issue: '', next: '', progress: [], nextCheck: '' };

  const draw = () => {
    const items = DIAG[c.area] || [];
    const sheet = openSheet(existing ? '症例' : '症例を記録', `
      <div class="row">
        <label class="field grow"><span>日付</span><input type="date" id="k-date" value="${c.date}"></label>
        <label class="field grow"><span>部位・目印（名前は入れない）</span><input type="text" id="k-mark" value="${esc(c.mark)}" placeholder="例：#36"></label>
      </div>
      <h3>分野</h3>${choicesHTML('karea', CASE_AREAS.map((x) => [x, x]), c.area)}
      <div class="card" style="margin-top:12px">
        <h2>術前の診断</h2>
        ${items.length ? items.map(([label, opts], i) => `<h3>${esc(label)}</h3>${choicesHTML('kd' + i, opts.map((o) => [o, o]), c.diag[label] || null)}`).join('') : '<p class="muted">分野を選ぶと、その分野の分類が出ます。</p>'}
        <label class="field"><span class="row" style="justify-content:space-between">診断のメモ（所見、検査値など） ${voiceBtn('k-dn')}</span><textarea id="k-dn">${esc(c.diagNote)}</textarea></label>
      </div>
      <label class="field"><span class="row" style="justify-content:space-between">選んだ術式・治療計画 ${voiceBtn('k-proc')}</span><textarea id="k-proc" placeholder="例：再生療法（EMD＋骨補填材）、抜歯即時埋入＋CTG">${esc(c.procedure)}</textarea></label>
      <h3>実際どうだったか</h3>${choicesHTML('kres', CASE_RESULTS, c.result)}
      <label class="field"><span class="row" style="justify-content:space-between">うまくできたこと ${voiceBtn('k-good')}</span><textarea id="k-good">${esc(c.good)}</textarea></label>
      <label class="field"><span class="row" style="justify-content:space-between">課題 ${voiceBtn('k-issue')}</span><textarea id="k-issue">${esc(c.issue)}</textarea></label>
      <label class="field"><span class="row" style="justify-content:space-between">次はこうする ${voiceBtn('k-next')}</span><textarea id="k-next">${esc(c.next)}</textarea></label>
      ${photoBlockHTML(c.photos || [], (c.photos || []).length ? '経過' : '術前')}
      <div class="card">
        <h2>経過</h2>
        ${c.progress.map((p) => `<div class="list-item"><div class="meta">${jpDate(p.date)}</div>${esc(p.text)}</div>`).join('') || '<p class="muted">まだありません。</p>'}
        <label class="field"><span class="row" style="justify-content:space-between">経過を追記 ${voiceBtn('k-prog')}</span><textarea id="k-prog" placeholder="例：3か月後、PD 3mm、BOPなし"></textarea></label>
        <label class="field"><span>次に経過を見る日（その日に「今日」の画面でお知らせ）</span><input type="date" id="k-check" value="${esc(c.nextCheck || '')}"></label>
        <div class="row">${[['1か月後', 1], ['3か月後', 3], ['6か月後', 6], ['1年後', 12]].map(([l, m]) => `<button type="button" class="btn ghost sm" data-in="${m}">${l}</button>`).join('')}</div>
      </div>
      <div class="row"><button class="btn grow" id="k-save">保存</button>${existing ? '<button class="btn ghost" id="k-del">削除</button>' : ''}</div>`);

    const sync = () => {
      c.date = $('#k-date', sheet).value || c.date;
      c.mark = $('#k-mark', sheet).value;
      const area = picked(sheet, 'karea');
      if (area !== c.area) {
        c.area = area;
        return true;
      }
      items.forEach(([label], i) => {
        const val = picked(sheet, 'kd' + i);
        if (val) c.diag[label] = val;
        else delete c.diag[label];
      });
      c.diagNote = $('#k-dn', sheet).value;
      c.procedure = $('#k-proc', sheet).value;
      c.result = picked(sheet, 'kres');
      c.good = $('#k-good', sheet).value;
      c.issue = $('#k-issue', sheet).value;
      c.next = $('#k-next', sheet).value;
      c.nextCheck = $('#k-check', sheet).value;
      return false;
    };
    const readText = () => {
      c.diagNote = $('#k-dn', sheet).value;
      c.procedure = $('#k-proc', sheet).value;
      c.result = picked(sheet, 'kres');
      c.good = $('#k-good', sheet).value;
      c.issue = $('#k-issue', sheet).value;
      c.next = $('#k-next', sheet).value;
      c.nextCheck = $('#k-check', sheet).value;
    };
    ['kres', ...items.map((_, i) => 'kd' + i)].forEach((n) => bindChoices(sheet, n, () => {}));
    // 分野を変えたら、その分野の診断項目に描き直す
    bindChoices(sheet, 'karea', (a) => {
      readText();
      c.mark = $('#k-mark', sheet).value;
      c.area = a;
      const top = $('.sheet').scrollTop;
      draw();
      $('.sheet').scrollTop = top;
    });
    bindPhotoBlock(sheet, c.id, c.photos || [], (list) => {
      readText();
      c.mark = $('#k-mark', sheet).value;
      c.photos = list;
      // 保存済みの症例なら、写真の増減はすぐ記録に反映する
      const stored = S.cases.find((x) => x.id === c.id);
      if (stored) {
        stored.photos = list;
        save('cases');
      }
      const top = $('.sheet').scrollTop;
      draw();
      $('.sheet').scrollTop = top;
    });
    $$('[data-in]', sheet).forEach(
      (b) =>
        (b.onclick = () => {
          const d = new Date();
          d.setMonth(d.getMonth() + Number(b.dataset.in));
          $('#k-check', sheet).value = ymd(d);
        })
    );
    $('#k-save', sheet).onclick = () => {
      sync();
      if (!c.area) return toast('分野を選んでください');
      const prog = $('#k-prog', sheet).value.trim();
      if (prog) c.progress.push({ date: today(), text: prog });
      // 経過を書いたら、過ぎたお知らせは終わりにする
      if (prog && c.nextCheck && c.nextCheck <= today()) c.nextCheck = '';
      const i = S.cases.findIndex((x) => x.id === c.id);
      if (i >= 0) S.cases[i] = c;
      else S.cases.push(c);
      save('cases');
      closeSheet();
      toast(existing ? '保存しました' : '記録しました。経験が積み重なっています');
      render();
    };
    $('#k-del', sheet)?.addEventListener('click', () => {
      if (!confirm('この症例の記録を消しますか？')) return;
      S.cases = S.cases.filter((x) => x.id !== c.id);
      (c.photos || []).forEach((p) => photoDel(p.id));
      save('cases');
      closeSheet();
      render();
    });
  };
  draw();
}

function openNote(id) {
  const existing = id ? S.notes.find((n) => n.id === id) : null;
  const n = existing ? structuredClone(existing) : { id: uid(), created: Date.now(), date: today(), cat: null, title: '', what: '', cause: '', how: '', prevent: '', minutes: '', photos: [] };
  const field = (key, label, ph = '') =>
    `<label class="field"><span class="row" style="justify-content:space-between">${label} ${voiceBtn('n-' + key)}</span><textarea id="n-${key}" placeholder="${ph}">${esc(n[key])}</textarea></label>`;

  const draw = () => {
    const sheet = openSheet(existing ? '気づき・トラブル' : '気づき・トラブルを記録', `
      <label class="field"><span>日付</span><input type="date" id="n-date" value="${n.date}"></label>
      <h3>分類</h3>${choicesHTML('ncat', S.noteCats.map((x) => [x, x]), n.cat)}
      <label class="field"><span>ひとことで</span><input type="text" id="n-title" value="${esc(n.title)}" placeholder="例：#46 遠心根 NiTiファイル先端の除去"></label>
      ${field('what', '何が起きたか')}
      ${field('cause', '原因（分かる範囲で）')}
      ${field('how', 'どう対処したか（使った道具・手順）', '例：超音波チップ＋マイクロスコープで周囲を削合 → ...')}
      ${field('prevent', '次から防ぐには・次はこうする')}
      <label class="field"><span>かかった時間（任意）</span><input type="number" inputmode="numeric" class="num" id="n-min" value="${esc(n.minutes)}"> 分</label>
      ${photoBlockHTML(n.photos || [], (n.photos || []).length ? '術後' : 'レントゲン')}
      <div class="row"><button class="btn grow" id="n-save">保存</button>${existing ? '<button class="btn ghost" id="n-del">削除</button>' : ''}</div>`);

    const sync = () => {
      n.date = $('#n-date', sheet).value || n.date;
      n.cat = picked(sheet, 'ncat');
      n.title = $('#n-title', sheet).value.trim();
      ['what', 'cause', 'how', 'prevent'].forEach((k) => (n[k] = $('#n-' + k, sheet).value));
      n.minutes = $('#n-min', sheet).value;
    };
    bindChoices(sheet, 'ncat', () => {});
    bindPhotoBlock(sheet, n.id, n.photos || [], (list) => {
      sync();
      n.photos = list;
      // 保存済みの記録なら、写真の増減はすぐ記録に反映する
      const stored = S.notes.find((x) => x.id === n.id);
      if (stored) {
        stored.photos = list;
        save('notes');
      }
      const top = $('.sheet').scrollTop;
      draw();
      $('.sheet').scrollTop = top;
    });
    $('#n-save', sheet).onclick = () => {
      sync();
      n.cat = n.cat || 'その他';
      const i = S.notes.findIndex((x) => x.id === n.id);
      if (i >= 0) S.notes[i] = n;
      else S.notes.push(n);
      save('notes');
      closeSheet();
      toast('残しました。次の自分が助かります');
      render();
    };
    $('#n-del', sheet)?.addEventListener('click', () => {
      if (!confirm('この記録を消しますか？')) return;
      S.notes = S.notes.filter((x) => x.id !== n.id);
      (n.photos || []).forEach((p) => photoDel(p.id));
      save('notes');
      closeSheet();
      render();
    });
  };
  draw();
}

function openNoteCats() {
  const sheet = openSheet('気づき・トラブルの分類', `
    <p class="muted">1行に1つずつ書きます。消しても、これまでの記録は残ります。</p>
    <textarea id="nc" style="min-height:220px">${esc(S.noteCats.join('\n'))}</textarea>
    <button class="btn wide" id="nc-save" style="margin-top:8px">保存</button>`);
  $('#nc-save', sheet).onclick = () => {
    const list = $('#nc', sheet).value.split('\n').map((x) => x.trim()).filter(Boolean);
    if (!list.length) return toast('1つ以上入れてください');
    S.noteCats = list;
    save('noteCats');
    closeSheet();
    render();
  };
}

/* ========== 写真（症例に付ける。スマホの中だけに保存） ========== */
const PHOTO_LABELS = ['術前', '術中', '術後', '経過', 'レントゲン', 'CT', '検査表', 'その他'];
const PAPER_PHOTO_LABELS = ['図', '表', 'グラフ', '臨床写真', 'まとめ', '表紙', 'その他'];
const BIG_PHOTO_LABELS = ['術前', '経過', '術中', '術後', 'レントゲン', 'CT', '口腔内スキャン・模型', '検査表', 'セファロ・分析', 'その他'];

function photoTx(mode, fn) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('photos', mode);
    const r = fn(tx.objectStore('photos'));
    tx.oncomplete = () => resolve(r?.result);
    tx.onerror = () => reject(tx.error);
  });
}
const photoGet = (id) => photoTx('readonly', (st) => st.get(id));
const photoPut = (rec) => photoTx('readwrite', (st) => st.put(rec));
const photoDel = (id) => photoTx('readwrite', (st) => st.delete(id));
const photoAll = () => photoTx('readonly', (st) => st.getAll());

// 撮った写真は大きいので、長い辺を決めた大きさに縮めてから保存する
async function shrink(file, max, quality) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const cv = document.createElement('canvas');
  cv.width = Math.round(bmp.width * scale);
  cv.height = Math.round(bmp.height * scale);
  cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
  bmp.close?.();
  return new Promise((res) => cv.toBlob(res, 'image/jpeg', quality));
}

async function addPhotos(files, owner, label) {
  const added = [];
  for (const f of files) {
    try {
      const rec = { id: uid(), owner, label, date: today(), blob: await shrink(f, 1800, 0.85), thumb: await shrink(f, 360, 0.75) };
      await photoPut(rec);
      added.push({ id: rec.id, label, date: rec.date });
    } catch {
      toast('写真を読み込めませんでした');
    }
  }
  return added;
}

const thumbURLs = new Map();
async function thumbURL(id) {
  if (!thumbURLs.has(id)) {
    const rec = await photoGet(id);
    if (!rec) return '';
    thumbURLs.set(id, URL.createObjectURL(rec.thumb));
  }
  return thumbURLs.get(id);
}

// 症例の画面の「写真」欄。photos は [{id,label,date}]、onChange で記録側に戻す
function photoBlockHTML(photos, label, labels = PHOTO_LABELS, note = '写真はこのスマホの中だけに保存します。患者さんの顔や名前が写らないように撮りましょう。') {
  return `<div class="card"><h2>写真 <span class="muted">${photos.length}枚</span></h2>
    <div class="photo-grid">${photos.map((p) => `<button type="button" class="ph" data-ph="${p.id}"><img alt=""><span>${esc(p.label)}・${jpDate(p.date)}</span></button>`).join('')}</div>
    <h3>種類</h3>${choicesHTML('phlabel', labels.map((x) => [x, x]), label)}
    <div class="row" style="margin-top:8px">
      <label class="btn sub grow" style="text-align:center">📷 撮る<input type="file" accept="image/*" capture="environment" data-phin hidden></label>
      <label class="btn sub grow" style="text-align:center">🖼 選ぶ<input type="file" accept="image/*" multiple data-phin hidden></label>
    </div>
    <p class="muted">${note}</p></div>`;
}
function bindPhotoBlock(sheet, owner, photos, onChange) {
  const isPaper = S.papers.some((x) => x.id === owner) || $('#pp-copy', sheet);
  $$('[data-ph]', sheet).forEach(async (b) => {
    $('img', b).src = await thumbURL(b.dataset.ph);
    b.onclick = () => viewPhoto(b.dataset.ph, photos, onChange, isPaper ? { memo: true } : {});
  });
  bindChoices(sheet, 'phlabel', () => {});
  $$('[data-phin]', sheet).forEach(
    (inp) =>
      (inp.onchange = async () => {
        if (!inp.files.length) return;
        toast('保存しています…');
        const label = picked(sheet, 'phlabel') || 'その他';
        const added = await addPhotos([...inp.files], owner, label);
        onChange([...photos, ...added]);
      })
  );
}

// 写真を回転・切り取りして保存し直す（元の写真の上に書き戻す）
async function editPhotoBlob(id, fn) {
  const rec = await photoGet(id);
  const bmp = await createImageBitmap(rec.blob);
  const cv = fn(bmp);
  bmp.close?.();
  const blob = await new Promise((res) => cv.toBlob(res, 'image/jpeg', 0.88));
  const t = Math.min(1, 360 / Math.max(cv.width, cv.height));
  const tc = document.createElement('canvas');
  tc.width = Math.round(cv.width * t);
  tc.height = Math.round(cv.height * t);
  tc.getContext('2d').drawImage(cv, 0, 0, tc.width, tc.height);
  const thumb = await new Promise((res) => tc.toBlob(res, 'image/jpeg', 0.75));
  await photoPut({ ...rec, blob, thumb });
  if (thumbURLs.has(id)) URL.revokeObjectURL(thumbURLs.get(id));
  thumbURLs.delete(id);
  return blob;
}
const rotateCanvas = (bmp, dir) => {
  const cv = document.createElement('canvas');
  cv.width = bmp.height;
  cv.height = bmp.width;
  const c = cv.getContext('2d');
  c.translate(cv.width / 2, cv.height / 2);
  c.rotate((dir * Math.PI) / 2);
  c.drawImage(bmp, -bmp.width / 2, -bmp.height / 2);
  return cv;
};
const cropCanvas = (bmp, r) => {
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(r.w * bmp.width));
  cv.height = Math.max(1, Math.round(r.h * bmp.height));
  cv.getContext('2d').drawImage(bmp, r.x * bmp.width, r.y * bmp.height, cv.width, cv.height, 0, 0, cv.width, cv.height);
  return cv;
};

const CLINIC_USE = [['done', '✅ 取り入れた'], ['try', '🔜 試したい'], ['no', '— 取り入れない']];
const starsBtns = (n, attr) => [1, 2, 3, 4, 5].map((i) => `<button type="button" class="vstar${i <= n ? ' on' : ''}" ${attr}="${i}">★</button>`).join('');

// 全画面で見る（症例の画面の上に重ねる）。opt.memo のとき（文献の図・表）は種類・星・臨床で使ったか・メモも
async function viewPhoto(id, photos, onChange, opt = {}) {
  const rec = await photoGet(id);
  if (!rec) return;
  let url = URL.createObjectURL(rec.blob);
  const ph = photos.find((x) => x.id === id) || {};
  const st = { label: ph.label || rec.label, rating: ph.rating || 0, use: ph.use || '', edited: false };
  const ov = document.createElement('div');
  ov.className = 'viewer';
  ov.innerHTML = `<div class="viewer-img"><img src="${url}" alt=""><div class="crop-box" hidden><i data-h="nw"></i><i data-h="ne"></i><i data-h="sw"></i><i data-h="se"></i></div></div>
    <div class="viewer-tools">
      <button type="button" class="btn ghost sm" data-vrot="-1">⟲ 左に回す</button>
      <button type="button" class="btn ghost sm" data-vrot="1">⟳ 右に回す</button>
      <button type="button" class="btn ghost sm" data-vcrop>✂ 切り取る</button>
      <button type="button" class="btn sm" data-vcropok hidden>この範囲で切り取る</button>
      <button type="button" class="btn ghost sm" data-vcropno hidden>やめる</button>
    </div>
    ${opt.memo ? `<div class="viewer-memo">
      ${opt.title ? `<div class="small" style="opacity:.8;margin-bottom:4px">📄 ${esc(opt.title)}</div>` : ''}
      <div class="row" style="gap:4px;flex-wrap:wrap;margin-bottom:6px">${PAPER_PHOTO_LABELS.map((l) => `<button type="button" class="choice sm${st.label === l ? ' on' : ''}" data-vlabel="${l}">${l}</button>`).join('')}</div>
      <div class="row" style="align-items:center;gap:8px;margin-bottom:6px"><span class="small">評価</span><span data-vstars>${starsBtns(st.rating, 'data-vstar')}</span></div>
      <div class="row" style="gap:4px;flex-wrap:wrap;margin-bottom:6px"><span class="small" style="align-self:center">臨床で</span>${CLINIC_USE.map(([k, l]) => `<button type="button" class="choice sm${st.use === k ? ' on' : ''}" data-vuse="${k}">${l}</button>`).join('')}</div>
      <textarea id="v-memo" rows="2" placeholder="ひとことメモ（何の図か・数字・気づき）">${esc(ph.memo || '')}</textarea>
      <textarea id="v-fb" rows="2" placeholder="臨床でのフィードバック（やってみてどうだったか、どの患者さんで）" style="margin-top:6px">${esc(ph.feedback || '')}</textarea></div>` : ''}
    <div class="viewer-bar"><span>${esc(st.label)}・${jpDate(rec.date)}</span>
      <span>${opt.openPaper ? '<button class="btn ghost sm" data-vpaper>文献を開く</button> ' : ''}<button class="btn ghost sm" data-vdel>削除</button> <button class="btn sm" data-vclose>${opt.memo ? '保存して閉じる' : '閉じる'}</button></span></div>`;
  const img = $('.viewer-img img', ov);
  const box = $('.crop-box', ov);
  $$('[data-vlabel]', ov).forEach((b) => (b.onclick = () => {
    st.label = b.dataset.vlabel;
    $$('[data-vlabel]', ov).forEach((x) => x.classList.toggle('on', x === b));
  }));
  const drawStars = () => {
    $('[data-vstars]', ov).innerHTML = starsBtns(st.rating, 'data-vstar');
    $$('[data-vstar]', ov).forEach((b) => (b.onclick = () => {
      const n = Number(b.dataset.vstar);
      st.rating = st.rating === n ? 0 : n;
      drawStars();
    }));
  };
  if (opt.memo) drawStars();
  $$('[data-vuse]', ov).forEach((b) => (b.onclick = () => {
    st.use = st.use === b.dataset.vuse ? '' : b.dataset.vuse;
    $$('[data-vuse]', ov).forEach((x) => x.classList.toggle('on', x.dataset.vuse === st.use));
  }));
  const showBlob = (blob) => {
    URL.revokeObjectURL(url);
    url = URL.createObjectURL(blob);
    img.src = url;
    st.edited = true;
  };
  $$('[data-vrot]', ov).forEach((b) => (b.onclick = async () => {
    toast('回しています…');
    try {
      showBlob(await editPhotoBlob(id, (bmp) => rotateCanvas(bmp, Number(b.dataset.vrot))));
    } catch {
      toast('回転できませんでした');
    }
  }));
  // 切り取り：枠の四隅を指で動かす。枠の位置は画像の中の割合（0〜1）で持つ
  let r = { x: 0.1, y: 0.1, w: 0.8, h: 0.8 };
  const imgRect = () => {
    const b = img.getBoundingClientRect();
    const s = Math.min(b.width / img.naturalWidth, b.height / img.naturalHeight);
    const w = img.naturalWidth * s, h = img.naturalHeight * s;
    return { left: b.left + (b.width - w) / 2, top: b.top + (b.height - h) / 2, w, h };
  };
  const placeBox = () => {
    const ir = imgRect();
    const pr = img.parentElement.getBoundingClientRect();
    Object.assign(box.style, { left: `${ir.left - pr.left + r.x * ir.w}px`, top: `${ir.top - pr.top + r.y * ir.h}px`, width: `${r.w * ir.w}px`, height: `${r.h * ir.h}px` });
  };
  const cropMode = (on) => {
    box.hidden = !on;
    $('[data-vcrop]', ov).hidden = on;
    $('[data-vcropok]', ov).hidden = !on;
    $('[data-vcropno]', ov).hidden = !on;
    $$('[data-vrot]', ov).forEach((b) => (b.hidden = on));
    if (on) {
      r = { x: 0.1, y: 0.1, w: 0.8, h: 0.8 };
      placeBox();
    }
  };
  let drag = null;
  box.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    box.setPointerCapture(e.pointerId);
    drag = { h: e.target.dataset.h || 'move', x: e.clientX, y: e.clientY, r: { ...r } };
  });
  box.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const ir = imgRect();
    const dx = (e.clientX - drag.x) / ir.w, dy = (e.clientY - drag.y) / ir.h;
    const o = drag.r, MIN = 0.05;
    let { x, y, w, h } = o;
    if (drag.h === 'move') {
      x = Math.min(Math.max(0, o.x + dx), 1 - o.w);
      y = Math.min(Math.max(0, o.y + dy), 1 - o.h);
    } else {
      if (drag.h.includes('w')) { x = Math.min(Math.max(0, o.x + dx), o.x + o.w - MIN); w = o.x + o.w - x; }
      if (drag.h.includes('e')) w = Math.min(Math.max(MIN, o.w + dx), 1 - o.x);
      if (drag.h.includes('n')) { y = Math.min(Math.max(0, o.y + dy), o.y + o.h - MIN); h = o.y + o.h - y; }
      if (drag.h.includes('s')) h = Math.min(Math.max(MIN, o.h + dy), 1 - o.y);
    }
    r = { x, y, w, h };
    placeBox();
  });
  box.addEventListener('pointerup', () => (drag = null));
  $('[data-vcrop]', ov).onclick = () => cropMode(true);
  $('[data-vcropno]', ov).onclick = () => cropMode(false);
  $('[data-vcropok]', ov).onclick = async () => {
    const cut = { ...r };
    cropMode(false);
    toast('切り取っています…');
    try {
      showBlob(await editPhotoBlob(id, (bmp) => cropCanvas(bmp, cut)));
    } catch (e) {
      toast('切り取れませんでした');
    }
  };
  const close = () => {
    URL.revokeObjectURL(url);
    ov.remove();
  };
  const keepMemo = () => {
    if (!opt.memo) {
      if (st.edited) onChange(photos.map((x) => ({ ...x })));
      return;
    }
    const memo = $('#v-memo', ov).value.trim();
    const feedback = $('#v-fb', ov).value.trim();
    const same = memo === (ph.memo || '') && feedback === (ph.feedback || '') && st.label === (ph.label || rec.label) && st.rating === (ph.rating || 0) && st.use === (ph.use || '');
    if (same && !st.edited) return;
    onChange(photos.map((x) => (x.id === id ? { ...x, memo, feedback, label: st.label, rating: st.rating, use: st.use } : x)));
  };
  $('[data-vclose]', ov).onclick = () => {
    keepMemo();
    close();
  };
  $('[data-vpaper]', ov)?.addEventListener('click', () => {
    keepMemo();
    close();
    opt.openPaper();
  });
  $('[data-vdel]', ov).onclick = async () => {
    if (!confirm('この写真を消しますか？')) return;
    await photoDel(id);
    close();
    onChange(photos.filter((p) => p.id !== id));
  };
  document.body.appendChild(ov);
}

// 保存されずに終わった記録の写真を片付ける
async function cleanOrphanPhotos() {
  const owners = new Set([...S.cases.map((c) => c.id), ...S.notes.map((n) => n.id), ...S.papers.map((x) => x.id), ...S.bigcases.map((c) => c.id), ...S.chores.map((c) => c.id)]);
  for (const p of await photoAll()) if (!owners.has(p.owner)) await photoDel(p.id);
}

const blobToDataURL = (b) => new Promise((res) => {
  const r = new FileReader();
  r.onload = () => res(r.result);
  r.readAsDataURL(b);
});
async function photosForBackup() {
  const out = [];
  for (const p of await photoAll()) out.push({ ...p, blob: await blobToDataURL(p.blob), thumb: await blobToDataURL(p.thumb) });
  return out;
}
async function restorePhotos(list) {
  await photoTx('readwrite', (st) => st.clear());
  for (const p of list || []) {
    await photoPut({ ...p, blob: await (await fetch(p.blob)).blob(), thumb: await (await fetch(p.thumb)).blob() });
  }
  thumbURLs.clear();
}

/* ========== AI（Claude）の呼び出し ========== */
// 鍵（APIキー）はこのスマホの中だけに保存し、バックアップにも入れない。
const AI_MODEL = 'claude-opus-5-5';
let aiKeyCache = null;
async function aiKey() {
  if (aiKeyCache === null) aiKeyCache = (await dbGet('apiKey')) || '';
  return aiKeyCache;
}
async function setAiKey(k) {
  aiKeyCache = k;
  await dbPut('apiKey', k);
}
let sdkPromise = null;
const loadSDK = () => (sdkPromise ||= import('./vendor/anthropic-sdk-0.135.0.mjs').then((m) => m.default));

const PAGE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['words', 'questions'],
  properties: {
    words: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['word', 'surface', 'reading', 'pos', 'meaning_ja', 'meaning_en', 'sentence', 'note'],
        properties: {
          word: { type: 'string' },
          surface: { type: 'string' },
          reading: { type: 'string' },
          pos: { type: 'string' },
          meaning_ja: { type: 'string' },
          meaning_en: { type: 'string' },
          sentence: { type: 'string' },
          note: { type: 'string' },
        },
      },
    },
    questions: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['question', 'choices', 'answer', 'explanation_ja'],
        properties: {
          question: { type: 'string' },
          choices: { type: 'array', items: { type: 'string' } },
          answer: { type: 'integer' },
          explanation_ja: { type: 'string' },
        },
      },
    },
  },
};

const PAGE_PROMPT = {
  en: `This is a photo of a page from an English book the reader is reading aloud. The reader underlines words and phrases they don't know.

1. Find every underlined word or phrase (pen or pencil lines under the text). Only underlined ones. If nothing is underlined, return an empty "words" list.
2. For each one, fill in:
   - word: the dictionary form (lemma). Keep multi-word phrases as phrases.
   - surface: the form as written on the page.
   - reading: IPA pronunciation of the dictionary form.
   - pos: part of speech in Japanese (名詞, 動詞, 形容詞, 副詞, 句動詞, 熟語 etc.).
   - meaning_ja: a short Japanese meaning that fits this context.
   - meaning_en: a short, simple English definition (learner's dictionary style).
   - sentence: the full sentence from the page that contains it, copied exactly.
   - note: one short Japanese line on nuance, common collocations, or a confusable word. Empty string if nothing useful.
3. Write 3 comprehension questions in English about the content of this page, each with 4 English choices. "answer" is the 0-based index of the correct choice. explanation_ja explains the answer in one or two short Japanese sentences and points to where in the text it is. Test understanding of the argument, not trivia. Do not put a summary of the page into the questions or notes.

The reader is a Japanese dentist reading at about CEFR C1.`,
  ja: `これは読書中の日本語の本（純文学など）のページの写真です。読者は分からない言葉に線を引いています。

1. 線が引かれた言葉・語句をすべて見つけてください（線のあるものだけ）。なければ words は空の配列にしてください。
2. それぞれについて：
   - word: 辞書に載っている形
   - surface: ページに書かれている形
   - reading: ひらがなの読み
   - pos: 品詞（名詞、動詞、形容詞、副詞、慣用句など）
   - meaning_ja: この文脈に合う短い意味
   - meaning_en: 空文字
   - sentence: その言葉を含む一文を、ページの通りに書き写す
   - note: 語源、似た言葉との違い、使い方など、覚えるのに役立つことを一行で。なければ空文字
3. questions は空の配列にしてください。`,
};

// ページの写真から、線を引いた言葉と（英語なら）内容の確認問題を作ってもらう
async function aiReadPage(blobs, lang) {
  const key = await aiKey();
  if (!key) throw new Error('nokey');
  const Anthropic = await loadSDK();
  const client = new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true });
  const images = [];
  for (const b of blobs) {
    const data = (await blobToDataURL(b)).split(',')[1];
    images.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } });
  }
  const res = await client.beta.messages.create({
    model: AI_MODEL,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { format: { type: 'json_schema', schema: PAGE_SCHEMA } },
    messages: [{ role: 'user', content: [...images, { type: 'text', text: PAGE_PROMPT[lang] }] }],
  });
  if (res.stop_reason === 'refusal') throw new Error('refusal');
  if (res.stop_reason === 'max_tokens') throw new Error('toolong');
  const text = res.content.filter((c) => c.type === 'text').map((c) => c.text).join('');
  return JSON.parse(text);
}

function aiErrorText(e) {
  if (e?.message === 'nokey') return 'AIの鍵がまだ入っていません。⚙︎（設定）の「AIの鍵」に入れてください。';
  if (e?.message === 'refusal') return 'AIがこの写真を読み取れませんでした。別の写真で試してください。';
  if (e?.message === 'toolong') return '1回に読み取る量が多すぎました。写真の枚数を減らしてください。';
  const status = e?.status;
  if (status === 401) return 'AIの鍵が正しくないようです。⚙︎（設定）で入れ直してください。';
  if (status === 429) return 'AIが混み合っています。少し待ってからもう一度試してください。';
  if (status === 400 && /credit/i.test(e?.message || '')) return 'AIの利用残高が足りません。Anthropicのサイトで残高を追加してください。';
  if (!navigator.onLine) return '電波がつながっていません。';
  return `うまくいきませんでした（${esc(String(status || e?.message || 'エラー'))}）。もう一度試してください。`;
}

/* ========== ページの写真から言葉を取り込む ========== */
// Claudeのアプリ（定額プラン）で読み取ってもらい、返事を貼り付けて取り込む。追加料金はかからない。
const CHAT_FORMAT = `

最後に、成長ログ（私の記録アプリ）に取り込むためのまとめを、次の形のJSONだけで、\`\`\`json のコードブロック1つにまとめて出してください。キーの名前は変えないでください。
{"words":[{"word":"","surface":"","reading":"","pos":"","meaning_ja":"","meaning_en":"","sentence":"","note":""}],"questions":[{"question":"","choices":["","","",""],"answer":0,"explanation_ja":""}]}`;
const chatPrompt = (lang) => PAGE_PROMPT[lang] + CHAT_FORMAT;

// 貼り付けた返事から JSON を取り出す（コードブロックがあればその中、なければ最初の { から最後の } まで）
function parseChatReply(text) {
  const block = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  let body = block ? block[1] : text;
  const a = body.indexOf('{');
  const b = body.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('nojson');
  const data = JSON.parse(body.slice(a, b + 1));
  const str = (v) => (v == null ? '' : String(v));
  const words = (Array.isArray(data.words) ? data.words : [])
    .filter((w) => w && (w.word || w.surface))
    .map((w) => ({ word: str(w.word || w.surface), surface: str(w.surface || w.word), reading: str(w.reading), pos: str(w.pos), meaning_ja: str(w.meaning_ja || w.meaning), meaning_en: str(w.meaning_en), sentence: str(w.sentence), note: str(w.note) }));
  const questions = (Array.isArray(data.questions) ? data.questions : [])
    .filter((q) => q && q.question && Array.isArray(q.choices))
    .map((q) => ({ question: str(q.question), choices: q.choices.map(str), answer: Number(q.answer) || 0, explanation_ja: str(q.explanation_ja) }));
  return { words, questions };
}

function openPageCapture(lang = 'en', bookId = null) {
  const books = S.books.filter((b) => (lang === 'en' ? isYosho(b) : !isYosho(b)) && b.status !== 'done');
  const sheet = openSheet(lang === 'en' ? '洋書のページを取り込む' : '本のページを取り込む', `
    <label class="field"><span>本</span><select id="pc-book"><option value="">（選ばない）</option>${books
      .map((b) => `<option value="${b.id}" ${b.id === bookId ? 'selected' : ''}>${esc(b.title)}</option>`)
      .join('')}</select></label>
    <div class="card">
      <h2>Claudeのアプリで読み取る</h2>
      <ol class="small" style="padding-left:20px;margin:0 0 10px">
        <li>下の「① 頼む文章をコピー」を押す</li>
        <li>Claudeのアプリで、線を引いたページの写真を付けて、文章を貼り付けて送る（内容について話したり質問したりしてもOK）</li>
        <li>返事の最後のまとめ（コード欄）の右上のコピーボタンを押す</li>
        <li>ここに戻って「② 貼り付けて取り込む」を押す</li>
      </ol>
      <button class="btn sub wide" id="pc-copy">① 頼む文章をコピー</button>
      <button class="btn wide" id="pc-paste" style="margin-top:8px">② 貼り付けて取り込む</button>
      <details style="margin-top:10px"><summary class="small">うまく貼り付けられないとき</summary>
        <textarea id="pc-text" placeholder="ここにClaudeの返事を貼り付けてください" style="margin-top:6px;min-height:100px"></textarea>
        <button class="btn sub wide" id="pc-take" style="margin-top:6px">この内容で取り込む</button>
      </details>
    </div>`);
  const take = (text) => {
    try {
      const out = parseChatReply(text);
      if (!out.words.length && !out.questions.length) return toast('取り込める言葉が見つかりませんでした', 4000);
      openPageResult({ words: out.words, questions: out.questions.slice(0, 5) }, lang, $('#pc-book', sheet).value || null);
    } catch {
      toast('まとめの部分が見つかりませんでした。返事の最後のコード欄をコピーしてください', 5000);
    }
  };
  $('#pc-copy', sheet).onclick = async () => {
    try {
      await navigator.clipboard.writeText(chatPrompt(lang));
      toast('コピーしました。Claudeのアプリに貼り付けてください', 3500);
    } catch {
      $('#pc-text', sheet).closest('details').open = true;
      $('#pc-text', sheet).value = chatPrompt(lang);
      $('#pc-text', sheet).select();
      toast('自動でコピーできませんでした。下の文章を長押ししてコピーしてください', 5000);
    }
  };
  $('#pc-paste', sheet).onclick = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) return toast('コピーされた内容がありません', 3500);
      take(text);
    } catch {
      $('#pc-text', sheet).closest('details').open = true;
      $('#pc-text', sheet).value = '';
      $('#pc-text', sheet).focus();
      toast('下の欄に長押しで貼り付けて、「この内容で取り込む」を押してください', 5000);
    }
  };
  $('#pc-take', sheet).onclick = () => take($('#pc-text', sheet).value);
}

function openPageResult(out, lang, bookId) {
  const book = bookOf(bookId);
  const words = out.words || [];
  const qs = (out.questions || []).filter((q) => q.choices?.length >= 2 && q.answer >= 0 && q.answer < q.choices.length);
  const sheet = openSheet('読み取った言葉', `
    ${words.length ? `<p class="small">${words.length}語見つかりました。手帳に入れないものはチェックを外してください。</p>` : '<p class="small">線を引いた言葉は見つかりませんでした。</p>'}
    ${words
      .map(
        (w, i) => `<div class="card" style="padding:10px">
        <label class="row" style="gap:8px"><input type="checkbox" data-keep="${i}" checked style="width:22px;height:22px;accent-color:var(--accent)">
          <b>${esc(w.word)}</b> <span class="muted small">${esc(w.reading)} ${esc(w.pos)}</span></label>
        <input type="text" data-mean="${i}" value="${esc(w.meaning_ja)}" style="margin-top:6px">
        ${w.meaning_en ? `<div class="small" style="margin-top:4px">${esc(w.meaning_en)}</div>` : ''}
        <div class="muted" style="margin-top:4px">${esc(w.sentence)}</div>
        ${w.note ? `<div class="small" style="margin-top:4px">💡 ${esc(w.note)}</div>` : ''}
      </div>`
      )
      .join('')}
    <button class="btn wide" id="pr-save">${words.length ? '手帳に入れる' : '閉じる'}</button>`);
  $('#pr-save', sheet).onclick = () => {
    let n = 0;
    words.forEach((w, i) => {
      if (!$(`[data-keep="${i}"]`, sheet).checked) return;
      const meaning = $(`[data-mean="${i}"]`, sheet).value.trim() || w.meaning_ja;
      // 同じ言葉がもう手帳にあれば、例文と出てきた本を足して復習をやり直す
      const dup = S.words.find((x) => x.lang === lang && x.word.toLowerCase() === w.word.toLowerCase());
      if (dup) {
        dup.sentences = [...new Set([...(dup.sentences || (dup.sentence ? [dup.sentence] : [])), w.sentence].filter(Boolean))];
        dup.srs = { level: 0, due: today() };
        dup.seen = (dup.seen || 1) + 1;
        return;
      }
      S.words.push({
        id: uid(),
        created: Date.now(),
        lang,
        word: w.word,
        surface: w.surface,
        reading: w.reading,
        pos: w.pos,
        meaning,
        meaningEn: w.meaning_en,
        sentence: w.sentence,
        note: w.note,
        source: book?.title || '',
        srs: { level: 0, due: addDays(today(), 1) },
      });
      n++;
    });
    save('words');
    if (lang === 'en' && qs.length) {
      S.readQs.push({ id: uid(), date: today(), bookId, questions: qs, answered: null });
      save('readQs');
    }
    closeSheet();
    if (lang === 'en' && qs.length) {
      toast(`${n}語を手帳に入れました。続けて内容のクイズです`);
      openReadQuiz(S.readQs[S.readQs.length - 1].id);
    } else {
      toast(`${n}語を手帳に入れました。明日から復習クイズに出ます`);
      render();
    }
  };
}

/* ========== 内容の確認クイズ（英語・4択） ========== */
function openReadQuiz(id) {
  const set = S.readQs.find((x) => x.id === id);
  if (!set) return;
  let i = 0;
  let correct = 0;
  const step = () => {
    if (i >= set.questions.length) {
      set.answered = { date: today(), correct, total: set.questions.length };
      save('readQs');
      const sheet = openSheet('内容の確認クイズ', `<div class="card good"><h2>${correct} / ${set.questions.length} 問正解</h2>
        <p class="small">${correct === set.questions.length ? 'しっかり読めています！' : '分からなかったところを、もう一度音読してみましょう。'}</p></div>
        <button class="btn wide" data-close>閉じる</button>`);
      return sheet;
    }
    const q = set.questions[i];
    const sheet = openSheet(`内容の確認クイズ ${i + 1}/${set.questions.length}`, `
      <p style="font-size:17px">${esc(q.question)}</p>
      ${q.choices.map((c, k) => `<button class="btn sub wide" style="margin-bottom:8px;text-align:left" data-ans="${k}">${'ABCD'[k] || k + 1}. ${esc(c)}</button>`).join('')}
      <div id="rq-exp"></div>`);
    $$('[data-ans]', sheet).forEach(
      (b) =>
        (b.onclick = () => {
          const k = Number(b.dataset.ans);
          const ok = k === q.answer;
          if (ok) correct++;
          $$('[data-ans]', sheet).forEach((x) => {
            x.disabled = true;
            if (Number(x.dataset.ans) === q.answer) x.classList.remove('sub');
          });
          $('#rq-exp', sheet).innerHTML = `<div class="card ${ok ? 'good' : 'notice'}"><b>${ok ? '正解！' : '惜しい'}</b><p class="small" style="margin:6px 0 0">${esc(q.explanation_ja)}</p></div>
            <button class="btn wide" id="rq-next">${i + 1 < set.questions.length ? '次へ' : '結果を見る'}</button>`;
          $('#rq-next', sheet).onclick = () => {
            i++;
            step();
          };
        })
    );
  };
  step();
}

/* ========== 言葉の復習クイズ ========== */
// 正解するたびに次に出す日をのばす（忘れかけた頃にもう一度出す）。間違えたら翌日にやり直し。
const SRS_DAYS = [1, 3, 7, 14, 30, 60, 120];
const dueWords = () => S.words.filter((w) => (w.srs?.due || today()) <= today());

function shuffle(a) {
  const x = [...a];
  for (let i = x.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [x[i], x[j]] = [x[j], x[i]];
  }
  return x;
}

function makeQuestion(w) {
  const pool = S.words.filter((x) => x.id !== w.id && x.lang === w.lang && x.meaning);
  const kinds = ['meaning'];
  const sent = w.sentence || w.sentences?.[0];
  const surf = w.surface || w.word;
  if (sent && sent.toLowerCase().includes(surf.toLowerCase())) kinds.push('blank');
  if (pool.length < 3) return { kind: 'self', w };
  // 日本語の言葉は「読み方」も問う（難しい漢字の読みを覚えるため）
  const readPool = pool.filter((x) => x.reading && x.reading !== w.reading);
  if (w.lang === 'ja' && w.reading && readPool.length >= 3) kinds.push('reading', 'reading');
  const kind = kinds[Math.floor(Math.random() * kinds.length)];
  if (kind === 'reading') {
    const choices = shuffle([w.reading, ...shuffle([...new Set(readPool.map((x) => x.reading))]).slice(0, 3)]);
    return { kind, w, prompt: w.word, sub: 'この言葉の読み方は？', choices, answer: choices.indexOf(w.reading) };
  }
  if (kind === 'meaning') {
    const choices = shuffle([w.meaning, ...shuffle(pool).slice(0, 3).map((x) => x.meaning)]);
    return { kind, w, prompt: w.word, sub: w.reading || '', choices, answer: choices.indexOf(w.meaning) };
  }
  const re = new RegExp(surf.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  const choices = shuffle([surf, ...shuffle(pool).slice(0, 3).map((x) => x.surface || x.word)]);
  return { kind, w, prompt: sent.replace(re, '＿＿＿＿'), sub: `ヒント：${w.meaning}`, choices, answer: choices.indexOf(surf) };
}

function gradeWord(w, ok) {
  const lv = ok ? Math.min((w.srs?.level || 0) + 1, SRS_DAYS.length) : 0;
  w.srs = { level: lv, due: addDays(today(), ok ? SRS_DAYS[lv - 1] : 1), last: today() };
  w.stats = { right: (w.stats?.right || 0) + (ok ? 1 : 0), wrong: (w.stats?.wrong || 0) + (ok ? 0 : 1) };
}

// 気分に合わせて、時間と言葉の種類を選んでから始める
const QUIZ_TIMES = [['1', 'さっと1分'], ['3', '3分'], ['5', '5分'], ['10', 'じっくり10分'], ['0', '全部']];
function openQuizMenu() {
  const due = dueWords();
  if (!due.length) return toast('今日の復習は終わっています');
  const nEn = due.filter((w) => w.lang === 'en').length;
  const nJa = due.length - nEn;
  const last = S.settings.quizPick || {};
  const sheet = openSheet('復習クイズ', `
    <p class="small">今日の復習は <b>${due.length}語</b>（英語${nEn}・日本語${nJa}）です。</p>
    <h3>時間</h3>${choicesHTML('qtime', QUIZ_TIMES, last.min ?? '3')}
    <h3>言葉</h3>${choicesHTML('qlang', [['all', 'ぜんぶ'], ['en', '英語だけ'], ['ja', '日本語だけ']], last.lang || 'all')}
    <button class="btn wide" id="q-go" style="margin-top:12px">始める</button>
    <p class="muted">時間が来たら、その問題で終わります。残った言葉は次に回ります。<br>正解した言葉は 翌日 → 3日後 → 1週間後 → 2週間後 → 1か月後 → 2か月後 → 4か月後 と間をあけて出し、間違えた言葉は翌日にもう一度出します。</p>`);
  bindChoices(sheet, 'qtime', () => {});
  bindChoices(sheet, 'qlang', () => {});
  $('#q-go', sheet).onclick = () => {
    const min = picked(sheet, 'qtime') ?? '3';
    const lang = picked(sheet, 'qlang') || 'all';
    S.settings.quizPick = { min, lang };
    save('settings');
    openWordQuiz({ min: Number(min), lang });
  };
}

function openWordQuiz({ min = 0, lang = 'all' } = {}) {
  let queue = shuffle(dueWords().filter((w) => lang === 'all' || w.lang === lang));
  if (!min) queue = queue.slice(0, 50);
  if (!queue.length) return toast('選んだ言葉の復習は終わっています');
  const endAt = min ? Date.now() + min * 60000 : null;
  let total = queue.length;
  let asked = 0;
  let right = 0;
  const missed = new Set();
  const next = () => {
    const timeUp = endAt && Date.now() >= endAt;
    if (!queue.length || timeUp) {
      save('words');
      const left = new Set(queue.filter((w) => !missed.has(w.id)).map((w) => w.id)).size;
      openSheet('復習クイズ', `<div class="card good"><h2>${timeUp ? '時間です！' : 'おわり！'} ${asked}問</h2>
        <p class="small">一度で正解：${right}語${missed.size ? `／もう一度：${missed.size}語（明日また出ます）` : ''}${left ? `／残り${left}語は次に回します` : ''}</p></div>
        <button class="btn wide" data-close>閉じる</button>`);
      return;
    }
    asked++;
    const w = queue.shift();
    const q = makeQuestion(w);
    const head = `<div class="row muted small" style="justify-content:space-between"><span>${asked}問目・${w.lang === 'en' ? '英語' : '日本語'}${w.source ? `・${esc(w.source)}` : ''}</span>${
      endAt ? `<span>残り <b class="mono" data-left="${endAt}">${fmtSec(Math.max(0, Math.round((endAt - Date.now()) / 1000)))}</b></span>` : `<span>残り${queue.length + 1}語</span>`
    }</div>`;
    const finish = (ok) => {
      if (!missed.has(w.id)) {
        gradeWord(w, ok);
        if (ok) right++;
      }
      if (!ok) {
        missed.add(w.id);
        queue.push(w); // 間違えた言葉は最後にもう一度
      }
    };
    const answerCard = (ok) => `<div class="card ${ok ? 'good' : 'notice'}">
        <b>${ok ? '正解！' : 'こたえ'}</b>：<b>${esc(w.word)}</b> ${esc(w.reading || '')}<br>${esc(w.meaning)}
        ${w.meaningEn ? `<div class="small">${esc(w.meaningEn)}</div>` : ''}
        ${w.sentence ? `<div class="muted" style="margin-top:4px">${esc(w.sentence)}</div>` : ''}
        ${w.note ? `<div class="small" style="margin-top:4px">💡 ${esc(w.note)}</div>` : ''}</div>
        <button class="btn wide" id="wq-next">次へ</button>`;
    if (q.kind === 'self') {
      const sheet = openSheet('復習クイズ', `${head}<p style="font-size:22px;font-weight:700;margin:10px 0">${esc(w.word)}</p>
        <p class="small">意味を思い出してから、めくってください。</p>
        <button class="btn wide" id="wq-flip">めくる</button><div id="wq-a"></div>`);
      $('#wq-flip', sheet).onclick = () => {
        $('#wq-flip', sheet).remove();
        $('#wq-a', sheet).innerHTML = `${answerCard(true).replace('正解！', 'こたえ').split('<button')[0]}
          <div class="row"><button class="btn grow" id="wq-ok">覚えていた</button><button class="btn sub grow" id="wq-ng">忘れていた</button></div>`;
        $('#wq-ok', sheet).onclick = () => (finish(true), next());
        $('#wq-ng', sheet).onclick = () => (finish(false), next());
      };
      return;
    }
    const sheet = openSheet('復習クイズ', `${head}
      <p style="font-size:${q.kind === 'meaning' ? '22px;font-weight:700' : '16px'};margin:10px 0">${esc(q.prompt)}</p>
      ${q.sub ? `<p class="muted">${esc(q.sub)}</p>` : ''}
      ${q.choices.map((c, k) => `<button class="btn sub wide" style="margin-bottom:8px;text-align:left" data-wa="${k}">${esc(c)}</button>`).join('')}
      <div id="wq-a"></div>`);
    $$('[data-wa]', sheet).forEach(
      (b) =>
        (b.onclick = () => {
          const ok = Number(b.dataset.wa) === q.answer;
          finish(ok);
          $$('[data-wa]', sheet).forEach((x) => {
            x.disabled = true;
            if (Number(x.dataset.wa) === q.answer) x.classList.remove('sub');
          });
          $('#wq-a', sheet).innerHTML = answerCard(ok);
          $('#wq-next', sheet).onclick = next;
        })
    );
  };
  next();
}

function renderWords(v) {
  const list = [...S.words].sort((a, b) => b.created - a.created);
  const due = dueWords().length;
  const learned = S.words.filter((w) => (w.srs?.level || 0) >= 4).length;
  const pendingQs = S.readQs.filter((x) => !x.answered);
  v.innerHTML = `
    <div class="card${due ? ' good' : ''}">
      <h2>今日の復習 <span>${due}語</span></h2>
      <button class="btn wide" data-quiz ${due ? '' : 'disabled'}>${due ? '復習クイズを始める' : '今日の復習は終わりました'}</button>
      <p class="muted" style="margin:8px 0 0">手帳 ${S.words.length}語 ・ 定着（4回以上連続で正解）${learned}語</p>
    </div>
    ${pendingQs.length ? `<div class="card"><h2>まだ解いていない内容クイズ <span>${pendingQs.length}</span></h2>${pendingQs.map((x) => `<button class="btn sub wide" style="margin-bottom:6px" data-rq="${x.id}">${jpDate(x.date)} ${esc(bookOf(x.bookId)?.title || '')}</button>`).join('')}</div>` : ''}
    <div class="card">
      <h2>ページから取り込む</h2>
      <div class="row"><button class="btn sub grow" data-cap="en">📷 洋書</button><button class="btn sub grow" data-cap="ja">📷 日本語の本</button></div>
      <button class="btn ghost wide" data-add style="margin-top:8px">＋ 手で追加</button>
    </div>
    <div class="card">${
      list.length
        ? list
            .map(
              (w) => `<div class="list-item" data-open="${w.id}"><b>${esc(w.word)}</b> <span class="muted">${w.lang === 'en' ? '英語' : '日本語'}${w.srs ? ` ・次 ${jpDate(w.srs.due)}` : ''}</span>
              <div class="meta">${esc(w.meaning || '')}${w.source ? ` ／ ${esc(w.source)}` : ''}</div></div>`
            )
            .join('')
        : '<p class="muted">まだありません。</p>'
    }</div>`;
  $('[data-quiz]', v).onclick = openQuizMenu;
  $('[data-add]', v).onclick = () => openWord(null);
  $$('[data-cap]', v).forEach((b) => (b.onclick = () => openPageCapture(b.dataset.cap)));
  $$('[data-rq]', v).forEach((b) => (b.onclick = () => openReadQuiz(b.dataset.rq)));
  $$('[data-open]', v).forEach((el) => (el.onclick = () => openWord(el.dataset.open)));
}

function openWord(id) {
  const existing = id ? S.words.find((w) => w.id === id) : null;
  const w = existing ? structuredClone(existing) : { id: uid(), created: Date.now(), word: '', meaning: '', source: '', lang: 'en', srs: { level: 0, due: addDays(today(), 1) } };
  const sheet = openSheet(existing ? '言葉' : '言葉を追加', `
    ${choicesHTML('lang', [['en', '英語'], ['ja', '日本語']], w.lang)}
    <label class="field"><span>言葉</span><input type="text" id="wd-word" value="${esc(w.word)}"></label>
    <label class="field"><span>読み・発音</span><input type="text" id="wd-read" value="${esc(w.reading || '')}"></label>
    <label class="field"><span>意味</span><textarea id="wd-mean">${esc(w.meaning)}</textarea></label>
    <label class="field"><span>英語での意味</span><input type="text" id="wd-en" value="${esc(w.meaningEn || '')}"></label>
    <label class="field"><span>出てきた文</span><textarea id="wd-sent">${esc(w.sentence || '')}</textarea></label>
    <label class="field"><span>メモ</span><input type="text" id="wd-note" value="${esc(w.note || '')}"></label>
    <label class="field"><span>出てきた本</span><select id="wd-src"><option value="">（なし）</option>${S.books.map((b) => `<option ${w.source === b.title ? 'selected' : ''}>${esc(b.title)}</option>`).join('')}</select></label>
    ${existing?.stats ? `<p class="muted">正解${existing.stats.right}回・間違い${existing.stats.wrong}回・次の復習 ${jpDate(existing.srs.due)}</p>` : ''}
    <div class="row"><button class="btn grow" id="wd-save">保存</button>${existing ? '<button class="btn ghost" id="wd-del">削除</button>' : ''}</div>`);
  bindChoices(sheet, 'lang', () => {});
  $('#wd-save', sheet).onclick = () => {
    w.word = $('#wd-word', sheet).value.trim();
    if (!w.word) return toast('言葉を入れてください');
    w.reading = $('#wd-read', sheet).value.trim();
    w.meaning = $('#wd-mean', sheet).value;
    w.meaningEn = $('#wd-en', sheet).value.trim();
    w.sentence = $('#wd-sent', sheet).value.trim();
    w.note = $('#wd-note', sheet).value.trim();
    w.source = $('#wd-src', sheet).value;
    w.lang = picked(sheet, 'lang') || 'en';
    const i = S.words.findIndex((x) => x.id === w.id);
    if (i >= 0) S.words[i] = w;
    else S.words.push(w);
    save('words');
    closeSheet();
    render();
  };
  $('#wd-del', sheet)?.addEventListener('click', () => {
    if (!confirm('この言葉を手帳から消しますか？')) return;
    S.words = S.words.filter((x) => x.id !== w.id);
    save('words');
    closeSheet();
    render();
  });
}

/* ========== 文献（雑誌の記事・論文） ========== */
// 写真で登録し、5段階評価と読後のコメントを残す。参考文献からたどった文献は「孫引き」としてつなげる。
const PAPER_KINDS = ['雑誌の記事', '英語論文', '日本語論文', '書籍', 'セミナー資料'];
const PAPER_STATUS = [['want', '読む予定'], ['get', '取り寄せ中'], ['printed', '印刷済み'], ['done', '読了']];
const PAPER_TAGS = ['もう一度読む', '臨床にすぐ活かせる', '発表・講演の材料', 'あまり参考にならなかった', 'つまらなかった'];
const PAPER_THEMES = ['審美補綴', '接着修復', 'フルマウス', 'ワイヤー矯正', 'マウスピース矯正', '小児矯正', 'インプラント', '再生療法', '軟組織マネジメント', '歯周治療', '歯内療法', '咬合・顎関節', '義歯', '口腔外科', '予防・う蝕', 'デジタル機器', '経営', 'スタッフ'];
let genreSpan = 'year'; // ジャンルのかたより：'3m'＝直近3か月、'year'＝今年、'all'＝これまで

// 文献のジャンル（テーマ）のかたよりを、棒グラフと表で見る
function paperGenreHTML() {
  const t = today();
  const from = genreSpan === '3m' ? addDays(t, -91) : genreSpan === 'year' ? t.slice(0, 4) + '-01-01' : '';
  const done = S.papers.filter((p) => p.status === 'done' && (!from || (p.readOn || '') >= from));
  const todo = S.papers.filter((p) => p.status !== 'done');
  const rows = PAPER_THEMES.map((th) => {
    const has = (p) => (p.themes || []).includes(th);
    const allDone = S.papers.filter((p) => p.status === 'done' && has(p));
    const last = allDone.map((p) => p.readOn || '').filter(Boolean).sort().pop() || '';
    return { th, n: done.filter(has).length, todo: todo.filter(has).length, last };
  });
  const none = done.filter((p) => !(p.themes || []).length).length;
  const noneAll = S.papers.filter((p) => !(p.themes || []).length).length;
  const total = rows.reduce((a, r) => a + r.n, 0);
  const max = Math.max(1, ...rows.map((r) => r.n));
  const avg = total / PAPER_THEMES.length;
  const sorted = [...rows].sort((a, b) => b.n - a.n || b.todo - a.todo);
  const zero = rows.filter((r) => !r.n);
  const top = sorted[0];
  const spanLabel = genreSpan === '3m' ? '直近3か月' : genreSpan === 'year' ? '今年' : 'これまで';
  const ago = (d) => (d ? `${Math.max(0, daysBetween(d, t))}日前` : 'まだ');
  return `<div class="card"><h2>ジャンルのかたより <span class="small">${spanLabel}に読んだ文献</span></h2>
    ${choicesHTML('gspan', [['3m', '直近3か月'], ['year', '今年'], ['all', 'これまで']], genreSpan)}
    ${total ? `<p class="small" style="margin:8px 0 4px">${top && top.n > avg * 2 && total >= 5 ? `いちばん多いのは<b>${esc(top.th)}</b>（${Math.round((top.n / total) * 100)}%）。` : ''}${zero.length ? `${spanLabel}まだ読んでいないジャンルが<b>${zero.length}</b>あります。` : 'すべてのジャンルを読めています。'}</p>` : `<p class="muted" style="margin:8px 0 0">${spanLabel}に読み終えた文献で、ジャンルが付いたものがまだありません。</p>`}
    <div class="g-bars">${sorted
      .map((r) => `<div class="g-row${r.n ? '' : ' zero'}" data-gtheme="${esc(r.th)}"><span class="g-name">${esc(r.th)}</span><span class="g-bar"><i style="width:${(r.n / max) * 100}%"></i>${r.todo ? `<s style="left:${(r.n / max) * 100}%;width:${Math.min(100 - (r.n / max) * 100, (r.todo / max) * 100)}%"></s>` : ''}</span><b>${r.n}</b></div>`)
      .join('')}</div>
    <div class="row small" style="gap:12px;margin-top:6px"><span><i class="lg" style="background:#7b4fb0"></i>読んだ</span><span><i class="lg" style="background:#e4d8f1"></i>読む予定（積んである）</span></div>
    <table class="biz-t g-t"><tr><th>ジャンル</th><th>読んだ</th><th>割合</th><th>読む予定</th><th>最後に読んだ</th></tr>
      ${sorted.map((r) => `<tr data-gtheme="${esc(r.th)}"${r.n ? '' : ' class="zero"'}><td>${esc(r.th)}</td><td>${r.n}</td><td>${total ? Math.round((r.n / total) * 100) + '%' : '-'}</td><td>${r.todo || '-'}</td><td>${ago(r.last)}</td></tr>`).join('')}
      ${none ? `<tr><td class="muted">ジャンルなし</td><td>${none}</td><td>-</td><td>-</td><td>-</td></tr>` : ''}
    </table>
    <p class="muted" style="margin:6px 0 0">1つの文献に2つのジャンルが付いていれば両方に数えます。ジャンルを押すと、そのジャンルの文献だけを下に出します。灰色はまだ読んでいないジャンルです。</p>
    ${noneAll ? `<button class="btn sub wide" data-gfix style="margin-top:8px">🏷 ジャンルが付いていない文献にジャンルを付ける（${noneAll}件）</button>` : ''}
  </div>`;
}

// ジャンルが付いていない文献に、まとめてジャンルを付ける
function openGenreFix() {
  const list = S.papers.filter((p) => !(p.themes || []).length).sort((a, b) => (b.readOn || '') < (a.readOn || '') ? -1 : 1);
  const sheet = openSheet('ジャンルを付ける', `<p class="small">当てはまるものを押してください（いくつでも）。押さなかった文献はそのままです。</p>
    ${list.map((p) => `<div class="list-item"><b>${esc(p.title || '（題名なし）')}</b><div class="meta">${esc([p.authors, p.journal, p.year].filter(Boolean).join(' ・ '))}</div>${String(p.comment || '').trim() ? `<div class="small muted">💬 ${esc(p.comment.slice(0, 60))}${p.comment.length > 60 ? '…' : ''}</div>` : ''}${multiHTML('gf-' + p.id, PAPER_THEMES, [])}</div>`).join('')}
    <button class="btn wide" id="gf-save">保存</button>`);
  $('#gf-save', sheet).onclick = () => {
    let n = 0;
    list.forEach((p) => {
      const th = readMulti(sheet, 'gf-' + p.id);
      if (th.length) {
        p.themes = th;
        n++;
      }
    });
    save('papers');
    closeSheet();
    toast(`${n}件にジャンルを付けました`);
    render();
  };
}
let paperFilter = 'all';
let paperLabel = '';
let paperTheme = '';
let paperQuery = '';
let paperComOpen = false; // 一覧のコメントを全部ひらくか（ふだんは3行まで）
// 一覧にパッと出す、読後のコメント（音声で入れたもの）
function paperComHTML(p) {
  const c = String(p.comment || '').trim();
  const f = String(p.feedback || '').trim();
  if (!c && !f) return '';
  return `<div class="p-com${paperComOpen ? ' open' : ''}"><div class="p-in">${c ? `💬 ${esc(c).replace(/\n/g, '<br>')}` : ''}${f ? `<div class="p-fb">🔁 ${esc(f).replace(/\n/g, '<br>')}</div>` : ''}</div></div>`;
}
const stars = (n) => (n ? '★'.repeat(n) + '☆'.repeat(5 - n) : '');

// 「臨床にすぐ活かせる」を付けて読み終えた文献は、1週間後に「試しましたか？」と聞く
function paperTryAsks() {
  const t = today();
  return S.papers.filter((p) => p.status === 'done' && (p.tags || []).includes('臨床にすぐ活かせる') && !p.tried && (p.askOn || addDays(p.readOn || t, 7)) <= t);
}

const PAPER_PROMPT = `この写真は、歯科の文献（雑誌の記事・論文・書籍など）の表紙か最初のページです。書誌情報を読み取って、次の形のJSONだけを \`\`\`json のコードブロック1つで出してください。分からない項目は空文字にしてください。要約はいりません。
{"paper":{"title":"","authors":"","journal":"","year":"","kind":"雑誌の記事／英語論文／日本語論文／書籍／セミナー資料のどれか","lang":"en か ja","themes":["次から当てはまるもの：${PAPER_THEMES.join('、')}"]}}`;

function parsePaperReply(text) {
  const block = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = block ? block[1] : text;
  const a = body.indexOf('{');
  const b = body.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('nojson');
  const d = JSON.parse(body.slice(a, b + 1));
  return d.paper || d;
}

// 何枚かの写真をまとめて読み取って、一度に登録する（読んだものは「読了」として数える）
const PAPER_BATCH_PROMPT = `この写真（何枚か）は、歯科の文献（雑誌の記事・論文・書籍など）の表紙か最初のページです。1件ずつ書誌情報を読み取って、JSONの配列だけを \`\`\`json のコードブロック1つで出してください。同じ文献が何枚かに写っていたら1件にまとめてください。分からない項目は空文字。要約はいりません。
[{"title":"","authors":"","journal":"","year":"","kind":"雑誌の記事／英語論文／日本語論文／書籍／セミナー資料のどれか","lang":"en か ja","themes":["次から当てはまるもの：${PAPER_THEMES.join('、')}"]}]`;
function parsePaperBatch(text) {
  const block = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = block ? block[1] : text;
  const a = body.indexOf('[');
  const b = body.lastIndexOf(']');
  if (a < 0 || b <= a) {
    const one = parsePaperReply(text);
    return [one];
  }
  return JSON.parse(body.slice(a, b + 1)).map((d) => d.paper || d);
}
function openPaperBatch() {
  let rows = [];
  let readDate = today();
  const draw = () => {
    const sheet = openSheet('写真からまとめて登録', `
      <div class="card">
        <p class="muted" style="margin:0 0 8px">読んだ文献の表紙や1ページ目を何枚か撮っておき、① を押してClaudeのアプリに写真をまとめて送ります。返事のコード欄をコピーして ② を押すと、一度に登録できます。</p>
        <div class="row"><button type="button" class="btn sub grow" id="pb-copy">① 頼む文章をコピー</button><button type="button" class="btn grow" id="pb-paste">② 貼り付ける</button></div>
      </div>
      ${
        rows.length
          ? `<div class="row" style="justify-content:space-between;align-items:center"><h3 style="margin:0">${rows.length}件</h3><label class="small">読んだ日 <input type="date" id="pb-date" value="${readDate}"></label></div>
        ${rows
          .map(
            (r, i) => `<div class="exercise">
          <input type="text" data-pbt="${i}" value="${esc(r.title)}" placeholder="題名">
          <p class="small muted" style="margin:4px 0">${esc([r.authors, r.journal, r.year].filter(Boolean).join(' ・ '))}${(r.themes || []).length ? ` ／ ${esc(r.themes.join('、'))}` : ''}</p>
          <div class="row" style="gap:6px">${PAPER_STATUS.map(([k, l]) => `<button type="button" class="choice sm${r.status === k ? ' on' : ''}" data-pbs="${i}" data-v="${k}">${l}</button>`).join('')}<button type="button" class="choice sm" data-pbx="${i}">登録しない</button></div>
        </div>`
          )
          .join('')}
        <button class="btn wide" id="pb-save" style="margin-top:8px">${rows.length}件を登録（読了 ${rows.filter((r) => r.status === 'done').length}件）</button>`
          : ''
      }`);
    const keep = () => {
      $$('[data-pbt]', sheet).forEach((el) => (rows[el.dataset.pbt].title = el.value));
      if ($('#pb-date', sheet)) readDate = $('#pb-date', sheet).value || today();
    };
    $('#pb-copy', sheet).onclick = async () => {
      try {
        await navigator.clipboard.writeText(PAPER_BATCH_PROMPT);
        toast('コピーしました。Claudeのアプリに写真と一緒に貼り付けてください', 4000);
      } catch {
        toast('自動でコピーできませんでした', 3000);
      }
    };
    $('#pb-paste', sheet).onclick = async () => {
      let text = '';
      try {
        text = await navigator.clipboard.readText();
      } catch {
        text = prompt('Claudeの返事を貼り付けてください') || '';
      }
      try {
        keep();
        const got = parsePaperBatch(text).map((d) => ({
          title: String(d.title || ''),
          authors: String(d.authors || ''),
          journal: String(d.journal || ''),
          year: String(d.year || ''),
          kind: PAPER_KINDS.includes(d.kind) ? d.kind : '雑誌の記事',
          lang: d.lang === 'en' ? 'en' : 'ja',
          themes: (Array.isArray(d.themes) ? d.themes : []).filter((x) => PAPER_THEMES.includes(x)),
          status: 'done',
        }));
        if (!got.length) return toast('文献が見つかりませんでした');
        rows = [...rows, ...got];
        draw();
      } catch {
        toast('まとめの部分が見つかりませんでした。返事の最後のコード欄をコピーしてください', 5000);
      }
    };
    $$('[data-pbs]', sheet).forEach((b) => (b.onclick = () => {
      keep();
      rows[b.dataset.pbs].status = b.dataset.v;
      draw();
    }));
    $$('[data-pbx]', sheet).forEach((b) => (b.onclick = () => {
      keep();
      rows.splice(Number(b.dataset.pbx), 1);
      draw();
    }));
    $('#pb-save', sheet)?.addEventListener('click', () => {
      keep();
      const now = Date.now();
      rows.forEach((r, i) => {
        S.papers.push({ id: uid(), created: now + i, title: r.title, authors: r.authors, journal: r.journal, year: r.year, kind: r.kind, lang: r.lang, themes: r.themes, status: r.status, rating: 0, tags: [], comment: '', readOn: r.status === 'done' ? readDate : '', minutes: '', parent: null, photos: [] });
      });
      save('papers');
      const nDone = rows.filter((r) => r.status === 'done').length;
      closeSheet();
      toast(`${rows.length}件を登録しました（読了${nDone}件）。今月の読了は${S.papers.filter((x) => x.status === 'done' && monthKey(x.readOn || '') === monthKey(today())).length}件です`, 4000);
      render();
    });
  };
  draw();
}
function paperStatsHTML() {
  const t = today();
  const done = S.papers.filter((p) => p.status === 'done' && p.readOn);
  const yr = t.slice(0, 4);
  const ms = t.slice(0, 8) + '01';
  const months = [...Array(12)].map((_, i) => {
    const d = parseYmd(ms);
    d.setMonth(d.getMonth() - (11 - i));
    return ymd(d).slice(0, 7);
  });
  const per = months.map((m) => done.filter((p) => monthKey(p.readOn) === m).length);
  const max = Math.max(1, ...per);
  return `<div class="stats" style="grid-template-columns:repeat(3,1fr);margin-top:8px">
      <div class="stat"><div class="v">${done.filter((p) => p.readOn.startsWith(yr)).length}件</div><div class="l">今年読んだ</div></div>
      <div class="stat"><div class="v">${done.filter((p) => p.readOn >= weekStart(t)).length}件</div><div class="l">今週</div></div>
      <div class="stat"><div class="v">${S.papers.filter((p) => p.status === 'done').length}件</div><div class="l">これまで</div></div>
    </div>
    <h3>週ごとに読んだ件数</h3>
    ${weekBarsHTML((a, b) => done.filter((p) => p.readOn >= a && p.readOn <= b).length)}
    ${WEEK_NOTE}
    <h3>月ごとに読んだ件数</h3>
    <div class="dbars" style="grid-template-columns:repeat(12,1fr);height:100px">${months
      .map((m, i) => `<div class="dbar${m === t.slice(0, 7) ? ' today' : ''}"><span class="n">${per[i] || ''}</span><i style="height:${(per[i] / max) * 60}px"></i><span class="d">${Number(m.slice(5))}月</span></div>`)
      .join('')}</div>`;
}

// 文献をまたいで図・表を見返す。写真は文献ごとの p.photos（{id,label,date,memo}）
let figLabel = '';
let figUse = '';
function allFigs() {
  const out = [];
  S.papers.forEach((p) => (p.photos || []).forEach((ph) => ph.label !== '表紙' && out.push({ ...ph, paper: p })));
  return out.sort((a, b) => ((a.paper.readOn || a.date) < (b.paper.readOn || b.date) ? 1 : -1));
}
function figsHTML(q) {
  const figs = allFigs()
    .filter((f) => !paperTheme || (f.paper.themes || []).includes(paperTheme))
    .filter((f) => !figLabel || f.label === figLabel)
    .filter((f) => !figUse || (figUse === 'star' ? (f.rating || 0) >= 4 : f.use === figUse))
    .filter((f) => !q || JSON.stringify([f.memo, f.feedback, f.label, f.paper.title, f.paper.authors, f.paper.journal, f.paper.comment, f.paper.themes, f.paper.tags]).toLowerCase().includes(q));
  const counts = {};
  allFigs().forEach((f) => (counts[f.label] = (counts[f.label] || 0) + 1));
  return `<div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:8px"><button type="button" class="choice sm${figLabel ? '' : ' on'}" data-figlabel="">すべて</button>${PAPER_PHOTO_LABELS.filter((l) => counts[l]).map((l) => `<button type="button" class="choice sm${figLabel === l ? ' on' : ''}" data-figlabel="${l}">${l} ${counts[l]}</button>`).join('')}</div>
    ${figsDue().length ? `<button class="btn wide" data-figreview style="margin-bottom:8px">🧠 今日のおさらい ${figsDue().length}枚</button>` : ''}
    <div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:8px">${[['', 'ぜんぶ'], ['star', '★4以上'], ['done', '✅ 取り入れた'], ['try', '🔜 試したい']].map(([k, l]) => `<button type="button" class="choice sm${figUse === k ? ' on' : ''}" data-figuse="${k}">${l}</button>`).join('')}</div>
    <div class="card">${
      figs.length
        ? `<p class="muted" style="margin:0 0 8px">${figs.length}枚。押すと大きく見られて、メモを直したり元の文献を開いたりできます。</p><div class="fig-grid">${figs
            .map((f) => `<button type="button" class="fig" data-fig="${f.id}" data-figp="${f.paper.id}"><img alt="">${f.rating || f.use ? `<em>${f.rating ? '★'.repeat(f.rating) : ''}${f.use ? ` ${CLINIC_USE.find((u) => u[0] === f.use)[1].split(' ')[0]}` : ''}</em>` : ''}<b>${esc(f.label)}${f.memo ? `：${esc(f.memo.split('\n')[0].slice(0, 30))}` : ''}</b><span>${esc((f.paper.title || '（題名なし）').slice(0, 28))}${f.paper.year ? `（${esc(f.paper.year)}）` : ''}${figTarget(f) ? `<br>🧠 次のおさらい ${jpDate(figDueDate(f))}` : ''}</span></button>`)
            .join('')}</div>`
        : `<p class="muted">${allFigs().length ? '条件に合う図・表がありません。' : 'まだありません。文献を開いて、写真の「種類」で「図」や「表」を選んでから📷を押すと、ここに集まります。'}</p>`
    }</div>`;
}

/* ---------- 図・表のおさらい（エビングハウスの忘却曲線：1→3→7→14→30→60→120→240日） ---------- */
// 写真ごとに rvStep（何回目）・rvDue（次の日）・rvLast を持つ。メモか星3以上か「臨床で」を付けた図・表が対象（星1〜2と「取り入れない」は出さない）
const FIG_STEPS = [1, 3, 7, 14, 30, 60, 120, 240];
const figTarget = (f) => (f.memo || (f.rating || 0) >= 3 || f.use === 'try' || f.use === 'done') && !((f.rating || 0) && f.rating <= 2) && f.use !== 'no';
const figDueDate = (f) => f.rvDue || addDays(f.date, 1);
function figsDue() {
  const t = today();
  return allFigs().filter((f) => figTarget(f) && figDueDate(f) <= t);
}
function setFigReview(paperId, photoId, fields) {
  const pa = S.papers.find((x) => x.id === paperId);
  if (!pa) return;
  pa.photos = (pa.photos || []).map((x) => (x.id === photoId ? { ...x, ...fields } : x));
  save('papers');
}
function openFigReview() {
  const list = figsDue().sort((a, b) => (figDueDate(a) < figDueDate(b) ? -1 : 1));
  let i = 0;
  let done = 0;
  const step = async () => {
    if (i >= list.length) {
      closeSheet();
      toast(`おさらい完了！${done}枚`);
      render();
      return;
    }
    const f = list[i];
    const n = f.rvStep || 0;
    const sheet = openSheet(`図・表のおさらい ${i + 1}/${list.length}`, `
      <div class="small muted" style="margin-bottom:4px">📄 ${esc(f.paper.title || '（題名なし）')}${f.paper.year ? `（${esc(f.paper.year)}）` : ''}　${n ? `${n}回目のおさらい` : 'はじめてのおさらい'}</div>
      <img id="fr-img" alt="" style="width:100%;max-height:52vh;object-fit:contain;background:#000;border-radius:10px">
      <p class="small" style="margin:8px 0 4px">${esc(f.label)}${f.rating ? `　<span style="color:#f5b301">${'★'.repeat(f.rating)}</span>` : ''}${f.use ? `　${esc(CLINIC_USE.find((u) => u[0] === f.use)[1])}` : ''}</p>
      <div id="fr-hide"><p class="muted" style="margin:0 0 8px">何の図か、どんな数字だったか、思い出してから押してください。</p><button class="btn sub wide" id="fr-show">メモを見る</button></div>
      <div id="fr-body" hidden>
        <div class="card" style="margin:6px 0"><p style="margin:0;white-space:pre-wrap;line-height:1.7">${esc(f.memo || '（メモなし）')}</p></div>
        <h3>臨床で</h3>${choicesHTML('fr-use', CLINIC_USE, f.use || '')}
        <label class="field"><span>臨床でのフィードバック（やってみてどうだったか）</span><textarea id="fr-fb" rows="4" style="min-height:96px">${esc(f.feedback || '')}</textarea></label>
        <div class="row" style="gap:8px">
          <button class="btn grow" data-fr="ok">覚えていた<br><span class="small" style="font-weight:400">次は${FIG_STEPS[Math.min(n + 1, FIG_STEPS.length - 1)]}日後</span></button>
          <button class="btn sub grow" data-fr="ng">忘れていた<br><span class="small" style="font-weight:400">明日もう一度</span></button>
        </div>
      </div>
      <button class="btn ghost wide" data-fr="skip" style="margin-top:8px">今日はここまで</button>`);
    const rec = await photoGet(f.id);
    if (rec) $('#fr-img', sheet).src = URL.createObjectURL(rec.blob);
    bindChoices(sheet, 'fr-use', () => {});
    $('#fr-show', sheet).onclick = () => {
      $('#fr-hide', sheet).hidden = true;
      $('#fr-body', sheet).hidden = false;
    };
    $$('[data-fr]', sheet).forEach((b) => (b.onclick = () => {
      const k = b.dataset.fr;
      if (k === 'skip') {
        closeSheet();
        render();
        return;
      }
      const ns = k === 'ok' ? Math.min(n + 1, FIG_STEPS.length - 1) : 0;
      const use = $('#fr-body', sheet).hidden ? f.use || '' : picked(sheet, 'fr-use') || '';
      setFigReview(f.paper.id, f.id, { rvStep: ns, rvDue: addDays(today(), FIG_STEPS[k === 'ok' ? ns : 0]), rvLast: today(), use, feedback: $('#fr-fb', sheet).value.trim() });
      done++;
      i++;
      step();
    }));
  };
  step();
}

/* ---------- 原著へのリンク・自分のタグ・参考文献のストック ---------- */
// p.pmid / p.doi があればそこへ、なければ題名で PubMed を探すリンク。p.labels は自分で作るタグ（S.settings.paperLabels）
const paperLabels = () => [...new Set([...(S.settings.paperLabels || []), ...S.papers.flatMap((x) => x.labels || [])])];
function paperLinks(p) {
  const L = [];
  const q = encodeURIComponent([p.title, (p.authors || '').split(/[,，、]/)[0]].filter(Boolean).join(' '));
  if (p.pmid) L.push([`https://pubmed.ncbi.nlm.nih.gov/${encodeURIComponent(p.pmid)}/`, 'PubMed']);
  if (p.doi) L.push([`https://doi.org/${p.doi.replace(/^https?:\/\/(dx\.)?doi\.org\//, '')}`, '出版社（DOI）']);
  if (!p.pmid && p.title) L.push([`https://pubmed.ncbi.nlm.nih.gov/?term=${q}`, 'PubMedで探す']);
  if (p.title) L.push([`https://scholar.google.com/scholar?q=${q}`, 'Google Scholar']);
  return L;
}
const paperLinksHTML = (p) => {
  const L = paperLinks(p);
  return L.length ? `<div class="row" style="gap:6px;flex-wrap:wrap">${L.map(([u, l]) => `<a class="btn sub sm" style="text-decoration:none" href="${esc(u)}" target="_blank" rel="noopener">🔗 ${esc(l)}</a>`).join('')}</div>` : '';
};
const REF_PROMPT = `この写真は、論文や記事の「参考文献」のリストです。1件ずつ読み取って、JSONの配列だけを \`\`\`json のコードブロック1つで出してください。
各項目のキー：
- no：文献の番号
- title：論文の題名（原文のまま）
- authors：著者（原文のまま）
- journal：雑誌名
- year：年
- volume：巻(号)
- pages：ページ
- pmid：PubMedの番号（調べて分かれば。分からなければ空）
- doi：DOI（分かれば。分からなければ空）
- lang：en か ja
読み取れないキーは空文字にしてください。`;
/* ---------- 参考文献の出典（どこに載っていた参考文献か）：親の文献 or 書いた名前（例：辻翔太先生・雑誌の切り抜き） ---------- */
const refSrcNames = () => [...new Set(S.papers.map((x) => x.srcName).filter(Boolean))];
function refSrcOf(p) {
  const par = p.parent ? S.papers.find((x) => x.id === p.parent) : null;
  if (par) return { key: 'p:' + par.id, name: par.title || '（題名なし）', paper: par };
  if (p.srcName) return { key: 's:' + p.srcName, name: p.srcName };
  return null;
}
function refGroupsHTML(list) {
  const groups = new Map();
  list.forEach((p) => {
    const src = refSrcOf(p) || { key: 'none', name: '出典なし' };
    if (!groups.has(src.key)) groups.set(src.key, { ...src, items: [] });
    groups.get(src.key).items.push(p);
  });
  // 親の文献そのもの（参考文献を持つ文献）も、その出典のグループとして出す
  S.papers.forEach((x) => {
    const k = 'p:' + x.id;
    if (!groups.has(k) && list.some((y) => y.parent === x.id)) groups.set(k, { key: k, name: x.title, paper: x, items: [] });
  });
  const arr = [...groups.values()].sort((a, b) => (a.key === 'none') - (b.key === 'none') || Math.max(...b.items.map((x) => x.created || 0)) - Math.max(...a.items.map((x) => x.created || 0)));
  if (!arr.length) return '<div class="card"><p class="muted">まだありません</p></div>';
  return arr
    .map((g) => {
      const done = g.items.filter((x) => x.status === 'done').length;
      return `<div class="card ref-group">
      <div class="ref-src" ${g.paper ? `data-paper="${g.paper.id}"` : ''}><span class="ref-src-ic">${g.paper ? '📄' : g.key === 'none' ? '❔' : '📰'}</span><div class="grow"><div class="small muted">出典</div><b>${esc(g.name)}</b><div class="small muted">参考文献 ${g.items.length}件 ・ 読了 ${done}件</div></div></div>
      ${g.items
        .map(
          (p) => `<div class="list-item ref-item" data-paper="${p.id}"><b>${esc(p.title || '（題名なし）')}</b>
          <div class="meta">${esc([p.authors, p.journal, p.year].filter(Boolean).join(' ・ '))}</div>
          <div class="meta">${esc(PAPER_STATUS.find((s) => s[0] === p.status)?.[1] || '')}${(p.labels || []).length ? ` ・ 🏷 ${esc(p.labels.map((l) => '#' + l).join(' '))}` : ''}${p.pmid || p.doi ? ` ・ <a href="${esc(paperLinks(p)[0][0])}" target="_blank" rel="noopener" data-stop>🔗 原著</a>` : ''}</div>${paperComHTML(p)}${paperChecksHTML(p)}</div>`
        )
        .join('')}
      ${g.key !== 'none' ? `<button class="btn ghost sm" data-refmore="${esc(g.key)}" style="margin-top:6px">＋ この出典の参考文献を追加</button>` : ''}
    </div>`;
    })
    .join('');
}

function openRefImport(parentId, srcName = '') {
  const parent = parentId ? S.papers.find((x) => x.id === parentId) : null;
  let rows = [];
  let labels = [];
  let src = srcName;
  const draw = () => {
    const all = paperLabels();
    const sheet = openSheet('参考文献を写真から登録', `
      ${parent ? `<p class="small">📄 出典：「${esc(parent.title)}」の参考文献として登録します</p>` : `<label class="field"><span>📰 出典（どこに載っていた参考文献？）</span><input type="text" id="rf-src" list="rf-srcs" value="${esc(src)}" placeholder="例：辻翔太先生・雑誌の切り抜き（QDT 2025年5月号）"></label><datalist id="rf-srcs">${refSrcNames().map((x) => `<option value="${esc(x)}">`).join('')}</datalist>`}
      <div class="card">
        <p class="muted" style="margin:0 0 8px">参考文献のページを撮って、① を押してClaudeのアプリに写真と一緒に送ります。返事のコード欄をコピーして ② を押すと、一覧になります。PubMedの番号が分かったものは、原著に直接飛べます。</p>
        <div class="row"><button type="button" class="btn sub grow" id="rf-copy">① 頼む文章をコピー</button><button type="button" class="btn grow" id="rf-paste">② 貼り付ける</button></div>
      </div>
      ${
        rows.length
          ? `<h3>登録する文献（${rows.length}件）</h3>${rows
              .map(
                (r, i) => `<div class="exercise"><label class="row" style="gap:8px;align-items:flex-start"><input type="checkbox" data-rf="${i}" ${r.on ? 'checked' : ''} style="width:22px;height:22px;margin-top:4px;accent-color:var(--accent)">
                <span class="grow"><b>${r.no ? `${esc(r.no)}. ` : ''}${esc(r.title)}</b><span class="small muted" style="display:block">${esc([r.authors, r.journal, r.year].filter(Boolean).join(' ・ '))}${r.pmid ? ` ・ PMID ${esc(r.pmid)}` : ''}${r.dup ? ' ・ ⚠ 登録済み' : ''}</span></span></label></div>`
              )
              .join('')}
            <h3>タグ（いくつでも）</h3>
            <div class="choices" data-multi="rf-lab">${all.map((l) => `<button type="button" class="choice${labels.includes(l) ? ' on' : ''}" data-v="${esc(l)}">${esc(l)}</button>`).join('')}</div>
            <div class="row" style="gap:8px;margin-top:6px"><input type="text" id="rf-newlab" class="grow" placeholder="新しいタグ（例：ジルコニア、接着）"><button type="button" class="btn sub sm" id="rf-addlab">追加</button></div>
            <h3>テーマ</h3>${multiHTML('rf-theme', PAPER_THEMES, parent ? parent.themes || [] : [])}
            <button class="btn wide" id="rf-save" style="margin-top:10px">チェックした文献を「読む予定」に登録</button>`
          : ''
      }`);
    const keep = () => {
      if ($('#rf-src', sheet)) src = $('#rf-src', sheet).value.trim();
      $$('[data-rf]', sheet).forEach((el) => (rows[el.dataset.rf].on = el.checked));
      if ($('[data-multi="rf-lab"]', sheet)) labels = readMulti(sheet, 'rf-lab');
    };
    $('#rf-copy', sheet).onclick = async () => {
      try {
        await navigator.clipboard.writeText(REF_PROMPT);
        toast('コピーしました。Claudeのアプリに写真と一緒に貼り付けてください', 4000);
      } catch {
        toast('自動でコピーできませんでした', 3000);
      }
    };
    $('#rf-paste', sheet).onclick = async () => {
      let text = '';
      try {
        text = await navigator.clipboard.readText();
      } catch {
        text = prompt('Claudeの返事を貼り付けてください') || '';
      }
      if (/コードブロック1つで出してください/.test(text)) return toast('コピーされているのは頼む文章のままです。Claudeの返事のコード欄をコピーしてから押してください', 6000);
      try {
        keep();
        const block = text.match(/```(?:json)?\s*([\s\S]*?)```/);
        const body = block ? block[1] : text;
        const arr = JSON.parse(body.slice(body.indexOf('['), body.lastIndexOf(']') + 1));
        const norm = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9ぁ-んァ-ン一-龥]/g, '');
        const got = arr
          .map((x) => ({ no: String(x.no || ''), title: String(x.title || '').trim(), authors: String(x.authors || '').trim(), journal: String(x.journal || '').trim(), year: String(x.year || '').trim(), volume: String(x.volume || ''), pages: String(x.pages || ''), pmid: String(x.pmid || '').replace(/\D/g, ''), doi: String(x.doi || '').trim(), lang: x.lang === 'ja' ? 'ja' : 'en' }))
          .filter((x) => x.title && !rows.some((r) => norm(r.title) === norm(x.title)))
          .map((x) => {
            const dup = S.papers.some((q) => (x.pmid && q.pmid === x.pmid) || norm(q.title) === norm(x.title));
            return { ...x, dup, on: !dup };
          });
        if (!got.length) return toast('新しい文献が見つかりませんでした');
        rows = [...rows, ...got];
        draw();
      } catch {
        toast('まとめの部分が見つかりませんでした。返事の最後のコード欄をコピーしてください', 5000);
      }
    };
    $('#rf-addlab', sheet)?.addEventListener('click', () => {
      keep();
      const l = $('#rf-newlab', sheet).value.trim();
      if (!l) return;
      S.settings.paperLabels = [...new Set([...(S.settings.paperLabels || []), l])];
      save('settings');
      labels = [...new Set([...labels, l])];
      draw();
    });
    $('#rf-save', sheet)?.addEventListener('click', () => {
      keep();
      const themes = readMulti(sheet, 'rf-theme');
      const now = Date.now();
      let n = 0;
      rows.forEach((r, i) => {
        if (!r.on) return;
        S.papers.push({ id: uid(), created: now + i, title: r.title, authors: r.authors, journal: [r.journal, r.volume, r.pages].filter(Boolean).join(' '), year: r.year, kind: r.lang === 'ja' ? '日本語論文' : '英語論文', lang: r.lang, themes, status: 'want', rating: 0, tags: [], labels: [...labels], comment: '', readOn: '', minutes: '', parent: parentId || null, srcName: parentId ? '' : src, fromRef: true, pmid: r.pmid, doi: r.doi, photos: [] });
        n++;
      });
      save('papers');
      closeSheet();
      toast(`${n}件を「読む予定」に登録しました`);
      render();
    });
  };
  draw();
}

/* ---------- 原著を見たら：アブストラクトを見た／フルテキストまで読んだ のチェック ---------- */
/* ---------- 無料で全文が読めるか（Europe PMC で調べる。PubMed番号かDOIがあるものだけ） ---------- */
// p.oa = { on: 調べた日, pdf: 無料PDFのURL, html: 無料の全文ページのURL }（どちらも '' なら有料）
async function oaLookup(p) {
  const id = p.pmid ? `EXT_ID:${p.pmid} AND SRC:MED` : p.doi ? `DOI:"${p.doi.replace(/^https?:\/\/(dx\.)?doi\.org\//, '')}"` : '';
  if (!id) return false;
  const res = await fetch(`https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(id)}&resultType=core&format=json`);
  if (!res.ok) throw new Error('net');
  const r = ((await res.json()).resultList || {}).result?.[0];
  let pdf = '';
  let html = '';
  if (r) {
    const urls = (r.fullTextUrlList || {}).fullTextUrl || [];
    const free = urls.filter((u) => ['OA', 'F'].includes(u.availabilityCode));
    pdf = (free.find((u) => u.documentStyle === 'pdf') || {}).url || '';
    html = (free.find((u) => u.documentStyle === 'html') || {}).url || '';
    if (r.pmcid && r.isOpenAccess === 'Y') {
      if (!pdf && r.hasPDF === 'Y') pdf = `https://europepmc.org/articles/${r.pmcid}?pdf=render`;
      if (!html) html = `https://europepmc.org/article/PMC/${r.pmcid}`;
    } else if (r.pmcid && !html && r.inEPMC === 'Y') html = `https://europepmc.org/article/PMC/${r.pmcid}`;
  }
  p.oa = { on: today(), pdf, html };
  return true;
}
let oaRunning = false;
async function oaAuto() {
  if (oaRunning || !navigator.onLine) return;
  const todo = S.papers.filter((x) => (x.pmid || x.doi) && !x.oa).slice(0, 15);
  if (!todo.length) return;
  oaRunning = true;
  let n = 0;
  for (const x of todo) {
    try {
      if (await oaLookup(x)) n++;
    } catch {
      break;
    }
  }
  oaRunning = false;
  if (n) {
    save('papers');
    if (tab === 'consult' && workTab === 'papers' && !$('.sheet')) render();
  }
}
const oaFree = (p) => p.oa && (p.oa.pdf || p.oa.html);
function paperChecksHTML(p, force = false) {
  const canFull = force || oaFree(p) || p.fullOn || p.status === 'done';
  const link = oaFree(p) ? `<a class="oa-link" href="${esc(p.oa.pdf || p.oa.html)}" target="_blank" rel="noopener" data-stop>${p.oa.pdf ? '📄 無料PDF' : '🌐 無料で全文'}</a>` : '';
  const note = !canFull && p.oa ? '<span class="small muted">全文は有料（アブストラクトまで）</span>' : '';
  const b = (k, label, on) => `<button type="button" class="pchk${on ? ' on' : ''}" data-pchk="${k}" data-pid="${p.id}">${on ? '☑' : '☐'} ${label}${on && on !== true ? `<small>${Number(on.slice(5, 7))}/${Number(on.slice(8))}</small>` : ''}</button>`;
  return `<div class="pchks">${link}${b('abs', 'アブストラクト見た', p.absOn)}${canFull ? b('full', '全文まで読んだ', p.fullOn || (p.status === 'done' && p.fromRef ? p.readOn || true : '')) : note}</div>`;
}
function bindPaperChecks(root, after) {
  $$('[data-pchk]', root).forEach((el) =>
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const x = S.papers.find((y) => y.id === el.dataset.pid);
      const t = today();
      if (el.dataset.pchk === 'abs') x.absOn = x.absOn ? '' : t;
      else if (x.fullOn || x.status === 'done') {
        x.fullOn = '';
        if (x.status === 'done') x.status = 'want';
      } else {
        x.fullOn = t;
        x.absOn = x.absOn || t;
        x.status = 'done';
        x.readOn = x.readOn || t;
      }
      save('papers');
      toast(el.dataset.pchk === 'abs' ? (x.absOn ? 'アブストラクト見た、にしました' : '外しました') : x.fullOn ? '全文まで読んだ（読了）にしました' : '外しました');
      after ? after() : render();
    })
  );
}

function renderPapers(v) {
  const t = today();
  const q = paperQuery.trim().toLowerCase();
  const list = S.papers
    .filter((p) => paperFilter === 'all' || paperFilter === 'figs' || (paperFilter === 'refs' ? p.fromRef || p.parent : paperFilter === 'done' ? p.status === 'done' : p.status !== 'done'))
    .filter((p) => !paperLabel || (p.labels || []).includes(paperLabel))
    .filter((p) => !paperTheme || (p.themes || []).includes(paperTheme))
    .filter((p) => !q || JSON.stringify([p.title, p.authors, p.journal, p.comment, p.themes, p.labels, p.pmid]).toLowerCase().includes(q))
    .sort((a, b) => (a.status === 'done' && b.status === 'done' ? (a.readOn < b.readOn ? 1 : -1) : b.created - a.created));
  const toRead = S.papers.filter((p) => p.status !== 'done').length;
  const monthDone = S.papers.filter((p) => p.status === 'done' && monthKey(p.readOn || '') === monthKey(t)).length;
  const kids = (id) => S.papers.filter((p) => p.parent === id).length;
  v.innerHTML = `
    <div class="card">
      <h2>文献</h2>
      <div class="stats"><div class="stat"><div class="v">${toRead}件</div><div class="l">読む予定・取り寄せ中</div></div><div class="stat"><div class="v">${monthDone}件</div><div class="l">今月読み終えた</div></div></div>
      ${paperStatsHTML()}
      <button class="btn wide" data-paperbatch style="margin-top:10px">📷 写真からまとめて登録</button>
      <button class="btn sub wide" data-newpaper style="margin-top:8px">＋ 1件ずつ登録する（写真）</button>
    </div>
    ${paperFilter !== 'figs' && S.papers.length ? paperGenreHTML() : ''}
    <input type="text" id="pp-q" placeholder="${paperFilter === 'figs' ? '🔍 探す（メモ、題名、テーマ）' : '🔍 探す（題名、著者、コメント）'}" value="${esc(paperQuery)}" style="margin-bottom:8px">
    <div class="subtabs">${choicesHTML('ppf', [['all', 'すべて'], ['todo', '読む予定'], ['done', '読了'], ['refs', '📚 参考文献'], ['figs', '🖼 図・表']], paperFilter)}</div>
    <div class="row" style="gap:8px;margin-bottom:10px">
      <select id="pp-theme" class="grow"><option value="">テーマ：すべて</option>${PAPER_THEMES.map((x) => `<option ${x === paperTheme ? 'selected' : ''}>${x}</option>`).join('')}</select>
      <select id="pp-label" class="grow"><option value="">タグ：すべて</option>${paperLabels().map((x) => `<option ${x === paperLabel ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>
    </div>
    ${paperFilter !== 'figs' && S.papers.some((p) => String(p.comment || p.feedback || '').trim()) ? `<div class="row small" style="justify-content:flex-end;margin:-4px 0 8px"><button class="btn ghost sm" data-comopen>${paperComOpen ? '💬 コメントを3行までにする' : '💬 コメントを全部ひらく'}</button></div>` : ''}
    ${paperFilter === 'refs' ? '<button class="btn wide" data-refimport style="margin-bottom:10px">📷 参考文献のページを撮って登録</button>' : ''}
    ${paperFilter === 'figs' ? figsHTML(q) : paperFilter === 'refs' ? refGroupsHTML(list) : `<div class="card">${
      list
        .map(
          (p) => `<div class="list-item" data-paper="${p.id}">
          <div class="row" style="justify-content:space-between;align-items:flex-start"><b class="grow">${esc(p.title || '（題名なし）')}</b><span class="small" style="color:var(--warn);white-space:nowrap">${stars(p.rating)}</span></div>
          <div class="meta">${esc([p.authors, p.journal, p.year].filter(Boolean).join(' ・ '))}</div>
          <div class="meta">${esc(PAPER_STATUS.find((s) => s[0] === p.status)?.[1] || '')}${(p.themes || []).length ? ` ・ ${esc(p.themes.join('、'))}` : ''}${kids(p.id) ? ` ・ 参考文献${kids(p.id)}件` : ''}</div>
          ${paperComHTML(p)}
          ${refSrcOf(p) ? `<div class="meta ref-from">${refSrcOf(p).paper ? '📄' : '📰'} 出典：${esc(refSrcOf(p).name)}</div>` : ''}
          ${(p.tags || []).length || (p.labels || []).length ? `<div class="meta">🏷 ${esc([...(p.labels || []).map((l) => `#${l}`), ...(p.tags || [])].join('、'))}</div>` : ''}
          ${p.pmid || p.doi ? `<div class="meta"><a href="${esc(paperLinks(p)[0][0])}" target="_blank" rel="noopener" data-stop>🔗 原著を開く</a></div>` : ''}
          ${p.fromRef || p.pmid || p.doi || p.absOn ? paperChecksHTML(p) : ''}
        </div>`
        )
        .join('') || '<p class="muted">なし</p>'
    }</div>`}`;
  $('[data-newpaper]', v).onclick = () => openPaper(null);
  $('[data-figreview]', v)?.addEventListener('click', openFigReview);
  $$('[data-figuse]', v).forEach((b) => (b.onclick = () => {
    figUse = b.dataset.figuse;
    render();
  }));
  $$('[data-figlabel]', v).forEach((b) => (b.onclick = () => {
    figLabel = b.dataset.figlabel;
    render();
  }));
  $$('[data-fig]', v).forEach(async (b) => {
    $('img', b).src = await thumbURL(b.dataset.fig);
    b.onclick = () => {
      const pa = S.papers.find((x) => x.id === b.dataset.figp);
      viewPhoto(b.dataset.fig, pa.photos || [], (list) => {
        pa.photos = list;
        save('papers');
        render();
      }, { memo: true, title: pa.title, openPaper: () => openPaper(pa.id) });
    };
  });
  $('[data-paperbatch]', v).onclick = openPaperBatch;
  bindChoices(v, 'gspan', (x) => {
    genreSpan = x || genreSpan;
    render();
  });
  $$('[data-gtheme]', v).forEach((el) => (el.onclick = () => {
    paperTheme = paperTheme === el.dataset.gtheme ? '' : el.dataset.gtheme;
    render();
    $('#pp-q')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }));
  $('[data-gfix]', v)?.addEventListener('click', openGenreFix);
  $('[data-comopen]', v)?.addEventListener('click', () => {
    paperComOpen = !paperComOpen;
    render();
  });
  $$('[data-paper]', v).forEach((el) => (el.onclick = () => openPaper(el.dataset.paper)));
  bindChoices(v, 'ppf', (x) => {
    paperFilter = x || 'all';
    render();
  });
  $('#pp-label', v).onchange = (e) => {
    paperLabel = e.target.value;
    render();
  };
  $('[data-refimport]', v)?.addEventListener('click', () => openRefImport(null));
  $$('[data-refmore]', v).forEach((b) => (b.onclick = () => {
    const k = b.dataset.refmore;
    if (k.startsWith('p:')) openRefImport(k.slice(2));
    else openRefImport(null, k.slice(2));
  }));
  $$('[data-stop]', v).forEach((a) => a.addEventListener('click', (e) => e.stopPropagation()));
  bindPaperChecks(v);
  oaAuto();
  $('#pp-theme', v).onchange = (e) => {
    paperTheme = e.target.value;
    render();
  };
  const qi = $('#pp-q', v);
  qi.oninput = () => {
    paperQuery = qi.value;
    render();
    const again = $('#pp-q');
    again.focus();
    again.setSelectionRange(again.value.length, again.value.length);
  };
}

function openPaper(id, parentId = null) {
  const existing = id ? S.papers.find((p) => p.id === id) : null;
  const p = existing
    ? structuredClone(existing)
    : { id: uid(), created: Date.now(), title: '', authors: '', journal: '', year: '', kind: '雑誌の記事', lang: 'ja', themes: [], status: 'want', rating: 0, tags: [], comment: '', readOn: '', minutes: '', parent: parentId, photos: [] };
  const parent = p.parent ? S.papers.find((x) => x.id === p.parent) : null;
  const children = S.papers.filter((x) => x.parent === p.id);

  const draw = () => {
    const sheet = openSheet(existing ? '文献' : parent ? '参考文献から登録' : '文献を登録', `
      ${parent ? `<p class="small ref-from" data-openparent style="cursor:pointer">📄 出典：「${esc(parent.title)}」の参考文献から（押すと開きます）</p>` : ''}
      ${existing ? `<div style="margin:4px 0 8px">${paperChecksHTML(p, true)}${p.pmid || p.doi ? `<button type="button" class="btn ghost sm" id="pp-oa" style="margin-top:6px">🔍 無料の全文（PDF）を探す${p.oa ? `（${jpDate(p.oa.on)}に確認：${oaFree(p) ? 'あり' : 'なし'}）` : ''}</button>` : ''}</div>` : ''}
      ${existing ? toolsOfPaperHTML(p) : ''}
      ${!parent && (p.fromRef || p.srcName) ? `<label class="field"><span>📰 出典（どこに載っていた参考文献？）</span><input type="text" id="pp-src" list="pp-srcs" value="${esc(p.srcName || '')}" placeholder="例：辻翔太先生・雑誌の切り抜き"></label><datalist id="pp-srcs">${refSrcNames().map((x) => `<option value="${esc(x)}">`).join('')}</datalist>` : ''}
      ${photoBlockHTML(p.photos || [], (p.photos || []).length ? '図' : '表紙', PAPER_PHOTO_LABELS, '図や表は「種類」を選んでから撮ると、「図・表」の一覧でまとめて見返せます。写真を押すと、ひとことメモ（何の図か・気づき）を付けられます。')}
      <div class="card">
        <h2>題名などをClaudeで読み取る</h2>
        <p class="muted" style="margin:0 0 8px">① を押してClaudeのアプリに写真と一緒に送り、返事のコード欄をコピーして ② を押すと、下の欄に入ります（手で入れてもOK）。</p>
        <div class="row"><button type="button" class="btn sub grow" id="pp-copy">① 頼む文章をコピー</button><button type="button" class="btn sub grow" id="pp-paste">② 貼り付ける</button></div>
      </div>
      <label class="field"><span>題名</span><textarea id="pp-title" style="min-height:56px">${esc(p.title)}</textarea></label>
      <label class="field"><span>著者</span><input type="text" id="pp-auth" value="${esc(p.authors)}"></label>
      <div class="row">
        <label class="field grow"><span>雑誌・出典</span><input type="text" id="pp-jour" value="${esc(p.journal)}"></label>
        <label class="field" style="width:90px"><span>年</span><input type="text" inputmode="numeric" id="pp-year" value="${esc(p.year)}"></label>
      </div>
      <div class="row">
        <label class="field grow"><span>PubMedの番号（PMID）</span><input type="text" inputmode="numeric" id="pp-pmid" value="${esc(p.pmid || '')}"></label>
        <label class="field grow"><span>DOI</span><input type="text" id="pp-doi" value="${esc(p.doi || '')}"></label>
      </div>
      ${paperLinksHTML(p)}
      <h3>タグ（自分で作れます）</h3>
      <div class="choices" data-multi="pplab">${[...new Set([...paperLabels(), ...(p.labels || [])])].map((l) => `<button type="button" class="choice${(p.labels || []).includes(l) ? ' on' : ''}" data-v="${esc(l)}">${esc(l)}</button>`).join('')}</div>
      <div class="row" style="gap:8px;margin-top:6px"><input type="text" id="pp-newlab" class="grow" placeholder="新しいタグ（例：ジルコニア、接着）"><button type="button" class="btn sub sm" id="pp-addlab">追加</button></div>
      <h3>種類</h3>${choicesHTML('ppkind', PAPER_KINDS.map((x) => [x, x]), p.kind)}
      <h3>テーマ</h3>${multiHTML('pptheme', PAPER_THEMES, p.themes)}
      <h3>状態</h3>${choicesHTML('ppst', PAPER_STATUS, p.status)}
      <div class="card" style="margin-top:12px">
        <h2>読み終えたら</h2>
        <h3>評価</h3>${choicesHTML('pprate', [1, 2, 3, 4, 5].map((n) => [String(n), '★'.repeat(n)]), p.rating ? String(p.rating) : null)}
        <h3>当てはまるもの</h3>${multiHTML('pptag', PAPER_TAGS, p.tags)}
        <label class="field"><span class="row" style="justify-content:space-between">読後のコメント（分かったこと、自分の臨床でどう使うか） ${voiceBtn('pp-com')}</span><textarea id="pp-com" style="min-height:110px">${esc(p.comment)}</textarea></label>
        <div class="row">
          <label class="field grow"><span>読み終えた日</span><input type="date" id="pp-read" value="${esc(p.readOn || '')}"></label>
          <label class="field" style="width:110px"><span>読んだ時間</span><input type="number" inputmode="numeric" id="pp-min" value="${esc(p.minutes)}" placeholder="分"></label>
        </div>
        <p class="muted" style="margin:0">英語の文献で読んだ時間を入れると、英語の時間にも入ります。</p>
      </div>
      ${
        existing
          ? `<div class="card"><h2>参考文献からたどる <span>${children.length}件</span></h2>
        ${children.map((c) => `<div class="list-item" data-child="${c.id}">↳ ${esc(c.title || '（題名なし）')} <span class="small">${esc(PAPER_STATUS.find((s) => s[0] === c.status)?.[1] || '')}</span></div>`).join('')}
        <button type="button" class="btn wide" id="pp-refphoto" style="margin-top:8px">📷 参考文献のページを撮って、まとめて登録</button>
        <button type="button" class="btn sub wide" id="pp-addref" style="margin-top:8px">＋ 1件ずつ登録</button></div>`
          : ''
      }
      <div class="row"><button class="btn grow" id="pp-save">保存</button>${existing ? '<button class="btn ghost" id="pp-del">削除</button>' : ''}</div>`);

    const sync = () => {
      p.title = $('#pp-title', sheet).value.trim();
      p.authors = $('#pp-auth', sheet).value.trim();
      p.journal = $('#pp-jour', sheet).value.trim();
      p.year = $('#pp-year', sheet).value.trim();
      p.pmid = $('#pp-pmid', sheet).value.replace(/\D/g, '');
      p.doi = $('#pp-doi', sheet).value.trim();
      p.labels = readMulti(sheet, 'pplab');
      p.kind = picked(sheet, 'ppkind') || p.kind;
      p.lang = p.kind === '英語論文' ? 'en' : p.lang;
      p.themes = readMulti(sheet, 'pptheme');
      p.status = picked(sheet, 'ppst') || 'want';
      p.rating = Number(picked(sheet, 'pprate')) || 0;
      p.tags = readMulti(sheet, 'pptag');
      p.comment = $('#pp-com', sheet).value;
      p.readOn = $('#pp-read', sheet).value;
      if ($('#pp-src', sheet)) p.srcName = $('#pp-src', sheet).value.trim();
      p.minutes = $('#pp-min', sheet).value;
      if (p.status === 'done' && !p.readOn) p.readOn = today();
    };
    const store = () => {
      const i = S.papers.findIndex((x) => x.id === p.id);
      if (i >= 0) S.papers[i] = p;
      else S.papers.push(p);
      // 英語の文献を読んだ時間は、英語の記録にも入れる（1件につき1つ）
      if (p.lang === 'en' && p.status === 'done' && Number(p.minutes) > 0) {
        const log = S.engLogs.find((x) => x.paperId === p.id);
        const rec = { date: p.readOn, minutes: Number(p.minutes), kind: 'paper', kindLabel: '英語の論文', skills: ['読む'], memo: p.title.slice(0, 40), paperId: p.id };
        if (log) Object.assign(log, rec);
        else S.engLogs.push({ id: uid(), created: Date.now(), ...rec });
        save('engLogs');
      }
      save('papers');
    };
    const redraw = () => {
      const top = $('.sheet').scrollTop;
      draw();
      $('.sheet').scrollTop = top;
    };
    ['ppkind', 'ppst', 'pprate'].forEach((n) => bindChoices(sheet, n, () => {}));
    bindPhotoBlock(sheet, p.id, p.photos || [], (list) => {
      sync();
      p.photos = list;
      const stored = S.papers.find((x) => x.id === p.id);
      if (stored) {
        stored.photos = list;
        save('papers');
      }
      redraw();
    });
    bindPaperChecks(sheet, () => {
      closeSheet();
      render();
      openPaper(p.id);
    });
    $('#pp-tool', sheet)?.addEventListener('click', () => openTool(null, { paperId: p.id }));
    $$('[data-tool]', sheet).forEach((el) => (el.onclick = () => openTool(el.dataset.tool)));
    $('#pp-oa', sheet)?.addEventListener('click', async () => {
      toast('調べています…');
      try {
        await oaLookup(p);
        save('papers');
        toast(oaFree(p) ? '無料で読める全文が見つかりました' : '無料の全文は見つかりませんでした', 3500);
        closeSheet();
        render();
        openPaper(p.id);
      } catch {
        toast('調べられませんでした。電波のよい所でもう一度押してください', 4000);
      }
    });
    $('#pp-copy', sheet).onclick = async () => {
      try {
        await navigator.clipboard.writeText(PAPER_PROMPT);
        toast('コピーしました。Claudeのアプリに写真と一緒に貼り付けてください', 3500);
      } catch {
        toast('自動でコピーできませんでした', 3500);
      }
    };
    $('#pp-paste', sheet).onclick = async () => {
      let text = '';
      try {
        text = await navigator.clipboard.readText();
      } catch {
        text = prompt('Claudeの返事を貼り付けてください') || '';
      }
      try {
        const d = parsePaperReply(text);
        sync();
        p.title = d.title || p.title;
        p.authors = d.authors || p.authors;
        p.journal = d.journal || p.journal;
        p.year = String(d.year || p.year || '');
        if (PAPER_KINDS.includes(d.kind)) p.kind = d.kind;
        if (d.lang === 'en' || d.lang === 'ja') p.lang = d.lang;
        const th = (Array.isArray(d.themes) ? d.themes : []).filter((x) => PAPER_THEMES.includes(x));
        if (th.length) p.themes = [...new Set([...p.themes, ...th])];
        redraw();
        toast('読み取った内容を入れました。確認してください', 3500);
      } catch {
        toast('まとめの部分が見つかりませんでした。返事の最後のコード欄をコピーしてください', 5000);
      }
    };
    $$('[data-child]', sheet).forEach((el) => (el.onclick = () => openPaper(el.dataset.child)));
    $('#pp-addlab', sheet).onclick = () => {
      const l = $('#pp-newlab', sheet).value.trim();
      if (!l) return;
      S.settings.paperLabels = [...new Set([...(S.settings.paperLabels || []), l])];
      save('settings');
      const box = $('[data-multi="pplab"]', sheet);
      const ex = $$('.choice', box).find((x) => x.dataset.v === l);
      if (ex) ex.classList.add('on');
      else box.insertAdjacentHTML('beforeend', `<button type="button" class="choice on" data-v="${esc(l)}">${esc(l)}</button>`);
      $('#pp-newlab', sheet).value = '';
    };
    $('#pp-refphoto', sheet)?.addEventListener('click', () => {
      sync();
      store();
      openRefImport(p.id);
    });
    $('#pp-addref', sheet)?.addEventListener('click', () => {
      sync();
      store();
      openPaper(null, p.id);
    });
    $('#pp-save', sheet).onclick = () => {
      sync();
      if (!p.title && !(p.photos || []).length) return toast('題名か写真を入れてください');
      store();
      closeSheet();
      toast(existing ? '保存しました' : '登録しました');
      render();
    };
    $('#pp-del', sheet)?.addEventListener('click', () => {
      if (!confirm('この文献を消しますか？')) return;
      S.papers = S.papers.filter((x) => x.id !== p.id);
      S.papers.forEach((x) => x.parent === p.id && (x.parent = null));
      S.engLogs = S.engLogs.filter((x) => x.paperId !== p.id);
      (p.photos || []).forEach((ph) => photoDel(ph.id));
      save('papers');
      save('engLogs');
      closeSheet();
      render();
    });
  };
  draw();
}

/* ========== 経営（レセコンの月計・年計から） ========== */
// 月ごとの数字を記録する。保険診療の収入は「合計点数×10円」で見積もる（レセコンの「保険入金額」は窓口で受け取った一部負担金だけのため）。
const BIZ_FIELDS = [
  ['patients', '合計人数', '人'],
  ['newPts', '新患人数', '人'],
  ['reFirst', '再初診人数', '人'],
  ['billed', '会計人数', '人'],
  ['points', '合計点数', '点'],
  ['rece', 'レセプト枚数（件数）', '枚'],
  ['visits', '実日数（延べ来院）', '日'],
  ['insPts', '保険人数', '人'],
  ['insPaid', '保険入金額（窓口負担）', '円'],
  ['insUnpaid', '保険未収金', '円'],
  ['selfPts', '自費人数', '人'],
  ['selfPaid', '自費入金額', '円'],
  ['selfUnpaid', '自費未収金', '円'],
  ['otherPts', 'その他人数', '人'],
  ['otherPaid', 'その他入金額', '円'],
  ['totalPaid', '合計入金額', '円'],
];
const BIZ_KEYS = BIZ_FIELDS.map((f) => f[0]);
const yenS = (n) => `${Math.round(n).toLocaleString()}円`;
const manY = (n) => `${(Math.round(n / 1000) / 10).toLocaleString()}万円`;
let bizYear = null;

// 1か月の見積もり
function bizCalc(r) {
  const ins = (Number(r.points) || 0) * 10;
  const self = Number(r.selfPaid) || 0;
  const other = Number(r.otherPaid) || 0;
  const total = ins + self + other;
  return {
    ins,
    self,
    other,
    total,
    selfRate: total ? self / total : 0,
    perVisit: r.visits ? (Number(r.points) || 0) / r.visits : 0,
    perRece: r.rece ? (Number(r.points) || 0) / r.rece : 0,
    selfPer: r.selfPts ? self / r.selfPts : 0,
  };
}
const bizSorted = () => [...S.biz].sort((a, b) => (a.ym < b.ym ? -1 : 1));

const BIZ_PROMPT = `この写真は、歯科医院のレセコン（レセプトコンピューター）の「年計表（月単位）」または「月計表」の画面です。月ごとの数字を読み取って、次の形のJSONだけを \`\`\`json のコードブロック1つで出してください。
・年月は西暦の "YYYY-MM"（令和8年＝2026年）
・数字はカンマを取った数値。空欄は 0
・月計表（日単位）の写真のときは、いちばん下の「総合計」の行を、その月の数字として1か月分だけ出す。集計期間の終わりの日を "until"（YYYY-MM-DD）に入れる
・患者さんの氏名は、絶対に出力しない
{"months":[{"ym":"","until":"","patients":0,"newPts":0,"reFirst":0,"billed":0,"points":0,"rece":0,"totalPaid":0,"visits":0,"insPts":0,"insPaid":0,"insUnpaid":0,"selfPts":0,"selfPaid":0,"selfUnpaid":0,"otherPts":0,"otherPaid":0}]}
（月計表の項目との対応：初診人数→patients ではなく新患・初診は newPts、会計人数→billed、合計点数→points、レセプト件数（枚数）→rece（表に無ければ 0）、一部負担金→insPaid、自費金額→selfPaid、その他金額→otherPaid、入金額→totalPaid、未収金→insUnpaid）`;

function parseBizReply(text) {
  const block = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = block ? block[1] : text;
  const a = body.indexOf('{');
  const b = body.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('nojson');
  const d = JSON.parse(body.slice(a, b + 1));
  const list = Array.isArray(d.months) ? d.months : Array.isArray(d) ? d : [d];
  return list
    .filter((m) => /^\d{4}-\d{2}$/.test(String(m.ym || '')))
    .map((m) => {
      const r = { ym: m.ym, until: /^\d{4}-\d{2}-\d{2}$/.test(m.until || '') ? m.until : '' };
      BIZ_KEYS.forEach((k) => (r[k] = Number(String(m[k] ?? 0).replace(/[,，円人点日枚件]/g, '')) || 0));
      if (!r.rece) delete r.rece;
      return r;
    });
}
function mergeBiz(list) {
  for (const r of list) {
    const i = S.biz.findIndex((x) => x.ym === r.ym);
    if (i >= 0) S.biz[i] = { ...S.biz[i], ...r };
    else S.biz.push(r);
  }
  save('biz');
}

function bizAnalysisPrompt() {
  const rows = bizSorted().map((r) => {
    const c = bizCalc(r);
    return `${r.ym}${r.until ? `（${r.until.slice(8)}日まで）` : ''}｜推定医業収入${manY(c.total)}（保険${manY(c.ins)}・自費${manY(c.self)}・その他${manY(c.other)}）｜自費率${Math.round(c.selfRate * 100)}%｜新患${r.newPts}人・再初診${r.reFirst}人｜会計${r.billed}人｜延べ来院${r.visits}｜1来院${Math.round(c.perVisit)}点${r.rece ? `｜レセプト${r.rece}枚（1枚${Math.round(c.perRece)}点）` : ''}｜自費${r.selfPts}人（1人あたり${manY(c.selfPer)}）｜保険未収${yenS(r.insUnpaid)}`;
  });
  return `歯科医院の院長です。経営の数字を見て、分析とアドバイスをください。保険診療より自費診療（審美補綴、インプラント、矯正、フルマウスなど）に力を入れたいと考えています。コンサルテーションはすべて院長が行っています。

■ お願い
- まず、数字から読み取れる傾向を3〜5つ（良い点・気になる点）
- 次に、すぐできる打ち手を3つ（具体的に。数字で効果を確かめる方法も）
- 足りないデータがあれば「次から記録するとよい数字」を挙げる
- 保険の収入は「合計点数×10円」で見積もっています。自費はレセコンに入れ始めた月より前は0になっています
- 断定しすぎず、月の途中の数字は途中であることを考えに入れてください

■ 月ごとの数字
${rows.join('\n')}`;
}

/* ---------- 経営：前年の月平均（保険・自費）と、今年の毎月をくらべる ---------- */
function bizCompareHTML(all, yr) {
  const py = String(Number(yr) - 1);
  const full = (r) => !r.until; // 月の途中は平均に入れない
  const prevRows = all.filter((r) => r.ym.startsWith(py) && full(r));
  const rows = all.filter((r) => r.ym.startsWith(yr));
  if (!rows.length) return '';
  if (!prevRows.length) return `<div class="card"><h2>前年の月平均とくらべる</h2><p class="muted" style="margin:0">${py}年の数字が入ると、${yr}年の毎月を${py}年の月平均（保険・自費）とくらべたグラフが出ます。下の「数字を入れる」から${py}年の年計表を取り込んでください。</p></div>`;
  const avg = (list, f) => (list.length ? list.reduce((a, r) => a + f(r), 0) / list.length : 0);
  const prevSelf = prevRows.filter((r) => r.selfPaid > 1000); // 自費を入れていない月は除く
  const A = { ins: avg(prevRows, (r) => bizCalc(r).ins), self: avg(prevSelf, (r) => bizCalc(r).self) };
  const curFull = rows.filter(full);
  const N = { ins: avg(curFull, (r) => bizCalc(r).ins), self: avg(curFull.filter((r) => r.selfPaid > 1000), (r) => bizCalc(r).self) };
  const pct = (a, b) => (b ? Math.round(((a - b) / b) * 100) : 0);
  const sign = (n) => (n > 0 ? `＋${n}%` : n < 0 ? `−${Math.abs(n)}%` : '±0%');
  const chart = (k, label, color) => {
    if (!A[k]) return `<h3>${label}</h3><p class="muted">${py}年の${label}の数字がありません。</p>`;
    const vals = rows.map((r) => bizCalc(r)[k]);
    const max = Math.max(A[k] * 1.25, ...vals) || 1;
    const H = 150;
    const line = H - (A[k] / max) * H;
    return `<h3>${label} <span class="small muted"><i class="cmp-key"></i>${py}年の月平均 ${manY(A[k])}</span></h3>
    <div class="cmp-wrap"><div class="cmp-avg" style="top:${line}px"></div>
      <div class="cmp-bars" style="height:${H}px">${rows
        .map((r, i) => {
          const v = vals[i];
          const d = pct(v, A[k]);
          const up = v >= A[k];
          return `<div class="cmp-col" data-bizm="${r.ym}"><em class="${up ? 'up' : 'down'}">${r.until ? '' : sign(d)}</em><i style="height:${(v / max) * H}px;background:${up ? color : '#c9ced6'}${r.until ? ';opacity:.5' : ''}"></i></div>`;
        })
        .join('')}</div></div>
    <div class="cmp-labels">${rows.map((r) => `<span>${Number(r.ym.slice(5))}月${r.until ? '*' : ''}</span>`).join('')}</div>`;
  };
  return `<div class="card">
    <h2>前年の月平均とくらべる <span class="small">${py}年 → ${yr}年</span></h2>
    <div class="stats">
      <div class="stat"><div class="v">${manY(N.ins)}</div><div class="l">保険の月平均（${py}年 ${manY(A.ins)}）<br><b class="${N.ins >= A.ins ? 'up' : 'down'}">${sign(pct(N.ins, A.ins))}</b></div></div>
      <div class="stat"><div class="v">${manY(N.self)}</div><div class="l">自費の月平均（${py}年 ${manY(A.self)}）<br><b class="${N.self >= A.self ? 'up' : 'down'}">${sign(pct(N.self, A.self))}</b></div></div>
    </div>
    ${chart('ins', '保険（点数×10）', '#2a78d6')}
    ${chart('self', '自費', '#1baf7a')}
    <table class="biz-t"><tr><th>月</th><th>保険</th><th>前年平均比</th><th>自費</th><th>前年平均比</th></tr>
      ${rows
        .map((r) => {
          const c = bizCalc(r);
          const cell = (k) => `<td class="${c[k] >= A[k] ? 'up' : 'down'}">${A[k] && !r.until ? sign(pct(c[k], A[k])) : '-'}</td>`;
          return `<tr data-bizm="${r.ym}"><td>${Number(r.ym.slice(5))}月${r.until ? '*' : ''}</td><td>${manY(c.ins)}</td>${cell('ins')}<td>${manY(c.self)}</td>${cell('self')}</tr>`;
        })
        .join('')}
    </table>
    <p class="muted" style="margin:6px 0 0">色の付いた棒は前年の月平均以上、灰色は下回った月。点線が前年の月平均です。前年の平均は、月の途中の数字を除き、自費は自費を入れていた月だけで出しています。＊は月の途中（比べません）。</p>
  </div>`;
}

/* ---------- 経営：年ごとのまとめ（総売上・点数・レセプト） ---------- */
function bizYearsHTML(all) {
  const years = [...new Set(all.map((r) => r.ym.slice(0, 4)))];
  if (!years.length) return '';
  const Y = years.map((y) => {
    const rows = all.filter((r) => r.ym.startsWith(y));
    const sum = (f) => rows.reduce((a, r) => a + (Number(f(r)) || 0), 0);
    const rr = rows.filter((r) => Number(r.rece) > 0);
    const rPts = rr.reduce((a, r) => a + (Number(r.points) || 0), 0);
    const rN = rr.reduce((a, r) => a + Number(r.rece), 0);
    const ins = sum((r) => bizCalc(r).ins);
    const self = sum((r) => bizCalc(r).self);
    const other = sum((r) => bizCalc(r).other);
    const pts = sum((r) => r.points);
    const vis = sum((r) => r.visits);
    return { y, n: rows.length, part: rows.some((r) => r.until), ins, self, other, total: ins + self + other, pts, vis, perVisit: vis ? pts / vis : 0, rece: rN, receMonths: rr.length, perRece: rN ? rPts / rN : 0 };
  });
  const anyRece = Y.some((x) => x.rece);
  const man = (n) => `${Math.round(n / 10000).toLocaleString()}万`;
  const row = (label, f, strong) => `<tr${strong ? ' class="yr-strong"' : ''}><td>${label}</td>${Y.map((x) => `<td>${f(x)}</td>`).join('')}</tr>`;
  return `<div class="card"><h2>年ごとのまとめ</h2>
    <div class="yr-scroll"><table class="biz-t yr-t">
      <tr><th></th>${Y.map((x) => `<th>${x.y}年${x.n < 12 || x.part ? `<br><span class="small">${x.n}か月${x.part ? '*' : ''}</span>` : ''}</th>`).join('')}</tr>
      ${row('総売上', (x) => man(x.total), true)}
      ${row('　保険', (x) => man(x.ins))}
      ${row('　自費', (x) => man(x.self))}
      ${row('　その他', (x) => man(x.other))}
      ${row('保険の合計点数', (x) => `${Math.round(x.pts / 10000).toLocaleString()}万点`)}
      ${row('延べ来院', (x) => x.vis.toLocaleString())}
      ${row('1来院の平均点数', (x) => (x.perVisit ? `${Math.round(x.perVisit).toLocaleString()}点` : '-'), true)}
      ${row('レセプト枚数', (x) => (x.rece ? `${x.rece.toLocaleString()}枚${x.receMonths < x.n ? `<br><span class="small">${x.receMonths}か月分</span>` : ''}` : '-'))}
      ${row('レセプト1枚の平均点数', (x) => (x.perRece ? `${Math.round(x.perRece).toLocaleString()}点` : '-'), true)}
    </table></div>
    <p class="muted" style="margin:6px 0 0">総売上＝保険（合計点数×10円）＋自費＋その他。${anyRece ? 'レセプト1枚の平均点数は、レセプト枚数を入れた月の合計点数÷枚数です。' : 'レセプト枚数は、月の数字を押して「レセプト枚数」に入れると出ます（年計表の写真から取り込むときも読み取ります）。'}</p>
  </div>`;
}

function renderBiz(v) {
  const all = bizSorted();
  const years = [...new Set(all.map((r) => r.ym.slice(0, 4)))];
  const yr = bizYear || years[years.length - 1] || today().slice(0, 4);
  const rows = all.filter((r) => r.ym.startsWith(yr));
  const sum = (f) => rows.reduce((a, r) => a + f(r), 0);
  const tot = { ins: sum((r) => bizCalc(r).ins), self: sum((r) => bizCalc(r).self), other: sum((r) => bizCalc(r).other) };
  tot.total = tot.ins + tot.self + tot.other;
  const selfRows = rows.filter((r) => r.selfPaid > 1000); // 少額の入力ミスは除く
  const last = rows[rows.length - 1];
  const prev = last ? all[all.indexOf(last) - 1] : null;
  const lc = last && bizCalc(last);
  const pc = prev && bizCalc(prev);
  const diff = (a, b) => (b ? `${a >= b ? '＋' : '−'}${manY(Math.abs(a - b))}` : '');
  const max = Math.max(1, ...rows.map((r) => bizCalc(r).total));
  const C = { ins: '#2a78d6', self: '#1baf7a', other: '#eda100' };

  v.innerHTML = `
    <div class="card">
      <h2>経営 <span class="small">${yr}年</span></h2>
      ${
        rows.length
          ? `<div class="stats">
        <div class="stat"><div class="v">${manY(tot.total)}</div><div class="l">推定医業収入（${rows.length}か月）</div></div>
        <div class="stat"><div class="v">${(() => {
          // 自費をレセコンに入れ始めた月からの自費率（それより前は自費が0のため）
          const since = rows.filter((r) => r.ym >= (selfRows[0]?.ym || '9999'));
          const t2 = since.reduce((a, r) => a + bizCalc(r).total, 0);
          return t2 ? Math.round((since.reduce((a, r) => a + bizCalc(r).self, 0) / t2) * 100) : 0;
        })()}%</div><div class="l">自費率${selfRows.length ? `（${Number(selfRows[0].ym.slice(5))}月から）` : ''}</div></div>
        <div class="stat"><div class="v">${manY(tot.self)}</div><div class="l">自費の合計${selfRows.length ? `（月平均${manY(tot.self / selfRows.length)}）` : ''}</div></div>
        <div class="stat"><div class="v">${sum((r) => r.newPts)}人</div><div class="l">新患（月平均${Math.round(sum((r) => r.newPts) / rows.length)}人）</div></div>
      </div>
      <p class="muted" style="margin:8px 0 0">推定医業収入＝合計点数×10円（保険）＋自費＋その他。レセコンの「保険入金額」は窓口の一部負担金だけなので使っていません。</p>`
          : '<p class="muted">まだ数字が入っていません。下の「写真から取り込む」か「月を追加」から入れてください。</p>'
      }
      ${years.length > 1 ? `<div style="margin-top:8px">${choicesHTML('bizyr', years.map((y) => [y, `${y}年`]), yr)}</div>` : ''}
    </div>
    ${
      last
        ? `<div class="card"><h2>${Number(last.ym.slice(5))}月${last.until ? `（${Number(last.until.slice(8))}日まで）` : ''}</h2>
      <div class="stats">
        <div class="stat"><div class="v">${manY(lc.total)}</div><div class="l">推定医業収入 ${diff(lc.total, pc?.total)}</div></div>
        <div class="stat"><div class="v">${manY(lc.self)}</div><div class="l">自費 ${diff(lc.self, pc?.self)}</div></div>
        <div class="stat"><div class="v">${manY(lc.ins)}</div><div class="l">保険（点数×10）${diff(lc.ins, pc?.ins)}</div></div>
        <div class="stat"><div class="v">${last.newPts}人</div><div class="l">新患${prev ? `（前月${prev.newPts}人）` : ''}</div></div>
        <div class="stat"><div class="v">${Math.round(lc.perVisit).toLocaleString()}点</div><div class="l">1来院あたりの点数</div></div>
        ${last.rece ? `<div class="stat"><div class="v">${Math.round(lc.perRece).toLocaleString()}点</div><div class="l">レセプト1枚あたり（${last.rece}枚）</div></div>` : ''}
        <div class="stat"><div class="v">${last.selfPts ? manY(lc.selfPer) : '-'}</div><div class="l">自費1人あたり</div></div>
      </div>${last.until ? '<p class="muted" style="margin:8px 0 0">月の途中の数字です。前月との差は参考にしてください。</p>' : ''}</div>`
        : ''
    }
    ${
      rows.length
        ? `<div class="card"><h2>月ごとの推定医業収入</h2>
      <div class="sbars">${rows
        .map((r) => {
          const c = bizCalc(r);
          const h = (n) => `${(n / max) * 140}px`;
          return `<div class="sbar" data-bizm="${r.ym}"><span class="n">${Math.round(c.total / 10000).toLocaleString()}</span>
            <i style="height:${h(c.other)};background:${C.other}"></i><i style="height:${h(c.self)};background:${C.self}"></i><i style="height:${h(c.ins)};background:${C.ins}"></i>
            <span class="d">${Number(r.ym.slice(5))}月${r.until ? '*' : ''}</span></div>`;
        })
        .join('')}</div>
      <div class="row small" style="gap:12px;margin-top:6px"><span><i class="lg" style="background:${C.ins}"></i>保険（点数×10）</span><span><i class="lg" style="background:${C.self}"></i>自費</span><span><i class="lg" style="background:${C.other}"></i>その他</span></div>
      <p class="muted" style="margin:4px 0 0">棒の上の数字は万円。＊は月の途中。棒を押すとその月の数字を直せます。</p>
      <table class="biz-t">
        <tr><th>月</th><th>収入</th><th>自費</th><th>自費率</th><th>新患</th><th>1来院</th>${rows.some((r) => r.rece) ? '<th>レセ枚数</th><th>1枚</th>' : ''}</tr>
        ${rows
          .map((r) => {
            const c = bizCalc(r);
            const rc = rows.some((x) => x.rece) ? `<td>${r.rece || '-'}</td><td>${r.rece ? `${Math.round(c.perRece)}点` : '-'}</td>` : '';
            return `<tr data-bizm="${r.ym}"><td>${Number(r.ym.slice(5))}月${r.until ? '*' : ''}</td><td>${manY(c.total)}</td><td>${manY(c.self)}</td><td>${Math.round(c.selfRate * 100)}%</td><td>${r.newPts}</td><td>${Math.round(c.perVisit)}点</td>${rc}</tr>`;
          })
          .join('')}
      </table></div>`
        : ''
    }
    ${bizYearsHTML(all)}
    ${bizCompareHTML(all, yr)}
    <div class="card">
      <h2>数字を入れる</h2>
      <p class="muted" style="margin:0 0 8px">年計表や月計表の画面を撮って、Claudeのアプリで読み取ってもらいます（患者さんの名前が写らないように撮るか、写っても読み取らないよう頼んであります）。</p>
      <div class="row"><button class="btn sub grow" id="biz-copy">① 頼む文章をコピー</button><button class="btn grow" id="biz-paste">② 貼り付けて取り込む</button></div>
      <button class="btn ghost wide" id="biz-add" style="margin-top:8px">＋ 月を手で追加・修正</button>
    </div>
    ${
      all.length
        ? `<div class="card"><h2>分析とアドバイス</h2>
      <p class="muted" style="margin:0 0 8px">入っている数字をまとめた頼む文章をコピーします。Claudeのアプリに貼ると、傾向の読み取りと打ち手の提案が返ってきます。</p>
      <button class="btn wide" id="biz-ask">Claudeに分析を頼む文章をコピー</button></div>`
        : ''
    }
    ${labWeekHTML()}
    ${bigCasesHTML()}`;
  $('#big-matset', v)?.addEventListener('click', () => openMatPrices(() => render()));
  $('#big-add', v).onclick = () => openBigCase(null);
  $('#plan-base', v).onclick = openPlanBase;
  $('#lab-names', v).onclick = openLabNames;
  $('#lo-new', v).onclick = () => openLabOrder(null);
  $$('[data-lo-open]', v).forEach((el) => (el.onclick = () => openLabOrder(el.dataset.loOpen)));
  $('#lw-more', v)?.addEventListener('click', () => {
    labWeeks = Math.min(52, labWeeks + 8);
    render();
  });
  $('#lo-ask', v)?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(labAskPrompt());
      toast('コピーしました。Claudeのアプリに貼り付けて送ってください', 4000);
    } catch {
      toast('自動でコピーできませんでした', 3000);
    }
  });
  $$('[data-big]', v).forEach((el) => (el.onclick = () => openBigCase(el.dataset.big)));
  $('#big-ask', v)?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(bigAskPrompt());
      toast('コピーしました。Claudeのアプリに貼り付けて送ってください', 4000);
    } catch {
      toast('自動でコピーできませんでした', 3000);
    }
  });
  bindChoices(v, 'bizyr', (x) => {
    bizYear = x || yr;
    render();
  });
  $$('[data-bizm]', v).forEach((el) => (el.onclick = () => openBizMonth(el.dataset.bizm)));
  $('#biz-add', v).onclick = () => openBizMonth(null);
  const copy = async (text, msg) => {
    try {
      await navigator.clipboard.writeText(text);
      toast(msg, 4000);
    } catch {
      const sheet = openSheet('頼む文章', `<p class="small">下の文章を長押しして「すべて選択」→「コピー」してください。</p><textarea style="min-height:300px">${esc(text)}</textarea>`);
      $('textarea', sheet).select();
    }
  };
  $('#biz-copy', v).onclick = () => copy(BIZ_PROMPT, 'コピーしました。Claudeのアプリに写真と一緒に貼り付けてください');
  $('#biz-ask', v)?.addEventListener('click', () => copy(bizAnalysisPrompt(), 'コピーしました。Claudeのアプリに貼り付けて送ってください'));
  $('#biz-paste', v).onclick = async () => {
    let text = '';
    try {
      text = await navigator.clipboard.readText();
    } catch {
      text = prompt('Claudeの返事を貼り付けてください') || '';
    }
    try {
      const list = parseBizReply(text);
      if (!list.length) throw new Error('empty');
      mergeBiz(list);
      toast(`${list.length}か月分を取り込みました`, 3500);
      bizYear = list[list.length - 1].ym.slice(0, 4);
      render();
    } catch {
      toast('数字の部分が見つかりませんでした。返事の最後のコード欄をコピーしてください', 5000);
    }
  };
}

/* ---------- 大型症例の収支（50万円以上の自費） ---------- */
// 患者さんの名前は入れない（目印はカルテ番号の下2けたなど）。金額は万円、期間は月。
const BIG_KINDS = ['全顎矯正', 'インプラント', 'フルマウス', '歯周組織再生療法', 'その他'];
// 種類は複数選べる（c.kinds）。前の記録の c.kind だけのものもそのまま読む
const bigKinds = (c) => (c.kinds && c.kinds.length ? c.kinds : [c.kind].filter(Boolean));
const hasKind = (c, k) => bigKinds(c).includes(k);
const kindLabel = (c) => bigKinds(c).join('＋') || '種類なし';
/* ---------- フルマウス：段階ごとの予測と実際 ---------- */
// 歯周基本治療 → 根管治療 → 外科 → プロビジョナル → 最終補綴 のように段階に分け、
// 段階ごとに見通し（回数・期間）と実際を記録する。終わった段階から「予測比」を出し、次の見通しの目安にする。
const PH_DEFAULT = ['歯周基本治療', '根管治療', '外科（歯周外科・インプラント）', 'プロビジョナル（咬合の確認）', '最終補綴'];
const PH_CAUSES = ['歯周組織の反応待ち', '根管治療が難航', '咬合・顎位の調整が長引いた', '技工の遅れ・再製作', '来院間隔があいた・キャンセル', '治療計画の変更・追加', 'その他'];
const phHas = (c) => (c.phases || []).some((m) => m.planVisits || m.planMonths || m.start || m.end || m.visits);
const phMonths = (m) => (m.start && m.end ? monthsBetween(m.start, m.end) : null);
const phLate = (m) => (Number(m.planMonths) && phMonths(m) > Number(m.planMonths)) || (Number(m.planVisits) && Number(m.visits) > Number(m.planVisits));
function phaseRates() {
  const out = {};
  for (const c of S.bigcases)
    for (const m of c.phases || []) {
      const mo = phMonths(m);
      if (mo == null || !m.name) continue;
      const r = (out[m.name] = out[m.name] || { n: 0, mo: 0, ratios: [], vratios: [] });
      r.n++;
      r.mo += mo;
      if (Number(m.planMonths)) r.ratios.push(mo / Number(m.planMonths));
      if (Number(m.planVisits) && Number(m.visits)) r.vratios.push(Number(m.visits) / Number(m.planVisits));
    }
  return out;
}
const avgPct = (a) => (a.length ? Math.round((a.reduce((x, y) => x + y, 0) / a.length) * 100) + '%' : '-');
function phaseHint(m) {
  const bits = [];
  const mo = phMonths(m);
  if (mo != null) bits.push(`実際 ${mo}か月`);
  if (mo != null && Number(m.planMonths)) bits.push(`見通しとの差 ${sign(Math.round((mo - Number(m.planMonths)) * 10) / 10)}か月`);
  if (Number(m.visits) && Number(m.planVisits)) bits.push(`回数の差 ${sign(Number(m.visits) - Number(m.planVisits))}回`);
  const r = phaseRates()[m.name];
  if (r && r.n) bits.push(`これまで${r.n}件の平均 ${Math.round((r.mo / r.n) * 10) / 10}か月${r.ratios.length ? `（見通しの${avgPct(r.ratios)}）` : ''}`);
  return bits.join(' ・ ') || '終わったら開始日と終了日を入れてください';
}
function phasesHTML(c) {
  const list = c.phases || [];
  const n = (i, k, v, w = 56) => `<input type="number" inputmode="decimal" class="num" style="width:${w}px" data-fm="${i}-${k}" value="${esc(v ?? '')}">`;
  return `<div class="card"><h2>フルマウス：段階ごとの見通しと実際</h2>
    <p class="muted" style="margin:0">段階の名前は書きかえられます。いらない段階は ✕ で消してください。</p>
    ${list
      .map(
        (m, i) => `<div class="exercise">
        <div class="row"><input type="text" data-fm="${i}-name" value="${esc(m.name || '')}" placeholder="段階の名前" class="grow"><button type="button" class="btn ghost sm" data-phdel="${i}">✕</button></div>
        <div class="row small" style="margin-top:6px">見通し ${n(i, 'planVisits', m.planVisits)} 回 ${n(i, 'planMonths', m.planMonths)} か月 ・ 実際 ${n(i, 'visits', m.visits)} 回</div>
        <div class="row small" style="margin-top:6px">
          <label class="grow">開始日<input type="date" data-fm="${i}-start" value="${esc(m.start || '')}"></label>
          <label class="grow">終了日<input type="date" data-fm="${i}-end" value="${esc(m.end || '')}"></label>
        </div>
        <p class="muted" style="margin:4px 0 0" data-phh="${i}">${esc(phaseHint(m))}</p>
        <details style="margin-top:6px" ${phLate(m) || (m.causes || []).length ? 'open' : ''}><summary class="small">見通しより長くかかった原因${(m.causes || []).length ? `（${m.causes.length}）` : ''}</summary>
          ${multiHTML('phc' + i, PH_CAUSES, m.causes || [])}
          <input type="text" data-fm="${i}-why" value="${esc(m.why || '')}" placeholder="考察" style="margin-top:6px">
        </details>
      </div>`
      )
      .join('')}
    <button type="button" class="btn sub sm" id="ph-add" style="margin-top:8px">＋ 段階を追加</button>
  </div>`;
}
function phaseStatsHTML() {
  const r = phaseRates();
  const rows = Object.entries(r).filter(([, x]) => x.n);
  if (!rows.length) return '';
  const cnt = {};
  for (const c of S.bigcases) for (const m of c.phases || []) for (const k of m.causes || []) cnt[k] = (cnt[k] || 0) + 1;
  return `<h3>フルマウスの段階ごとの実績</h3><table class="biz-t"><tr><th>段階</th><th>件数</th><th>平均</th><th>期間の予測比</th><th>回数の予測比</th></tr>${rows
    .map(([k, x]) => `<tr><td>${esc(k)}</td><td>${x.n}</td><td>${Math.round((x.mo / x.n) * 10) / 10}か月</td><td>${avgPct(x.ratios)}</td><td>${avgPct(x.vratios)}</td></tr>`)
    .join('')}</table><p class="muted" style="margin:4px 0 8px">予測比＝実際 ÷ 見通し。100%より大きいと見通しより長くかかっています。</p>${
    Object.keys(cnt).length
      ? `<p class="small" style="margin:0 0 8px">長くかかった原因：${Object.entries(cnt).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${esc(k)} ${n}`).join('、')}</p>`
      : ''
  }`;
}

/* ---------- 外注技工：入った本数・料金・仕上がり ---------- */
// 1件 = 入った日・技工所・種類・本数・1本の料金・仕上がり。大型症例の中の依頼も合わせて数える。
// 週ごとのセラミックの本数と内訳、技工所×種類ごとの「料金と仕上がりのバランス」を出す。
const labNames = () => S.settings.labs || ['DDO', 'ベネテク'];
const LO_ITEMS = ['ジルコニア', 'e.max', 'セラミックインレー', 'ラミネートベニア', 'メタルボンド', 'インプラント上部構造', 'その他（金属・義歯など）'];
const LO_CERAMIC = (item) => item && !item.startsWith('その他');
const LO_QUALITY = [['3', '◎ そのまま'], ['2', '○ 少し調整'], ['1', '△ 調整に時間'], ['0', '× 再製作']];
const loUnit = (m) => (m.unitFee !== '' && m.unitFee != null ? Number(m.unitFee) || 0 : m.fee ? Number(m.fee) / (Number(m.units) || 1) : 0);
const loTotal = (m) => loUnit(m) * (Number(m.units) || 1);
const loSum = (c) => (c.labOrders || []).reduce((a, m) => a + loTotal(m), 0);
const loDate = (m) => m.date || m.back || m.sent || '';
const allLabOrders = () => [...S.labOrders, ...S.bigcases.flatMap((c) => (c.labOrders || []).map((m) => ({ ...m, caseMark: `${kindLabel(c)}${c.mark ? ' ' + c.mark : ''}` })))];
const qMark = (v) => (v == null ? '-' : v >= 2.5 ? '◎' : v >= 1.5 ? '○' : v >= 0.5 ? '△' : '×');
function labRates(key = (m) => m.lab) {
  const out = {};
  for (const m of allLabOrders()) {
    if (!m.lab) continue;
    const k = key(m);
    const r = (out[k] = out[k] || { n: 0, units: 0, fee: 0, feeUnits: 0, q: [], remake: 0 });
    const u = Number(m.units) || 1;
    r.n++;
    r.units += u;
    if (loUnit(m)) {
      r.fee += loTotal(m);
      r.feeUnits += u;
    }
    if (m.quality !== '' && m.quality != null) for (let i = 0; i < u; i++) r.q.push(Number(m.quality));
    if (String(m.quality) === '0') r.remake += u;
  }
  return out;
}
const avg1 = (a) => (a.length ? Math.round((a.reduce((x, y) => x + y, 0) / a.length) * 10) / 10 : null);
function labHint(m) {
  if (!m.lab || !m.item) return '';
  const r = labRates((x) => `${x.lab}|${x.item}`)[`${m.lab}|${m.item}`];
  if (!r || !r.n) return '';
  const q = avg1(r.q);
  return `${m.lab}の${m.item}：これまで${r.units}本・1本平均${r.feeUnits ? Math.round(r.fee / r.feeUnits).toLocaleString() + '円' : '-'}・仕上がり${qMark(q)}${q != null ? ` ${q}` : ''}`;
}
// 大型症例の中の依頼（入った日・種類・本数・1本の料金・仕上がり）
function labOrdersHTML(c) {
  const list = c.labOrders || [];
  const sel = (i, k, opts, v, ph) => `<select data-lo="${i}-${k}" class="grow"><option value="">${ph}</option>${opts.map((o) => (Array.isArray(o) ? o : [o, o])).map(([val, lab]) => `<option value="${esc(val)}" ${String(val) === String(v ?? '') ? 'selected' : ''}>${esc(lab)}</option>`).join('')}</select>`;
  const n = (i, k, v, w) => `<input type="number" inputmode="numeric" class="num" style="width:${w}px" data-lo="${i}-${k}" value="${esc(v ?? '')}">`;
  const labs = [...new Set([...labNames(), ...list.map((m) => m.lab).filter(Boolean)])];
  const sum = loSum(c);
  return `<div class="card"><h2>外注の技工（技工所）</h2>
    <p class="muted" style="margin:0">上の「技工料金」が空欄なら、ここの合計を経費に使います。週ごとの本数にも入ります。</p>
    ${list
      .map(
        (m, i) => `<div class="exercise">
        <div class="row">${sel(i, 'lab', labs, m.lab, '技工所')}${sel(i, 'item', LO_ITEMS, m.item, '種類')}<button type="button" class="btn ghost sm" data-lodel="${i}">✕</button></div>
        <div class="row small" style="margin-top:6px"><input type="text" data-lo="${i}-site" value="${esc(m.site || '')}" placeholder="部位" style="width:80px"> ${n(i, 'units', m.units, 44)} 本 ・ 1本 ${n(i, 'unitFee', m.unitFee ?? (m.fee ? Math.round(loUnit(m)) : ''), 80)} 円</div>
        <div class="row small" style="margin-top:6px"><label class="grow">入った日<input type="date" data-lo="${i}-date" value="${esc(loDate(m))}"></label><label class="grow">仕上がり${sel(i, 'quality', LO_QUALITY, m.quality, '-')}</label></div>
        <input type="text" data-lo="${i}-note" value="${esc(m.note || '')}" placeholder="仕上がりのメモ（例：コンタクト弱い、色が明るい）" style="margin-top:6px">
        <p class="muted" style="margin:4px 0 0" data-loh="${i}">${esc(labHint(m))}</p>
      </div>`
      )
      .join('')}
    <div class="row" style="margin-top:8px;justify-content:space-between;align-items:center"><button type="button" class="btn sub sm" id="lo-add">＋ 技工の依頼を追加</button><span class="small" id="lo-sum">${sum ? `合計 ${Math.round(sum).toLocaleString()}円` : ''}</span></div>
  </div>`;
}
let labWeeks = 8;
function labWeekHTML() {
  const all = allLabOrders().filter((m) => loDate(m));
  const thisWeek = weekStart(today());
  const weeks = Array.from({ length: labWeeks }, (_, i) => addDays(thisWeek, -7 * i));
  const rowOf = (ws) => {
    const xs = all.filter((m) => weekStart(loDate(m)) === ws);
    const cer = xs.filter((m) => LO_CERAMIC(m.item));
    const by = {};
    for (const m of cer) by[m.item] = (by[m.item] || 0) + (Number(m.units) || 1);
    const labBy = {};
    for (const m of cer) labBy[m.lab || '-'] = (labBy[m.lab || '-'] || 0) + (Number(m.units) || 1);
    return { ws, n: Object.values(by).reduce((a, b) => a + b, 0), by, labBy, fee: xs.reduce((a, m) => a + loTotal(m), 0) };
  };
  const rows = weeks.map(rowOf);
  const max = Math.max(1, ...rows.map((r) => r.n));
  const ym = monthKey(today());
  const monthN = all.filter((m) => monthKey(loDate(m)) === ym && LO_CERAMIC(m.item)).reduce((a, m) => a + (Number(m.units) || 1), 0);
  const md = (d) => `${parseYmd(d).getMonth() + 1}/${parseYmd(d).getDate()}`;
  // 料金と仕上がりのバランス：技工所×種類
  const r = labRates((m) => `${m.lab}|${m.item || '-'}`);
  const cmp = Object.entries(r).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const recent = [...S.labOrders].sort((a, b) => (loDate(a) < loDate(b) ? 1 : -1)).slice(0, 8);
  return `<div class="card">
    <h2>外注技工（セラミック） <span class="small">今月 ${monthN}本</span></h2>
    <p class="muted" style="margin:0 0 8px">入った日で週ごと（月曜はじまり）に数えます。大型症例の中で入れた分も含みます。</p>
    ${rows
      .map(
        (x) => `<div style="margin-bottom:8px"><div class="row small" style="justify-content:space-between"><span>${x.ws === thisWeek ? '今週' : md(x.ws) + '〜'}</span><b>${x.n}本</b></div>
        <div class="meter" style="margin:2px 0"><i style="width:${Math.round((x.n / max) * 100)}%"></i></div>
        ${x.n ? `<div class="muted small">${Object.entries(x.by).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${esc(k)} ${n}`).join('・')}　／　${Object.entries(x.labBy).map(([k, n]) => `${esc(k)} ${n}`).join('・')}${x.fee ? `　技工料 ${Math.round(x.fee / 1000) / 10}万円` : ''}</div>` : ''}</div>`
      )
      .join('')}
    ${labWeeks < 52 ? '<button class="btn ghost sm" id="lw-more">もっと前の週も見る</button>' : ''}
    ${
      cmp.length
        ? `<h3>料金と仕上がりのバランス</h3><table class="biz-t"><tr><th>技工所・種類</th><th>本数</th><th>1本の料金</th><th>仕上がり</th><th>再製作</th></tr>${cmp
            .map(([k, x]) => {
              const [lab, item] = k.split('|');
              const q = avg1(x.q);
              return `<tr><td>${esc(lab)}<br><span class="muted">${esc(item)}</span></td><td>${x.units}</td><td>${x.feeUnits ? Math.round(x.fee / x.feeUnits).toLocaleString() + '円' : '-'}</td><td>${qMark(q)}${q != null ? ` ${q}` : ''}</td><td>${x.remake}</td></tr>`;
            })
            .join('')}</table><p class="muted" style="margin:4px 0 8px">仕上がりは ◎3・○2・△1・×0 の1本あたりの平均。同じ種類で技工所を比べると、料金の差に見合う仕上がりかが分かります。</p>`
        : ''
    }
    ${recent.length ? `<h3>最近入れた記録</h3>${recent.map((m) => `<div class="list-item" data-lo-open="${m.id}"><div class="row" style="justify-content:space-between"><b>${esc(m.item || '')} ${Number(m.units) || 1}本</b><span class="small">${jpDate(loDate(m))}</span></div><div class="meta">${esc(m.lab || '')}${loUnit(m) ? ` ・ 1本${Math.round(loUnit(m)).toLocaleString()}円` : ''}${m.quality !== '' && m.quality != null ? ` ・ ${esc(LO_QUALITY.find((q) => q[0] === String(m.quality))?.[1] || '')}` : ''}${m.note ? ` ・ ${esc(m.note)}` : ''}</div></div>`).join('')}` : ''}
    <button class="btn sub wide" id="lo-new" style="margin-top:8px">＋ 入った技工物を記録</button>
    <div class="row" style="margin-top:8px"><button class="btn ghost grow" id="lab-names">技工所の登録</button>${cmp.length ? '<button class="btn ghost grow" id="lo-ask">Claudeに比較を頼む</button>' : ''}</div>
  </div>`;
}
function labAskPrompt() {
  const r = labRates((m) => `${m.lab}|${m.item || '-'}`);
  const rows = Object.entries(r).map(([k, x]) => {
    const [lab, item] = k.split('|');
    return `${lab}｜${item}｜${x.units}本｜1本平均${x.feeUnits ? Math.round(x.fee / x.feeUnits).toLocaleString() + '円' : '-'}｜仕上がり平均${avg1(x.q) ?? '-'}（◎3・○2・△1・×0）｜再製作${x.remake}本`;
  });
  const notes = allLabOrders().filter((m) => m.note).map((m) => `${m.lab}・${m.item}：${m.note}`);
  return `歯科医院の院長です。外注している技工所ごとに、技工料金と仕上がりのバランスを比べたいです。患者さんの情報は含めていません。

■ お願い
- 種類ごとに、料金の差に見合った仕上がりの差があるか
- どの種類をどの技工所に出すとよいか（使い分けの案）
- 仕上がりのメモから見える、各技工所に伝えるとよい改善点
- 比較のために、次から記録するとよいこと

■ 技工所×種類の集計
${rows.join('\n')}
${notes.length ? `\n■ 仕上がりのメモ\n${notes.join('\n')}` : ''}`;
}
function openLabOrder(id) {
  const existing = id ? S.labOrders.find((m) => m.id === id) : null;
  const last = [...S.labOrders].sort((a, b) => (a.created < b.created ? 1 : -1))[0];
  let m = existing ? structuredClone(existing) : { id: uid(), created: Date.now(), date: today(), lab: last?.lab || labNames()[0] || '', item: last?.item || 'ジルコニア', units: 1, unitFee: last?.unitFee ?? '' };
  const draw = () => {
    const labs = [...new Set([...labNames(), m.lab].filter(Boolean))];
    const sheet = openSheet(existing ? '入った技工物' : '入った技工物を記録', `
      <label class="field"><span>入った日</span><input type="date" id="lo-date" value="${esc(m.date || today())}"></label>
      <h3>技工所</h3>${choicesHTML('lolab', labs.map((x) => [x, x]), m.lab)}
      <h3>種類</h3>${choicesHTML('loitem', LO_ITEMS.map((x) => [x, x]), m.item)}
      <div class="row">
        <label class="field grow"><span>本数</span><input type="number" inputmode="numeric" id="lo-units" value="${esc(m.units ?? 1)}"></label>
        <label class="field grow"><span>1本の技工料（円）</span><input type="number" inputmode="numeric" id="lo-fee" value="${esc(m.unitFee ?? '')}"></label>
      </div>
      <label class="field"><span>部位・目印（任意）</span><input type="text" id="lo-site" value="${esc(m.site || '')}" placeholder="例：#16、カルテ下2けた"></label>
      <h3>仕上がり</h3>${choicesHTML('loq', LO_QUALITY, m.quality != null && m.quality !== '' ? String(m.quality) : null)}
      <label class="field"><span>仕上がりのメモ</span><input type="text" id="lo-note" value="${esc(m.note || '')}" placeholder="例：コンタクト弱い、色が明るい、適合よし"></label>
      <p class="muted" id="lo-hint">${esc(labHint(m))}</p>
      <div class="row"><button class="btn grow" id="lo-save">保存</button>${existing ? '<button class="btn ghost" id="lo-del">削除</button>' : '<button class="btn sub" id="lo-next">保存して続けて</button>'}</div>`);
    const sync = () => {
      m.date = $('#lo-date', sheet).value || today();
      m.lab = picked(sheet, 'lolab') || '';
      m.item = picked(sheet, 'loitem') || '';
      m.units = Number($('#lo-units', sheet).value) || 1;
      m.unitFee = $('#lo-fee', sheet).value === '' ? '' : Number($('#lo-fee', sheet).value);
      m.site = $('#lo-site', sheet).value.trim();
      m.quality = picked(sheet, 'loq') ?? '';
      m.note = $('#lo-note', sheet).value.trim();
    };
    const hint = () => (sync(), ($('#lo-hint', sheet).textContent = labHint(m)));
    bindChoices(sheet, 'lolab', hint);
    bindChoices(sheet, 'loitem', hint);
    bindChoices(sheet, 'loq', () => {});
    const store = () => {
      sync();
      const i = S.labOrders.findIndex((y) => y.id === m.id);
      if (i >= 0) S.labOrders[i] = m;
      else S.labOrders.push(m);
      save('labOrders');
    };
    $('#lo-save', sheet).onclick = () => {
      store();
      closeSheet();
      toast('保存しました');
      render();
    };
    $('#lo-next', sheet)?.addEventListener('click', () => {
      store();
      toast(`${m.item} ${m.units}本を保存しました`);
      m = { id: uid(), created: Date.now(), date: m.date, lab: m.lab, item: m.item, units: 1, unitFee: m.unitFee };
      draw();
    });
    $('#lo-del', sheet)?.addEventListener('click', () => {
      if (!confirm('この記録を消しますか？')) return;
      S.labOrders = S.labOrders.filter((y) => y.id !== m.id);
      save('labOrders');
      closeSheet();
      render();
    });
  };
  draw();
}
function openLabNames() {
  const draw = () => {
    const sheet = openSheet('技工所の登録', `
      <p class="muted">外注している技工所の名前です。消しても、前の記録はそのまま残ります。</p>
      ${labNames().map((n, i) => `<div class="row" style="margin-bottom:6px"><input type="text" data-ln="${i}" value="${esc(n)}" class="grow"><button class="btn ghost sm" data-lndel="${i}">✕</button></div>`).join('')}
      <div class="row"><input type="text" id="ln-new" placeholder="新しい技工所" class="grow"><button class="btn sub sm" id="ln-add">追加</button></div>
      <button class="btn wide" id="ln-save" style="margin-top:12px">保存</button>`);
    const read = () => $$('[data-ln]', sheet).map((i) => i.value.trim()).filter(Boolean);
    $('#ln-add', sheet).onclick = () => {
      const v = $('#ln-new', sheet).value.trim();
      S.settings.labs = [...read(), ...(v ? [v] : [])];
      draw();
    };
    $$('[data-lndel]', sheet).forEach(
      (b) =>
        (b.onclick = () => {
          const xs = read();
          xs.splice(Number(b.dataset.lndel), 1);
          S.settings.labs = xs;
          draw();
        })
    );
    $('#ln-save', sheet).onclick = () => {
      const v = $('#ln-new', sheet).value.trim();
      S.settings.labs = [...read(), ...(v ? [v] : [])];
      save('settings');
      closeSheet();
      toast('保存しました');
      render();
    };
  };
  draw();
}

/* ---------- 歯周組織再生療法：術前と再評価 ---------- */
// 部位ごとに、骨欠損の形態・術式と材料・術前と再評価のPD/CAL/骨欠損の深さを記録し、改善量を出す。
const RG_DEFECT = ['1壁性', '2壁性', '3壁性', '複合型', '囲繞性', 'クレーター状', '水平性'];
const RG_FURC = ['なし', '1度', '2度', '3度'];
const RG_MAT = ['FGF-2（リグロス）', '骨補填材', '自家骨移植', '軟組織移植（CTG）', '遊離歯肉移植（FGG）', '吸収性膜', '非吸収性膜', 'チタンメッシュ', '根面処理'];
// 前の記録の名前を新しい名前にそろえる
const RG_OLD = { 自家骨: '自家骨移植', CTG併用: '軟組織移植（CTG）' };
const rgMats = (m) => [...new Set((m.mats || []).map((x) => RG_OLD[x] || x))];
const RG_CAUSES = ['プラークコントロール不良', '喫煙', '咬合性外傷・動揺', '欠損形態が不利', '術式・材料の選択', 'フラップの閉鎖・裂開', 'その他'];
const rgDiff = (a, b) => (a !== '' && a != null && b !== '' && b != null ? Math.round((Number(a) - Number(b)) * 10) / 10 : null);
function rgResult(m) {
  return {
    pd: rgDiff(m.pd0, m.pd1),
    cal: rgDiff(m.cal0, m.cal1),
    bone: rgDiff(m.bone0, m.bone1),
    months: m.opDate && m.reDate ? monthsBetween(m.opDate, m.reDate) : null,
  };
}
function rgText(m) {
  const r = rgResult(m);
  const bits = [];
  if (r.pd != null) bits.push(`PD ${r.pd > 0 ? '−' : '＋'}${Math.abs(r.pd)}mm`);
  if (r.cal != null) bits.push(`CAL ${r.cal >= 0 ? '＋' : '−'}${Math.abs(r.cal)}mm 獲得`);
  if (r.bone != null) bits.push(`骨欠損 ${r.bone >= 0 ? '−' : '＋'}${Math.abs(r.bone)}mm`);
  if (r.months != null) bits.push(`術後${r.months}か月`);
  return bits.length ? bits.join(' ・ ') : '再評価の数字を入れると、改善量が出ます';
}
function regenHTML(c) {
  const list = c.regen || [];
  const sel = (i, k, opts, v, ph) => `<select data-rg="${i}-${k}" class="grow"><option value="">${ph}</option>${opts.map((o) => `<option ${o === v ? 'selected' : ''}>${o}</option>`).join('')}</select>`;
  const num = (i, k, v) => `<input type="number" inputmode="decimal" class="num" style="width:58px" data-rg="${i}-${k}" value="${esc(v ?? '')}">`;
  return `<div class="card"><h2>歯周組織再生療法：術前と再評価</h2>
    <p class="muted" style="margin:0">部位ごとに入れます。数字はいちばん深い部位のmm。骨欠損はX線での深さ。</p>
    ${list
      .map(
        (m, i) => `<div class="exercise">
        <div class="row"><input type="text" data-rg="${i}-site" value="${esc(m.site || '')}" placeholder="部位（例：#36 遠心）" class="grow"><button type="button" class="btn ghost sm" data-rgdel="${i}">✕</button></div>
        <div class="row small" style="margin-top:6px">欠損 ${sel(i, 'defect', RG_DEFECT, m.defect, '-')} 分岐部 ${sel(i, 'furc', RG_FURC, m.furc, '-')}</div>
        <h3>術式・材料（いくつでも）</h3>${multiHTML('rgm' + i, RG_MAT, rgMats(m))}
        <table class="biz-t" style="margin-top:6px"><tr><th></th><th>PD</th><th>CAL</th><th>骨欠損</th></tr>
          <tr><td>術前</td><td>${num(i, 'pd0', m.pd0)}</td><td>${num(i, 'cal0', m.cal0)}</td><td>${num(i, 'bone0', m.bone0)}</td></tr>
          <tr><td>再評価</td><td>${num(i, 'pd1', m.pd1)}</td><td>${num(i, 'cal1', m.cal1)}</td><td>${num(i, 'bone1', m.bone1)}</td></tr>
        </table>
        <div class="row small" style="margin-top:6px">
          <label class="grow">手術日<input type="date" data-rg="${i}-opDate" value="${esc(m.opDate || '')}"></label>
          <label class="grow">再評価日<input type="date" data-rg="${i}-reDate" value="${esc(m.reDate || '')}"></label>
        </div>
        <p class="small" style="margin:6px 0 0" data-rgh="${i}">${esc(rgText(m))}</p>
        <details style="margin-top:6px" ${(m.causes || []).length ? 'open' : ''}><summary class="small">思ったほど改善しなかった原因${(m.causes || []).length ? `（${m.causes.length}）` : ''}</summary>
          ${multiHTML('rgc' + i, RG_CAUSES, m.causes || [])}
          <input type="text" data-rg="${i}-why" value="${esc(m.why || '')}" placeholder="考察" style="margin-top:6px">
        </details>
      </div>`
      )
      .join('')}
    <button type="button" class="btn sub sm" id="rg-add" style="margin-top:8px">＋ 部位を追加</button>
  </div>`;
}
function regenStatsHTML() {
  const groups = {};
  for (const c of S.bigcases)
    for (const m of c.regen || []) {
      const r = rgResult(m);
      if (r.pd == null && r.cal == null) continue;
      for (const key of [`欠損：${m.defect || '不明'}`, ...rgMats(m).map((x) => `材料：${x}`)]) {
        groups[key] = groups[key] || { n: 0, pd: [], cal: [] };
        groups[key].n++;
        if (r.pd != null) groups[key].pd.push(r.pd);
        if (r.cal != null) groups[key].cal.push(r.cal);
      }
    }
  const rows = Object.entries(groups);
  if (!rows.length) return '';
  const avg = (a) => (a.length ? Math.round((a.reduce((x, y) => x + y, 0) / a.length) * 10) / 10 : '-');
  const cnt = {};
  for (const c of S.bigcases) for (const m of c.regen || []) for (const k of m.causes || []) cnt[k] = (cnt[k] || 0) + 1;
  return `<h3>歯周組織再生療法の実績</h3><table class="biz-t"><tr><th>分け方</th><th>部位</th><th>PD減少</th><th>CAL獲得</th></tr>${rows
    .map(([k, x]) => `<tr><td>${esc(k)}</td><td>${x.n}</td><td>${avg(x.pd)}mm</td><td>${avg(x.cal)}mm</td></tr>`)
    .join('')}</table>${
    Object.keys(cnt).length
      ? `<p class="small" style="margin:6px 0 0">改善しなかった原因：${Object.entries(cnt).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${esc(k)} ${n}`).join('、')}</p>`
      : ''
  }`;
}

/* ---------- インプラント：骨の状態・術式ごとの期間の予測と実際 ---------- */
// 1本ごとに、骨質・骨量・術式・初期固定・ISQ と、「埋入から印象まで」の予測と実際を記録する。
// 終わったものから、術式ごと（骨質別も）の平均期間と予測比を出し、次の予測の目安にする。
const IMP_METHODS = ['通常埋入（遅延）', '抜歯即時', '早期埋入', 'GBR同時', 'GBR段階', 'サイナス（ラテラル）', 'サイナス（クレスタル）', 'ソケットプリザベーション後'];
const IMP_MAKERS = ['ストローマン', 'ノーベルバイオケア', 'デンツプライシロナ（アストラテック）', 'ジンマー・バイオメット', 'バイオホライズン', 'オステム', 'メガジェン', 'ネオデント', '京セラ', 'ジーシー', 'その他'];
const IMP_TECH = ['サージカルガイド', 'フリーハンド', 'フラップレス', '1回法', '2回法', '即時荷重', '軟組織移植（同時）', '骨補填材', '吸収性膜', '非吸収性膜・チタンメッシュ'];
const IMP_QUALITY = ['1', '2', '3', '4'];
const IMP_VOLUME = ['A', 'B', 'C', 'D', 'E'];
const impActual = (m) => (m.placeDate && m.impDate ? monthsBetween(m.placeDate, m.impDate) : Number(m.actualMonths) || null);
function implantRates() {
  const out = {};
  for (const c of S.bigcases)
    for (const m of c.implants || []) {
      const mo = impActual(m);
      if (!mo || !m.method) continue;
      for (const key of [m.method, `${m.method}|${m.quality || ''}`]) {
        out[key] = out[key] || { mo: 0, n: 0, ratios: [], isq: [] };
        out[key].mo += mo;
        out[key].n++;
        if (Number(m.planMonths)) out[key].ratios.push(mo / Number(m.planMonths));
        if (Number(m.isq2)) out[key].isq.push(Number(m.isq2));
      }
    }
  return out;
}
function implantHint(m) {
  const r = implantRates();
  const own = r[`${m.method}|${m.quality || ''}`];
  const base = own && own.n ? own : r[m.method];
  const bits = [];
  if (base && base.n) {
    bits.push(`これまで${base.n}本の平均 ${Math.round((base.mo / base.n) * 10) / 10}か月${own && own.n ? `（骨質${m.quality}）` : ''}`);
    if (base.ratios.length) bits.push(`予測に対して実際は平均${Math.round((base.ratios.reduce((a, b) => a + b, 0) / base.ratios.length) * 100)}%`);
    if (base.isq.length) bits.push(`印象前のISQ平均 ${Math.round(base.isq.reduce((a, b) => a + b, 0) / base.isq.length)}`);
  } else bits.push('まだこの術式の記録がありません。印象日まで入れると、次から目安が出ます');
  const act = impActual(m);
  if (act != null) bits.push(`この1本：埋入から印象まで ${act}か月`);
  if (act != null && Number(m.planMonths)) {
    const d = Math.round((act - Number(m.planMonths)) * 10) / 10;
    bits.push(`予測との差 ${d > 0 ? '＋' : ''}${d}か月`);
  }
  return bits.join(' ・ ');
}
function implantsHTML(c) {
  const list = c.implants || [];
  const sel = (i, k, opts, v, ph) => `<select data-im="${i}-${k}" class="grow"><option value="">${ph}</option>${opts.map((o) => `<option ${o === v ? 'selected' : ''}>${o}</option>`).join('')}</select>`;
  const num = (i, k, v, ph, w = 64) => `<input type="number" inputmode="decimal" class="num" style="width:${w}px" data-im="${i}-${k}" value="${esc(v ?? '')}" placeholder="${ph}">`;
  return `<div class="card"><h2>インプラント：予測と実際</h2>
    <p class="muted" style="margin:0">1本ずつ入れます。終わったら印象日を入れてください（埋入日から自動で期間を出します）。</p>
    ${list
      .map(
        (m, i) => `<div class="exercise">
        <div class="row"><input type="text" data-im="${i}-site" value="${esc(m.site || '')}" placeholder="部位（例：#36）" class="grow"><button type="button" class="btn ghost sm" data-imdel="${i}">✕</button></div>
        <div class="row" style="margin-top:6px">${sel(i, 'maker', IMP_MAKERS, m.maker, 'メーカー')}<input type="text" data-im="${i}-product" value="${esc(m.product || '')}" placeholder="製品・太さ×長さ（例：BLT 4.1×10）" class="grow"></div>
        <div class="row" style="margin-top:6px">${sel(i, 'method', IMP_METHODS, m.method, '埋入の時期・骨造成')}</div>
        <div class="small" style="margin-top:6px">術式（いくつでも）</div>${multiHTML('imt' + i, IMP_TECH, m.tech || [])}
        <div class="row small" style="margin-top:6px">骨質 ${sel(i, 'quality', IMP_QUALITY, m.quality, '-')} 骨量 ${sel(i, 'volume', IMP_VOLUME, m.volume, '-')}</div>
        <div class="row small" style="margin-top:6px">埋入トルク（術直後） ${num(i, 'torque', m.torque, 'Ncm')} Ncm ・ ISQ 埋入時 ${num(i, 'isq1', m.isq1, '')} 印象前 ${num(i, 'isq2', m.isq2, '')}</div>
        <div class="row small" style="margin-top:6px">予測：埋入から印象まで ${num(i, 'planMonths', m.planMonths, 'か月')} か月</div>
        <div class="row small" style="margin-top:6px">
          <label class="grow">埋入日<input type="date" data-im="${i}-placeDate" value="${esc(m.placeDate || '')}"></label>
          <label class="grow">印象日<input type="date" data-im="${i}-impDate" value="${esc(m.impDate || '')}"></label>
        </div>
        <p class="muted" style="margin:4px 0 0" data-imh="${i}">${esc(implantHint(m))}</p>
      </div>`
      )
      .join('')}
    <button type="button" class="btn sub sm" id="im-add" style="margin-top:8px">＋ インプラントを追加</button>
  </div>`;
}
function implantStatsHTML() {
  const r = implantRates();
  const rows = IMP_METHODS.map((t) => [t, r[t]]).filter((x) => x[1]?.n);
  if (!rows.length) return '';
  return `<h3>インプラントの実績（埋入から印象まで）</h3><table class="biz-t"><tr><th>術式</th><th>本数</th><th>平均</th><th>予測比</th><th>ISQ</th></tr>${rows
    .map(([t, x]) => {
      const ratio = x.ratios.length ? Math.round((x.ratios.reduce((a, b) => a + b, 0) / x.ratios.length) * 100) + '%' : '-';
      const isq = x.isq.length ? Math.round(x.isq.reduce((a, b) => a + b, 0) / x.isq.length) : '-';
      return `<tr><td>${t}</td><td>${x.n}</td><td>${Math.round((x.mo / x.n) * 10) / 10}か月</td><td>${ratio}</td><td>${isq}</td></tr>`;
    })
    .join('')}</table><p class="muted" style="margin:4px 0 8px">予測比＝実際の期間 ÷ 予測の期間。ISQは印象前の平均です。</p>`;
}

/* ---------- 矯正の移動量：予測と実際 ---------- */
// 1つの症例に、歯の動き（例：上顎大臼歯の遠心移動 3mm）を並べ、予測の期間と実際の期間を記録する。
// 終わった動きから「1か月あたりの移動量」を出し、次の予測の目安にする。
const MOVE_TYPES = [
  ['遠心移動', 'mm'],
  ['近心移動', 'mm'],
  ['前歯の後退', 'mm'],
  ['圧下', 'mm'],
  ['挺出', 'mm'],
  ['拡大', 'mm'],
  ['回転', '°'],
  ['傾斜の改善', '°'],
  ['トルク', '°'],
  ['その他', 'mm'],
];
const APPLIANCES = ['ワイヤー', 'マウスピース'];
const ORTHO_TECH = ['ワイヤー', 'マウスピース（院内で作製）', 'アンカースクリュー', '部分矯正', '抜歯あり', '抜歯なし', '顎間ゴム', '拡大装置', 'MFT（舌・口の筋トレ）', '保定装置'];
// 予定どおり動かなかったときの原因
const MOVE_CAUSES = ['アンカーの不足', 'メカニクスの不備', '干渉（咬合・隣接歯など）', 'コンプライアンス不足（顎間ゴム・装着時間）', '失活歯などの局所因子', '骨の状態（皮質骨・骨密度）', 'その他'];
// 予定より時間がかかった、または予定の量まで動かなかった
const moveShort = (m) => (Number(m.planMonths) && Number(m.actualMonths) > Number(m.planMonths)) || (Number(m.plan) && m.actual !== '' && m.actual != null && Number(m.actual) < Number(m.plan));
const moveUnit = (t) => MOVE_TYPES.find((x) => x[0] === t)?.[1] || 'mm';
// 終わった動きの記録から、種類（と装置）ごとの平均速度
function moveRates() {
  const out = {};
  for (const c of S.bigcases)
    for (const m of c.moves || []) {
      const amt = Number(m.actual) || Number(m.plan);
      const mo = Number(m.actualMonths);
      if (!amt || !mo) continue;
      for (const key of [m.type, `${m.type}|${c.appliance || ''}`]) {
        out[key] = out[key] || { amt: 0, mo: 0, n: 0, ratios: [] };
        out[key].amt += amt;
        out[key].mo += mo;
        out[key].n++;
        if (Number(m.planMonths)) out[key].ratios.push(mo / Number(m.planMonths));
      }
    }
  return out;
}
function moveHint(m, appliance) {
  const r = moveRates();
  const own = r[`${m.type}|${appliance || ''}`];
  const base = own && own.n ? own : r[m.type];
  const u = moveUnit(m.type);
  const bits = [];
  if (base && base.n) {
    const rate = base.amt / base.mo;
    bits.push(`これまで${base.n}件の平均 ${Math.round(rate * 100) / 100}${u}/月${own && own.n ? `（${appliance}）` : ''}`);
    if (Number(m.plan)) bits.push(`→ ${m.plan}${u}なら約${Math.round((Number(m.plan) / rate) * 10) / 10}か月`);
    if (base.ratios.length) {
      const avg = base.ratios.reduce((a, b) => a + b, 0) / base.ratios.length;
      bits.push(`予測に対して実際は平均${Math.round(avg * 100)}%`);
    }
  } else bits.push('まだ過去の記録がありません。終わったら実際の量と期間を入れると、次から目安が出ます');
  if (Number(m.actual || m.plan) && Number(m.actualMonths)) bits.push(`この症例：${Math.round((Number(m.actual || m.plan) / Number(m.actualMonths)) * 100) / 100}${u}/月`);
  if (Number(m.planMonths) && Number(m.actualMonths)) {
    const d = Math.round((Number(m.actualMonths) - Number(m.planMonths)) * 10) / 10;
    bits.push(`予測との差 ${d > 0 ? '＋' : ''}${d}か月`);
  }
  return bits.join(' ・ ');
}
function movesHTML(c) {
  const moves = c.moves || [];
  return `<div class="card"><h2>歯の移動：予測と実際</h2>
    <h3>装置</h3>${choicesHTML('bgapp', APPLIANCES.map((a) => [a, a]), c.appliance || null)}
    <h3>矯正の方法（いくつでも）</h3>${multiHTML('bgortho', ORTHO_TECH, (c.orthoTech || []).map((x) => (x === 'ワイヤー（表側）' ? 'ワイヤー' : x)))}
    <p class="muted" style="margin:6px 0 0">術前の分析で決めた動きを1つずつ入れます（例：上顎両側6 の遠心移動 3mm）。終わったら実際の量と期間を入れてください。</p>
    ${moves
      .map(
        (m, i) => `<div class="exercise">
        <div class="row">
          <select data-mv="${i}-type" class="grow">${MOVE_TYPES.map(([t]) => `<option ${t === m.type ? 'selected' : ''}>${t}</option>`).join('')}</select>
          <input type="text" data-mv="${i}-where" value="${esc(m.where || '')}" placeholder="部位（例：上顎両側6）" class="grow">
          <button type="button" class="btn ghost sm" data-mvdel="${i}">✕</button>
        </div>
        <div class="row small" style="margin-top:6px">予測 <input type="number" inputmode="decimal" class="num" data-mv="${i}-plan" value="${esc(m.plan ?? '')}"> <span data-mvu="${i}">${moveUnit(m.type)}</span> を
          <input type="number" inputmode="decimal" class="num" data-mv="${i}-planMonths" value="${esc(m.planMonths ?? '')}"> か月</div>
        <div class="row small" style="margin-top:4px">実際 <input type="number" inputmode="decimal" class="num" data-mv="${i}-actual" value="${esc(m.actual ?? '')}" placeholder="量"> <span data-mvu="${i}">${moveUnit(m.type)}</span> を
          <input type="number" inputmode="decimal" class="num" data-mv="${i}-actualMonths" value="${esc(m.actualMonths ?? '')}" placeholder="期間"> か月</div>
        <p class="muted" style="margin:4px 0 0" data-mvh="${i}">${esc(moveHint(m, c.appliance))}</p>
        <details style="margin-top:6px" ${moveShort(m) || (m.causes || []).length ? 'open' : ''}><summary class="small">予定どおり動かなかった原因${(m.causes || []).length ? `（${m.causes.length}）` : ''}</summary>
          ${multiHTML('mvc' + i, MOVE_CAUSES, m.causes || [])}
          <input type="text" data-mv="${i}-why" value="${esc(m.why || '')}" placeholder="考察（例：上顎のアンカーが弱く、前歯が前に出た）" style="margin-top:6px">
        </details>
      </div>`
      )
      .join('')}
    <button type="button" class="btn sub sm" id="mv-add" style="margin-top:8px">＋ 動きを追加</button>
  </div>`;
}
function moveStatsHTML() {
  const r = moveRates();
  const rows = MOVE_TYPES.map(([t, u]) => [t, u, r[t]]).filter((x) => x[2]?.n);
  if (!rows.length) return '';
  return `<h3>歯の移動の実績（1か月あたり）</h3><table class="biz-t"><tr><th>動き</th><th>件数</th><th>平均の速さ</th><th>予測比</th></tr>${rows
    .map(([t, u, x]) => {
      const avg = x.ratios.length ? Math.round((x.ratios.reduce((a, b) => a + b, 0) / x.ratios.length) * 100) + '%' : '-';
      return `<tr><td>${t}</td><td>${x.n}</td><td>${Math.round((x.amt / x.mo) * 100) / 100}${u}/月</td><td>${avg}</td></tr>`;
    })
    .join('')}</table><p class="muted" style="margin:4px 0 8px">予測比＝実際の期間 ÷ 予測の期間。100%より大きいと、予測より時間がかかっています。</p>${moveCausesHTML()}`;
}
function moveCausesHTML() {
  const cnt = {};
  for (const c of S.bigcases) for (const m of c.moves || []) for (const k of m.causes || []) cnt[k] = (cnt[k] || 0) + 1;
  const rows = Object.entries(cnt).sort((a, b) => b[1] - a[1]);
  if (!rows.length) return '';
  return `<h3>予定どおり動かなかった原因（多い順）</h3>${rows.map(([k, n]) => `<div class="row small" style="justify-content:space-between;padding:2px 0"><span>${esc(k)}</span><b>${n}件</b></div>`).join('')}`;
}

const BIG_STATUS = [['contract', '契約済み'], ['treat', '治療中'], ['done', '完了']];
const monthsBetween = (a, b) => (a && b ? Math.round((daysBetween(a, b) / 30.4) * 10) / 10 : null);
/* 材料の単価表・時間の費用（設定に保存）。単価は円、症例には「その時の単価」を写して残す */
const MAT_DEFAULT = [
  { id: 'imp', name: 'インプラント体', unit: '本', price: '' },
  { id: 'abt', name: 'アバットメント', unit: '個', price: '' },
  { id: 'bone', name: '骨補填材', unit: '本', price: '' },
  { id: 'mem', name: 'メンブレン（膜）', unit: '枚', price: '' },
  { id: 'resin', name: 'プリンターのレジン', unit: 'ml', price: '' },
];
const LABP_DEFAULT = [
  { id: 'zr', name: 'ジルコニアクラウン', unit: '本', price: '' },
  { id: 'emax', name: 'e.max・ラミネートベニア', unit: '本', price: '' },
  { id: 'impsup', name: 'インプラント上部構造', unit: '本', price: '' },
  { id: 'tek', name: 'プロビジョナル（仮歯）', unit: '本', price: '' },
];
const matMaster = () => (S.settings.matPrices ||= structuredClone(MAT_DEFAULT));
const INSP_DEFAULT = [
  { id: 'srp', name: '全顎SRP算定 → 再評価まで', unit: '回', price: '' },
  { id: 'opf', name: '歯周外科処置 → 再評価まで', unit: '回', price: '' },
  { id: 'regen', name: '歯周外科（再生療法を含む） → 再評価まで', unit: '回', price: '' },
];
const labMaster = () => (S.settings.labPrices ||= structuredClone(LABP_DEFAULT));
const insMaster = () => (S.settings.insPrices ||= structuredClone(INSP_DEFAULT));
const COST_KINDS = {
  insItems: { title: '保険点数の見通し', master: insMaster, key: 'insPrices', unit: '点' },
  mats: { title: '材料', master: matMaster, key: 'matPrices', unit: '円' },
  labItems: { title: '技工（外注）', master: labMaster, key: 'labPrices', unit: '円' },
};
const hourCost = () => Number(S.settings.hourCost) || 0;
const itemsYen = (arr) => (arr || []).reduce((a, m) => a + (Number(m.qty) || 0) * (Number(m.price) || 0), 0);
const matYen = (c) => itemsYen(c.mats);
const linkedLabs = (c) => S.labs.filter((j) => (c.labIds || []).includes(j.id));
const linkedLabMin = (c) => linkedLabs(c).reduce((a, j) => a + labMinutes(j), 0);
function bigCalc(c) {
  const insPlan = itemsYen(c.insItems);
  const insAct = c.insPoints !== '' && c.insPoints != null ? Number(c.insPoints) || 0 : null;
  const revenue = (Number(c.contract) || 0) + ((insAct ?? insPlan) * 10) / 10000;
  const lab = (c.lab !== '' && c.lab != null ? Number(c.lab) || 0 : loSum(c) / 10000) + itemsYen(c.labItems) / 10000;
  const mat = (Number(c.material) || 0) + matYen(c) / 10000;
  const cost = lab + mat + (Number(c.otherCost) || 0);
  const profit = revenue - cost;
  const designH = (Number(c.designHours) || 0) + linkedLabMin(c) / 60;
  const chairH = c.chairHours !== '' && c.chairHours != null ? Number(c.chairHours) || 0 : stepSum(c, 'act') / 60;
  const hours = chairH + designH;
  const timeCost = hourCost() && hours ? (hours * hourCost()) / 10000 : 0;
  const visits = c.visitDates?.length || Number(c.visits) || 0;
  const months = monthsBetween(c.start, c.end || (c.status === 'done' ? '' : c.start && today()));
  return {
    revenue,
    lab,
    cost,
    profit,
    rate: revenue ? profit / revenue : null,
    visits,
    months,
    perHour: hours ? profit / hours : null,
    insPlan,
    insAct,
    mat,
    designH,
    hours,
    timeCost,
    profit2: profit - timeCost,
    rate2: revenue && timeCost ? (profit - timeCost) / revenue : null,
    visitDiff: c.planVisits && visits ? visits - Number(c.planVisits) : null,
    monthDiff: c.planMonths && months != null ? Math.round((months - Number(c.planMonths)) * 10) / 10 : null,
  };
}
const man1 = (n) => `${(Math.round(n * 10) / 10).toLocaleString()}万円`;
const sign = (n) => (n > 0 ? `＋${n}` : `${n}`);

function bigCasesHTML() {
  const list = [...S.bigcases].sort((a, b) => ((a.contractOn || '') < (b.contractOn || '') ? 1 : -1));
  const done = list.filter((c) => c.status === 'done' && bigCalc(c).rate != null);
  const avg = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null);
  const byKind = BIG_KINDS.map((k) => {
    const xs = done.filter((c) => hasKind(c, k)).map(bigCalc);
    return { k, n: xs.length, rate: avg(xs.map((x) => x.rate)), rate2: avg(xs.filter((x) => x.rate2 != null).map((x) => x.rate2)), ph: avg(xs.filter((x) => x.perHour != null).map((x) => x.perHour)), vd: avg(xs.filter((x) => x.visitDiff != null).map((x) => x.visitDiff)), md: avg(xs.filter((x) => x.monthDiff != null).map((x) => x.monthDiff)) };
  }).filter((x) => x.n);
  return `<div class="card">
    <h2>大型症例の収支 <span class="small">${list.length}件</span></h2>
    <p class="muted" style="margin:0 0 8px">50万円以上の全顎矯正・インプラント・フルマウスと、歯周組織再生療法など。名前は入れず、目印（カルテ番号の下2けたなど）で記録します。</p>
    ${
      byKind.length
        ? `<table class="biz-t"><tr><th>種類（完了）</th><th>件数</th><th>利益率</th><th>時間代込み</th><th>1時間</th><th>回数の差</th><th>期間の差</th></tr>${byKind
            .map(
              (x) => `<tr><td>${x.k}</td><td>${x.n}</td><td>${Math.round(x.rate * 100)}%</td><td>${x.rate2 != null ? Math.round(x.rate2 * 100) + '%' : '-'}</td><td>${x.ph != null ? man1(x.ph) : '-'}</td><td>${x.vd != null ? sign(Math.round(x.vd * 10) / 10) + '回' : '-'}</td><td>${x.md != null ? sign(Math.round(x.md * 10) / 10) + 'か月' : '-'}</td></tr>`
            )
            .join('')}</table><p class="muted" style="margin:4px 0 8px">差は「実際 − 見通し」。プラスなら見通しより多くかかっています。</p>`
        : ''
    }
    ${list
      .map((c) => {
        const x = bigCalc(c);
        return `<div class="list-item" data-big="${c.id}"><div class="row" style="justify-content:space-between"><b>${c.src ? '📄 ' : ''}${esc(kindLabel(c))}${c.mark ? ` <span class="muted">${esc(c.mark)}</span>` : ''}${c.check ? ' <span class="small" style="color:#b5602f">⚠確認</span>' : ''}</b>
          <span class="small">${(c.photos || []).length ? `📷${c.photos.length} ` : ''}${esc(BIG_STATUS.find((s) => s[0] === c.status)?.[1] || '')}</span></div>
          <div class="meta">契約${man1(Number(c.contract) || 0)}${x.rate != null && x.cost ? ` ・ 利益${man1(x.profit)}（${Math.round(x.rate * 100)}%）` : ''}${x.rate2 != null ? ` ・ 時間代込み${Math.round(x.rate2 * 100)}%` : ''}${x.hours ? ` ・ ${Math.round(x.hours * 10) / 10}時間` : ''}${x.visits ? ` ・ ${x.visits}回` : ''}${x.months != null ? ` ・ ${x.months}か月` : ''}</div>
          ${c.core ? `<div class="case-core-line">🎯 ${esc(c.core.split('\n')[0]).slice(0, 70)}</div>` : ''}
          ${c.summary ? `<div class="case-sum-line">${esc(c.summary.split('\n')[0]).slice(0, 70)}</div>` : ''}
          ${(c.ideas || []).length ? `<div class="meta">💡 試したい${c.ideas.filter((d) => (d.status || 'idea') === 'idea').length}件・🧪 試した${c.ideas.filter((d) => d.status === 'tried').length}件</div>` : ''}
          ${caseTags(c).length ? `<div class="case-tags">${caseTags(c).map((t) => `<span>${esc(t)}</span>`).join('')}</div>` : ''}
          ${x.visitDiff != null || x.monthDiff != null ? `<div class="meta">見通しとの差：${x.visitDiff != null ? `回数${sign(x.visitDiff)}` : ''}${x.monthDiff != null ? ` 期間${sign(x.monthDiff)}か月` : ''}</div>` : ''}</div>`;
      })
      .join('')}
    ${moveStatsHTML()}
    ${implantStatsHTML()}
    ${regenStatsHTML()}
    ${phaseStatsHTML()}
    ${stepStatsHTML()}
    ${caseStatsHTML()}
    ${ideaStatsHTML()}
    <button class="btn sub wide" id="big-add" style="margin-top:8px">＋ 大型症例を追加</button>
    <button class="btn ghost wide" id="big-matset" style="margin-top:8px">⚙ 保険点数・材料・技工の単価と時間の費用を設定</button>
    <button class="btn ghost wide" id="plan-base" style="margin-top:8px">治療計画のベースを見る・書き足す</button>
    ${S.bigcases.some((c) => c.status === 'done') ? '<button class="btn ghost wide" id="big-ask" style="margin-top:8px">完了した症例のふりかえりをClaudeに頼む文章をコピー</button>' : ''}
  </div>`;
}

// 治療計画のベース（ADI大阪2026 二宮先生の講演から）。Claudeに頼む文章の頭に付ける。設定で書き直せる。
const PLAN_BASE_DEFAULT = `【治療目標（計画書の最初に書く）】
0 患者の要望に配慮する／1 咀嚼系のすべての構造に疾患がない／2 健康な歯周組織を維持できる／3 顎関節が安定している／4 咬合が安定している／5 健康な歯を維持できる／6 口腔機能が快適／7 望ましい審美性／8 患者の年齢・背景・時間（治療期間）を考慮する／9 生体の組織をなるべく保全する。0・8・9を特に重視。きれいな修復物も、顎関節・筋肉・歯・気道との調和がなければ壊れる。

【計画を立てる順番】
1 原因の診断（摩耗なら 異常機能／機能＝咀嚼運動の幅が狭い／修飾因子＝睡眠時無呼吸・酸蝕・逆流性食道炎・薬）
2 既往歴
3 顎関節をPiper分類で評価（1・2=低、3A/3B=中、4A/4B/5A/5B=高リスク）。「前歯がすり減っている＝顎関節が悪い」は思い込み
4 下顎位はReference Positionで採得。RPでの早期接触は最遠心の歯に多い。気づかず削ると、変化なし／即時に変化（クリアランス消失）／遅れて変化（咬合干渉）
5 VDOを上げるか、矯正（アンカースクリュー）で圧下してスペースを作るか
6 咬合平面は咬筋の向きと直交するか
7 歯の大きさ（補綴）と位置（矯正）を分けて考える
8 削る量を最小にする補綴（オンレー、ベニア、接着ブリッジ、垂直形成）

【前歯】切縁の位置から決める（ワックスアップ→モックアップ試適）。唇側に足してエナメル質を残す。中切歯の幅/長さ比の目安約80%。歯間乳頭の理想4〜5mm、足りなければ矯正的挺出。作れる乳頭の高さ：歯–歯5／歯–ポンティック6.5／ポンティック同士6／歯–インプラント4.5／インプラント–ポンティック5.5／インプラント同士3.5mm。ガミースマイルは原因を鑑別してから（上唇の長さ 女20〜22・男22〜24mm、動き6〜8mm）。
【矯正・インプラント】LOT・IPR・圧下・挺出を補綴の前準備に。若い人の前歯インプラントは成人後の顎顔面成長でずれる可能性。側切歯1本欠損は片側リテーナーの接着ブリッジも選択肢（10年生存率 片側94.4%・両側67.3%）。連結部 ジルコニア5mm²／二ケイ酸リチウム12mm²以上。
【垂直形成】フィニッシュラインを作らず、マージンの深さは技工士が決める。高齢者・歯肉退縮・歯頸線不揃い・根管治療歯に。形成後の付着の治癒に約40日。

【計画に必ず書くこと】段階ごとの期間の見通し（診断／歯周・根管／矯正／プロビ／最終補綴）、VDOを変えるかと理由、顎関節のPiperステージとリスク、削る量を減らす工夫。`;
const planBase = () => (S.settings.planBase || PLAN_BASE_DEFAULT).trim();
const planBaseBlock = () => `■ 治療計画の前提（この考え方に沿って答えてください。外れる場合は理由も）\n${planBase()}\n\n`;
function caseAskPrompt(c) {
  return `${planBaseBlock()}歯科医院の院長です。次の症例の治療計画を一緒に考えてください。患者さんが特定できる情報は含めていません。

■ この症例
${bigRow(c)}

■ お願い
- 上の前提の「治療目標」と「計画を立てる順番」に沿って、診断で足りない情報と、治療の段階・順番を
- 段階ごとの回数と期間の見通し（全体の期間も）
- VDOを変えるべきか、顎関節で気をつけること
- 削る量を減らす工夫と、代わりの選択肢（費用や期間が違う案があれば2〜3案）
- 患者さんへの説明で伝えるべきリスク`;
}
function openPlanBase() {
  const sheet = openSheet('治療計画のベース', `
    <p class="muted">Claudeに頼む文章の頭に、毎回この内容が付きます。学んだことが増えたら書き足してください。</p>
    <textarea id="pb-text" style="min-height:360px">${esc(planBase())}</textarea>
    <div class="row" style="margin-top:8px"><button class="btn grow" id="pb-save">保存</button><button class="btn ghost" id="pb-reset">最初の内容に戻す</button></div>`);
  $('#pb-save', sheet).onclick = () => {
    const t = $('#pb-text', sheet).value.trim();
    S.settings.planBase = t && t !== PLAN_BASE_DEFAULT.trim() ? t : '';
    save('settings');
    closeSheet();
    toast('保存しました');
  };
  $('#pb-reset', sheet).onclick = () => {
    if (!confirm('最初の内容（ADI大阪2026のまとめ）に戻しますか？')) return;
    $('#pb-text', sheet).value = PLAN_BASE_DEFAULT;
  };
}

function bigRow(c) {
      const x = bigCalc(c);
      return `${kindLabel(c)}｜提示${c.offer || '-'}万・契約${c.contract || '-'}万｜保険${c.insPoints || 0}点｜技工${Math.round(x.lab * 10) / 10}万・材料${c.material || 0}万・その他${c.otherCost || 0}万｜利益${man1(x.profit)}（${x.rate != null ? Math.round(x.rate * 100) : '-'}%）｜回数 見通し${c.planVisits || '-'}→実際${x.visits || '-'}｜期間 見通し${c.planMonths || '-'}か月→実際${x.months ?? '-'}か月｜チェア${c.chairHours || '-'}時間${x.perHour != null ? `（1時間あたり${man1(x.perHour)}）` : ''}${c.core ? `｜要点：${c.core}` : ''}${(c.askDocs || []).filter((d) => d.name).length ? `｜相談：${c.askDocs.filter((d) => d.name).map((d) => `${d.name}（${d.status === 'asked' ? '相談済み' : '相談したい'}）${d.q ? ' 質問：' + d.q : ''}${d.a ? ' 答え：' + d.a : ''}`).join('、')}` : ''}${c.summary ? `｜概要：${c.summary}` : ''}${perioCalc(c.perio).stage ? `｜歯周炎 ステージ${perioCalc(c.perio).stage}・グレード${perioCalc(c.perio).grade || '-'}` : ''}${c.review ? `｜メモ：${c.review}` : ''}${ideasText(c)}${(c.orthoTech || []).length ? `｜矯正の方法：${c.orthoTech.join('・')}` : ''}${(c.moves || []).length ? `｜移動（${c.appliance || '装置不明'}）：${c.moves.map((m) => `${m.where || ''}${m.type} 予測${m.plan || '-'}${moveUnit(m.type)}/${m.planMonths || '-'}か月→実際${m.actual || '-'}${moveUnit(m.type)}/${m.actualMonths || '-'}か月${(m.causes || []).length ? `（原因：${m.causes.join('・')}）` : ''}${m.why ? `［考察：${m.why}］` : ''}`).join('、')}` : ''}${(c.implants || []).length ? `｜インプラント：${c.implants.map((m) => `${m.site || ''} ${m.method || '術式不明'} 骨質${m.quality || '-'}・骨量${m.volume || '-'} 埋入トルク${m.torque || '-'}Ncm ISQ${m.isq1 || '-'}→${m.isq2 || '-'} 予測${m.planMonths || '-'}か月→実際${impActual(m) ?? '-'}か月`).join('、')}` : ''}${(c.phases || []).filter((m) => m.name && (m.planMonths || m.start)).length ? `｜段階：${c.phases.filter((m) => m.name && (m.planMonths || m.start)).map((m) => `${m.name} 見通し${m.planVisits || '-'}回/${m.planMonths || '-'}か月→実際${m.visits || '-'}回/${phMonths(m) ?? '-'}か月${(m.causes || []).length ? `（原因：${m.causes.join('・')}）` : ''}${m.why ? `［考察：${m.why}］` : ''}`).join('、')}` : ''}${(c.labOrders || []).length ? `｜外注技工：${c.labOrders.map((m) => `${m.lab || '-'} ${m.item || ''}${m.units || 1}本 1本${loUnit(m) ? Math.round(loUnit(m)).toLocaleString() + '円' : '-'} 仕上がり${LO_QUALITY.find((q) => q[0] === String(m.quality))?.[1] || '-'}${m.note ? `［${m.note}］` : ''}`).join('、')}` : ''}${(c.regen || []).length ? `｜再生療法：${c.regen.map((m) => `${m.site || ''} ${m.defect || '欠損不明'}${m.furc && m.furc !== 'なし' ? `・分岐部${m.furc}` : ''} ${rgMats(m).join('+') || '材料不明'} ${rgText(m)}${(m.causes || []).length ? `（原因：${m.causes.join('・')}）` : ''}${m.why ? `［考察：${m.why}］` : ''}`).join('、')}` : ''}`;
}
function bigAskPrompt() {
  const rows = S.bigcases.filter((c) => c.status === 'done').map(bigRow);
  return `${planBaseBlock()}歯科医院の院長です。50万円以上の自費の大型症例（全顎矯正・インプラント・フルマウス・歯周組織再生療法）の収支をふりかえりたいです。患者さんが特定できる情報は含めていません。

■ お願い
- 種類ごとに、利益率と、見通しと実際の差（回数・期間）の傾向を読み取ってください
- 料金設定や見積もり（回数・期間の見通し）で、見直したほうがよさそうな点を具体的に
- 技工料・材料費の割合で気になるところ
- 矯正の歯の移動（種類ごとの1か月あたりの速さ、予測と実際の差）から、次の予測の立て方で気をつけること
- 予定どおり動かなかった原因（アンカー、メカニクス、干渉、コンプライアンス、局所因子など）の傾向と、次の症例で先回りしてできる対策
- 歯周組織再生療法（欠損形態・材料ごとのPD減少・CAL獲得、改善しなかった原因）から、症例選択と術式選択で気をつけること
- インプラント（術式・骨質・骨量・埋入トルク・ISQごとの、埋入から印象までの期間と予測との差）から、次の予測の立て方で気をつけること
- フルマウスの段階ごと（歯周基本治療・根管治療・外科・プロビジョナル・最終補綴など）の見通しと実際の差、長くかかった原因から、次の見通しの立て方
- 技工所ごとの料金と仕上がり・再製作のバランスと、症例や補綴の種類ごとの使い分け
- 次から記録するとよい数字があれば

■ 完了した症例
${rows.join('\n')}`;
}

// 見積書・治療計画書の写真から、Claudeのアプリで数字を読み取ってもらう
const BIG_PROMPT = `この写真は、歯科医院の自費診療の「見積書」または「治療計画書」です。次の項目を読み取って、JSONだけを \`\`\`json のコードブロック1つで出してください。
・患者さんの氏名・住所・生年月日・電話番号などの個人情報は、絶対に出力しない
・金額は「万円」の数値（例：55万円→55、1,320,000円→132）。分からない項目は null
・kind は 全顎矯正／インプラント／フルマウス／その他 のどれか
・offer は提示（見積）の合計、contract は値引き後や契約の金額が書いてあればその金額（なければ offer と同じ）
・planVisits は予定の来院回数、planMonths は予定の治療期間（月）
・lab と material は、技工料・材料費（インプラント体など）が書いてある場合だけ
・items は治療内容の内訳を短く（例："#36 インプラント 1本 45万"）。氏名は入れない
{"kind":"","offer":null,"contract":null,"planVisits":null,"planMonths":null,"lab":null,"material":null,"items":[]}`;
function parseBigReply(text) {
  const block = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = block ? block[1] : text;
  const a = body.indexOf('{');
  const b = body.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('nojson');
  return JSON.parse(body.slice(a, b + 1));
}

function bigCalcHTML(x) {
  return `
        <h2>収支</h2>
        <div class="stats">
          <div class="stat"><div class="v">${man1(x.revenue)}</div><div class="l">収入（契約＋保険${x.insAct == null && x.insPlan ? '・見通し' : ''}）</div></div>
          ${x.insPlan || x.insAct ? `<div class="stat"><div class="v">${(x.insAct ?? x.insPlan).toLocaleString()}点</div><div class="l">保険 ${x.insAct != null ? `実際${x.insPlan ? `（見通し${x.insPlan.toLocaleString()}点・${x.insAct - x.insPlan >= 0 ? '＋' : '−'}${Math.abs(x.insAct - x.insPlan).toLocaleString()}）` : ''}` : '見通し'}</div></div>` : ''}
          <div class="stat"><div class="v">${man1(x.cost)}</div><div class="l">経費（技工${man1(x.cost - x.mat)}・材料${man1(x.mat)}）</div></div>
          <div class="stat"><div class="v">${man1(x.profit)}</div><div class="l">利益</div></div>
          <div class="stat"><div class="v">${x.rate != null ? Math.round(x.rate * 100) + '%' : '-'}</div><div class="l">利益率</div></div>
          ${x.hours ? `<div class="stat"><div class="v">${Math.round(x.hours * 10) / 10}時間</div><div class="l">かかった時間（デザイン・院内作業${Math.round(x.designH * 10) / 10}時間）</div></div>` : ''}
          ${x.timeCost ? `<div class="stat"><div class="v">${man1(x.profit2)}</div><div class="l">時間代${man1(x.timeCost)}を引いた利益（${Math.round(x.rate2 * 100)}%）</div></div>` : ''}
        </div>
        <p class="small" style="margin:8px 0 0">${x.months != null ? `期間 ${x.months}か月` : ''}${x.monthDiff != null ? `（見通し${sign(x.monthDiff)}か月）` : ''}${x.visitDiff != null ? ` ・ 回数 見通し${sign(x.visitDiff)}回` : ''}${x.perHour != null ? ` ・ 1時間あたり${man1(x.perHour)}` : ''}</p>
        <p class="muted" style="margin:4px 0 0">保険は点数×10円で計算。${hourCost() ? `時間代は1時間${hourCost().toLocaleString()}円で計算。` : '「単価・時間の費用を設定」で1時間あたりの費用を入れると、時間代を引いた利益も出ます。'}</p>`;
}

function openBigCase(id) {
  const existing = id ? S.bigcases.find((c) => c.id === id) : null;
  const c = existing ? structuredClone(existing) : { id: uid(), created: Date.now(), kind: '全顎矯正', kinds: ['全顎矯正'], status: 'contract', mark: '', contractOn: today(), visitDates: [] };
  c.visitDates = c.visitDates || [];
  const num = (k, label, unit, ph = '') => `<label class="field grow"><span>${label}（${unit}）</span><input type="number" inputmode="decimal" data-bg="${k}" value="${esc(c[k] ?? '')}" placeholder="${ph}"></label>`;
  const draw = () => {
    if (hasKind(c, 'フルマウス') && !(c.phases || []).length) c.phases = PH_DEFAULT.map((name) => ({ name }));
    const x = bigCalc(c);
    const sheet = openSheet(existing ? '大型症例' : '大型症例を追加', `
      <div class="card">
        <h2>見積書・治療計画書の写真から</h2>
        <p class="muted" style="margin:0 0 8px">① を押してClaudeのアプリに写真と一緒に送り、返事のコード欄をコピーして ② を押すと、金額や見通しが入ります。名前は読み取らないよう頼んであります。</p>
        <div class="row"><button type="button" class="btn sub grow" id="bg-copy">① 頼む文章をコピー</button><button type="button" class="btn grow" id="bg-paste">② 貼り付ける</button></div>
      </div>
      ${caseSummaryHTML(c)}
      ${ideasHTML(c)}
      <h3>種類（いくつでも選べます）</h3>${multiHTML('bgkind', BIG_KINDS, bigKinds(c))}
      <h3>状態</h3>${choicesHTML('bgst', BIG_STATUS, c.status)}
      ${c.src ? `<div class="card" style="background:#eef6f1"><h2>📄 説明資料から</h2><p class="small"><b>${esc(c.srcTitle || '')}</b></p>${c.plan ? `<p class="small">${esc(c.plan).replace(/\n/g, '<br>')}</p>` : ''}${c.check ? `<p class="small" style="color:#b5602f">⚠ ${esc(c.check)}</p>` : ''}</div>` : ''}
      <label class="field"><span>目印（名前は入れない）</span><input type="text" id="bg-mark" value="${esc(c.mark)}" placeholder="例：カルテ下2けた 36"></label>
      <div class="card"><h2>金額</h2>
        <div class="row">${num('offer', '提示金額', '万円')}${num('contract', '契約金額', '万円')}</div>
        <div class="row">${num('insPoints', '算定できた保険点数（実際）', '点', '空欄なら下の見通しで計算')}</div>
        <div class="row">${num('lab', 'その他の技工料金', '万円', loSum(c) ? `空欄なら${Math.round(loSum(c) / 1000) / 10}` : '下の表にないもの')}${num('otherCost', 'その他の経費', '万円')}</div>
      </div>
      ${costCardHTML(c, 'insItems')}
      ${costCardHTML(c, 'mats')}
      ${costCardHTML(c, 'labItems')}
      <div class="card"><h2>かかった時間</h2>
        ${timeTapHTML(c, 'chairHours', 'チェアタイム')}
        ${stepSum(c, 'act') ? `<p class="muted small" style="margin:2px 0 0">空欄なら工程表の「実際」の合計（${minutesLabel(stepSum(c, 'act'))}）で計算します。</p>` : ''}
        ${timeTapHTML(c, 'designHours', 'デジタルのデザイン・院内作業')}
        ${labLinkHTML(c)}
      </div>
      <div class="card"><h2>見通しと実際</h2>
        <div class="row">${num('planVisits', '見通しの回数', '回')}${num('planMonths', '見通しの期間', 'か月')}</div>
        <div class="row">
          <label class="field grow"><span>契約日</span><input type="date" data-bgd="contractOn" value="${esc(c.contractOn || '')}"></label>
          <label class="field grow"><span>治療開始日</span><input type="date" data-bgd="start" value="${esc(c.start || '')}"></label>
          <label class="field grow"><span>治療終了日</span><input type="date" data-bgd="end" value="${esc(c.end || '')}"></label>
        </div>
        <div class="row" style="justify-content:space-between;align-items:center">
          <span>実際の来院 <b>${c.visitDates.length || Number(c.visits) || 0}回</b>${c.visitDates.length ? ` <span class="muted small">（最後 ${jpDate(c.visitDates[c.visitDates.length - 1])}）</span>` : ''}</span>
          <span class="row" style="gap:6px"><button type="button" class="btn sm" id="bg-plus">＋1（今日）</button><button type="button" class="btn ghost sm" id="bg-minus">−1</button></span>
        </div>
        ${!c.visitDates.length ? `<div class="row" style="margin-top:6px">${num('visits', 'まとめて入れる場合の回数', '回')}</div>` : ''}
      </div>
      ${perioHTML(c)}
      ${mriCardHTML(c)}
      ${gingivaHTML(c)}
      ${stepsHTML(c)}
      ${hasKind(c, '全顎矯正') || (c.moves || []).length ? movesHTML(c) : ''}
      ${hasKind(c, 'インプラント') || (c.implants || []).length ? implantsHTML(c) : ''}
      ${hasKind(c, '歯周組織再生療法') || (c.regen || []).length ? regenHTML(c) : ''}
      ${hasKind(c, 'フルマウス') || phHas(c) ? phasesHTML(c) : ''}
      ${labOrdersHTML(c)}
      ${photoBlockHTML(c.photos || [], (c.photos || []).length ? '経過' : '術前', BIG_PHOTO_LABELS, '写真はこのスマホの中だけに保存し、Claudeに頼む文章にも入りません。顔・名前・カルテ番号が写らないように、口の中・レントゲン・模型だけを撮りましょう（レントゲンは名前の欄が入らないように切り取って撮る）。')}
      <div class="card good" id="bg-calc">${bigCalcHTML(x)}
      </div>
      <label class="field"><span class="row" style="justify-content:space-between">ふりかえり（うまくいった点・次の見積もりに生かすこと） ${voiceBtn('bg-rev')}</span><textarea id="bg-rev">${esc(c.review || '')}</textarea></label>
      <button type="button" class="btn sub wide" id="bg-plan" style="margin-bottom:8px">この症例の治療計画をClaudeに相談（文章をコピー）</button>
      <div class="row"><button class="btn grow" id="bg-save">保存</button>${existing ? '<button class="btn ghost" id="bg-del">削除</button>' : ''}</div>`);
    const sync = () => {
      c.kinds = readMulti(sheet, 'bgkind');
      c.kind = c.kinds[0] || '';
      c.status = picked(sheet, 'bgst') || c.status;
      c.mark = $('#bg-mark', sheet).value.trim();
      $$('[data-bg]', sheet).forEach((i) => (c[i.dataset.bg] = i.value === '' ? '' : Number(i.value)));
      $$('[data-bgd]', sheet).forEach((i) => (c[i.dataset.bgd] = i.value));
      syncSteps(c, sheet);
      syncPerio(c, sheet);
      syncIdeas(c, sheet);
      if ($('[data-mr]', sheet)) c.mri = readMriExams(sheet, c.mri);
      syncItems(c, sheet, 'insItems');
      syncItems(c, sheet, 'mats');
      syncItems(c, sheet, 'labItems');
      c.review = $('#bg-rev', sheet).value;
      c.appliance = picked(sheet, 'bgapp') || c.appliance || '';
      if ($('[data-multi="bgortho"]', sheet)) c.orthoTech = readMulti(sheet, 'bgortho');
      c.phases = c.phases || [];
      c.phases.forEach((m, i) => {
        if ($(`[data-multi="phc${i}"]`, sheet)) m.causes = readMulti(sheet, 'phc' + i);
      });
      $$('[data-fm]', sheet).forEach((el) => {
        const [i, k] = el.dataset.fm.split('-');
        const m = c.phases[Number(i)];
        if (m) m[k] = ['planVisits', 'planMonths', 'visits'].includes(k) ? (el.value === '' ? '' : Number(el.value)) : el.value;
      });
      c.labOrders = c.labOrders || [];
      $$('[data-lo]', sheet).forEach((el) => {
        const [i, k] = el.dataset.lo.split('-');
        const m = c.labOrders[Number(i)];
        if (!m) return;
        m[k] = ['units', 'unitFee'].includes(k) ? (el.value === '' ? '' : Number(el.value)) : el.value;
        if (k === 'unitFee') delete m.fee;
      });
      c.regen = c.regen || [];
      c.regen.forEach((m, i) => {
        if ($(`[data-multi="rgm${i}"]`, sheet)) m.mats = readMulti(sheet, 'rgm' + i);
        if ($(`[data-multi="rgc${i}"]`, sheet)) m.causes = readMulti(sheet, 'rgc' + i);
      });
      $$('[data-rg]', sheet).forEach((el) => {
        const [i, k] = el.dataset.rg.split('-');
        const m = c.regen[Number(i)];
        if (!m) return;
        m[k] = ['pd0', 'pd1', 'cal0', 'cal1', 'bone0', 'bone1'].includes(k) ? (el.value === '' ? '' : Number(el.value)) : el.value;
      });
      c.implants = c.implants || [];
      (c.implants || []).forEach((m, i) => {
        if ($(`[data-multi="imt${i}"]`, sheet)) m.tech = readMulti(sheet, 'imt' + i);
      });
      $$('[data-im]', sheet).forEach((el) => {
        const [i, k] = el.dataset.im.split('-');
        const m = c.implants[Number(i)];
        if (!m) return;
        m[k] = ['torque', 'isq1', 'isq2', 'planMonths'].includes(k) ? (el.value === '' ? '' : Number(el.value)) : el.value;
      });
      c.moves = c.moves || [];
      c.moves.forEach((m, i) => {
        if ($(`[data-multi="mvc${i}"]`, sheet)) m.causes = readMulti(sheet, 'mvc' + i);
      });
      $$('[data-mv]', sheet).forEach((el) => {
        const [i, k] = el.dataset.mv.split('-');
        const m = c.moves[Number(i)];
        if (!m) return;
        m[k] = ['plan', 'planMonths', 'actual', 'actualMonths'].includes(k) ? (el.value === '' ? '' : Number(el.value)) : el.value;
      });
      if (c.status === 'done' && c.start && !c.end) c.end = today();
    };
    const redraw = () => {
      const top = $('.sheet').scrollTop;
      draw();
      $('.sheet').scrollTop = top;
    };
    $('#bg-plan', sheet).onclick = async () => {
      sync();
      try {
        await navigator.clipboard.writeText(caseAskPrompt(c));
        toast('コピーしました。Claudeのアプリ（治療計画のプロジェクト）に貼り付けてください', 4500);
      } catch {
        toast('自動でコピーできませんでした', 3000);
      }
    };
    bindPhotoBlock(sheet, c.id, c.photos || [], (list) => {
      sync();
      c.photos = list;
      // 保存済みの症例なら、写真の増減はすぐ記録に反映する
      const stored = S.bigcases.find((y) => y.id === c.id);
      if (stored) {
        stored.photos = list;
        save('bigcases');
      }
      redraw();
    });
    $('#bg-copy', sheet).onclick = async () => {
      try {
        await navigator.clipboard.writeText(BIG_PROMPT);
        toast('コピーしました。Claudeのアプリに写真と一緒に貼り付けてください', 4000);
      } catch {
        toast('自動でコピーできませんでした', 3000);
      }
    };
    $('#bg-paste', sheet).onclick = async () => {
      let text = '';
      try {
        text = await navigator.clipboard.readText();
      } catch {
        text = prompt('Claudeの返事を貼り付けてください') || '';
      }
      try {
        const d = parseBigReply(text);
        sync();
        if (BIG_KINDS.includes(d.kind) && !hasKind(c, d.kind)) {
          c.kinds = [...bigKinds(c), d.kind];
          c.kind = c.kinds[0];
        }
        const n = (v) => (v == null || v === '' || isNaN(Number(v)) ? null : Number(v));
        for (const k of ['offer', 'contract', 'planVisits', 'planMonths', 'lab', 'material']) if (n(d[k]) != null) c[k] = n(d[k]);
        if (c.contract == null || c.contract === '') c.contract = c.offer;
        const items = (Array.isArray(d.items) ? d.items : []).map(String).filter(Boolean);
        if (items.length) c.review = [c.review, '【見積の内訳】\n' + items.join('\n')].filter(Boolean).join('\n');
        redraw();
        toast('読み取った内容を入れました。確認してください', 3500);
      } catch {
        toast('まとめの部分が見つかりませんでした。返事の最後のコード欄をコピーしてください', 5000);
      }
    };
    bindChoices(sheet, 'bgst', () => {});
    // 金額を入れたら、その場で収支を計算し直す
    const recalc = () => (sync(), ($('#bg-calc', sheet).innerHTML = bigCalcHTML(bigCalc(c))), refreshItemSub(c, sheet));
    $$('[data-bg], [data-bgd], [data-mq], [data-mp]', sheet).forEach((i) => (i.oninput = recalc));
    // タップで数・時間を増やす（手入力もそのままできる）
    $$('[data-step]', sheet).forEach((b) => (b.onclick = () => {
      const inp = $(`[data-mq="${b.dataset.step}"]`, sheet) || $(`[data-bg="${b.dataset.step}"]`, sheet);
      const v = Math.max(0, Math.round(((Number(inp.value) || 0) + Number(b.dataset.d)) * 100) / 100);
      inp.value = v || '';
      recalc();
    }));
    $$('[data-costset]', sheet).forEach((b) => (b.onclick = () => (sync(), openMatPrices(() => draw()))));
    $('[data-insadd]', sheet)?.addEventListener('click', () => {
      const name = prompt('保険の見通しの名前（例：歯周病安定期治療 → 半年）');
      if (!name) return;
      sync();
      c.insItems = [...(c.insItems || []), { mid: uid(), name: name.trim(), unit: '回', qty: 1, price: '' }];
      redraw();
    });
    $('#bg-lablink', sheet).onclick = () => (sync(), openLabLink(c, () => draw()));
    // 移動量の入力：目安の文だけ書き換える（キーボードが閉じないように）
    const refreshMoves = () => {
      sync();
      (c.moves || []).forEach((m, i) => {
        const h = $(`[data-mvh="${i}"]`, sheet);
        if (h) h.textContent = moveHint(m, c.appliance);
        $$(`[data-mvu="${i}"]`, sheet).forEach((u) => (u.textContent = moveUnit(m.type)));
      });
    };
    $$('[data-mv]', sheet).forEach((el) => (el.oninput = refreshMoves));
    const refreshPh = () => {
      sync();
      c.phases.forEach((m, i) => {
        const h = $(`[data-phh="${i}"]`, sheet);
        if (h) h.textContent = phaseHint(m);
      });
    };
    $$('[data-fm]', sheet).forEach((el) => (el.oninput = refreshPh));
    bindSteps(c, sheet, sync, redraw, recalc);
    bindPerio(c, sheet, sync, redraw);
    bindIdeas(c, sheet, sync, redraw);
    $('#ad-add', sheet).onclick = () => (sync(), (c.askDocs = [...(c.askDocs || []), { name: '', status: 'want' }]), redraw());
    $$('[data-addel]', sheet).forEach((b) => (b.onclick = () => (sync(), c.askDocs.splice(Number(b.dataset.addel), 1), redraw())));
    (c.askDocs || []).forEach((_, i) => bindChoices(sheet, 'ads' + i, () => {}));
    $('#mr-add', sheet)?.addEventListener('click', () => (sync(), (c.mri = [...(c.mri || []), newMriExam(c.mri)]), redraw()));
    $$('[data-mrdel]', sheet).forEach((b) => (b.onclick = () => (sync(), c.mri.splice(Number(b.dataset.mrdel), 1), redraw())));
    $('#ph-add', sheet)?.addEventListener('click', () => {
      sync();
      c.phases.push({ name: '' });
      redraw();
    });
    $$('[data-phdel]', sheet).forEach(
      (b) =>
        (b.onclick = () => {
          sync();
          c.phases.splice(Number(b.dataset.phdel), 1);
          redraw();
        })
    );
    const refreshLo = () => {
      sync();
      c.labOrders.forEach((m, i) => {
        const h = $(`[data-loh="${i}"]`, sheet);
        if (h) h.textContent = labHint(m);
      });
      const sum = loSum(c);
      $('#lo-sum', sheet).textContent = sum ? `合計 ${Math.round(sum).toLocaleString()}円` : '';
      $('#bg-calc', sheet).innerHTML = bigCalcHTML(bigCalc(c));
    };
    $$('[data-lo]', sheet).forEach((el) => (el.oninput = el.tagName === 'SELECT' ? null : refreshLo));
    $$('select[data-lo]', sheet).forEach((el) => (el.onchange = refreshLo));
    $('#lo-add', sheet).onclick = () => {
      sync();
      const last = c.labOrders[c.labOrders.length - 1];
      c.labOrders.push({ id: uid(), lab: last?.lab || labNames()[0] || '', item: last?.item || '', units: 1, unitFee: last?.unitFee ?? '', date: today() });
      redraw();
    };
    $$('[data-lodel]', sheet).forEach(
      (b) =>
        (b.onclick = () => {
          sync();
          c.labOrders.splice(Number(b.dataset.lodel), 1);
          redraw();
        })
    );
    const refreshRg = () => {
      sync();
      (c.regen || []).forEach((m, i) => {
        const h = $(`[data-rgh="${i}"]`, sheet);
        if (h) h.textContent = rgText(m);
      });
    };
    $$('[data-rg]', sheet).forEach((el) => (el.oninput = refreshRg));
    $('#rg-add', sheet)?.addEventListener('click', () => {
      sync();
      c.regen.push({ site: '', defect: '', mats: [] });
      redraw();
    });
    $$('[data-rgdel]', sheet).forEach(
      (b) =>
        (b.onclick = () => {
          sync();
          c.regen.splice(Number(b.dataset.rgdel), 1);
          redraw();
        })
    );
    const refreshImps = () => {
      sync();
      (c.implants || []).forEach((m, i) => {
        const h = $(`[data-imh="${i}"]`, sheet);
        if (h) h.textContent = implantHint(m);
      });
    };
    $$('[data-im]', sheet).forEach((el) => (el.oninput = refreshImps));
    $('#im-add', sheet)?.addEventListener('click', () => {
      sync();
      c.implants.push({ site: '', method: '', planMonths: '', placeDate: '' });
      redraw();
    });
    $$('[data-imdel]', sheet).forEach(
      (b) =>
        (b.onclick = () => {
          sync();
          c.implants.splice(Number(b.dataset.imdel), 1);
          redraw();
        })
    );
    bindChoices(sheet, 'bgapp', refreshMoves);
    $('#mv-add', sheet)?.addEventListener('click', () => {
      sync();
      c.moves.push({ type: '遠心移動', where: '', plan: '', planMonths: '' });
      redraw();
    });
    $$('[data-mvdel]', sheet).forEach(
      (b) =>
        (b.onclick = () => {
          sync();
          c.moves.splice(Number(b.dataset.mvdel), 1);
          redraw();
        })
    );
    // 種類を全顎矯正にしたら、移動量の欄を出す
    $('[data-multi="bgkind"]', sheet).addEventListener('click', () => setTimeout(() => {
      const ks = readMulti(sheet, 'bgkind');
      // 全顎矯正なら歯の移動、インプラントならインプラントの欄を出す（入力済みのものは残す）
      const want = { mv: ks.includes('全顎矯正') || (c.moves || []).length > 0, im: ks.includes('インプラント') || (c.implants || []).length > 0, rg: ks.includes('歯周組織再生療法') || (c.regen || []).length > 0, ph: ks.includes('フルマウス') || phHas(c) };
      if (want.mv !== !!$('#mv-add', sheet) || want.im !== !!$('#im-add', sheet) || want.rg !== !!$('#rg-add', sheet) || want.ph !== !!$('#ph-add', sheet)) {
        sync();
        redraw();
      }
    }));
    $('#bg-plus', sheet).onclick = () => {
      sync();
      if (!c.visitDates.length && Number(c.visits)) c.visitDates = Array(Number(c.visits)).fill(c.start || today());
      c.visitDates.push(today());
      if (!c.start) c.start = today();
      if (c.status === 'contract') c.status = 'treat';
      redraw();
    };
    $('#bg-minus', sheet).onclick = () => {
      sync();
      c.visitDates.pop();
      redraw();
    };
    $('#bg-save', sheet).onclick = () => {
      sync();
      if (!c.kinds.length) return toast('種類を1つ以上選んでください');
      if (!hasKind(c, 'フルマウス') && !phHas(c)) delete c.phases;
      const i = S.bigcases.findIndex((y) => y.id === c.id);
      if (i >= 0) S.bigcases[i] = c;
      else S.bigcases.push(c);
      delete c.check; // 保存したら「⚠確認」は消す（資料から入れた分）
      save('bigcases');
      closeSheet();
      toast('保存しました');
      render();
    };
    $('#bg-del', sheet)?.addEventListener('click', () => {
      if (!confirm('この症例の記録を消しますか？')) return;
      S.bigcases = S.bigcases.filter((y) => y.id !== c.id);
      (c.photos || []).forEach((ph) => photoDel(ph.id));
      save('bigcases');
      closeSheet();
      render();
    });
  };
  draw();
}

function openBizMonth(ym) {
  const existing = ym ? S.biz.find((r) => r.ym === ym) : null;
  const r = existing ? { ...existing } : { ym: today().slice(0, 7), until: '' };
  const sheet = openSheet(existing ? `${Number(r.ym.slice(5))}月の数字` : '月を追加', `
    <div class="row">
      <label class="field grow"><span>年月</span><input type="month" id="bz-ym" value="${r.ym}"></label>
      <label class="field grow"><span>月の途中なら、集計の最終日</span><input type="date" id="bz-until" value="${esc(r.until || '')}"></label>
    </div>
    ${BIZ_FIELDS.map(([k, l, u]) => `<label class="field"><span>${l}（${u}）</span><input type="number" inputmode="numeric" data-bz="${k}" value="${esc(r[k] ?? '')}"></label>`).join('')}
    <div class="row"><button class="btn grow" id="bz-save">保存</button>${existing ? '<button class="btn ghost" id="bz-del">削除</button>' : ''}</div>`);
  $('#bz-save', sheet).onclick = () => {
    const nym = $('#bz-ym', sheet).value;
    if (!/^\d{4}-\d{2}$/.test(nym)) return toast('年月を入れてください');
    const rec = { ym: nym, until: $('#bz-until', sheet).value };
    $$('[data-bz]', sheet).forEach((i) => (rec[i.dataset.bz] = Number(i.value) || 0));
    if (existing && nym !== existing.ym) S.biz = S.biz.filter((x) => x.ym !== existing.ym);
    mergeBiz([rec]);
    closeSheet();
    toast('保存しました');
    render();
  };
  $('#bz-del', sheet)?.addEventListener('click', () => {
    if (!confirm('この月の数字を消しますか？')) return;
    S.biz = S.biz.filter((x) => x.ym !== existing.ym);
    save('biz');
    closeSheet();
    render();
  });
}

/* ========== 道具（欲しい器具・機械と、買ってどうだったか） ========== */
// S.tools：{id, created, name, maker, cat, price, why, paperId, src, url, status:'want'|'bought'|'skip', boughtOn, paid, verdict, value, feedback, photos}
const TOOL_CATS = ['器具', '機械', '材料', 'ソフト・アプリ', '本・セミナー', 'その他'];
const TOOL_STATUS = [['want', '欲しい'], ['bought', '買った'], ['skip', '見送り']];
const TOOL_VERDICT = [['5', '😍 すごく良かった'], ['4', '🙂 良かった'], ['3', '😐 ふつう'], ['2', '😕 いまいち'], ['1', '😣 失敗']];
const TOOL_VALUE = [['cheap', '安かった'], ['fair', '値段なり'], ['high', '高かった']];
const TOOL_PHOTO_LABELS = ['道具の写真', '文献の図', '動画の画面', 'カタログ・広告', '見積もり', 'その他'];
const toolPaper = (t) => (t.paperId ? S.papers.find((x) => x.id === t.paperId) : null);
const toolSrc = (t) => (toolPaper(t) ? `📄 ${toolPaper(t).title}` : t.src ? `📰 ${t.src}` : '');
const toolVerdict = (t) => TOOL_VERDICT.find((x) => x[0] === String(t.verdict))?.[1] || '';
const toolValue = (t) => TOOL_VALUE.find((x) => x[0] === t.value)?.[1] || '';
const yen = (n) => (Number(n) ? `${Number(n).toLocaleString()}円` : '');
let toolFilter = 'want';
let toolGroup = 'new'; // 'new'＝新しい順、'paper'＝文献（出どころ）ごと

// 文献（出どころ）ごとにまとめる。文献 → 動画・セミナーなど → 出どころなし の順
function toolGroupsHTML(list) {
  const groups = new Map();
  for (const t of list) {
    const pp = toolPaper(t);
    const key = pp ? 'p:' + pp.id : t.src ? 's:' + t.src : 'z:';
    if (!groups.has(key)) groups.set(key, { key, paper: pp, src: t.src, items: [] });
    groups.get(key).items.push(t);
  }
  const order = (g) => (g.key[0] === 'p' ? 0 : g.key[0] === 's' ? 1 : 2);
  return [...groups.values()]
    .sort((a, b) => order(a) - order(b) || b.items.length - a.items.length)
    .map((g) => `<div class="tool-grp">
      <div class="ref-src"${g.paper ? ` data-tlpaper="${g.paper.id}" style="cursor:pointer"` : ''}>${g.paper ? `📄 ${esc(g.paper.title || '文献')}` : g.src ? `📰 ${esc(g.src)}` : '出どころを入れていない道具'} <span class="small">${g.items.length}点</span></div>
      ${g.items.map(toolRowHTML).join('')}
      ${g.paper ? `<button class="btn ghost sm" data-tlmore="${g.paper.id}">＋ この文献の道具を追加</button>` : ''}
    </div>`)
    .join('');
}

function toolsOfPaperHTML(p) {
  const list = S.tools.filter((t) => t.paperId === p.id);
  return `<div style="margin:0 0 8px">${list.map((t) => `<div class="small tool-link" data-tool="${t.id}">🛠 ${esc(t.name || '名前なし')}${t.status === 'bought' ? ` ・ 買った${toolVerdict(t) ? ' ' + toolVerdict(t) : ''}` : t.status === 'skip' ? ' ・ 見送り' : ' ・ 欲しい'}</div>`).join('')}
    <button type="button" class="btn ghost sm" id="pp-tool">🛠 この文献で見た道具を「欲しい道具」に入れる</button></div>`;
}

function toolRowHTML(t) {
  return `<div class="list-item tool-row" data-tool="${t.id}">
    <img class="tool-th" alt="" data-tth="${t.photos?.[0]?.id || ''}"${t.photos?.length ? '' : ' hidden'}>
    <div class="grow"><b>${esc(t.name || '名前なし')}</b>${t.cat ? ` <span class="tag">${esc(t.cat)}</span>` : ''}${toolFilter === 'all' ? ` <span class="tag st-${t.status || 'want'}">${TOOL_STATUS.find((x) => x[0] === (t.status || 'want'))[1]}</span>` : ''}
      <div class="meta">${esc([t.maker, t.status === 'bought' ? yen(t.paid) || yen(t.price) : yen(t.price) && `目安 ${yen(t.price)}`].filter(Boolean).join(' ・ '))}${t.status === 'bought' && t.boughtOn ? ` ・ ${jpDate(t.boughtOn)}に購入` : ''}</div>
      ${t.status === 'bought' && (toolVerdict(t) || toolValue(t)) ? `<div class="tool-badges">${toolVerdict(t) ? `<span class="v${t.verdict}">${toolVerdict(t)}</span>` : ''}${toolValue(t) ? `<span class="p-${t.value}">${toolValue(t)}</span>` : ''}</div>` : ''}
      ${toolSrc(t) && toolGroup !== 'paper' ? `<div class="meta small">${esc(toolSrc(t))}</div>` : ''}
      ${t.status === 'bought' && t.feedback ? `<div class="small" style="margin-top:2px">「${esc(t.feedback.split('\n')[0].slice(0, 50))}${t.feedback.length > 50 ? '…' : ''}」</div>` : t.why ? `<div class="small muted" style="margin-top:2px">${esc(t.why.split('\n')[0].slice(0, 50))}</div>` : ''}
    </div></div>`;
}

function renderTools(v) {
  const by = (st) => S.tools.filter((t) => (t.status || 'want') === st);
  const bought = by('bought');
  const list = (toolFilter === 'all' ? [...S.tools] : by(toolFilter)).sort((a, b) => (toolFilter === 'bought' ? ((b.boughtOn || '') < (a.boughtOn || '') ? -1 : 1) : (b.created || 0) - (a.created || 0)));
  const spent = bought.reduce((a, t) => a + (Number(t.paid) || 0), 0);
  const cnt = (k, val) => bought.filter((t) => String(t[k]) === val).length;
  const wantSum = by('want').reduce((a, t) => a + (Number(t.price) || 0), 0);
  v.innerHTML = `
    <div class="card"><h2>道具 <span class="small">欲しい${by('want').length}・買った${bought.length}</span></h2>
      <p class="muted" style="margin:0 0 8px">文献や動画で見た器具・機械を写メごと残して、買ったら「どうだったか」「高かったか」を振り返ります。</p>
      <div class="row"><label class="btn grow" style="text-align:center">📷 写メから追加<input type="file" accept="image/*" capture="environment" id="tl-cam" hidden></label><button class="btn sub grow" id="tl-new">＋ 名前から追加</button></div>
    </div>
    ${bought.length ? `<div class="card"><h2>買ってどうだった？</h2>
      <div class="tool-sum">${TOOL_VERDICT.map(([k, l]) => `<div class="v${k}"><b>${cnt('verdict', k)}</b><span>${l.replace('すごく良かった', 'すごく良い').replace('良かった', '良い').replace(' ', '<br>')}</span></div>`).join('')}</div>
      <div class="tool-sum two">${TOOL_VALUE.map(([k, l]) => `<div class="p-${k}"><b>${cnt('value', k)}</b><span>${l}</span></div>`).join('')}</div>
      ${spent ? `<p class="small" style="margin:6px 0 0">買った道具の合計 <b>${spent.toLocaleString()}円</b>（値段を入れたもの）</p>` : ''}</div>` : ''}
    <div class="card">
      ${choicesHTML('tlf', [...TOOL_STATUS.map(([k, l]) => [k, `${l}（${by(k).length}）`]), ['all', `すべて（${S.tools.length}）`]], toolFilter)}
      <div class="row small" style="gap:6px;margin-top:8px;align-items:center">並べ方 ${choicesHTML('tlg', [['new', '新しい順'], ['paper', '文献ごと']], toolGroup)}</div>
      ${toolFilter === 'want' && wantSum ? `<p class="small muted" style="margin:6px 0 0">欲しい道具の目安の合計 ${wantSum.toLocaleString()}円</p>` : ''}
      <div style="margin-top:6px">${(toolGroup === 'paper' && list.length ? toolGroupsHTML(list) : list.map(toolRowHTML).join('')) || `<p class="muted">${toolFilter === 'want' ? 'まだありません。文献や動画で気になった道具を写メで残しましょう。文献の画面の「🛠 この文献で見た道具」からも入れられます。' : 'まだありません。'}</p>`}</div>
    </div>`;
  bindChoices(v, 'tlf', (x) => {
    toolFilter = x || toolFilter;
    render();
  });
  bindChoices(v, 'tlg', (x) => {
    toolGroup = x || toolGroup;
    render();
  });
  $$('[data-tlpaper]', v).forEach((el) => (el.onclick = () => openPaper(el.dataset.tlpaper)));
  $$('[data-tlmore]', v).forEach((el) => (el.onclick = () => openTool(null, { paperId: el.dataset.tlmore })));
  $$('[data-tth]', v).forEach(async (im) => im.dataset.tth && (im.src = await thumbURL(im.dataset.tth)));
  $$('[data-tool]', v).forEach((el) => (el.onclick = () => openTool(el.dataset.tool)));
  $('#tl-new', v).onclick = () => openTool(null);
  $('#tl-cam', v).onchange = async (e) => {
    const f = [...e.target.files];
    if (!f.length) return;
    const id = uid();
    toast('保存しています…');
    const photos = await addPhotos(f, id, '道具の写真');
    openTool(null, { id, photos });
  };
}

function openTool(id, init = {}) {
  const existing = id ? S.tools.find((t) => t.id === id) : null;
  const t = existing ? structuredClone(existing) : { id: init.id || uid(), created: Date.now(), name: '', maker: '', cat: null, price: '', why: '', paperId: init.paperId || null, src: '', url: '', status: 'want', boughtOn: '', paid: '', verdict: null, value: null, feedback: '', photos: init.photos || [] };
  const papers = [...S.papers].sort((a, b) => (b.created || 0) - (a.created || 0));
  const draw = () => {
    const bought = t.status === 'bought';
    const sheet = openSheet(existing ? '道具' : '欲しい道具を追加', `
      <label class="field"><span>名前</span><input type="text" id="tl-name" value="${esc(t.name)}" placeholder="例：マイクロ用ミラー、超音波チップ"></label>
      <div class="row" style="gap:8px"><label class="field grow" style="margin:0"><span>メーカー・型番（任意）</span><input type="text" id="tl-maker" value="${esc(t.maker)}"></label>
        <label class="field" style="width:120px;margin:0"><span>値段の目安（円）</span><input type="number" inputmode="numeric" id="tl-price" value="${esc(t.price)}"></label></div>
      <h3>種類</h3>${choicesHTML('tlcat', TOOL_CATS.map((x) => [x, x]), t.cat)}
      <label class="field"><span class="row" style="justify-content:space-between">なぜ欲しい？どこが良さそう？ ${voiceBtn('tl-why')}</span><textarea id="tl-why" placeholder="例：根管内の破折ファイル除去が早くなりそう">${esc(t.why)}</textarea></label>
      <label class="field"><span>どこで知った？（文献）</span><select id="tl-paper"><option value="">（文献から選ぶ・なし）</option>${papers.map((x) => `<option value="${x.id}"${x.id === t.paperId ? ' selected' : ''}>${esc((x.title || '').slice(0, 60))}</option>`).join('')}</select></label>
      <label class="field"><span>文献以外なら（動画・セミナー・人など）</span><input type="text" id="tl-src" value="${esc(t.src)}" placeholder="例：YouTube ○○先生の動画、学会の展示"></label>
      <label class="field"><span>リンク（任意）</span><input type="url" id="tl-url" value="${esc(t.url)}" placeholder="https://"></label>
      ${t.url ? `<p class="small" style="margin:-4px 0 8px"><a href="${esc(t.url)}" target="_blank" rel="noopener">🔗 リンクを開く</a></p>` : ''}
      ${photoBlockHTML(t.photos || [], (t.photos || []).length ? '文献の図' : '道具の写真', TOOL_PHOTO_LABELS, '文献の図、動画の画面のスクショ、カタログなどを残せます。写真はこのスマホの中だけに保存します。')}
      <div class="card"><h2>いまの状態</h2>${choicesHTML('tlst', TOOL_STATUS, t.status)}
      ${bought ? `
        <div class="row" style="gap:8px;margin-top:8px"><label class="field grow" style="margin:0"><span>買った日</span><input type="date" id="tl-on" value="${esc(t.boughtOn || today())}"></label>
          <label class="field" style="width:120px;margin:0"><span>払った金額（円）</span><input type="number" inputmode="numeric" id="tl-paid" value="${esc(t.paid)}"></label></div>
        <h3>使ってみてどうだった？</h3>${choicesHTML('tlv', TOOL_VERDICT, t.verdict == null ? null : String(t.verdict))}
        <h3>値段は？</h3>${choicesHTML('tlp', TOOL_VALUE, t.value)}
        <label class="field"><span class="row" style="justify-content:space-between">ふりかえり（良かった点・いまいちな点・どんな症例で使ったか） ${voiceBtn('tl-fb')}</span><textarea id="tl-fb" style="min-height:110px">${esc(t.feedback)}</textarea></label>` : ''}
      </div>
      <div class="row"><button class="btn grow" id="tl-save">保存</button>${existing ? '<button class="btn ghost" id="tl-del">削除</button>' : ''}</div>`);
    const sync = () => {
      t.name = $('#tl-name', sheet).value.trim();
      t.maker = $('#tl-maker', sheet).value.trim();
      t.price = $('#tl-price', sheet).value;
      t.cat = picked(sheet, 'tlcat');
      t.why = $('#tl-why', sheet).value;
      t.paperId = $('#tl-paper', sheet).value || null;
      t.src = $('#tl-src', sheet).value.trim();
      t.url = $('#tl-url', sheet).value.trim();
      t.status = picked(sheet, 'tlst') || t.status;
      if ($('#tl-on', sheet)) {
        t.boughtOn = $('#tl-on', sheet).value;
        t.paid = $('#tl-paid', sheet).value;
        t.verdict = picked(sheet, 'tlv');
        t.value = picked(sheet, 'tlp');
        t.feedback = $('#tl-fb', sheet).value;
      }
    };
    const redraw = () => {
      const top = $('.sheet').scrollTop;
      draw();
      $('.sheet').scrollTop = top;
    };
    bindChoices(sheet, 'tlcat', () => {});
    bindChoices(sheet, 'tlv', () => {});
    bindChoices(sheet, 'tlp', () => {});
    bindChoices(sheet, 'tlst', (x) => {
      sync();
      t.status = x || 'want';
      if (t.status === 'bought' && !t.boughtOn) t.boughtOn = today();
      if (t.status === 'bought' && !t.paid && t.price) t.paid = t.price;
      redraw();
    });
    bindPhotoBlock(sheet, t.id, t.photos || [], (list) => {
      sync();
      t.photos = list;
      const stored = S.tools.find((x) => x.id === t.id);
      if (stored) {
        stored.photos = list;
        save('tools');
      }
      redraw();
    });
    $('#tl-save', sheet).onclick = () => {
      sync();
      if (!t.name && !(t.photos || []).length) return toast('名前を入れるか、写真を撮ってください');
      if (!t.name) t.name = '（名前はあとで）';
      const i = S.tools.findIndex((x) => x.id === t.id);
      if (i >= 0) S.tools[i] = t;
      else S.tools.push(t);
      save('tools');
      closeSheet();
      toolFilter = t.status;
      toast(t.status === 'bought' ? '残しました。買った道具のふりかえりに入ります' : '残しました');
      render();
    };
    $('#tl-del', sheet)?.addEventListener('click', () => {
      if (!confirm('この道具を消しますか？')) return;
      S.tools = S.tools.filter((x) => x.id !== t.id);
      (t.photos || []).forEach((ph) => photoDel(ph.id));
      save('tools');
      closeSheet();
      render();
    });
  };
  draw();
}

/* ========== ブログ（ネタ帳から投稿まで） ========== */
// ネタを貯めておき、下書き → チェック → 投稿 と進める。投稿した日は「今日」のブログのチェックにも入る。
const BLOG_STAGES = [['idea', 'ネタ'], ['draft', '下書きあり'], ['checked', 'チェック済み'], ['posted', '投稿済み']];
const BLOG_CATS = ['症例紹介', '治療の説明', '予防・セルフケア', '矯正', 'インプラント', '審美', '院内のこと', 'その他'];
const stageLabel = (k) => BLOG_STAGES.find((s) => s[0] === k)?.[1] || '';

function markBlogDay(date, on) {
  const d = day(date);
  if (on) d.blog = true;
  else if (!S.blog.some((b) => b.stage === 'posted' && b.postedOn === date)) delete d.blog;
  save('days');
}

// Claudeのアプリに記事を書いてもらうための頼む文章（医療広告のルールに沿うように頼む）
const BLOG_STYLE_DEFAULT = { clinic: 'こもり歯科クリニック（文中は「当院」）', writer: '院長 小森 真樹（文中は「私」）', reader: '近くにお住まいの一般の方', tone: 'やわらかく、誠実で落ち着いた「です・ます」', length: '3,000〜3,500字' };
const blogStyle = () => ({ ...BLOG_STYLE_DEFAULT, ...(S.settings.blogStyle || {}) });
function blogPrompt(list) {
  const st = blogStyle();
  const topics = list
    .map((b, i) => `【ネタ${list.length > 1 ? i + 1 : ''}】\n題名・ネタ：${b.title}${b.cat ? `\n分類：${b.cat}` : ''}${b.memo ? `\nメモ：${b.memo}` : ''}`)
    .join('\n\n');
  return `歯科医院のブログ記事を書いてください。${list.length > 1 ? `ネタが${list.length}つあるので、1つのネタにつき1本ずつ、別々の記事にしてください。` : ''}

■ 書き方
- 医院名・呼び方：${st.clinic}
- 書き手：${st.writer}
- 読んでほしい人：${st.reader}
- 雰囲気：${st.tone}
- 長さ：1本あたり${st.length}
- タイトル案：3つ。「…【桜新町の歯科医師が解説】」の形で
- 冒頭の署名行：「こもり歯科クリニック 院長 小森 真樹（桜新町）」
- 書き出し：患者さんがよく口にする言葉や悩みを「」で1〜2つ示し、「こうしたご相談をいただきます」のように入る
- 見出し：5〜6個。最初は「こんな◯◯に、心当たりはありませんか」、途中に「当院の考え方」を1つ、最後は「まとめ」
- まとめ：要点を短い行で3〜5つ
- 結び：「セカンドオピニオンも歓迎していますし、遠方からのご相談もお受けしています。」「ご相談は［お問い合わせ］から承ります。」で終える
- 文中で、医院サイトの関連ページにつなげたいところは［リンク：根管治療］のように示す
- 研究や論文に触れた場合だけ、最後に参考文献を1行で（実在が確かなものだけ。不確かなら書かない）
- 専門用語は、使うときにかんたんな言いかえを添える

■ 必ず守ること（医療広告ガイドライン）
- 「絶対」「必ず治る」「最高」「日本一」「痛くない」など、誇大な表現・他院と比べる表現・効果を約束する表現を使わない
- 患者さんの体験談や口コミを、効果の根拠として書かない
- ビフォーアフター写真を使う前提の書き方をしない（使う場合は、治療内容・費用・期間・主なリスクや副作用を添える必要があると最後に注意書きする）
- 自費診療に触れるときは、費用の目安・治療期間・主なリスクを書く欄を【要記入】として残す
- 患者さんが特定できる情報（年齢と性別の組み合わせ、時期、地域など）を書かない
- 数字や研究結果は、確かなものだけにして【要確認】の印をつける
- 最後に、ガイドライン上で気になる表現があれば箇条書きで知らせる

${topics}`;
}

async function copyBlogPrompt(list) {
  if (!list.length) return toast('ネタがありません');
  const text = blogPrompt(list);
  try {
    await navigator.clipboard.writeText(text);
    toast('コピーしました。Claudeのアプリに貼り付けて送ってください', 4000);
  } catch {
    const sheet = openSheet('頼む文章', `<p class="small">自動でコピーできませんでした。下の文章を長押しして「すべて選択」→「コピー」してください。</p><textarea style="min-height:300px">${esc(text)}</textarea>`);
    $('textarea', sheet).select();
  }
}

function renderBlog(v) {
  const t = today();
  const posted = blogWeek(t);
  const left = daysBetween(t, addDays(weekStart(t), 6));
  const by = (st) => S.blog.filter((b) => b.stage === st).sort((a, b) => (st === 'posted' ? (a.postedOn < b.postedOn ? 1 : -1) : a.created - b.created));
  const ready = [...by('checked'), ...by('draft')];
  const monthPosted = S.blog.filter((b) => b.stage === 'posted' && monthKey(b.postedOn || '') === monthKey(t)).length;
  const row = (b) => `<div class="list-item" data-blog="${b.id}"><div class="row" style="justify-content:space-between"><b class="grow">${esc(b.title)}</b><span class="small">${esc(stageLabel(b.stage))}</span></div>
    <div class="meta">${esc(b.cat || '')}${b.postedOn ? ` ・ ${jpDate(b.postedOn)}に投稿` : ''}${b.memo ? ` ・ ${esc(b.memo.slice(0, 30))}` : ''}</div></div>`;
  v.innerHTML = `
    <div class="card${posted.length ? ' good' : ''}">
      <h2>今週のブログ <span>${posted.length ? '投稿済み ✓' : `まだ（あと${left}日）`}</span></h2>
      <p class="small" style="margin:0 0 8px">今月の投稿 ${monthPosted}件 ・ ネタ ${by('idea').length}件 ・ 下書き ${ready.length}件</p>
      <div class="row"><input type="text" id="bl-quick" class="grow" placeholder="ネタをひとこと（例：歯ぎしりとマウスピース）"><button class="btn sm" id="bl-add">追加</button></div>
      <div class="row" style="margin-top:6px">${voiceBtn('bl-quick')}<span class="muted">思いついたら、すぐ話して追加</span></div>
    </div>
    ${ready.length ? `<div class="card"><h2>投稿に近いもの</h2>${ready.map(row).join('')}</div>` : ''}
    <div class="card"><h2>ネタ帳 <span>${by('idea').length}件</span></h2>${by('idea').map(row).join('') || '<p class="muted">まだありません。</p>'}
      ${by('idea').length ? `<button class="btn sub wide" data-blall style="margin-top:8px">ネタ帳の${by('idea').length}件をまとめてClaudeに頼む文章をコピー</button>` : ''}</div>
    <details class="card"><summary><b>記事の書き方の設定</b>（頼む文章に入ります）</summary>
      ${[['clinic', '医院名・呼び方'], ['writer', '書き手'], ['reader', '読んでほしい人'], ['tone', '雰囲気'], ['length', '1本の長さ']]
        .map(([k, l]) => `<label class="field"><span>${l}</span><input type="text" data-bstyle="${k}" value="${esc(blogStyle()[k])}"></label>`)
        .join('')}
    </details>
    <div class="card"><h2>投稿したもの</h2>${by('posted').slice(0, 15).map(row).join('') || '<p class="muted">まだありません。</p>'}</div>`;
  const add = () => {
    const title = $('#bl-quick', v).value.trim();
    if (!title) return;
    S.blog.push({ id: uid(), created: Date.now(), title, cat: '', stage: 'idea', memo: '', url: '', postedOn: '' });
    save('blog');
    toast('ネタ帳に入れました');
    render();
  };
  $('#bl-add', v).onclick = add;
  $('[data-blall]', v)?.addEventListener('click', () => copyBlogPrompt(S.blog.filter((b) => b.stage === 'idea')));
  $$('[data-bstyle]', v).forEach(
    (inp) =>
      (inp.onchange = () => {
        S.settings.blogStyle = { ...blogStyle(), [inp.dataset.bstyle]: inp.value.trim() || BLOG_STYLE_DEFAULT[inp.dataset.bstyle] };
        save('settings');
        toast('書き方を保存しました');
      })
  );
  $('#bl-quick', v).onkeydown = (e) => e.key === 'Enter' && add();
  $$('[data-blog]', v).forEach((el) => (el.onclick = () => openBlog(el.dataset.blog)));
}

function openBlog(id) {
  const b = S.blog.find((x) => x.id === id);
  const sheet = openSheet('ブログ', `
    <label class="field"><span>題名・ネタ</span><input type="text" id="bl-title" value="${esc(b.title)}"></label>
    <h3>分類</h3>${choicesHTML('blcat', BLOG_CATS.map((x) => [x, x]), b.cat)}
    <h3>進み具合</h3>${choicesHTML('blst', BLOG_STAGES, b.stage)}
    <label class="field"><span class="row" style="justify-content:space-between">メモ（伝えたいこと、使う写真、患者さんのよくある質問など） ${voiceBtn('bl-memo')}</span><textarea id="bl-memo" style="min-height:110px">${esc(b.memo)}</textarea></label>
    <label class="field"><span>下書き・投稿のURL（任意）</span><input type="url" id="bl-url" value="${esc(b.url)}" placeholder="https://"></label>
    ${b.url ? `<p class="small"><a href="${esc(b.url)}" target="_blank" rel="noopener">開く</a></p>` : ''}
    <label class="field"><span>投稿した日</span><input type="date" id="bl-date" value="${esc(b.postedOn || '')}"></label>
    <p class="muted">患者さんの名前や、本人と分かる写真は入れないようにしましょう。</p>
    <button class="btn sub wide" id="bl-ask" style="margin-bottom:8px">✍️ Claudeに記事を頼む文章をコピー</button>
    <p class="muted" style="margin:0 0 10px">Claudeのアプリに貼って送ると、ブログ記事の下書きが返ってきます。下書きができたら「下書きあり」にしておきましょう。</p>
    <div class="row"><button class="btn grow" id="bl-save">保存</button>${b.stage === 'posted' ? '' : '<button class="btn sub" id="bl-post">投稿した！</button>'}<button class="btn ghost" id="bl-del">削除</button></div>`);
  bindChoices(sheet, 'blcat', () => {});
  bindChoices(sheet, 'blst', () => {});
  $('#bl-ask', sheet).onclick = () => {
    // 画面で直したメモも頼む文章に入れる
    copyBlogPrompt([{ title: $('#bl-title', sheet).value.trim() || b.title, cat: picked(sheet, 'blcat') || '', memo: $('#bl-memo', sheet).value }]);
  };
  const before = { stage: b.stage, postedOn: b.postedOn };
  const sync = () => {
    b.title = $('#bl-title', sheet).value.trim() || b.title;
    b.cat = picked(sheet, 'blcat') || '';
    b.stage = picked(sheet, 'blst') || 'idea';
    b.memo = $('#bl-memo', sheet).value;
    b.url = $('#bl-url', sheet).value.trim();
    b.postedOn = $('#bl-date', sheet).value;
    if (b.stage === 'posted' && !b.postedOn) b.postedOn = today();
    if (b.stage !== 'posted') b.postedOn = '';
  };
  const finish = (msg) => {
    save('blog');
    // 投稿日が変わったら「今日」のブログのチェックも合わせる
    if (before.stage === 'posted' && before.postedOn && before.postedOn !== b.postedOn) markBlogDay(before.postedOn, false);
    if (b.stage === 'posted') markBlogDay(b.postedOn, true);
    closeSheet();
    if (msg) toast(msg, 3000);
    render();
  };
  $('#bl-save', sheet).onclick = () => {
    sync();
    finish(b.stage === 'posted' && before.stage !== 'posted' ? '投稿おつかれさまです！今週の分は達成です' : '');
  };
  $('#bl-post', sheet)?.addEventListener('click', () => {
    sync();
    b.stage = 'posted';
    b.postedOn = b.postedOn || today();
    finish('投稿おつかれさまです！今週の分は達成です');
  });
  $('#bl-del', sheet).onclick = () => {
    if (!confirm('このネタを消しますか？')) return;
    S.blog = S.blog.filter((x) => x.id !== b.id);
    if (before.stage === 'posted' && before.postedOn) markBlogDay(before.postedOn, false);
    save('blog');
    closeSheet();
    render();
  };
}

/* ========== 雑務（領収書・振込・書類など） ========== */
// 期限と「何日過ぎたか」を見えるようにして、ためないようにする。毎月・毎週くり返すものは、終えると次の回を自動で作る。
const CHORE_CATS = ['領収書', '振込', '書類', '連絡', '買い物', 'その他'];
const CHORE_PHOTO_LABELS = ['請求書', '振込の控え', '領収書', '書類', 'その他'];
// 請求書などの写真から、振込先・金額・期限を読み取る（Claudeのアプリにコピペ）
// 請求書などの写真から、振込先・金額・期限を読み取る（Claudeのアプリにコピペ）。何枚でも、1枚＝1件
const choreAskPrompt = (n) => `この${n > 1 ? `${n}枚の写真は、それぞれ別の` : '写真は'}請求書・振込用紙・書類などです。${n > 1 ? '送った順に1枚ずつ、' : ''}やることを読み取って、JSONの配列だけを \`\`\`json のコードブロック1つで出してください。${n > 1 ? `配列は必ず${n}件（写真1枚につき1件、送った順）にしてください。` : ''}
各項目のキー：
- title：やること。振込なら「（振込先）に振込」の形
- cat：振込・領収書・書類・連絡・買い物・その他 のどれか
- due：支払期限や提出期限（YYYY-MM-DD）
- payee：振込先・相手の名前
- amount：金額（円、数字とカンマ）
- bank：振込先の口座（銀行・支店・種類・番号・名義）
- note：そのほか大事なこと（請求書番号・内容など）
分からないキーは空文字にしてください。`;
// 返事を配列にする。頼む文章そのものを貼った場合は止める
function parseChoreReply(text) {
  if (/コードブロック1つで出してください/.test(text) || /\(振込先\)|（振込先）に振込/.test(text) && !/```/.test(text)) throw new Error('prompt');
  const block = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = block ? block[1] : text;
  const i = body.search(/[[{]/);
  if (i < 0) throw new Error('nojson');
  const raw = body[i] === '[' ? body.slice(i, body.lastIndexOf(']') + 1) : body.slice(i, body.lastIndexOf('}') + 1);
  const d = JSON.parse(raw);
  const arr = (Array.isArray(d) ? d : [d.chore || d]).map((x) => ({
    title: String(x.title || '').trim(), cat: CHORE_CATS.includes(x.cat) ? x.cat : '', due: /^\d{4}-\d{2}-\d{2}$/.test(x.due || '') ? x.due : '',
    payee: String(x.payee || '').trim(), amount: String(x.amount || '').trim(), bank: String(x.bank || '').trim(), note: String(x.note || '').trim(),
  }));
  if (arr.some((x) => /^やること|^振込先・相手|金額（円）/.test(x.title + x.payee + x.amount))) throw new Error('prompt');
  return arr;
}
// 読み取った1件を雑務に入れる
function applyChoreData(c, d) {
  if (d.cat) c.cat = d.cat;
  if (d.payee) c.payee = d.payee;
  if (d.amount) c.amount = d.amount;
  if (d.bank) c.bank = d.bank;
  if (d.due) c.due = d.due;
  let title = d.title || c.title;
  if (c.cat === '振込' && c.payee && !title.includes(c.payee)) title = `${c.payee}に振込`;
  c.title = title;
  if (d.note && !(c.note || '').includes(d.note)) c.note = [c.note, d.note].filter(Boolean).join('\n');
}
const choreMoneyText = (c) => [c.payee && `→ ${c.payee}`, c.amount && `${c.amount}${/円/.test(c.amount) ? '' : '円'}`].filter(Boolean).join(' ');
async function addChoreFromPhoto(files) {
  toast('保存しています…');
  const ids = [];
  for (const f of [...files]) {
    const c = { id: uid(), created: Date.now() + ids.length, title: '写真から追加した雑務', cat: '振込', due: '', repeat: null, note: '', done: null, photos: [] };
    c.photos = await addPhotos([f], c.id, '請求書');
    S.chores.push(c);
    ids.push(c.id);
  }
  save('chores');
  render();
  if (ids.length === 1) openChore(ids[0], true);
  else openChoreBatch(ids);
}
// 何枚かまとめて撮ったとき：1枚ずつ別の雑務にして、まとめて読み取る
function openChoreBatch(ids) {
  const list = () => ids.map((id) => S.chores.find((c) => c.id === id)).filter(Boolean);
  const draw = () => {
    const cs = list();
    const sheet = openSheet(`写真から${cs.length}件の雑務`, `
      <div class="card" style="border:2px solid var(--accent)">
        <p class="muted" style="margin:0 0 8px">写真1枚ごとに別の雑務にしました。① を押して、Claudeのアプリに<b>同じ順番で</b>写真を選んで一緒に送り、返事のコード欄をコピーして ② を押すと、まとめて入ります。</p>
        <div class="row"><button type="button" class="btn sub grow" id="cb-copy">① 頼む文章をコピー</button><button type="button" class="btn grow" id="cb-paste">② 貼り付ける</button></div>
      </div>
      ${cs
        .map(
          (c, i) => `<div class="exercise row" style="gap:10px;align-items:center" data-cbopen="${c.id}">
          <img data-cbimg="${c.photos?.[0]?.id || ''}" alt="" style="width:64px;height:64px;object-fit:cover;border-radius:8px;background:var(--bg)">
          <div class="grow"><b>${i + 1}. ${esc(c.title)}</b><div class="meta">${esc(c.cat)}${choreMoneyText(c) ? ` ・ ${esc(choreMoneyText(c))}` : ''}${c.due ? ` ・ ${jpDate(c.due)}まで` : ''}</div></div></div>`
        )
        .join('')}
      <p class="muted">押すと1件ずつ開いて直せます。順番がずれていたら、開いて直してください。</p>
      <button class="btn wide" data-close>閉じる</button>`);
    $$('[data-cbimg]', sheet).forEach(async (im) => im.dataset.cbimg && (im.src = await thumbURL(im.dataset.cbimg)));
    $$('[data-cbopen]', sheet).forEach((el) => (el.onclick = () => openChore(el.dataset.cbopen)));
    $('#cb-copy', sheet).onclick = async () => {
      try {
        await navigator.clipboard.writeText(choreAskPrompt(cs.length));
        toast('コピーしました。Claudeのアプリに写真を同じ順番で選んで、一緒に貼り付けてください', 5000);
      } catch {
        toast('自動でコピーできませんでした', 3000);
      }
    };
    $('#cb-paste', sheet).onclick = async () => {
      let text = '';
      try {
        text = await navigator.clipboard.readText();
      } catch {
        text = prompt('Claudeの返事を貼り付けてください') || '';
      }
      try {
        const arr = parseChoreReply(text);
        cs.forEach((c, i) => arr[i] && applyChoreData(c, arr[i]));
        save('chores');
        draw();
        toast(arr.length === cs.length ? `${cs.length}件に入れました。確認してください` : `写真${cs.length}枚に対して返事が${arr.length}件でした。足りない分は開いて直してください`, 5000);
        render();
      } catch (e) {
        toast(e.message === 'prompt' ? 'コピーされているのは頼む文章のままです。Claudeの返事のコード欄をコピーしてから押してください' : 'まとめの部分が見つかりませんでした。返事の最後のコード欄をコピーしてください', 6000);
      }
    };
  };
  draw();
}
const choreOpen = () => S.chores.filter((c) => !c.done);
function nextDue(c) {
  const base = parseYmd(c.due || today());
  if (c.repeat?.type === 'weekly') {
    base.setDate(base.getDate() + 7);
    return ymd(base);
  }
  if (c.repeat?.type === 'monthly') {
    const d = new Date(base.getFullYear(), base.getMonth() + 1, 1);
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(c.repeat.day, last));
    return ymd(d);
  }
  return null;
}
const repeatText = (r) => (r?.type === 'monthly' ? `毎月${r.startOffset ? `${r.day - r.startOffset}〜` : ''}${r.day}日` : r?.type === 'weekly' ? `毎週${WD[r.wd]}曜` : '');
// 開始日がある雑務は、その日から「取りかかる期間」になる
const choreActive = (c) => !c.done && c.start && c.start <= today() && (!c.due || c.due >= today());

function completeChore(c) {
  const t = today();
  c.done = t;
  if (c.repeat) {
    const due = nextDue(c);
    const start = c.repeat.startOffset ? addDays(due, -c.repeat.startOffset) : '';
    S.chores.push({ id: uid(), created: Date.now(), title: c.title, cat: c.cat, start, due, repeat: c.repeat, note: c.note, payee: c.payee, amount: c.amount, bank: c.bank, done: null });
  }
  save('chores');
  const late = c.due ? daysBetween(c.due, t) : 0;
  const n = S.chores.filter((x) => x.done === t).length;
  toast(late > 0 ? `終わりました（期限から${late}日）。今日${n}件目です` : `終わりました！今日${n}件目です`);
  render();
}

// 雑務の処理の記録：日ごと・月ごとの件数、追加から終えるまでの日数、先送りの具合
const choreAdded = (c) => c.start || ymd(new Date(c.created));
function choreStatsHTML() {
  const t = today();
  const done = S.chores.filter((c) => c.done);
  const count = (from, to) => done.filter((c) => c.done >= from && c.done <= to).length;
  const ws = weekStart(t);
  const ms = t.slice(0, 8) + '01';
  const monthDone = done.filter((c) => c.done >= ms);
  const spans = monthDone.map((c) => Math.max(0, daysBetween(choreAdded(c), c.done)));
  const avg = (a) => (a.length ? Math.round((a.reduce((x, y) => x + y, 0) / a.length) * 10) / 10 : null);
  const lateList = monthDone.filter((c) => c.due && c.done > c.due).map((c) => daysBetween(c.due, c.done));
  const open = S.chores.filter((c) => !c.done);
  const over = open.filter((c) => c.due && c.due < t).length;
  const idle = open.filter((c) => !c.due && daysBetween(choreAdded(c), t) >= 7).length;
  // 直近14日
  const days = [...Array(14)].map((_, i) => addDays(t, i - 13));
  const perDay = days.map((d) => count(d, d));
  const maxD = Math.max(1, ...perDay);
  // 直近6か月
  const months = [...Array(6)].map((_, i) => {
    const d = parseYmd(ms);
    d.setMonth(d.getMonth() - (5 - i));
    return ymd(d).slice(0, 7);
  });
  const perMonth = months.map((m) => {
    const list = done.filter((c) => monthKey(c.done) === m);
    return { m, n: list.length, late: list.filter((c) => c.due && c.done > c.due).length };
  });
  const maxM = Math.max(1, ...perMonth.map((x) => x.n));
  return `<div class="card">
    <h2>処理の記録</h2>
    <div class="stats" style="grid-template-columns:repeat(3,1fr)">
      <div class="stat"><div class="v">${count(t, t)}件</div><div class="l">今日</div></div>
      <div class="stat"><div class="v">${count(ws, t)}件</div><div class="l">今週</div></div>
      <div class="stat"><div class="v">${monthDone.length}件</div><div class="l">今月の累計</div></div>
    </div>
    <p class="small" style="margin:8px 0 0">今月、追加してから終えるまで 平均 <b>${avg(spans) ?? '-'}日</b></p>
    <h3>先送りチェック</h3>
    <div class="small">
      <div class="row" style="justify-content:space-between"><span>期限を過ぎたまま</span><b style="color:${over ? 'var(--warn)' : 'inherit'}">${over}件</b></div>
      <div class="row" style="justify-content:space-between"><span>期限なしで1週間以上手つかず</span><b style="color:${idle ? 'var(--warn)' : 'inherit'}">${idle}件</b></div>
      <div class="row" style="justify-content:space-between"><span>今月、期限に遅れて終えた</span><b>${lateList.length}件${lateList.length ? `（平均${avg(lateList)}日遅れ）` : ''}</b></div>
    </div>
    <h3>この2週間（日ごとの件数）</h3>
    <div class="dbars">${days
      .map((d, i) => `<div class="dbar${d === t ? ' today' : ''}"><span class="n">${perDay[i] || ''}</span><i style="height:${(perDay[i] / maxD) * 60}px"></i><span class="d">${Number(d.slice(8))}</span></div>`)
      .join('')}</div>
    <h3>月ごとの累計</h3>
    ${perMonth
      .map(
        (x) => `<div class="row small" style="margin:3px 0"><span style="width:44px">${Number(x.m.slice(5))}月</span>
        <div class="meter grow" style="margin:0"><i style="width:${(x.n / maxM) * 100}%"></i></div><span style="width:92px;text-align:right">${x.n}件${x.late ? `（遅れ${x.late}）` : ''}</span></div>`
      )
      .join('')}
  </div>`;
}

function renderChores(v) {
  const t = today();
  const open = choreOpen().sort((a, b) => ((a.due || '9999') < (b.due || '9999') ? -1 : 1));
  const over = open.filter((c) => c.due && c.due < t);
  const now = open.filter((c) => c.due === t || (c.due > t && choreActive(c)));
  const soon = open.filter((c) => c.due && c.due > t && !choreActive(c));
  const noDue = open.filter((c) => !c.due);
  const done = S.chores.filter((c) => c.done).sort((a, b) => (a.done < b.done ? 1 : -1));
  const monthDone = done.filter((c) => monthKey(c.done) === monthKey(t));
  const onTime = monthDone.filter((c) => !c.due || c.done <= c.due).length;
  const row = (c) => {
    const late = c.due && c.due < t ? daysBetween(c.due, t) : 0;
    const dueTxt = !c.due
      ? ''
      : late
        ? `<b style="color:var(--warn)">期限から${late}日</b>`
        : c.due === t
          ? '<b>今日まで</b>'
          : c.start && c.start > t
            ? c.start === c.due
              ? `${jpDate(c.due)}`
              : `${jpDate(c.start)}から${jpDate(c.due)}まで`
            : `${jpDate(c.due)}まで（あと${daysBetween(t, c.due)}日）`;
    return `<div class="check" style="align-items:flex-start"><input type="checkbox" data-chdone="${c.id}">
      <div class="grow" data-ch="${c.id}"><div>${esc(c.title)}</div><div class="meta">${esc(c.cat)}${dueTxt ? ` ・ ${dueTxt}` : ''}${c.repeat ? ` ・ 🔁${repeatText(c.repeat)}` : ''}${choreMoneyText(c) ? ` ・ ${esc(choreMoneyText(c))}` : ''}${(c.photos || []).length ? ` ・ 📷${c.photos.length}` : ''}</div></div></div>`;
  };
  const block = (title, list) => (list.length ? `<h3>${title}</h3>${list.map(row).join('')}` : '');
  // 「今日まで」の見出しは、期間中のものも含めて「今やること」にする
  v.innerHTML = `
    <div class="card">
      <h2>雑務 <span>${open.length}件</span></h2>
      <div class="row"><input type="text" id="ch-quick" class="grow" placeholder="例：A社に振込、領収書を整理"><button class="btn sm" id="ch-add">追加</button></div>
      <div class="row" style="gap:8px;margin-top:8px">
        <label class="btn sub grow" style="text-align:center">📷 請求書などを撮って追加<input type="file" accept="image/*" capture="environment" data-chphoto hidden></label>
        <label class="btn sub" style="text-align:center">🖼 何枚でも選ぶ<input type="file" accept="image/*" multiple data-chphoto hidden></label>
      </div>
      <p class="muted" style="margin:6px 0 0">期限やくり返しを決めるときは、追加したあとに押して開きます。写真から追加すると、振込先・金額・期限をClaudeで読み取れます。</p>
    </div>
    <div class="card">
      ${open.length ? block(`期限を過ぎた ${over.length}件`, over) + block('今やること', now) + block('これから', soon) + block('期限なし', noDue) : '<p class="muted">ためている雑務はありません。すっきりですね！</p>'}
    </div>
    ${choreStatsHTML()}
    <div class="card">
      <h2>今月終えた <span>${monthDone.length}件</span></h2>
      <p class="small" style="margin:0 0 6px">期限内 ${onTime}件 ・ 遅れ ${monthDone.length - onTime}件</p>
      ${done.slice(0, 10).map((c) => `<div class="list-item" data-ch="${c.id}"><div class="row" style="justify-content:space-between"><span>${esc(c.title)}</span><span class="small">${jpDate(c.done)}</span></div>
        <div class="meta">${c.due && c.done > c.due ? `期限から${daysBetween(c.due, c.done)}日遅れ` : '期限内'}</div></div>`).join('')}
    </div>`;
  const add = () => {
    const title = $('#ch-quick', v).value.trim();
    if (!title) return;
    const cat = CHORE_CATS.find((k) => title.includes(k)) || (/振込|振り込/.test(title) ? '振込' : /領収/.test(title) ? '領収書' : 'その他');
    S.chores.push({ id: uid(), created: Date.now(), title, cat, due: '', repeat: null, note: '', done: null });
    save('chores');
    render();
  };
  $('#ch-add', v).onclick = add;
  $$('[data-chphoto]', v).forEach((inp) => (inp.onchange = () => inp.files.length && addChoreFromPhoto(inp.files)));
  $('#ch-quick', v).onkeydown = (e) => e.key === 'Enter' && add();
  $$('[data-chdone]', v).forEach((b) => (b.onchange = () => completeChore(S.chores.find((c) => c.id === b.dataset.chdone))));
  $$('[data-ch]', v).forEach((el) => (el.onclick = () => openChore(el.dataset.ch)));
}

function openChore(id, fromPhoto = false) {
  const existing = S.chores.find((c) => c.id === id);
  const c = { ...existing };
  const rt = c.repeat?.type || 'none';
  const sheet = openSheet('雑務', `
    ${photoBlockHTML(c.photos || [], c.done ? '振込の控え' : '請求書', CHORE_PHOTO_LABELS, '請求書・振込用紙・振込の控え・領収書などを撮っておけます。写真はこのスマホの中だけに保存します。写真を押すと回転・切り取りもできます。')}
    <div class="card"${fromPhoto ? ' style="border:2px solid var(--accent)"' : ''}>
      <h2>写真からClaudeで読み取る</h2>
      <p class="muted" style="margin:0 0 8px">① を押してClaudeのアプリに写真と一緒に貼り付けて送り、返事のコード欄をコピーして ② を押すと、やること・期限・振込先・金額が入ります。</p>
      <div class="row"><button type="button" class="btn sub grow" id="cd-copy">① 頼む文章をコピー</button><button type="button" class="btn grow" id="cd-paste">② 貼り付ける</button></div>
    </div>
    <label class="field"><span>やること</span><input type="text" id="cd-title" value="${esc(c.title)}"></label>
    <div class="row" style="gap:10px">
      <label class="field grow"><span>振込先・相手</span><input type="text" id="cd-payee" value="${esc(c.payee || '')}" placeholder="例：〇〇商事"></label>
      <label class="field" style="width:40%"><span>金額</span><input type="text" inputmode="numeric" id="cd-amount" value="${esc(c.amount || '')}" placeholder="例：55,000"></label>
    </div>
    <label class="field"><span>振込先の口座</span><input type="text" id="cd-bank" value="${esc(c.bank || '')}" placeholder="銀行・支店・普通/当座・番号・名義"></label>
    <h3>分類</h3>${choicesHTML('chcat', CHORE_CATS.map((x) => [x, x]), c.cat)}
    <div class="row">
      <label class="field grow"><span>取りかかる日（任意）</span><input type="date" id="cd-start" value="${esc(c.start || '')}"></label>
      <label class="field grow"><span>期限</span><input type="date" id="cd-due" value="${esc(c.due || '')}"></label>
    </div>
    <div class="row">${[['今日', 0], ['明日', 1], ['3日後', 3], ['1週間後', 7]].map(([l, n]) => `<button type="button" class="btn ghost sm" data-in="${n}">${l}</button>`).join('')}</div>
    <h3>くり返し</h3>${choicesHTML('chrep', [['none', 'なし'], ['weekly', '毎週'], ['monthly', '毎月']], rt)}
    <p class="muted" style="margin:4px 0 0">毎週は期限の曜日、毎月は期限の日付でくり返します。終えると次の回が自動でできます。</p>
    <label class="field"><span class="row" style="justify-content:space-between">メモ（振込先、金額、必要な書類など） ${voiceBtn('cd-note')}</span><textarea id="cd-note">${esc(c.note || '')}</textarea></label>
    <div class="row"><button class="btn grow" id="cd-save">保存</button>${c.done ? '<button class="btn sub" id="cd-undo">未完了に戻す</button>' : '<button class="btn sub" id="cd-done">終えた</button>'}<button class="btn ghost" id="cd-del">削除</button></div>`);
  bindChoices(sheet, 'chcat', () => {});
  bindChoices(sheet, 'chrep', () => {});
  bindPhotoBlock(sheet, existing.id, existing.photos || [], (list) => {
    sync();
    existing.photos = list;
    save('chores');
    const top = $('.sheet').scrollTop;
    openChore(id);
    $('.sheet').scrollTop = top;
  });
  $('#cd-copy', sheet).onclick = async () => {
    try {
      await navigator.clipboard.writeText(choreAskPrompt(1));
      toast('コピーしました。Claudeのアプリに写真と一緒に貼り付けてください', 4000);
    } catch {
      toast('自動でコピーできませんでした', 3000);
    }
  };
  $('#cd-paste', sheet).onclick = async () => {
    let text = '';
    try {
      text = await navigator.clipboard.readText();
    } catch {
      text = prompt('Claudeの返事を貼り付けてください') || '';
    }
    try {
      const d = parseChoreReply(text)[0];
      const tmp = { title: $('#cd-title', sheet).value, cat: d.cat || picked(sheet, 'chcat') || 'その他', note: $('#cd-note', sheet).value.trim(), payee: $('#cd-payee', sheet).value.trim(), amount: $('#cd-amount', sheet).value.trim(), bank: $('#cd-bank', sheet).value.trim() };
      if (/^写真から追加した雑務$/.test(tmp.title)) tmp.title = '';
      applyChoreData(tmp, d);
      $('#cd-title', sheet).value = tmp.title || $('#cd-title', sheet).value;
      $('#cd-payee', sheet).value = tmp.payee || '';
      $('#cd-amount', sheet).value = tmp.amount || '';
      $('#cd-bank', sheet).value = tmp.bank || '';
      $('#cd-note', sheet).value = tmp.note || '';
      if (d.due) $('#cd-due', sheet).value = d.due;
      if (d.cat) $$('[data-choice="chcat"] .choice', sheet).forEach((x) => x.classList.toggle('on', x.dataset.v === d.cat));
      toast('読み取った内容を入れました。確認して「保存」を押してください', 4000);
    } catch (e) {
      toast(e.message === 'prompt' ? 'コピーされているのは頼む文章のままです。Claudeの返事のコード欄をコピーしてから押してください' : 'まとめの部分が見つかりませんでした。返事の最後のコード欄をコピーしてください', 6000);
    }
  };
  $$('[data-in]', sheet).forEach((b) => (b.onclick = () => ($('#cd-due', sheet).value = addDays(today(), Number(b.dataset.in)))));
  const sync = () => {
    c.title = $('#cd-title', sheet).value.trim() || c.title;
    c.cat = picked(sheet, 'chcat') || 'その他';
    c.due = $('#cd-due', sheet).value;
    c.start = $('#cd-start', sheet).value;
    if (c.start && c.due && c.start > c.due) c.start = c.due;
    c.note = $('#cd-note', sheet).value;
    c.payee = $('#cd-payee', sheet).value.trim();
    c.amount = $('#cd-amount', sheet).value.trim();
    c.bank = $('#cd-bank', sheet).value.trim();
    const r = picked(sheet, 'chrep') || 'none';
    if (r !== 'none' && !c.due) c.due = today();
    c.repeat = r === 'weekly' ? { type: 'weekly', wd: parseYmd(c.due).getDay() } : r === 'monthly' ? { type: 'monthly', day: parseYmd(c.due).getDate() } : null;
    if (c.repeat && c.start) c.repeat.startOffset = daysBetween(c.start, c.due);
    Object.assign(existing, c);
    save('chores');
  };
  $('#cd-save', sheet).onclick = () => {
    sync();
    closeSheet();
    render();
  };
  $('#cd-done', sheet)?.addEventListener('click', () => {
    sync();
    closeSheet();
    completeChore(existing);
  });
  $('#cd-undo', sheet)?.addEventListener('click', () => {
    if (existing.repeat) {
      const nd = nextDue(existing);
      const extra = S.chores.find((x) => x.id !== existing.id && !x.done && x.title === existing.title && x.due === nd && !(x.note && x.note !== existing.note));
      if (extra) S.chores = S.chores.filter((x) => x.id !== extra.id);
    }
    existing.done = null;
    save('chores');
    closeSheet();
    toast('未完了に戻しました');
    render();
  });
  $('#cd-del', sheet).onclick = () => {
    if (!confirm('この雑務を消しますか？')) return;
    (existing.photos || []).forEach((ph) => photoDel(ph.id));
    S.chores = S.chores.filter((x) => x.id !== id);
    save('chores');
    closeSheet();
    render();
  };
}

/* ========== ほかのアプリ（ホーム画面に置く） ========== */
function otherAppsHTML() {
  return `<div class="card"><h2>ほかのアプリをホーム画面に置く</h2>
    <p class="small" style="margin:0 0 8px">押すとアプリが開きます。開いた画面の「📲 ホーム画面に追加する」を押してください（出ないときは右上の「︙」→「ホーム画面に追加」）。</p>
    <div class="row" style="gap:8px">
      <a class="btn grow" style="text-align:center;text-decoration:none" href="${DRILL_URL}">📘 単語ドリル</a>
      <a class="btn grow" style="text-align:center;text-decoration:none" href="${OPE_URL}">🦷 オペ共有</a>
    </div></div>`;
}

/* ========== ホーム画面に追加 ========== */
let installPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e;
});
window.addEventListener('appinstalled', () => {
  installPrompt = null;
  toast('ホーム画面に追加しました');
  render();
});
const isInstalled = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

async function doInstall() {
  if (installPrompt) {
    installPrompt.prompt();
    await installPrompt.userChoice;
    installPrompt = null;
    return;
  }
  const sheet = openSheet('ホーム画面に追加', `
    <p class="small">準備に少し時間がかかることがあります。30秒ほど待ってから、もう一度このボタンを押してください。</p>
    <p class="small">それでも出ないときは、この画面をスクリーンショットで送ってください。原因を調べます。</p>
    <div class="card" id="diag"><p class="muted">確認しています…</p></div>
    <button class="btn wide" data-close>閉じる</button>`);
  const ok = (b) => (b ? '○' : '×');
  let manifest = false;
  try {
    const m = await (await fetch('manifest.webmanifest', { cache: 'no-store' })).json();
    manifest = !!m.name;
  } catch {}
  const reg = await navigator.serviceWorker?.getRegistration?.().catch(() => null);
  const ua = navigator.userAgent;
  const chrome = (ua.match(/Chrome\/(\d+)/) || [])[1] || '不明';
  $('#diag', sheet).innerHTML = `
    <div class="small">Chromeの版：${esc(chrome)}</div>
    <div class="small">設定ファイル：${ok(manifest)}</div>
    <div class="small">電波なしで開く準備：${ok(reg)}${reg ? (navigator.serviceWorker.controller ? '' : '（再読み込みで完了）') : ''}</div>
    <div class="small">追加の合図：${ok(installPrompt)}</div>
    <div class="small">表示の形：${isInstalled() ? 'アプリ' : 'ブラウザ'}</div>
    <div class="muted" style="word-break:break-all;margin-top:6px">${esc(ua)}</div>`;
}

/* ========== エラーを画面に出す（原因を調べるため） ========== */
function showError(where, err) {
  const msg = `${where}：${err?.name || ''} ${err?.message || err}`.slice(0, 300);
  const box = document.createElement('div');
  box.className = 'errbox';
  box.innerHTML = `<b>エラーが起きました</b><div>${esc(msg)}</div><div class="small">この画面をスクリーンショットで送ってください。</div><button class="btn sm">閉じる</button>`;
  $('button', box).onclick = () => box.remove();
  document.body.appendChild(box);
}
window.addEventListener('error', (e) => showError('画面', e.error || e.message));
window.addEventListener('unhandledrejection', (e) => showError('処理', e.reason));

/* ========== 起動 ========== */
(async function start() {
  db = await openDB();
  for (const k of KEYS) {
    const val = await dbGet(k);
    S[k] = val === undefined ? structuredClone(DEFAULTS[k]) : val;
  }
  if (!S.settings.clinicDays) S.settings.clinicDays = [...DEFAULTS.settings.clinicDays];
  // 「日曜 ジム」は「駒沢ジム（日曜・祝日）」に名前を変えた
  S.workouts.forEach((w) => w.tpl === 'sun' && w.name?.startsWith('日曜 ジム') && (w.name = TEMPLATES.sun.name));
  // 院内技工の種類に「インハウススプリント」を足す（すでに使っている人にも1回だけ）
  if (!S.settings.splintSeeded) {
    if (!S.labTypes.some((t) => t.name === 'インハウススプリント')) S.labTypes.push({ id: 'l4', name: 'インハウススプリント', steps: ['設計', 'プリント', '仕上げ'] });
    S.settings.splintSeeded = true;
    save('labTypes');
    save('settings');
  }
  // 院内技工の種類に「コンサル用の資料作り」を足す（すでに使っている人にも1回だけ）
  // 院内技工の種類に「インジェクションテクニックのトレー」「モックアップ用の模型」を足す（1回だけ）
  // 読書と文献は「決意した日（このとき昨日）」から数え直す（1回だけ）
  if (!S.settings.habitFromSeeded) {
    const y = addDays(today(), -1);
    S.settings.habitFrom = { ...(S.settings.habitFrom || {}), read: y, paper: y };
    S.settings.habitFromSeeded = true;
    save('settings');
  }
  if (!S.settings.injectSeeded) {
    if (!S.labTypes.some((t) => t.name === 'インジェクションテクニックのトレー')) S.labTypes.push({ id: 'l6', name: 'インジェクションテクニックのトレー', steps: ['ワックスアップ', 'トレー作製', '注入口・仕上げ'] });
    if (!S.labTypes.some((t) => t.name === 'モックアップ用の模型')) S.labTypes.push({ id: 'l7', name: 'モックアップ用の模型', steps: ['ワックスアップ・デザイン', 'プリント', '仕上げ'] });
    S.settings.injectSeeded = true;
    save('labTypes');
    save('settings');
  }
  if (!S.settings.consultDocSeeded) {
    if (!S.labTypes.some((t) => t.name === 'コンサル用の資料作り')) S.labTypes.push({ id: 'l5', name: 'コンサル用の資料作り', steps: ['写真・資料の準備', '資料作成', '見直し'] });
    S.settings.consultDocSeeded = true;
    save('labTypes');
    save('settings');
  }
  if (!S.settings.receiptSeeded) {
    const t = today();
    let y = Number(t.slice(0, 4));
    let m = Number(t.slice(5, 7));
    if (Number(t.slice(8, 10)) > 10) m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    const d = (n) => `${y}-${String(m).padStart(2, '0')}-${String(n).padStart(2, '0')}`;
    S.chores.push(
      { id: uid(), created: Date.now(), title: 'レセプトのチェック', cat: '書類', start: d(5), due: d(9), repeat: { type: 'monthly', day: 9, startOffset: 4 }, note: '10日の提出までに見直す', done: null },
      { id: uid(), created: Date.now() + 1, title: 'レセプトの提出', cat: '書類', start: d(10), due: d(10), repeat: { type: 'monthly', day: 10, startOffset: 0 }, note: '', done: null }
    );
    S.settings.receiptSeeded = true;
    save('chores');
    save('settings');
  }
  // 文献のタグ「読む価値なし」は「あまり参考にならなかった」に名前を変えた
  S.papers.forEach((x) => (x.tags = (x.tags || []).map((t) => (t === '読む価値なし' ? 'あまり参考にならなかった' : t))));
  // カルテのチェックは、この機能を使い始めた日から数える
  if (!S.settings.chartFrom) {
    S.settings.chartFrom = today();
    save('settings');
  }
  if (!S.settings.firstUse) {
    S.settings.firstUse = new Date().toISOString();
    save('settings');
  }
  navigator.storage?.persist?.();
  cleanOrphanPhotos().catch(() => {});
  syncWordsToDrill();
  if ('serviceWorker' in navigator) {
    // 新しい版が入ったら、1回だけ自動で読み込み直す
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloaded || $('.sheet-bg')) return;
      reloaded = true;
      location.reload();
    });
    navigator.serviceWorker
      .register('sw.js', { updateViaCache: 'none' })
      .then((reg) => reg.update())
      .catch(() => {});
  }
  render();
})();


/* ========== 年のまとめ・課題・月末フィードバック ========== */
// Claude が作った「取り込み用ファイル」（JSON。ドライブの 成長ログ_フィードバック_YYYY-MM.txt など）を読み込む。
// 形：{ "app":"seicho-log-report", "report":{kind,period,title,summary,sections:[{h,body}]}, "goals":[...], "goalChecks":{id:{mark,comment}} }
const GOAL_MARK = { good: ['🟢', 'できた'], ok: ['🟡', 'もう少し'], bad: ['🔴', 'できていない'] };
let goalYearView = null;
const ym = (d = today()) => d.slice(0, 7);
function prevYm(m = ym()) {
  const [y, mo] = m.split('-').map(Number);
  return mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, '0')}`;
}
function ymLabel(m) {
  const [y, mo] = m.split('-').map(Number);
  return `${y}年${mo}月`;
}
function goalYears() {
  return [...new Set(S.goals.map((g) => g.year))].sort();
}
function goalsHTML() {
  const ys = goalYears();
  const year = goalYearView || (ys.includes(Number(today().slice(0, 4))) ? Number(today().slice(0, 4)) : ys[ys.length - 1]);
  const gs = S.goals.filter((g) => g.year === year);
  const reps = [...S.reports].sort((a, b) => (b.period || '').localeCompare(a.period || '') || b.created - a.created);
  const lastM = reps.find((r) => r.kind === 'month');
  const areas = [...new Set(gs.map((g) => g.area || 'その他'))];
  const markOf = (g) => {
    const ks = Object.keys(g.checks || {}).sort();
    const k = ks[ks.length - 1];
    return k ? { k, ...g.checks[k] } : null;
  };
  return `<div class="card goal-card">
    <h2>🧭 ${year ? `${year}年の課題` : '年の課題'} ${ys.length > 1 ? `<span class="small">${ys.map((y) => `<button class="chip${y === year ? ' on' : ''}" data-gyear="${y}">${y}</button>`).join('')}</span>` : ''}</h2>
    ${
      gs.length
        ? areas
            .map(
              (a) => `<div class="goal-area">${esc(a)}</div>${gs
                .filter((g) => (g.area || 'その他') === a)
                .map((g) => {
                  const m = markOf(g);
                  return `<button class="goal-row" data-goal="${g.id}"><span class="gm">${m ? GOAL_MARK[m.mark]?.[0] || '⚪' : '⚪'}</span><span class="grow"><b>${esc(g.title)}</b>${g.target ? `<span class="small">目標：${esc(g.target)}</span>` : ''}${m?.comment ? `<span class="small gc">${ymLabel(m.k)}：${esc(m.comment)}</span>` : ''}</span><span class="small">›</span></button>`;
                })
                .join('')}`
            )
            .join('')
        : '<p class="muted">まだありません。Claudeが作った「取り込み用ファイル」を下のボタンから読み込むと、ここに課題が並びます。</p>'
    }
    ${lastM ? `<p class="small" style="margin:10px 0 0">最新の月末フィードバック：<a href="#" data-report="${lastM.id}">${esc(lastM.title)}</a></p>` : ''}
    <h3 style="margin-top:14px">📘 レポート</h3>
    ${reps.length ? reps.map((r) => `<button class="rp-row" data-report="${r.id}"><span>${r.kind === 'year' ? '📘' : '📝'}</span><span class="grow"><b>${esc(r.title)}</b>${r.summary ? `<span class="small">${esc(r.summary).slice(0, 60)}${r.summary.length > 60 ? '…' : ''}</span>` : ''}</span><span class="small">›</span></button>`).join('') : '<p class="muted">まだありません</p>'}
    <button class="btn sub wide" data-rpimport style="margin-top:10px">📥 レポート・フィードバックを取り込む</button>
  </div>`;
}
function bindGoals(v) {
  $$('[data-gyear]', v).forEach((b) => (b.onclick = () => ((goalYearView = Number(b.dataset.gyear)), render())));
  $$('[data-goal]', v).forEach((b) => (b.onclick = () => openGoal(b.dataset.goal)));
  $$('[data-report]', v).forEach((b) => (b.onclick = (e) => (e.preventDefault(), openReport(b.dataset.report))));
  $('[data-rpimport]', v)?.addEventListener('click', openReportImport);
}
function textHTML(t) {
  return esc(t || '')
    .split('\n')
    .map((l) => (l.trim() === '' ? '<div class="sp"></div>' : `<p>${l.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')}</p>`))
    .join('');
}
function openReport(id) {
  const r = S.reports.find((x) => x.id === id);
  if (!r) return;
  const sheet = openSheet(esc(r.title), `<div class="rp-body">
    ${r.summary ? `<div class="rp-sum">${textHTML(r.summary)}</div>` : ''}
    ${(r.sections || []).map((x) => `<details class="rp-sec" open><summary>${esc(x.h)}</summary>${textHTML(x.body)}</details>`).join('')}
    <p class="muted small">取り込んだ日：${jpDate(ymd(new Date(r.created)))}</p>
    <button class="btn ghost sm" id="rp-del">このレポートを消す</button></div>`);
  $('#rp-del', sheet).onclick = async () => {
    if (!confirm('このレポートを消しますか？（課題は残ります）')) return;
    S.reports = S.reports.filter((x) => x.id !== id);
    await save('reports');
    closeSheet();
    render();
  };
}
function openGoal(id) {
  const g = S.goals.find((x) => x.id === id);
  if (!g) return;
  const m = ym();
  const ks = Object.keys(g.checks || {}).sort().reverse();
  const sheet = openSheet('🧭 課題', `<h3 style="margin-top:0">${esc(g.title)}</h3>
    ${g.why ? `<p class="small"><b>なぜ：</b>${esc(g.why)}</p>` : ''}
    ${g.measure ? `<p class="small"><b>はかり方：</b>${esc(g.measure)}</p>` : ''}
    ${g.target ? `<p class="small"><b>目標：</b>${esc(g.target)}</p>` : ''}
    ${g.action ? `<p class="small"><b>毎月やること：</b>${esc(g.action)}</p>` : ''}
    <h3>${ymLabel(m)}の自己チェック</h3>
    <div class="chips">${Object.entries(GOAL_MARK).map(([k, [e, l]]) => `<button class="chip${g.self?.[m] === k ? ' on' : ''}" data-gself="${k}">${e} ${l}</button>`).join('')}</div>
    <h3>月ごとの記録</h3>
    ${ks.length ? ks.map((k) => `<p class="small">${GOAL_MARK[g.checks[k].mark]?.[0] || '⚪'} <b>${ymLabel(k)}</b>　${esc(g.checks[k].comment || '')}</p>`).join('') : '<p class="muted">月末フィードバックが届くと、ここにたまります。</p>'}
    ${Object.keys(g.self || {}).length ? `<p class="small muted">自分のチェック：${Object.keys(g.self).sort().map((k) => `${k.slice(5)}月${GOAL_MARK[g.self[k]]?.[0]}`).join('　')}</p>` : ''}`);
  $$('[data-gself]', sheet).forEach((b) => (b.onclick = async () => {
    g.self = g.self || {};
    g.self[m] = g.self[m] === b.dataset.gself ? undefined : b.dataset.gself;
    if (!g.self[m]) delete g.self[m];
    await save('goals');
    openGoal(id);
  }));
}
function importReport(text) {
  const i = text.indexOf('{');
  const j = text.lastIndexOf('}');
  if (i < 0 || j < i) throw new Error('no json');
  const d = JSON.parse(text.slice(i, j + 1));
  if (d.app !== 'seicho-log-report') throw new Error('not report');
  let msg = [];
  if (d.report) {
    const r = { id: uid(), created: Date.now(), kind: d.report.kind || 'month', period: d.report.period || ym(), title: d.report.title || 'レポート', summary: d.report.summary || '', sections: d.report.sections || [] };
    S.reports = S.reports.filter((x) => !(x.kind === r.kind && x.period === r.period));
    S.reports.push(r);
    msg.push(r.title);
  }
  for (const ng of d.goals || []) {
    const g = S.goals.find((x) => x.id === ng.id);
    if (g) Object.assign(g, { ...ng, checks: { ...(g.checks || {}), ...(ng.checks || {}) }, self: g.self });
    else S.goals.push({ checks: {}, ...ng });
  }
  if (d.goals?.length) msg.push(`課題${d.goals.length}件`);
  let n = 0;
  for (const [id, c] of Object.entries(d.goalChecks || {})) {
    const g = S.goals.find((x) => x.id === id);
    if (!g) continue;
    g.checks = g.checks || {};
    g.checks[c.ym || (d.report?.period ?? prevYm())] = { mark: c.mark, comment: c.comment || '' };
    n++;
  }
  if (n) msg.push(`課題のチェック${n}件`);
  // 説明資料から作った大型症例（src＝資料のドライブID）。同じ資料は二重に入れず、空いている欄だけ埋める
  let nb = 0;
  for (const b of d.bigcases || []) {
    if (!b.src) continue;
    const kinds = (b.kinds || []).filter((k) => BIG_KINDS.includes(k));
    const old = S.bigcases.find((c) => c.src === b.src);
    if (old) {
      for (const k of ['mark', 'contractOn', 'offer', 'contract', 'planMonths', 'planVisits', 'plan', 'srcTitle']) if ((old[k] === '' || old[k] == null) && b[k] != null) old[k] = b[k];
      continue;
    }
    S.bigcases.push({ id: uid(), created: Date.now(), kind: kinds[0] || 'その他', kinds: kinds.length ? kinds : ['その他'], status: 'contract', mark: b.mark || '', contractOn: b.contractOn || '', visitDates: [], offer: b.offer ?? '', contract: b.contract ?? b.offer ?? '', planMonths: b.planMonths ?? '', planVisits: b.planVisits ?? '', src: b.src, srcTitle: b.srcTitle || '', plan: b.plan || '', check: b.check || '' });
    nb++;
  }
  if (nb) msg.push(`大型症例${nb}件`);
  return msg.join('・') || '新しいものはありませんでした（取り込み済み）';
}
function openReportImport() {
  const sheet = openSheet('📥 レポートを取り込む', `<p class="small">Claudeが作った「成長ログ_…」のファイルを読み込みます。</p>
    <button class="btn wide" id="rp-file">📂 ファイルを選ぶ（ドライブ）</button>
    <input type="file" id="rp-input" accept=".txt,.json,text/plain,application/json" hidden>
    <p class="muted small" style="margin:6px 0 12px">出てきた画面で左上の「≡」→「ドライブ」を押し、ファイルを選びます。</p>
    <label class="field"><span>または、中身をここに貼り付け</span><textarea id="rp-text" rows="5" placeholder="{ &quot;app&quot;: &quot;seicho-log-report&quot; …"></textarea></label>
    <button class="btn sub wide" id="rp-paste">貼り付けた中身を取り込む</button>`);
  const done = async (text) => {
    try {
      const m = importReport(text);
      await save('reports');
      await save('goals');
      await save('bigcases');
      closeSheet();
      toast(`取り込みました：${m}`, 3500);
      render();
    } catch {
      toast('読み込めませんでした。Claudeが作ったファイルか確かめてください');
    }
  };
  $('#rp-file', sheet).onclick = () => $('#rp-input', sheet).click();
  $('#rp-input', sheet).onchange = async (e) => e.target.files[0] && done(await e.target.files[0].text());
  $('#rp-paste', sheet).onclick = () => done($('#rp-text', sheet).value);
}
// 今日の画面：月末はバックアップをうながし、月はじめは先月のフィードバックの取り込みをうながす
function monthNoticeHTML() {
  const t = today();
  const out = [];
  const last = ymd(new Date(Number(t.slice(0, 4)), Number(t.slice(5, 7)), 0));
  if (daysBetween(t, last) <= 1 && !(S.settings.lastBackup && ymd(new Date(S.settings.lastBackup)) >= addDays(last, -1))) {
    out.push(`<div class="card notice"><h2>📝 月末です：バックアップをお願いします</h2>
      <p class="small">今日か明日のうちにバックアップ（ドライブに保存）しておくと、1日の朝にClaudeが今月のフィードバックを作ってドライブに置きます。</p>
      <button class="btn" data-backup2>保存する</button></div>`);
  }
  const pm = prevYm(ym(t));
  if (Number(t.slice(8)) <= 10 && S.goals.length && !S.reports.some((r) => r.kind === 'month' && r.period === pm)) {
    out.push(`<div class="card good"><h2>📝 ${ymLabel(pm)}のフィードバックが届いています</h2>
      <p class="small">ドライブの「成長ログ_フィードバック_${pm}.txt」を取り込むと、課題の ${'🟢🟡🔴'} とコメントが「ふりかえり」に出ます。</p>
      <button class="btn" data-rpimport>取り込む</button></div>`);
  }
  return out;
}


/* ---------- 大型症例：材料（単価×数）・院内作業の時間 ---------- */
function costRows(c, kind) {
  const ms = COST_KINDS[kind].master();
  const cur = c[kind] || [];
  const rows = ms.map((m) => {
    const got = cur.find((x) => x.mid === m.id);
    return { mid: m.id, name: m.name, unit: m.unit, qty: got?.qty ?? '', price: got ? got.price : m.price };
  });
  cur.filter((x) => !ms.some((m) => m.id === x.mid)).forEach((x) => rows.push({ ...x }));
  return rows;
}
function costCardHTML(c, kind) {
  const rows = costRows(c, kind);
  const sub = itemsYen(c[kind]);
  const u = COST_KINDS[kind].unit;
  return `<div class="card"><h2>${COST_KINDS[kind].title} <span class="small" data-ctot="${kind}">${sub ? sub.toLocaleString() + u : ''}</span> <button type="button" class="btn ghost sm" data-costset>${u === '点' ? '点数を設定' : '単価を設定'}</button></h2>
    ${rows
      .map(
        (r) => `<div class="tap-row">
        <div class="tap-name"><b>${esc(r.name)}</b><span class="small muted">${u === '点' ? '1回' : '@'}<input type="number" inputmode="numeric" data-mp="${r.mid}" value="${esc(r.price)}" placeholder="${u === '点' ? '点数' : '単価'}">${u}</span></div>
        <div class="tap-ctl"><button type="button" class="tap-b" data-step="${r.mid}" data-d="-1">−</button><input type="number" inputmode="decimal" data-mq="${r.mid}" value="${esc(r.qty)}" placeholder="0"><button type="button" class="tap-b plus" data-step="${r.mid}" data-d="1">＋</button><span class="small">${esc(r.unit)}</span></div>
        <div class="small tap-sub" data-msub="${r.mid}" data-u="${u}">${r.qty && r.price ? (Number(r.qty) * Number(r.price)).toLocaleString() + u : ''}</div></div>`
      )
      .join('')}
    ${kind === 'mats' ? `<label class="field" style="margin-top:8px"><span>その他の材料費（万円）</span><input type="number" inputmode="decimal" data-bg="material" value="${esc(c.material ?? '')}" placeholder="表にないもの"></label>` : ''}
    ${kind === 'insItems' ? `<button type="button" class="btn ghost sm" data-insadd style="margin-top:6px">＋ ほかの保険の見通しを足す</button><p class="muted small" style="margin:4px 0 0">ある分に＋を押し、何点くらい取れるかを入れます（だいたいでOK）。よく使う点数は「点数を設定」で決めておくと次から自動で入ります。算定できたら上の「実際」に入れると差が出ます。</p>` : '<p class="muted small" style="margin:4px 0 0">＋・−を押すか、数を直接入れます。単価はこの症例だけ変えることもできます。</p>'}</div>`;
}
function timeTapHTML(c, key, label) {
  return `<div class="tap-time"><div class="row" style="justify-content:space-between;align-items:center"><b>${label}</b>
    <span class="tap-ctl"><input type="number" inputmode="decimal" data-bg="${key}" value="${esc(c[key] ?? '')}" placeholder="0"><span class="small">時間</span></span></div>
    <div class="chips">${[[0.25, '＋15分'], [0.5, '＋30分'], [1, '＋1時間'], [2, '＋2時間'], [-0.25, '−15分']].map(([d, l]) => `<button type="button" class="chip" data-step="${key}" data-d="${d}">${l}</button>`).join('')}</div></div>`;
}
function syncItems(c, sheet, kind) {
  c[kind] = costRows(c, kind)
    .map((r) => {
      const q = $(`[data-mq="${r.mid}"]`, sheet);
      const pr = $(`[data-mp="${r.mid}"]`, sheet);
      return { mid: r.mid, name: r.name, unit: r.unit, qty: q ? (q.value === '' ? '' : Number(q.value)) : r.qty, price: pr ? (pr.value === '' ? '' : Number(pr.value)) : r.price };
    })
    .filter((r) => Number(r.qty) > 0);
}
function refreshItemSub(c, sheet) {
  const all = [...(c.mats || []), ...(c.labItems || []), ...(c.insItems || [])];
  $$('[data-msub]', sheet).forEach((td) => {
    const m = all.find((x) => x.mid === td.dataset.msub);
    td.textContent = m && m.price ? (Number(m.qty) * Number(m.price)).toLocaleString() + td.dataset.u : '';
  });
  $$('[data-ctot]', sheet).forEach((el) => {
    const y = itemsYen(c[el.dataset.ctot]);
    el.textContent = y ? y.toLocaleString() + COST_KINDS[el.dataset.ctot].unit : '';
  });
}
function openMatPrices(after) {
  const L = { insItems: structuredClone(insMaster()), mats: structuredClone(matMaster()), labItems: structuredClone(labMaster()) };
  const draw = () => {
    const tbl = (kind) => `<h3>${COST_KINDS[kind].title}${kind === 'insItems' ? '（1回あたりの点数）' : 'の単価'}</h3>
      <table class="biz-t mat-t"><tr><th>名前</th><th>単位</th><th>${COST_KINDS[kind].unit === '点' ? '点数' : '単価（円）'}</th><th></th></tr>
      ${L[kind].map((m, i) => `<tr><td><input type="text" data-mn="${kind}-${i}" value="${esc(m.name)}" style="width:9em"></td><td><input type="text" data-mu="${kind}-${i}" value="${esc(m.unit)}" style="width:3em"></td><td><input type="number" inputmode="numeric" data-mpr="${kind}-${i}" value="${esc(m.price)}" placeholder="0"></td><td><button type="button" class="btn ghost sm" data-mdel="${kind}-${i}">✕</button></td></tr>`).join('')}
      </table><button type="button" class="btn ghost sm" data-madd="${kind}">＋ 足す</button>`;
    const sheet = openSheet('⚙ 単価・時間の費用', `
      <p class="small">よく使うものの単価（税込・円）を入れておくと、大型症例で＋を押すだけで計算されます。値段が変わったらここを直します（前の症例の金額は変わりません）。</p>
      ${tbl('insItems')}${tbl('mats')}${tbl('labItems')}
      <h3>時間の費用</h3>
      <label class="field"><span>1時間あたりの費用（円）</span><input type="number" inputmode="numeric" id="mp-hour" value="${esc(S.settings.hourCost ?? '')}" placeholder="例：15000"></label>
      <p class="muted small">スタッフの人件費・家賃・機械の費用などを1時間あたりにならした金額。目安は「1年の固定費 ÷ 1年の診療時間」。入れると、チェアタイムとデザインの時間ぶんを引いた利益も出ます。</p>
      <button class="btn wide" id="mp-save">保存</button>`);
    const read = () =>
      Object.keys(L).forEach((kind) =>
        L[kind].forEach((m, i) => {
          m.name = $(`[data-mn="${kind}-${i}"]`, sheet).value.trim() || m.name;
          m.unit = $(`[data-mu="${kind}-${i}"]`, sheet).value.trim();
          const v = $(`[data-mpr="${kind}-${i}"]`, sheet).value;
          m.price = v === '' ? '' : Number(v);
        })
      );
    $$('[data-madd]', sheet).forEach((b) => (b.onclick = () => (read(), L[b.dataset.madd].push({ id: uid(), name: '新しい項目', unit: '個', price: '' }), draw())));
    $$('[data-mdel]', sheet).forEach((b) => (b.onclick = () => {
      read();
      const [kind, i] = b.dataset.mdel.split('-');
      L[kind].splice(Number(i), 1);
      draw();
    }));
    $('#mp-save', sheet).onclick = async () => {
      read();
      S.settings.matPrices = L.mats;
      S.settings.labPrices = L.labItems;
      S.settings.insPrices = L.insItems;
      const h = $('#mp-hour', sheet).value;
      S.settings.hourCost = h === '' ? '' : Number(h);
      await save('settings');
      toast('保存しました');
      closeSheet();
      after ? after() : render();
    };
  };
  draw();
}
function labLinkHTML(c) {
  const ls = linkedLabs(c);
  const min = linkedLabMin(c);
  return `<div class="row" style="justify-content:space-between;align-items:center;margin-top:4px">
    <span class="small">🦷 院内技工の記録 <b>${ls.length}件・${minutesLabel(min)}</b>${ls.length ? `<br><span class="muted">${ls.map((j) => esc(labTypeName(j))).join('、')}</span>` : ''}</span>
    <button type="button" class="btn ghost sm" id="bg-lablink">つなげる</button></div>
    <p class="muted small" style="margin:4px 0 0">院内技工でストップウォッチを使った作業（デザイン・サージカルステント・マウスピース・模型など）をつなげると、その時間が自動で足されます。</p>`;
}
function openLabLink(c, after) {
  const used = new Set(S.bigcases.filter((x) => x.id !== c.id).flatMap((x) => x.labIds || []));
  const list = [...S.labs].filter((j) => !used.has(j.id)).sort((a, b) => (b.ordered || '').localeCompare(a.ordered || ''));
  const sel = new Set(c.labIds || []);
  const sheet = openSheet('🦷 院内技工の記録をつなげる', `<p class="small">この症例のために作ったものに印を付けます（ほかの症例につないだ記録は出ません）。</p>
    ${list.length ? list.map((j) => `<label class="lab-pick"><input type="checkbox" data-lp="${j.id}"${sel.has(j.id) ? ' checked' : ''}><span><b>${esc(labTypeName(j))}</b>${j.mark ? ` <span class="muted">${esc(j.mark)}</span>` : ''}<br><span class="small muted">${j.ordered ? jpDate(j.ordered) : ''} ・ ${minutesLabel(labMinutes(j))}</span></span></label>`).join('') : '<p class="muted">院内技工の記録がありません</p>'}
    <button class="btn wide" id="lp-ok" style="margin-top:10px">決定</button>`);
  $('#lp-ok', sheet).onclick = () => {
    c.labIds = $$('[data-lp]', sheet).filter((i) => i.checked).map((i) => i.dataset.lp);
    closeSheet();
    after();
  };
}


/* ---------- 大型症例：治療の工程表（順番・チェアタイムの見通しと実際・ずれた原因） ---------- */
const STEP_TPL = {
  インプラント: ['検査・診断', 'CT・シミュレーション', '埋入手術', '二次手術', '型取り（スキャン）', '上部構造のセット', 'メインテナンス'],
  全顎矯正: ['精密検査', '診断・説明', '装置の装着', '調整', '装置の撤去', '保定装置'],
  フルマウス: ['歯周基本治療', '根管治療', '外科', 'プロビジョナル', '型取り（スキャン）', '最終補綴のセット'],
  歯周組織再生療法: ['歯周基本治療', '再評価', '再生療法', '再評価・メインテナンス'],
  その他: ['検査・診断', '処置', 'セット・仕上げ'],
};
const STEP_CAUSES = ['処置が想定より難しかった', '麻酔・止血に時間', '技工物の調整・不適合', '機械・器具のトラブル', '説明・相談が長引いた', '患者さんの遅刻・体調', '計画の変更・追加', '準備不足', '想定より早く終わった', 'その他'];
const stepSum = (c, k) => (c.steps || []).reduce((a, m) => a + (Number(m[k]) || 0), 0);
// 見通しと実際の差が15分以上、または2割以上なら「ずれ」
const stepOff = (m) => Number(m.plan) && Number(m.act) && (Math.abs(m.act - m.plan) >= 15 || Math.abs(m.act - m.plan) / m.plan >= 0.2);
function stepsHTML(c) {
  const list = c.steps || [];
  const tp = Number(stepSum(c, 'plan'));
  const ta = Number(stepSum(c, 'act'));
  const doneN = list.filter((m) => m.done).length;
  const chips = (i, k) => [[15, '＋15分'], [30, '＋30分'], [60, '＋1時間'], [-15, '−15分']].map(([d, l]) => `<button type="button" class="chip" data-stp="${i}-${k}" data-d="${d}">${l}</button>`).join('');
  return `<div class="card"><h2>🗂 治療の工程表 <span class="small">${list.length ? `${doneN}/${list.length}` : ''}</span></h2>
    ${list.length ? `<div class="stats st-sum"><div class="stat"><div class="v">${minutesLabel(tp) || '-'}</div><div class="l">見通しの合計</div></div><div class="stat"><div class="v">${minutesLabel(ta) || '-'}</div><div class="l">実際の合計</div></div><div class="stat"><div class="v">${tp && ta ? (ta - tp >= 0 ? '＋' : '−') + minutesLabel(Math.abs(ta - tp)) : '-'}</div><div class="l">差（実際−見通し）</div></div></div>` : `<p class="muted small">治療する順番に工程を並べ、1回ごとのチェアタイムの見通しを入れておきます。終わったら実際の時間を入れると、ずれと原因があとで見返せます。</p>
      <div class="chips">${Object.keys(STEP_TPL).map((k) => `<button type="button" class="chip" data-sttpl="${k}">${k}のひな形</button>`).join('')}</div>`}
    ${list
      .map((m, i) => {
        const off = stepOff(m);
        return `<div class="step-row${m.done ? ' done' : ''}">
        <div class="row" style="gap:6px;align-items:center"><span class="st-no">${i + 1}</span><input type="text" class="grow" data-st="${i}-name" value="${esc(m.name || '')}" placeholder="工程の名前">
          <button type="button" class="btn ghost sm" data-stmv="${i}" data-d="-1" ${i ? '' : 'disabled'}>↑</button><button type="button" class="btn ghost sm" data-stmv="${i}" data-d="1" ${i < list.length - 1 ? '' : 'disabled'}>↓</button><button type="button" class="btn ghost sm" data-stdel="${i}">✕</button></div>
        <div class="st-line"><span class="st-l">見通し</span><input type="number" inputmode="numeric" data-st="${i}-plan" value="${esc(m.plan ?? '')}" placeholder="0"><span class="small">分</span><span class="chips">${chips(i, 'plan')}</span></div>
        <div class="st-line"><span class="st-l">実際</span><input type="number" inputmode="numeric" data-st="${i}-act" value="${esc(m.act ?? '')}" placeholder="0"><span class="small">分</span><span class="chips">${chips(i, 'act')}</span></div>
        <div class="row small" style="gap:8px;align-items:center;margin-top:4px"><label>日付 <input type="date" data-st="${i}-date" value="${esc(m.date || '')}"></label><label class="row" style="gap:4px"><input type="checkbox" data-st="${i}-done"${m.done ? ' checked' : ''}> 終わった</label>
          <span data-sthint="${i}" class="${off ? 'st-off' : 'muted'}">${stepHint(m)}</span></div>
        <details class="st-why"${off || (m.causes || []).length || m.why ? ' open' : ''}><summary class="small">見通しとずれた原因${(m.causes || []).length ? `（${m.causes.length}）` : ''}</summary>
          ${multiHTML('stc' + i, STEP_CAUSES, m.causes || [])}
          <input type="text" data-st="${i}-why" value="${esc(m.why || '')}" placeholder="メモ（次の見通しに生かすこと）" style="margin-top:6px"></details>
      </div>`;
      })
      .join('')}
    <button type="button" class="btn sub sm" id="st-add" style="margin-top:8px">＋ 工程を足す</button>
  </div>`;
}
function stepHint(m) {
  if (!Number(m.plan) || !Number(m.act)) return '';
  const d = m.act - m.plan;
  if (!d) return '見通しどおり';
  return `${d > 0 ? '＋' : '−'}${Math.abs(d)}分（${Math.round((m.act / m.plan) * 100)}%）`;
}
function syncSteps(c, sheet) {
  (c.steps || []).forEach((m, i) => {
    const g = (k) => $(`[data-st="${i}-${k}"]`, sheet);
    if (!g('name')) return;
    m.name = g('name').value.trim();
    for (const k of ['plan', 'act']) m[k] = g(k).value === '' ? '' : Number(g(k).value);
    m.date = g('date').value;
    m.done = g('done').checked;
    m.why = g('why').value.trim();
    m.causes = readMulti(sheet, 'stc' + i);
  });
}
function bindSteps(c, sheet, sync, redraw, recalc) {
  $$('[data-sttpl]', sheet).forEach((b) => (b.onclick = () => (sync(), (c.steps = STEP_TPL[b.dataset.sttpl].map((name) => ({ name, plan: '', act: '' }))), redraw())));
  $('#st-add', sheet).onclick = () => (sync(), (c.steps = [...(c.steps || []), { name: '', plan: '', act: '' }]), redraw());
  $$('[data-stdel]', sheet).forEach((b) => (b.onclick = () => (sync(), c.steps.splice(Number(b.dataset.stdel), 1), redraw())));
  $$('[data-stmv]', sheet).forEach((b) => (b.onclick = () => {
    sync();
    const i = Number(b.dataset.stmv);
    const j = i + Number(b.dataset.d);
    [c.steps[i], c.steps[j]] = [c.steps[j], c.steps[i]];
    redraw();
  }));
  const refresh = () => {
    recalc();
    (c.steps || []).forEach((m, i) => {
      const h = $(`[data-sthint="${i}"]`, sheet);
      if (h) (h.textContent = stepHint(m)), (h.className = stepOff(m) ? 'st-off' : 'muted');
    });
    const tp = stepSum(c, 'plan');
    const ta = stepSum(c, 'act');
    const v = $$('.st-sum .v', sheet);
    if (v.length === 3) {
      v[0].textContent = minutesLabel(tp) || '-';
      v[1].textContent = minutesLabel(ta) || '-';
      v[2].textContent = tp && ta ? (ta - tp >= 0 ? '＋' : '−') + minutesLabel(Math.abs(ta - tp)) : '-';
    }
  };
  $$('[data-st]', sheet).forEach((el) => (el.oninput = el.onchange = refresh));
  $$('[data-stp]', sheet).forEach((b) => (b.onclick = () => {
    const inp = $(`[data-st="${b.dataset.stp}"]`, sheet);
    inp.value = Math.max(0, (Number(inp.value) || 0) + Number(b.dataset.d)) || '';
    if (b.dataset.stp.endsWith('-act')) {
      const i = b.dataset.stp.split('-')[0];
      const d = $(`[data-st="${i}-date"]`, sheet);
      if (d && !d.value) d.value = today();
      const dn = $(`[data-st="${i}-done"]`, sheet);
      if (dn) dn.checked = true;
    }
    refresh();
  }));
}
// 工程ごとの見通し比（ほかの症例もふくめて）。次の見通しの目安にする
function stepStatsHTML() {
  const by = {};
  const cnt = {};
  for (const c of S.bigcases)
    for (const m of c.steps || []) {
      for (const k of m.causes || []) cnt[k] = (cnt[k] || 0) + 1;
      if (!Number(m.plan) || !Number(m.act) || !m.name) continue;
      const x = (by[m.name] ||= { n: 0, p: 0, a: 0 });
      x.n++;
      x.p += m.plan;
      x.a += m.act;
    }
  const rows = Object.entries(by).sort((a, b) => b[1].n - a[1].n);
  if (!rows.length && !Object.keys(cnt).length) return '';
  return `<h3 style="margin-top:14px">🗂 工程ごとのチェアタイム（見通しと実際）</h3>
    ${rows.length ? `<div class="yr-scroll"><table class="biz-t"><tr><th>工程</th><th>件数</th><th>見通し平均</th><th>実際平均</th><th>実際÷見通し</th></tr>${rows.map(([k, x]) => `<tr><td>${esc(k)}</td><td>${x.n}</td><td>${Math.round(x.p / x.n)}分</td><td>${Math.round(x.a / x.n)}分</td><td>${Math.round((x.a / x.p) * 100)}%</td></tr>`).join('')}</table></div><p class="muted small" style="margin:4px 0 0">100%より大きい工程は、次から見通しを長めにとると外れにくくなります。</p>` : ''}
    ${Object.keys(cnt).length ? `<p class="small" style="margin-top:6px"><b>ずれた原因：</b>${Object.entries(cnt).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${esc(k)} ${n}回`).join('、')}</p>` : ''}`;
}


/* ---------- 大型症例：概要・歯周病の新分類（ステージ・グレード）・歯肉（メイナード・カイロ）・統計 ---------- */
function caseTags(c) {
  const t = [];
  const pc = perioCalc(c.perio);
  if (pc.stage) t.push(`歯周炎 ステージ${pc.stage}${pc.grade ? '・グレード' + pc.grade : ''}${c.perio?.extent ? '・' + c.perio.extent : ''}`);
  for (const d of c.askDocs || []) if (d.name) t.push(`${d.status === 'asked' ? '✅ 相談済み' : '❓ 相談したい'}：${d.name}`);
  const lm = (c.mri || []).filter((e) => e.R?.piper || e.L?.piper).slice(-1)[0];
  if (lm) t.push(`MRI 右${lm.R?.piper || '-'}・左${lm.L?.piper || '-'}（パイパー）`);
  const imps = c.implants || [];
  if (imps.length) t.push(`インプラント${imps.length}本${[...new Set(imps.map((m) => m.maker).filter(Boolean))].map((x) => '・' + x).join('')}`);
  t.push(...(c.orthoTech || []));
  t.push(...new Set((c.regen || []).flatMap(rgMats)));
  for (const g of c.gingiva || []) {
    const x = [g.site, g.maynard ? `メイナード${g.maynard}型` : '', g.cairo || ''].filter(Boolean).join(' ');
    if (x) t.push(x);
  }
  return t;
}
function caseSummaryHTML(c) {
  const tags = caseTags(c);
  return `<div class="case-sum"><h2>📋 症例の概要</h2>
    <label class="field core-f"><span class="row" style="justify-content:space-between">🎯 この症例の要点（重箱の真ん中） ${voiceBtn('bg-core')}</span><textarea id="bg-core" rows="2" placeholder="この症例でいちばん大事なこと・外してはいけないこと（例：顎位を先に安定させてから補綴）">${esc(c.core || '')}</textarea></label>
    ${tags.length ? `<div class="case-tags">${tags.map((t) => `<span>${esc(t)}</span>`).join('')}</div>` : ''}
    ${askDocsHTML(c)}
    <label class="field" style="margin:6px 0 0"><span class="row" style="justify-content:space-between">主訴・診断・治療方針を2〜3行で ${voiceBtn('bg-sum')}</span><textarea id="bg-sum" rows="3" placeholder="例：右下の痛みで来院。広汎型ステージⅢ・グレードB。歯周基本治療→再生療法→矯正→補綴の順で進める">${esc(c.summary || '')}</textarea></label></div>`;
}

// 2017年 AAP/EFP 新分類。重症度（CAL・骨吸収・歯の喪失）と複雑さ（PD・垂直性・分岐部・複雑な治療の必要）で一番重いものをとる
const PR_FURC = ['なし', 'Ⅰ度', 'Ⅱ度', 'Ⅲ度'];
const PR_EXTENT = ['限局型（30%未満）', '広汎型（30%以上）', '臼歯・切歯パターン'];
const PR_SMOKE = [['no', '吸わない'], ['lt10', '1日10本未満'], ['ge10', '1日10本以上']];
const PR_DM = [['no', '糖尿病なし'], ['lt7', 'HbA1c 7.0未満'], ['ge7', 'HbA1c 7.0以上']];
const ROMAN = { 1: 'Ⅰ', 2: 'Ⅱ', 3: 'Ⅲ', 4: 'Ⅳ' };
function perioCalc(pr) {
  if (!pr) return {};
  const n = (k) => (pr[k] === '' || pr[k] == null ? null : Number(pr[k]));
  const why = [];
  let st = 0;
  const up = (v, r) => {
    if (v > st) st = v;
    why.push(r);
  };
  const cal = n('cal');
  if (cal != null) up(cal >= 5 ? 3 : cal >= 3 ? 2 : cal >= 1 ? 1 : 0, `CAL ${cal}mm`);
  const bl = n('bone');
  if (bl != null) up(bl > 33 ? 3 : bl >= 15 ? 2 : bl > 0 ? 1 : 0, `骨吸収 ${bl}%`);
  const lost = n('lost');
  if (lost != null && lost > 0) up(lost >= 5 ? 4 : 3, `歯周病で失った歯 ${lost}本`);
  const pd = n('pd');
  if (pd != null) up(pd >= 6 ? 3 : pd >= 5 ? 2 : 1, `最大PD ${pd}mm`);
  if (pr.vertical) up(3, '垂直性骨欠損3mm以上');
  if (pr.furc === 'Ⅱ度' || pr.furc === 'Ⅲ度') up(3, `分岐部病変${pr.furc}`);
  const remain = n('remain');
  if ((pr.complex || (remain != null && remain < 20)) && st >= 3) up(4, pr.complex ? '複雑な治療が必要（咬合崩壊・二次性咬合性外傷など）' : `残っている歯 ${remain}本`);
  let stage = pr.stageManual ? Number(pr.stageManual) : st || null;
  // グレード：骨吸収%÷年齢、喫煙・糖尿病で上げる
  let gr = null;
  const age = n('age');
  const gw = [];
  if (bl != null && age) {
    const r = bl / age;
    gr = r > 1 ? 3 : r >= 0.25 ? 2 : 1;
    gw.push(`骨吸収÷年齢 ${Math.round(r * 100) / 100}`);
  }
  const g2 = (v, r) => {
    gr = Math.max(gr || 2, v);
    gw.push(r);
  };
  if (pr.smoke === 'lt10') g2(2, '喫煙10本未満');
  if (pr.smoke === 'ge10') g2(3, '喫煙10本以上');
  if (pr.dm === 'lt7') g2(2, '糖尿病（HbA1c 7.0未満）');
  if (pr.dm === 'ge7') g2(3, '糖尿病（HbA1c 7.0以上）');
  const grade = pr.gradeManual || (gr ? 'ABC'[gr - 1] : null);
  return { stage: stage ? ROMAN[stage] : null, grade, why, gw, auto: !pr.stageManual && !pr.gradeManual };
}
const PERIO_PROMPT = `この写真は歯科のパノラマX線写真、または歯周ポケット検査表（プロービングチャート）です。歯周炎の新分類（2017年 AAP/EFP）に使う数値を読み取り、JSONだけを \`\`\`json のコードブロック1つで出してください。
・患者さんの氏名・生年月日・ID などの個人情報は絶対に出力しない
・読み取れない項目は null
・cal：いちばん重い部位の歯間部のアタッチメントロス（mm）。チャートにCALが無ければ PD と歯肉退縮から推定し、note に「推定」と書く
・bone：いちばん重い部位の骨吸収（歯根長に対する%）。パノラマから
・pd：最大の歯周ポケットの深さ（mm）
・lost：歯周病で失ったと考えられる歯の本数（わかる範囲で）
・remain：残っている歯の本数
・vertical：3mm以上の垂直性骨欠損があれば true
・furc：分岐部病変のいちばん重い度合い（"なし" "Ⅰ度" "Ⅱ度" "Ⅲ度"）
・extent：骨吸収・CALのある歯の割合が30%未満なら "限局型（30%未満）"、30%以上なら "広汎型（30%以上）"、第一大臼歯と切歯だけなら "臼歯・切歯パターン"
・note：気づいたことを短く
{"cal":null,"bone":null,"pd":null,"lost":null,"remain":null,"vertical":null,"furc":null,"extent":null,"note":""}`;
function perioHTML(c) {
  const pr = c.perio || {};
  const x = perioCalc(pr);
  const has = Object.keys(pr).some((k) => pr[k] !== '' && pr[k] != null && pr[k] !== false);
  const n = (k, label, unit, ph = '') => `<label class="field grow"><span>${label}${unit ? `（${unit}）` : ''}</span><input type="number" inputmode="decimal" data-pr="${k}" value="${esc(pr[k] ?? '')}" placeholder="${ph}"></label>`;
  const sel = (k, opts, ph) => `<select data-pr="${k}"><option value="">${ph}</option>${opts.map((o) => (Array.isArray(o) ? `<option value="${o[0]}" ${pr[k] === o[0] ? 'selected' : ''}>${o[1]}</option>` : `<option ${pr[k] === o ? 'selected' : ''}>${o}</option>`)).join('')}</select>`;
  return `<details class="card"${has ? ' open' : ''}><summary><h2 style="display:inline">🦷 歯周病の分類（ステージ・グレード）</h2> <span class="pr-badge" id="pr-badge">${x.stage ? `ステージ${x.stage}${x.grade ? '・グレード' + x.grade : ''}` : '未入力'}</span></summary>
    <div class="row" style="margin:8px 0"><button type="button" class="btn sub grow" id="pr-copy">① 写真から：頼む文章をコピー</button><button type="button" class="btn grow" id="pr-paste">② 貼り付ける</button></div>
    <p class="muted small" style="margin:0 0 6px">パノラマかプロービングチャートの写真と一緒にClaudeのアプリに送り、返事のコード欄をコピーして②を押すと数値が入ります。手で入れてもかまいません。</p>
    <div class="row">${n('age', '年齢', '歳')}<label class="field grow"><span>検査日</span><input type="date" data-pr="date" value="${esc(pr.date || '')}"></label></div>
    <h3>パノラマ・プロービングから</h3>
    <div class="row">${n('cal', '最大の歯間部CAL', 'mm')}${n('bone', '最大の骨吸収', '%', '歯根長に対して')}</div>
    <div class="row">${n('pd', '最大PD', 'mm')}${n('lost', '歯周病で失った歯', '本')}${n('remain', '残っている歯', '本')}</div>
    <div class="row small" style="gap:10px;align-items:center;flex-wrap:wrap"><label class="row" style="gap:4px"><input type="checkbox" data-pr="vertical"${pr.vertical ? ' checked' : ''}> 垂直性骨欠損 3mm以上</label>分岐部 ${sel('furc', PR_FURC, '-')}</div>
    <label class="row small" style="gap:4px;margin-top:6px"><input type="checkbox" data-pr="complex"${pr.complex ? ' checked' : ''}> 複雑な治療が必要（咬合崩壊・二次性咬合性外傷・歯の移動や挺出・噛みにくさ）</label>
    <div class="row small" style="gap:8px;margin-top:6px;flex-wrap:wrap">範囲 ${sel('extent', PR_EXTENT, '-')} 喫煙 ${sel('smoke', PR_SMOKE, '-')} 糖尿病 ${sel('dm', PR_DM, '-')}</div>
    <div class="pr-result" id="pr-result">${perioResultHTML(pr)}</div>
    <div class="row small" style="gap:8px;margin-top:6px">手で決める：ステージ ${sel('stageManual', [['1', 'Ⅰ'], ['2', 'Ⅱ'], ['3', 'Ⅲ'], ['4', 'Ⅳ']], '自動')} グレード ${sel('gradeManual', ['A', 'B', 'C'], '自動')}</div>
    ${pr.note ? `<p class="small muted">写真からのメモ：${esc(pr.note)}</p>` : ''}
  </details>`;
}
function perioResultHTML(pr) {
  const x = perioCalc(pr);
  if (!x.stage && !x.grade) return '<span class="muted small">数値を入れると、ステージとグレードを自動で出します。</span>';
  return `<b>ステージ${x.stage || '-'}${x.grade ? '・グレード' + x.grade : ''}</b>${pr.extent ? `（${esc(pr.extent)}）` : ''}${x.auto ? '' : ' <span class="small">（手で決めた）</span>'}
    <div class="small muted">ステージの根拠：${x.why.map(esc).join('、') || '-'}<br>グレードの根拠：${x.gw.map(esc).join('、') || '情報なし（ふつうはB）'}</div>`;
}
const MAYNARD = [['1', '1型：歯肉 厚い・骨 厚い'], ['2', '2型：歯肉 薄い・骨 厚い'], ['3', '3型：歯肉 厚い・骨 薄い'], ['4', '4型：歯肉 薄い・骨 薄い']];
const CAIRO = [['RT1', 'RT1：隣接面の付着の喪失なし'], ['RT2', 'RT2：隣接面の喪失 ≦ 頬側'], ['RT3', 'RT3：隣接面の喪失 ＞ 頬側']];
function gingivaHTML(c) {
  const list = c.gingiva || [];
  const sel = (i, k, opts, v, ph) => `<select data-gv="${i}-${k}" class="grow"><option value="">${ph}</option>${opts.map(([val, l]) => `<option value="${val}" ${val === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  const num = (i, k, v, ph) => `<input type="number" inputmode="decimal" class="num" style="width:58px" data-gv="${i}-${k}" value="${esc(v ?? '')}" placeholder="${ph}">`;
  return `<details class="card"${list.length ? ' open' : ''}><summary><h2 style="display:inline">🩷 歯肉の分類（メイナード・カイロ）</h2> <span class="small">${list.length ? list.length + '部位' : ''}</span></summary>
    <p class="muted small" style="margin:6px 0">部位ごとに入れます。メイナードは歯肉と骨の厚み、カイロは歯肉退縮の分類です。</p>
    ${list
      .map(
        (m, i) => `<div class="exercise">
        <div class="row"><input type="text" data-gv="${i}-site" value="${esc(m.site || '')}" placeholder="部位（例：#31 唇側）" class="grow"><button type="button" class="btn ghost sm" data-gvdel="${i}">✕</button></div>
        <div class="row" style="margin-top:6px">${sel(i, 'maynard', MAYNARD, m.maynard, 'メイナード分類')}</div>
        <div class="row" style="margin-top:6px">${sel(i, 'cairo', CAIRO, m.cairo, 'カイロ分類（歯肉退縮）')}</div>
        <div class="row small" style="margin-top:6px">退縮の深さ ${num(i, 'rec', m.rec, 'mm')} mm ・ 角化歯肉の幅 ${num(i, 'kt', m.kt, 'mm')} mm</div>
        <div class="row small" style="margin-top:6px">再評価：退縮 ${num(i, 'rec1', m.rec1, 'mm')} mm ・ 角化歯肉 ${num(i, 'kt1', m.kt1, 'mm')} mm</div>
      </div>`
      )
      .join('')}
    <button type="button" class="btn sub sm" id="gv-add" style="margin-top:8px">＋ 部位を足す</button>
  </details>`;
}
function syncPerio(c, sheet) {
  const sm = $('#bg-sum', sheet);
  if (sm) c.summary = sm.value.trim();
  const co = $('#bg-core', sheet);
  if (co) c.core = co.value.trim();
  (c.askDocs || []).forEach((d, i) => {
    const g = (k) => $(`[data-ad="${i}-${k}"]`, sheet);
    if (!g('name')) return;
    d.name = g('name').value.trim();
    d.q = g('q').value.trim();
    d.a = g('a').value.trim();
    d.date = g('date').value;
    d.status = picked(sheet, 'ads' + i) || d.status || 'want';
  });
  if ($('[data-pr]', sheet)) {
    c.perio = c.perio || {};
    $$('[data-pr]', sheet).forEach((el) => {
      const k = el.dataset.pr;
      c.perio[k] = el.type === 'checkbox' ? el.checked : el.type === 'number' ? (el.value === '' ? '' : Number(el.value)) : el.value;
    });
  }
  (c.gingiva || []).forEach((m, i) => {
    $$(`[data-gv^="${i}-"]`, sheet).forEach((el) => {
      const k = el.dataset.gv.split('-')[1];
      m[k] = el.type === 'number' ? (el.value === '' ? '' : Number(el.value)) : el.value;
    });
  });
}
function bindPerio(c, sheet, sync, redraw) {
  const refresh = () => {
    sync();
    $('#pr-result', sheet).innerHTML = perioResultHTML(c.perio);
    const x = perioCalc(c.perio);
    $('#pr-badge', sheet).textContent = x.stage ? `ステージ${x.stage}${x.grade ? '・グレード' + x.grade : ''}` : '未入力';
  };
  $$('[data-pr]', sheet).forEach((el) => (el.oninput = el.onchange = refresh));
  $('#pr-copy', sheet).onclick = async () => {
    try {
      await navigator.clipboard.writeText(PERIO_PROMPT);
      toast('コピーしました。Claudeのアプリに写真と一緒に貼り付けてください', 3500);
    } catch {
      toast('コピーできませんでした');
    }
  };
  $('#pr-paste', sheet).onclick = async () => {
    let text = '';
    try {
      text = await navigator.clipboard.readText();
    } catch {}
    if (!text) text = prompt('Claudeの返事を貼り付けてください') || '';
    try {
      const r = parseBigReply(text);
      sync();
      c.perio = c.perio || {};
      for (const k of ['cal', 'bone', 'pd', 'lost', 'remain', 'vertical', 'furc', 'extent', 'note']) if (r[k] != null && r[k] !== '') c.perio[k] = r[k];
      redraw();
      toast('入れました。数値を確かめてください');
    } catch {
      toast('読み取れませんでした。返事のコード欄をコピーしてください', 4000);
    }
  };
  $('#gv-add', sheet).onclick = () => (sync(), (c.gingiva = [...(c.gingiva || []), { site: '' }]), redraw());
  $$('[data-gvdel]', sheet).forEach((b) => (b.onclick = () => (sync(), c.gingiva.splice(Number(b.dataset.gvdel), 1), redraw())));
}
// 統計：これまでの症例の分類・方法を数える
function caseStatsHTML() {
  const cs = S.bigcases;
  const cnt = (arr) => arr.filter(Boolean).reduce((a, k) => ((a[k] = (a[k] || 0) + 1), a), {});
  const groups = [
    ['歯周炎のステージ', cnt(cs.map((c) => perioCalc(c.perio).stage && 'ステージ' + perioCalc(c.perio).stage))],
    ['歯周炎のグレード', cnt(cs.map((c) => perioCalc(c.perio).grade && 'グレード' + perioCalc(c.perio).grade))],
    ['インプラントのメーカー（本）', cnt(cs.flatMap((c) => (c.implants || []).map((m) => m.maker)))],
    ['埋入の時期・骨造成（本）', cnt(cs.flatMap((c) => (c.implants || []).map((m) => m.method)))],
    ['インプラントの術式（本）', cnt(cs.flatMap((c) => (c.implants || []).flatMap((m) => m.tech || [])))],
    ['矯正の方法', cnt(cs.flatMap((c) => c.orthoTech || []))],
    ['再生療法の術式・材料（部位）', cnt(cs.flatMap((c) => (c.regen || []).flatMap(rgMats)))],
    ['メイナード分類（部位）', cnt(cs.flatMap((c) => (c.gingiva || []).map((g) => g.maynard && g.maynard + '型')))],
    ['カイロ分類（部位）', cnt(cs.flatMap((c) => (c.gingiva || []).map((g) => g.cairo)))],
    ['相談した先生', cnt(cs.flatMap((c) => (c.askDocs || []).filter((d) => d.status === 'asked').map((d) => d.name)))],
    ['相談したい先生（まだ）', cnt(cs.flatMap((c) => (c.askDocs || []).filter((d) => d.status !== 'asked').map((d) => d.name)))],
    ['MRI パイパー分類（初回・関節）', cnt(cs.flatMap((c) => (c.mri || []).slice(0, 1).flatMap((e) => [e.R?.piper, e.L?.piper])))],
  ].filter(([, o]) => Object.keys(o).length);
  if (!groups.length) return '';
  return `<h3 style="margin-top:14px">📊 症例の分類・方法の数</h3>
    ${groups.map(([h, o]) => `<p class="small" style="margin:4px 0"><b>${h}：</b>${Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${esc(k)} ${v}`).join('、')}</p>`).join('')}
    <p class="muted small" style="margin:4px 0 0">症例がたまったら、分類ごとの期間・利益率・改善量も比べられるようにしていきます。</p>`;
}


/* ---------- 顎関節MRI（パイパー分類） ---------- */
const PIPER = [
  ['1', '1：正常'],
  ['2', '2：靱帯のゆるみ（円板の位置は正常）'],
  ['3a', '3a：外側の部分的な転位・復位あり'],
  ['3b', '3b：外側の部分的な転位・復位なし'],
  ['4a', '4a：完全な転位・復位あり'],
  ['4b', '4b：完全な転位・復位なし'],
  ['5a', '5a：転位・復位なし＋骨の変化（初期）'],
  ['5b', '5b：転位・復位なし＋骨の変化（進行）'],
];
const MRI_BONE = ['なし', '扁平化', '骨棘', '吸収・びらん', '硬化'];
const MRI_LABEL = ['初診', '治療中', '円板整位後', '再評価'];
const newMriExam = (list) => ({ date: today(), label: (list || []).length ? '再評価' : '初診', R: {}, L: {}, note: '' });
function mriExamsHTML(list) {
  const sel = (i, k, opts, v, ph) => `<select data-mr="${i}-${k}"><option value="">${ph}</option>${opts.map((o) => (Array.isArray(o) ? `<option value="${o[0]}" ${o[0] === v ? 'selected' : ''}>${o[1]}</option>` : `<option ${o === v ? 'selected' : ''}>${o}</option>`)).join('')}</select>`;
  const side = (i, sd, x = {}) => `<div class="mr-side"><b>${sd === 'R' ? '右' : '左'}</b>
      ${sel(i, sd + '.piper', PIPER, x.piper, 'パイパー分類')}
      <div class="row small" style="gap:8px;align-items:center;margin-top:4px">骨 ${sel(i, sd + '.bone', MRI_BONE, x.bone, '-')}<label class="row" style="gap:4px"><input type="checkbox" data-mr="${i}-${sd}.eff"${x.eff ? ' checked' : ''}> 関節液がたまっている</label></div></div>`;
  return list
    .map(
      (e, i) => `<div class="exercise">
      <div class="row" style="gap:6px;align-items:center"><input type="date" data-mr="${i}-date" value="${esc(e.date || '')}">${sel(i, 'label', MRI_LABEL, e.label, '時期')}<span class="grow"></span><button type="button" class="btn ghost sm" data-mrdel="${i}">✕</button></div>
      ${side(i, 'R', e.R)}${side(i, 'L', e.L)}
      <input type="text" data-mr="${i}-note" value="${esc(e.note || '')}" placeholder="所見メモ（開口時の円板の動き・痛みなど）" style="margin-top:6px">
    </div>`
    )
    .join('');
}
function readMriExams(sheet, old = []) {
  const out = (old || []).map((e) => ({ ...e, R: { ...(e.R || {}) }, L: { ...(e.L || {}) } }));
  $$('[data-mr]', sheet).forEach((el) => {
    const [i, k] = [el.dataset.mr.slice(0, el.dataset.mr.indexOf('-')), el.dataset.mr.slice(el.dataset.mr.indexOf('-') + 1)];
    const e = out[Number(i)];
    if (!e) return;
    const v = el.type === 'checkbox' ? el.checked : el.value;
    if (k.includes('.')) {
      const [sd, f] = k.split('.');
      e[sd][f] = v;
    } else e[k] = v;
  });
  return out;
}
const piperTxt = (e) => `右 ${e.R?.piper || '-'}・左 ${e.L?.piper || '-'}`;
function mriCardHTML(c) {
  const list = c.mri || [];
  return `<details class="card"${list.length ? ' open' : ''}><summary><h2 style="display:inline">🧲 顎関節MRI（撮った症例だけ）</h2> <span class="small">${list.length ? `${list.length}回・最新 ${piperTxt(list[list.length - 1])}` : ''}</span></summary>
    <p class="muted small" style="margin:6px 0">撮るたびに1回分を足します。初診と円板整位後などを並べると変化がわかります。</p>
    ${mriExamsHTML(list)}
    <button type="button" class="btn sub sm" id="mr-add" style="margin-top:8px">＋ MRIを足す</button></details>`;
}


/* ---------- 大型症例：相談したい・相談した先生 ---------- */
function askDocsHTML(c) {
  const list = c.askDocs || [];
  const names = [...new Set(S.bigcases.flatMap((x) => (x.askDocs || []).map((d) => d.name)).filter(Boolean))];
  return `<div class="ask-docs"><div class="small"><b>👨‍⚕️ この症例で相談したい・相談した先生</b></div>
    <datalist id="ad-names">${names.map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
    ${list
      .map(
        (d, i) => `<div class="ad-row">
        <div class="row" style="gap:6px;align-items:center"><input type="text" list="ad-names" data-ad="${i}-name" value="${esc(d.name || '')}" placeholder="先生の名前" class="grow"><button type="button" class="btn ghost sm" data-addel="${i}">✕</button></div>
        <div class="row" style="gap:6px;align-items:center;margin-top:4px">${choicesHTML('ads' + i, [['want', '❓ 聞いてみたい'], ['asked', '✅ 聞いた']], d.status || 'want')}<input type="date" data-ad="${i}-date" value="${esc(d.date || '')}" title="聞いた日"></div>
        <input type="text" data-ad="${i}-q" value="${esc(d.q || '')}" placeholder="聞きたいこと" style="margin-top:4px">
        <input type="text" data-ad="${i}-a" value="${esc(d.a || '')}" placeholder="もらった答え・アドバイス" style="margin-top:4px">
      </div>`
      )
      .join('')}
    <button type="button" class="btn ghost sm" id="ad-add" style="margin-top:4px">＋ 先生を足す</button></div>`;
}


/* ---------- 大型症例：アイディア・試してみたいこと → 実際どうだったか・次どうするか ---------- */
const IDEA_ST = [['idea', '💡 試したい'], ['tried', '🧪 試した'], ['skip', '⏸ やめた']];
const IDEA_RES = [['good', '👍 よかった'], ['ok', '🙂 まあまあ'], ['bad', '👎 いまいち']];
const ideaLabel = (list, v) => list.find((x) => x[0] === v)?.[1] || '';
function ideasText(c) {
  const list = (c.ideas || []).filter((d) => d.text);
  if (!list.length) return '';
  return `｜試したいこと・試したこと：${list.map((d) => `${d.text}（${ideaLabel(IDEA_ST, d.status || 'idea')}${d.result ? '・' + ideaLabel(IDEA_RES, d.result) : ''}）${d.how ? ' 実際：' + d.how : ''}${d.next ? ' 次：' + d.next : ''}`).join('、')}`;
}
function ideasHTML(c) {
  const list = c.ideas || [];
  return `<div class="card idea-card"><h2>💡 アイディア・試してみたいこと ${list.length ? `<span class="small muted">${list.filter((d) => d.status === 'tried').length}/${list.length} 試した</span>` : ''}</h2>
    ${list.length ? '' : '<p class="muted small" style="margin:0 0 6px">この症例で試してみたい術式・材料・説明の仕方・段取りなどを書いておきます。試したら「実際どうだったか」「次どうするか」を残すと、次の症例に生かせます。</p>'}
    ${list
      .map((d, i) => `<div class="idea-row st-${d.status || 'idea'}">
        <div class="row" style="justify-content:space-between;align-items:center"><span class="small"><b>${i + 1}.</b></span><span class="row" style="gap:4px">${voiceBtn('id-t' + i)}<button type="button" class="btn ghost sm" data-iddel="${i}">✕</button></span></div>
        <textarea id="id-t${i}" data-id="${i}-text" rows="2" placeholder="試してみたいこと（例：CTGを〇〇の方法でやってみる）">${esc(d.text || '')}</textarea>
        <div style="margin-top:4px">${choicesHTML('idst' + i, IDEA_ST, d.status || 'idea')}</div>
        <div class="idea-fb" data-idfb="${i}"${d.status === 'tried' ? '' : ' hidden'}>
          <div class="row small" style="gap:6px;align-items:center;flex-wrap:wrap;margin-top:6px">試した日 <input type="date" data-id="${i}-date" value="${esc(d.date || '')}"></div>
          <div style="margin-top:4px">${choicesHTML('idres' + i, IDEA_RES, d.result || null)}</div>
          <label class="field" style="margin:6px 0 0"><span class="row" style="justify-content:space-between;align-items:center">実際どうだったか ${voiceBtn('id-h' + i)}</span><textarea id="id-h${i}" data-id="${i}-how" rows="2">${esc(d.how || '')}</textarea></label>
          <label class="field" style="margin:6px 0 0"><span class="row" style="justify-content:space-between;align-items:center">次どうするか ${voiceBtn('id-n' + i)}</span><textarea id="id-n${i}" data-id="${i}-next" rows="2">${esc(d.next || '')}</textarea></label>
        </div>
        <div class="row" style="gap:6px;flex-wrap:wrap;margin-top:6px"><button type="button" class="btn ghost sm" data-idask="${i}">🤖 Claudeに意見をもらう（文章をコピー）</button><button type="button" class="btn ghost sm" data-idpaste="${i}">📋 返事を貼り付ける</button></div>
        ${d.advice ? `<div class="idea-adv small"><b>Claudeの意見：</b><br>${esc(d.advice).replace(/\n/g, '<br>')}</div>` : ''}
      </div>`)
      .join('')}
    <button type="button" class="btn sub sm" id="id-add" style="margin-top:8px">＋ アイディアを足す</button>
  </div>`;
}
function syncIdeas(c, sheet) {
  (c.ideas || []).forEach((d, i) => {
    const g = (k) => $(`[data-id="${i}-${k}"]`, sheet);
    if (!g('text')) return;
    d.text = g('text').value.trim();
    d.status = picked(sheet, 'idst' + i) || d.status || 'idea';
    d.result = picked(sheet, 'idres' + i) || '';
    d.date = g('date').value;
    d.how = g('how').value.trim();
    d.next = g('next').value.trim();
  });
}
function ideaPrompt(c, d) {
  const tried = d.status === 'tried';
  const others = S.bigcases
    .flatMap((x) => (x.ideas || []).filter((y) => y !== d && y.status === 'tried' && y.text).map((y) => `・${y.text}（${ideaLabel(IDEA_RES, y.result) || '結果未記入'}）${y.how ? ' 実際：' + y.how : ''}${y.next ? ' 次：' + y.next : ''}`))
    .slice(-15);
  return `歯科医院の院長です。大型症例で${tried ? '試したこと' : '試してみたいアイディア'}について、率直な意見をください。同調だけでなく、根拠のある指摘やリスクもお願いします。患者さんが特定できる情報は入れていません。

■ 症例
${bigRow(c)}

■ ${tried ? '試したこと' : '試してみたいこと'}
${d.text}
${tried ? `結果：${ideaLabel(IDEA_RES, d.result) || '未記入'}\n実際どうだったか：${d.how || '未記入'}\n次どうするか（自分の案）：${d.next || '未記入'}\n` : ''}${others.length ? `\n■ ほかの症例で試したこと（参考）\n${others.join('\n')}\n` : ''}
■ お願い
${tried ? '1. うまくいった・いかなかった理由の見立て\n2. 次に同じことをするときの具体的な改善点（3つまで）\n3. 次に記録しておくとよい数値や写真' : '1. このアイディアのよい点とリスク\n2. 試すなら、どの順番・どんな条件で行うか\n3. 結果を判断するために、何を記録しておくとよいか'}
最後に「まとめ」として、要点を3行以内で書いてください（アプリに貼り付けます）。`;
}
function bindIdeas(c, sheet, sync, redraw) {
  $('#id-add', sheet).onclick = () => (sync(), (c.ideas = [...(c.ideas || []), { id: uid(), text: '', status: 'idea', created: Date.now() }]), redraw());
  $$('[data-iddel]', sheet).forEach((b) => (b.onclick = () => {
    if (!confirm('このアイディアを消しますか？')) return;
    sync();
    c.ideas.splice(Number(b.dataset.iddel), 1);
    redraw();
  }));
  (c.ideas || []).forEach((d, i) => {
    bindChoices(sheet, 'idst' + i, (v) => {
      const fb = $(`[data-idfb="${i}"]`, sheet);
      if (fb) fb.hidden = v !== 'tried';
      const dt = $(`[data-id="${i}-date"]`, sheet);
      if (v === 'tried' && dt && !dt.value) dt.value = today();
    });
    bindChoices(sheet, 'idres' + i, () => {});
  });
  $$('[data-idask]', sheet).forEach((b) => (b.onclick = async () => {
    sync();
    const d = c.ideas[Number(b.dataset.idask)];
    if (!d.text) return toast('先に「試してみたいこと」を書いてください');
    try {
      await navigator.clipboard.writeText(ideaPrompt(c, d));
      toast('コピーしました。Claudeのアプリに貼り付けて送ってください', 3500);
    } catch {
      toast('コピーできませんでした');
    }
  }));
  $$('[data-idpaste]', sheet).forEach((b) => (b.onclick = async () => {
    let text = '';
    try {
      text = await navigator.clipboard.readText();
    } catch {}
    if (!text || !text.trim()) text = prompt('Claudeの返事（まとめの3行など）を貼り付けてください') || '';
    if (!text.trim()) return;
    sync();
    const m = text.match(/まとめ[^\n]*\n([\s\S]+)$/);
    c.ideas[Number(b.dataset.idpaste)].advice = (m ? m[1] : text).trim().slice(0, 1500);
    redraw();
    toast('入れました（保存を押すと残ります）');
  }));
}
// 全症例の「試したこと」をまとめて見返す（大型症例の一覧の下）
function ideaStatsHTML() {
  const all = S.bigcases.flatMap((c) => (c.ideas || []).filter((d) => d.text).map((d) => ({ c, d })));
  if (!all.length) return '';
  const tried = all.filter((x) => x.d.status === 'tried');
  const want = all.filter((x) => (x.d.status || 'idea') === 'idea');
  const n = (k) => tried.filter((x) => x.d.result === k).length;
  return `<div class="card"><h2>💡 アイディアと試したこと</h2>
    <p class="small" style="margin:2px 0 6px">試したい ${want.length}件 ・ 試した ${tried.length}件（👍${n('good')} 🙂${n('ok')} 👎${n('bad')}）</p>
    ${tried
      .slice()
      .sort((a, b) => String(b.d.date || '').localeCompare(String(a.d.date || '')))
      .slice(0, 10)
      .map((x) => `<div class="idea-sum" data-big="${x.c.id}"><b>${ideaLabel(IDEA_RES, x.d.result).split(' ')[0] || '🧪'} ${esc(x.d.text)}</b> <span class="muted small">${esc(kindLabel(x.c))}${x.c.mark ? ' ' + esc(x.c.mark) : ''}</span>${x.d.how ? `<div class="small">実際：${esc(x.d.how)}</div>` : ''}${x.d.next ? `<div class="small">→ 次：${esc(x.d.next)}</div>` : ''}</div>`)
      .join('')}
    ${want.length ? `<p class="small muted" style="margin:6px 0 0">まだ試していないこと：${want.slice(0, 8).map((x) => esc(x.d.text)).join('、')}${want.length > 8 ? ' …' : ''}</p>` : ''}
  </div>`;
}


/* ---------- 山登り：地点・登頂の派手なお祝いと、これまでの記録・ペース ---------- */
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-climbhist]');
  if (b) openClimbHistory();
});
// まだお祝いしていない地点（S.settings.climbSeen）。初めてのときは、昨日・今日より前の地点はお祝い済みにしておく
function climbCelebrate() {
  if ($('.climb-party-ov') || $('.sheet')) return;
  let c;
  try {
    c = climbInfo();
  } catch (e) {
    return;
  }
  const y = addDays(today(), -1);
  if (!S.settings.climbSeen) {
    S.settings.climbSeen = Object.entries(c.reached).filter(([, d]) => d < y).map(([k]) => k);
    save('settings');
  }
  const seen = new Set(S.settings.climbSeen);
  const fresh = Object.entries(c.reached).filter(([k]) => !seen.has(k)).map(([k, d]) => [...k.split('-').map(Number), d, k]);
  if (!fresh.length) return;
  const tops = fresh.filter(([a, b]) => b === PEAKS[a].pts.length - 1);
  const main = tops.length ? tops[tops.length - 1] : fresh[fresh.length - 1];
  const [a, b] = main;
  const P = PEAKS[a];
  const top = b === P.pts.length - 1;
  const next = top ? PEAKS[a + 1] : null;
  const nextPt = top ? next?.pts.find((x) => x[1] > 0) : P.pts[b + 1];
  const days = climbDays();
  const start = days[0]?.[0];
  const others = fresh.filter((x) => x !== main);
  const ov = document.createElement('div');
  ov.className = 'climb-party-ov' + (top ? ' top' : '');
  const colors = ['#f2b632', '#e4572e', '#29a0b1', '#7b4fb0', '#2f8f5e', '#ff7eb6', '#ffffff'];
  const conf = Array.from({ length: top ? 90 : 50 }, (_, i) => `<i style="left:${Math.random() * 100}%;background:${colors[i % colors.length]};animation-delay:${(Math.random() * 1.2).toFixed(2)}s;animation-duration:${(2.2 + Math.random() * 1.8).toFixed(2)}s;transform:rotate(${Math.floor(Math.random() * 360)}deg)"></i>`).join('');
  ov.innerHTML = `<div class="cp-conf">${conf}</div>
    <div class="cp-box">
      <div class="cp-big">${top ? '🏔️🎉' : '🚩'}</div>
      <div class="cp-title">${top ? `${esc(P.name)} 登頂！` : `${esc(P.pts[b][0])} に到着！`}</div>
      <div class="cp-sub">${esc(P.name)}（${esc(P.area)}）${top ? ` ${P.h.toLocaleString()}mの頂上` : ` 標高 ${P.pts[b][1].toLocaleString()}m`}</div>
      ${start ? `<p class="cp-line">登り始めて${daysBetween(start, main[2]) + 1}日目 ・ これまでの合計 ${Math.floor(c.total).toLocaleString()}m</p>` : ''}
      ${others.length ? `<p class="cp-line">ほかにも：${others.map(([x, y2]) => `${esc(PEAKS[x].name)}・${esc(PEAKS[x].pts[y2][0])}`).join('、')}</p>` : ''}
      ${top && next ? `<p class="cp-line">次は <b>${esc(next.name)}</b>（${esc(next.area)}・${next.h.toLocaleString()}m）に挑戦！</p>` : !top && nextPt ? `<p class="cp-line">次は「${esc(nextPt[0])}」（${nextPt[1].toLocaleString()}m）まで、あと${Math.ceil(nextPt[1] - c.at.e)}m</p>` : top && !next ? '<p class="cp-line">全山制覇！おめでとうございます！</p>' : ''}
      <div class="row" style="gap:8px;justify-content:center;margin-top:14px"><button class="btn" data-cpok>やった！</button><button class="btn ghost" data-cphist>記録とペースを見る</button></div>
    </div>`;
  document.body.appendChild(ov);
  try {
    navigator.vibrate?.(top ? [120, 60, 120, 60, 300] : [100, 50, 150]);
  } catch (e) {}
  const close = () => {
    S.settings.climbSeen = [...new Set([...S.settings.climbSeen, ...fresh.map((x) => x[3])])];
    save('settings');
    ov.remove();
  };
  $('[data-cpok]', ov).onclick = close;
  $('[data-cphist]', ov).onclick = () => {
    close();
    openClimbHistory();
  };
}
function openClimbHistory() {
  const c = climbInfo();
  const days = climbDays();
  const t = today();
  const sum = (n) => days.slice(-n).reduce((a, x) => a + x[1], 0);
  const avg = (n) => sum(n) / Math.max(1, Math.min(n, days.length));
  const all = days.length ? c.total / days.length : 0;
  const { i, e, done } = c.at;
  const pk = PEAKS[i];
  const nextPt = pk.pts.find((x) => x[1] > e);
  const pace = avg(14);
  const eta = (m) => (pace > 0 ? addDays(t, Math.ceil(m / pace)) : null);
  const etaTxt = (m) => {
    const d = eta(m);
    return d ? `${Math.ceil(m / pace)}日後（${d.slice(0, 4) !== t.slice(0, 4) ? `${d.slice(0, 4)}年` : ''}${jpDate(d)}ごろ）` : '—';
  };
  // 通った地点の一覧（新しい順）と、前の地点から何日かかったか
  const marks = marksUpTo(Infinity).filter(([a, b]) => c.reached[`${a}-${b}`]);
  const start = days[0]?.[0];
  const rows = marks.map(([a, b], k) => {
    const d = c.reached[`${a}-${b}`];
    const prev = k ? c.reached[`${marks[k - 1][0]}-${marks[k - 1][1]}`] : start;
    const top = b === PEAKS[a].pts.length - 1;
    return `<div class="ch-row${top ? ' top' : ''}"><span class="ch-d">${jpDate(d)}</span><span class="ch-n">${top ? '🏔️ ' : '🚩 '}${esc(PEAKS[a].name)}・${esc(PEAKS[a].pts[b][0])}<small>${PEAKS[a].pts[b][1].toLocaleString()}m</small></span><span class="ch-g">${prev ? `${daysBetween(prev, d)}日` : ''}</span></div>`;
  }).reverse();
  // 週ごとの高さ（直近12週、月曜はじまり）
  const wk = (d) => addDays(d, -((parseYmd(d).getDay() + 6) % 7));
  const w0 = wk(t);
  const weeks = Array.from({ length: 12 }, (_, k) => addDays(w0, -7 * (11 - k)));
  const wm = Object.fromEntries(weeks.map((w) => [w, 0]));
  days.forEach(([d, m]) => {
    const w = wk(d);
    if (w in wm) wm[w] += m;
  });
  const wmax = Math.max(1, ...Object.values(wm));
  // 月ごとの合計
  const mon = {};
  days.forEach(([d, m]) => (mon[d.slice(0, 7)] = (mon[d.slice(0, 7)] || 0) + m));
  const best = days.reduce((a, x) => (x[1] > (a?.[1] || 0) ? x : a), null);
  // 続けて登った日数
  let run = 0;
  for (let k = days.length - 1; k >= 0; k--) {
    if (days[k][1] > 0) run++;
    else if (k === days.length - 1) continue;
    else break;
  }
  const trend = avg(7) > avg(30) * 1.1 ? '📈 最近ペースが上がっています' : avg(7) < avg(30) * 0.9 ? '📉 最近ペースが落ちています' : '➡️ いつものペースです';
  openSheet('⛰ これまでの記録とペース', `
    <div class="stats" style="grid-template-columns:repeat(3,1fr)">
      <div class="stat"><div class="v">${Math.floor(c.total).toLocaleString()}m</div><div class="l">合計</div></div>
      <div class="stat"><div class="v">${days.length}日</div><div class="l">登り始めて</div></div>
      <div class="stat"><div class="v">${run}日</div><div class="l">続けて登っている</div></div>
    </div>
    <div class="card">
      <h2>ペース（1日あたり）</h2>
      <div class="stats" style="grid-template-columns:repeat(4,1fr)">
        <div class="stat"><div class="v">${Math.round(avg(7))}m</div><div class="l">最近7日</div></div>
        <div class="stat"><div class="v">${Math.round(avg(14))}m</div><div class="l">14日</div></div>
        <div class="stat"><div class="v">${Math.round(avg(30))}m</div><div class="l">30日</div></div>
        <div class="stat"><div class="v">${Math.round(all)}m</div><div class="l">全体</div></div>
      </div>
      <p class="small" style="margin:6px 0 0">${trend}${best ? ` ・ いちばん登った日：${jpDate(best[0])} +${best[1]}m` : ''}</p>
    </div>
    <div class="card">
      <h2>このペース（14日平均）だと</h2>
      ${done ? '<p class="small">全山制覇しています！</p>' : `
      ${nextPt ? `<p class="small" style="margin:2px 0">🚩 次の「${esc(nextPt[0])}」まであと${Math.ceil(nextPt[1] - e)}m → <b>${etaTxt(nextPt[1] - e)}</b></p>` : ''}
      <p class="small" style="margin:2px 0">🏔️ ${esc(pk.name)}の山頂まであと${Math.ceil(pk.h - e)}m → <b>${etaTxt(pk.h - e)}</b></p>
      ${PEAKS.slice(i + 1, i + 3).map((x, k) => { const m = pk.h - e + PEAKS.slice(i + 1, i + 2 + k).reduce((a2, y2) => a2 + y2.h, 0); return `<p class="small muted" style="margin:2px 0">⛰ ${esc(x.name)}（${x.h.toLocaleString()}m）の山頂 → ${etaTxt(m)}</p>`; }).join('')}`}
    </div>
    <div class="card">
      <h2>週ごとに登った高さ</h2>
      <div class="ch-bars">${weeks.map((w) => `<div class="ch-col${w === w0 ? ' now' : ''}"><em>${wm[w] || ''}</em><i style="height:${Math.round((wm[w] / wmax) * 100)}%"></i><span>${Number(w.slice(5, 7))}/${Number(w.slice(8))}</span></div>`).join('')}</div>
    </div>
    <div class="card">
      <h2>通った地点</h2>
      ${rows.length ? `<div class="ch-head"><span>着いた日</span><span>地点</span><span>かかった日数</span></div>${rows.join('')}` : '<p class="small muted">まだ最初の地点に着いていません。</p>'}
      ${start ? `<p class="small muted" style="margin:6px 0 0">登り始め：${jpDate(start)}</p>` : ''}
    </div>
    <div class="card">
      <h2>月ごとの合計</h2>
      ${Object.entries(mon).reverse().slice(0, 12).map(([k, m]) => `<div class="row" style="justify-content:space-between;padding:3px 0;border-bottom:1px solid #eee"><span>${Number(k.slice(0, 4))}年${Number(k.slice(5))}月</span><b>+${m.toLocaleString()}m</b></div>`).join('')}
    </div>`);
}
