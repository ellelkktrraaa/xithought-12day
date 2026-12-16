/* 习思想 · 12天冲刺 —— 离线单文件应用逻辑 */
(function () {
  'use strict';

  /* ============================================================
     0. 基础数据与常量
     ============================================================ */
  const CARDS = Array.isArray(window.CARDS) ? window.CARDS : [];
  const QUESTIONS = Array.isArray(window.QUESTIONS) ? window.QUESTIONS : [];
  const PLAN = Array.isArray(window.PLAN) ? window.PLAN : [];
  const EXAMS = Array.isArray(window.EXAMS) ? window.EXAMS : [];
  const CHAPTERS = ['导论', '第一章', '第二章', '第三章', '第四章', '第五章', '第六章', '第七章', '第八章', '第九章', '第十章', '第十一章', '第十二章', '第十三章', '第十四章', '第十五章', '第十六章', '第十七章', '综合'];
  const SECTION_ORDER = ['单选', '多选', '名解', '简答', '论述'];
  const DAY_MS = 24 * 60 * 60 * 1000;
  const REVIEW_INTERVALS = [10 * 60 * 1000, 1 * DAY_MS, 3 * DAY_MS, 7 * DAY_MS, 15 * DAY_MS, 30 * DAY_MS];
  const STORAGE_KEY = 'xsx12-state-v1';

  const cardById = new Map(CARDS.map((c) => [c.id, c]));
  const qById = new Map(QUESTIONS.map((q) => [q.id, q]));

  const cardOrder = CARDS.slice().sort((a, b) => {
    const ca = CHAPTERS.indexOf(a.chapter);
    const cb = CHAPTERS.indexOf(b.chapter);
    if (ca !== cb) return ca - cb;
    return parseInt(a.id.replace(/\D/g, ''), 10) - parseInt(b.id.replace(/\D/g, ''), 10);
  });

  const questionOrder = QUESTIONS.slice().sort((a, b) => {
    const sa = a.source === '2025春真题' ? 0 : a.source === '2024春真题' ? 1 : 2;
    const sb = b.source === '2025春真题' ? 0 : b.source === '2024春真题' ? 1 : 2;
    if (sa !== sb) return sa - sb;
    const ca = CHAPTERS.indexOf(a.chapter);
    const cb = CHAPTERS.indexOf(b.chapter);
    if (ca !== cb) return ca - cb;
    return (a.number || 0) - (b.number || 0);
  });

  const questionsByCard = new Map(cardOrder.map((c) => [c.id, []]));
  for (const q of QUESTIONS) {
    const ids = new Set();
    for (const id of (q.cards || [])) ids.add(id);
    if (q.answerCard) ids.add(q.answerCard);
    for (const id of ids) {
      if (!questionsByCard.has(id)) continue;
      const list = questionsByCard.get(id);
      if (!list.some((x) => x.id === q.id)) list.push(q);
    }
  }
  for (const list of questionsByCard.values()) {
    list.sort((a, b) => questionOrder.indexOf(a) - questionOrder.indexOf(b));
  }

  const CLOZE_ITEMS = [];
  const CLOZE_BY_KEY = new Map();
  const CLOZE_BY_CARD = new Map(cardOrder.map((c) => [c.id, []]));
  for (const c of cardOrder) {
    (c.cloze || []).forEach((z, i) => {
      const item = {
        key: 'c:' + c.id + ':' + i,
        cardId: c.id,
        idx: i,
        stem: z.stem,
        answers: z.answers || []
      };
      CLOZE_ITEMS.push(item);
      CLOZE_BY_KEY.set(item.key, item);
      CLOZE_BY_CARD.get(c.id).push(item);
    });
  }

  const examById = new Map(EXAMS.map((e) => [e.id, e]));

  /* ============================================================
     1. 小工具
     ============================================================ */
  const pad2 = (n) => String(n).padStart(2, '0');
  const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
  const uniq = (arr) => Array.from(new Set(arr));
  const escapeHtml = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
  const normalizeAnswer = (s) => String(s == null ? '' : s)
    .replace(/[\s，。、；：！？,.;:!?（）()《》“”"'‘’【】\[\]]/g, '')
    .toLowerCase();

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function startOfDay(d) {
    const x = new Date(d);
    x.setHours(0, 0, 0, 0);
    return x;
  }
  function dateKey(d) {
    const x = new Date(d);
    return x.getFullYear() + '-' + pad2(x.getMonth() + 1) + '-' + pad2(x.getDate());
  }
  function parseDateKey(key) {
    const parts = String(key || '').split('-').map(Number);
    if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return new Date();
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }
  function addDays(d, n) {
    const x = new Date(d);
    x.setDate(x.getDate() + n);
    return x;
  }
  function daysBetween(a, b) {
    return Math.floor((startOfDay(b) - startOfDay(a)) / DAY_MS);
  }
  function todayKey() {
    return dateKey(new Date());
  }
  function formatDateTime(ts) {
    const d = new Date(ts);
    return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function formatTime(ms) {
    const total = Math.max(0, Math.ceil(ms / 1000));
    return pad2(Math.floor(total / 60)) + ':' + pad2(total % 60);
  }

  /* ============================================================
     2. 状态
     ============================================================ */
  function defaultState() {
    const today = new Date();
    return {
      version: 1,
      startDate: dateKey(today),
      examDate: dateKey(addDays(today, 12)),
      dayOverride: null,
      cards: {},
      stats: {},
      mistakes: {},
      daily: {},
      exams: [],
      createdAt: Date.now()
    };
  }

  function normalizeState(raw) {
    const base = defaultState();
    if (!raw || typeof raw !== 'object') return base;
    const s = Object.assign(base, raw);
    s.cards = raw.cards && typeof raw.cards === 'object' ? raw.cards : {};
    s.stats = raw.stats && typeof raw.stats === 'object' ? raw.stats : {};
    s.mistakes = raw.mistakes && typeof raw.mistakes === 'object' ? raw.mistakes : {};
    s.daily = raw.daily && typeof raw.daily === 'object' ? raw.daily : {};
    s.exams = Array.isArray(raw.exams) ? raw.exams : [];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s.startDate))) s.startDate = base.startDate;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s.examDate))) s.examDate = base.examDate;
    s.dayOverride = raw.dayOverride == null ? null : clamp(Number(raw.dayOverride) || 1, 1, Math.max(1, PLAN.length));
    return s;
  }

  let state;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    state = normalizeState(raw ? JSON.parse(raw) : null);
  } catch (err) {
    state = defaultState();
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      /* 本地存储不可用时，应用仍可在当前页面使用 */
    }
  }

  const ui = {
    view: 'home',
    cards: { search: '', chapter: '', status: 'all' },
    quiz: { tab: 'choice', chapter: '', source: '', search: '', wrongFilter: 'pending' }
  };

  /* ============================================================
     3. 时间 / 计划 / 卡片状态
     ============================================================ */
  function autoDay() {
    const diff = daysBetween(parseDateKey(state.startDate), new Date());
    return clamp(diff + 1, 1, Math.max(1, PLAN.length));
  }
  function activeDay() {
    return state.dayOverride == null ? autoDay() : clamp(Number(state.dayOverride) || 1, 1, Math.max(1, PLAN.length));
  }
  function planForDay(day) {
    return PLAN.find((p) => p.day === day) || PLAN[0] || { day: 1, title: '冲刺计划', focus: '', cards: [], tasks: [] };
  }
  function daysToExam() {
    return Math.max(0, daysBetween(new Date(), parseDateKey(state.examDate)));
  }
  function ensureCard(id) {
    if (!state.cards[id]) {
      state.cards[id] = {
        box: 0, seen: 0, due: 0, last: 0, firstSeen: null,
        good: 0, hard: 0, again: 0, lapses: 0, star: false
      };
    }
    return state.cards[id];
  }
  function isLearned(id) {
    const s = state.cards[id];
    return !!(s && s.seen > 0);
  }
  function isMastered(id) {
    const s = state.cards[id];
    return !!(s && s.seen > 0 && s.box >= 4);
  }
  function isDue(id) {
    const s = state.cards[id];
    return !!(s && s.seen > 0 && s.due <= Date.now());
  }
  function availableNewCards() {
    const out = [];
    const day = activeDay();
    for (const p of PLAN) {
      if (p.day > day) break;
      for (const id of (p.cards || [])) {
        if (!isLearned(id)) out.push(id);
      }
    }
    return out;
  }
  function dueCards() {
    return CARDS
      .filter((c) => isDue(c.id))
      .map((c) => c.id)
      .sort((a, b) => (state.cards[a]?.due || 0) - (state.cards[b]?.due || 0));
  }
  function dueLabel(id) {
    const s = state.cards[id];
    if (!s || !s.seen) return '未学';
    const diff = s.due - Date.now();
    if (diff <= 0) return '现在复习';
    if (diff < 60 * 60 * 1000) return Math.max(1, Math.ceil(diff / 60000)) + '分钟后';
    if (diff < DAY_MS) return Math.ceil(diff / 3600000) + '小时后';
    return Math.ceil(diff / DAY_MS) + '天后';
  }
  function forecastDue(days = 7) {
    const today = startOfDay(new Date()).getTime();
    const out = [];
    for (let i = 0; i < days; i++) {
      const start = today + i * DAY_MS;
      const end = start + DAY_MS;
      let count = 0;
      for (const id of Object.keys(state.cards)) {
        const s = state.cards[id];
        if (!s || !s.seen) continue;
        if (i === 0) {
          if (s.due < end) count++;
        } else if (s.due >= start && s.due < end) {
          count++;
        }
      }
      out.push({
        label: i === 0 ? '今天' : i === 1 ? '明天' : i === 2 ? '后天' : '+' + i + '天',
        count
      });
    }
    return out;
  }

  /* ============================================================
     4. 每日统计 / 记忆评分
     ============================================================ */
  function ensureDaily(d) {
    if (!state.daily[d]) state.daily[d] = { total: 0, correct: 0, cards: 0, newCards: 0, exams: 0 };
    const day = state.daily[d];
    day.total = day.total || 0;
    day.correct = day.correct || 0;
    day.cards = day.cards || 0;
    day.newCards = day.newCards || 0;
    day.exams = day.exams || 0;
    return day;
  }
  function touchDaily() {
    return ensureDaily(todayKey());
  }
  function dailyToday() {
    const d = state.daily[todayKey()];
    return d || { total: 0, correct: 0, cards: 0, newCards: 0, exams: 0 };
  }
  function hasActivity(key) {
    const d = state.daily[key];
    return !!(d && (d.total > 0 || d.cards > 0 || d.exams > 0));
  }
  function streak() {
    let d = startOfDay(new Date());
    if (!hasActivity(dateKey(d))) d = addDays(d, -1);
    let n = 0;
    while (n < 999 && hasActivity(dateKey(d))) {
      n++;
      d = addDays(d, -1);
    }
    return n;
  }
  function recordAnswer(key, correct) {
    const day = touchDaily();
    day.total++;
    if (correct) day.correct++;
    const st = state.stats[key] || (state.stats[key] = { total: 0, correct: 0, last: 0 });
    st.total++;
    if (correct) st.correct++;
    st.last = Date.now();
    const m = state.mistakes[key] || (state.mistakes[key] = { wrong: 0, correctAfter: 0, last: 0 });
    if (correct) {
      if (m.wrong > 0) m.correctAfter++;
    } else {
      m.wrong++;
      m.correctAfter = 0;
    }
    m.last = Date.now();
    saveState();
  }
  function gradeCardState(id, grade) {
    const s = ensureCard(id);
    const now = Date.now();
    const wasNew = s.seen === 0;
    s.seen++;
    s.last = now;
    if (!s.firstSeen) s.firstSeen = now;
    if (grade === 'again') {
      s.box = 0;
      s.due = now + 10 * 60 * 1000;
      s.again++;
      s.lapses++;
    } else if (grade === 'hard') {
      s.hard++;
      s.box = Math.min(6, Math.max(1, s.box + 1));
      s.due = now + (s.box === 1 ? 10 * 60 * 1000 : DAY_MS);
    } else {
      s.good++;
      s.box = Math.min(6, s.box + 1);
      s.due = now + REVIEW_INTERVALS[s.box - 1];
    }
    const day = touchDaily();
    day.cards++;
    if (wasNew) day.newCards++;
    saveState();
    return s;
  }
  function isCorrect(q, selected) {
    const a = (q.answer || []).slice().sort().join('');
    const b = uniq(selected || []).slice().sort().join('');
    return a.length > 0 && a === b;
  }
  function maxScore(q) {
    if (q.maxScore != null) return Number(q.maxScore);
    if (q.type === 'single') return 1;
    if (q.type === 'multi') return 2;
    return 0;
  }
  function examQuestions(exam) {
    return (exam.questionIds || []).map((id) => qById.get(id)).filter(Boolean);
  }
  function examFullScore(exam) {
    return examQuestions(exam).reduce((sum, q) => sum + maxScore(q), 0);
  }
  function objectiveFullScore(exam) {
    return examQuestions(exam).filter((q) => q.type !== 'subjective').reduce((sum, q) => sum + maxScore(q), 0);
  }

  /* ============================================================
     5. 错题 / 索引辅助
     ============================================================ */
  function isUnresolved(m) {
    return !!(m && m.wrong > 0 && !(m.correctAfter > 0));
  }
  function getMistakeEntries(filter) {
    const arr = [];
    for (const [key, m] of Object.entries(state.mistakes || {})) {
      if (!m || !m.wrong) continue;
      const resolved = !isUnresolved(m);
      if (filter === 'pending' && resolved) continue;
      if (key.startsWith('q:')) {
        const q = qById.get(key.slice(2));
        if (!q) continue;
        arr.push({ key, type: 'q', q, m, resolved });
      } else {
        const item = CLOZE_BY_KEY.get(key);
        if (!item) continue;
        const card = cardById.get(item.cardId);
        arr.push({ key, type: 'c', item, card, m, resolved });
      }
    }
    arr.sort((a, b) => (b.m.last || 0) - (a.m.last || 0));
    return arr;
  }
  function mistakePendingCount() {
    return getMistakeEntries('pending').length;
  }
  function cardHasUnresolvedMistake(id) {
    for (const q of questionsByCard.get(id) || []) {
      if (isUnresolved(state.mistakes['q:' + q.id])) return true;
    }
    for (const item of CLOZE_BY_CARD.get(id) || []) {
      if (isUnresolved(state.mistakes[item.key])) return true;
    }
    return false;
  }
  function linkedQuestionIds(cardIds, objectiveOnly) {
    const seen = new Set();
    const out = [];
    for (const cid of cardIds) {
      for (const q of questionsByCard.get(cid) || []) {
        if (objectiveOnly && q.type === 'subjective') continue;
        if (seen.has(q.id)) continue;
        seen.add(q.id);
        out.push(q.id);
      }
    }
    out.sort((a, b) => questionOrder.indexOf(qById.get(a)) - questionOrder.indexOf(qById.get(b)));
    return out;
  }
  function fillItemsForCards(cardIds) {
    const set = new Set(cardIds);
    return CLOZE_ITEMS.filter((item) => set.has(item.cardId));
  }
  function typeLabel(q) {
    if (q.type === 'single') return '单选';
    if (q.type === 'multi') return '多选';
    return q.section || '主观';
  }
  function typeBadgeClass(q) {
    if (q.type === 'single') return 'blue';
    if (q.type === 'multi') return 'gold';
    return 'red';
  }
  function questionChips(q) {
    const ids = [];
    for (const id of (q.cards || [])) if (!ids.includes(id)) ids.push(id);
    if (q.answerCard && !ids.includes(q.answerCard)) ids.push(q.answerCard);
    return ids.map((id) => {
      const c = cardById.get(id);
      if (!c) return '';
      return '<button class="chip" type="button" data-action="openCard" data-id="' + escapeHtml(c.id) + '">' + escapeHtml(c.title) + '</button>';
    }).join('');
  }
  function questionChipsForCard(cardId) {
    const list = (questionsByCard.get(cardId) || []).slice(0, 4);
    return list.map((q) => {
      const label = q.type === 'multi' ? '多选' : (q.type === 'single' ? '单选' : '主观');
      const stem = String(q.stem || '');
      const short = stem.length > 16 ? stem.slice(0, 16) + '…' : stem;
      return '<button class="chip" type="button" data-action="openQuestion" data-id="' + escapeHtml(q.id) + '">' +
        escapeHtml(label + ' · ' + short) + '</button>';
    }).join('');
  }
  function referenceHTML(card) {
    if (!card) return '';
    const points = (card.points || []).map((p) => '<li>' + escapeHtml(p) + '</li>').join('');
    return '<div class="ref-answer">' +
      '<h4>参考答案 · ' + escapeHtml(card.title) + '</h4>' +
      '<ol class="points">' + points + '</ol>' +
      (card.mnemonic ? '<p class="explain"><b>记忆钩子：</b>' + escapeHtml(card.mnemonic) + '</p>' : '') +
      '</div>';
  }

  /* ============================================================
     6. 通用弹层 / 会话栈 / toast
     ============================================================ */
  const modalStack = [];
  const sessionStack = [];
  let activeExam = null;
  let activeResult = null;
  let toastTimer = null;

  function toast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2300);
  }

  function currentSession() {
    return sessionStack.length ? sessionStack[sessionStack.length - 1] : null;
  }

  function openModal(opts) {
    opts = opts || {};
    const wrap = document.createElement('div');
    wrap.className = 'modal-backdrop';
    wrap.innerHTML = '<div class="modal ' + (opts.className || '') + '" role="dialog" aria-modal="true" aria-label="' + escapeHtml(opts.title || '') + '">' +
      '<div class="modal-head"><div><div class="modal-subtitle"></div><h2></h2></div><button class="icon-btn" type="button" data-action="closeModal" aria-label="关闭">✕</button></div>' +
      '<div class="modal-body"></div>' +
      '<div class="modal-foot" style="display:none"></div>' +
      '</div>';
    const modalEl = wrap.querySelector('.modal');
    const entry = {
      wrap,
      modalEl,
      subtitleEl: wrap.querySelector('.modal-subtitle'),
      titleEl: wrap.querySelector('.modal-head h2'),
      bodyEl: wrap.querySelector('.modal-body'),
      footEl: wrap.querySelector('.modal-foot'),
      beforeClose: null,
      onClose: null,
      timer: null
    };
    entry.setTitle = function (title, subtitle) {
      entry.titleEl.textContent = title || '';
      entry.subtitleEl.textContent = subtitle || '';
    };
    entry.setBody = function (html) {
      entry.bodyEl.innerHTML = html || '';
      entry.bodyEl.scrollTop = 0;
    };
    entry.setFooter = function (html) {
      entry.footEl.innerHTML = html || '';
      entry.footEl.style.display = html ? 'flex' : 'none';
    };
    entry.close = function () {
      if (!wrap.isConnected) return;
      if (typeof entry.beforeClose === 'function' && entry.beforeClose() === false) return;
      if (entry.timer) clearInterval(entry.timer);
      wrap.remove();
      const idx = modalStack.indexOf(entry);
      if (idx >= 0) modalStack.splice(idx, 1);
      if (typeof entry.onClose === 'function') entry.onClose();
      renderView();
    };
    wrap.addEventListener('click', (e) => {
      if (e.target === wrap) entry.close();
    });
    document.getElementById('modalRoot').appendChild(wrap);
    modalStack.push(entry);
    entry.setTitle(opts.title || '', opts.subtitle || '');
    entry.setBody(opts.body || '');
    entry.setFooter(opts.footer || '');
    return entry;
  }

  function closeModal(entry) {
    const target = entry || modalStack[modalStack.length - 1];
    if (target) target.close();
  }
  function closeAllModals() {
    let guard = 0;
    while (modalStack.length && guard++ < 20) {
      const entry = modalStack[modalStack.length - 1];
      entry.close();
      if (modalStack[modalStack.length - 1] === entry) break;
    }
  }
  function finishCurrentSession() {
    const s = currentSession();
    if (!s) return;
    const cb = s.onDone;
    if (s.entry) {
      s.entry.close();
    } else {
      const idx = sessionStack.indexOf(s);
      if (idx >= 0) sessionStack.splice(idx, 1);
      renderView();
    }
    if (typeof cb === 'function') setTimeout(cb, 70);
  }

  /* ============================================================
     7. 页面渲染
     ============================================================ */
  function updateChrome() {
    const dayEl = document.getElementById('topDay');
    const streakEl = document.getElementById('topStreak');
    const wrongEl = document.getElementById('topWrong');
    if (dayEl) dayEl.textContent = '第' + activeDay() + '天';
    if (streakEl) streakEl.textContent = String(streak());
    if (wrongEl) wrongEl.textContent = String(mistakePendingCount());
    document.querySelectorAll('.nav-btn, .bottom-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.nav === ui.view);
    });
  }

  function renderView() {
    updateChrome();
    const view = document.getElementById('view');
    if (!view) return;
    if (ui.view === 'cards') view.innerHTML = renderCardsPage();
    else if (ui.view === 'quiz') view.innerHTML = renderQuizPage();
    else if (ui.view === 'exams') view.innerHTML = renderExamsPage();
    else if (ui.view === 'plan') view.innerHTML = renderPlanPage();
    else view.innerHTML = renderHomePage();
    view.classList.remove('view-enter');
    void view.offsetWidth;
    view.classList.add('view-enter');
  }

  function setView(view, opts) {
    opts = opts || {};
    ui.view = view;
    if (opts.tab) ui.quiz.tab = opts.tab;
    renderView();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function taskCard(icon, title, desc, count, unit, action, actionLabel) {
    const has = count > 0;
    return '<div class="panel task-card ' + (has ? '' : 'done') + '">' +
      '<div class="task-top"><div class="task-icon">' + icon + '</div><span class="badge ' + (has ? 'red' : 'gray') + '">' + (has ? '待完成' : '已清空') + '</span></div>' +
      '<h3>' + title + '</h3>' +
      '<p class="task-desc">' + desc + '</p>' +
      '<div class="task-num">' + count + '<small> ' + unit + '</small></div>' +
      '<button class="btn ' + (has ? 'primary' : 'ghost') + '" type="button" ' + (has ? 'data-action="' + action + '"' : 'disabled') + '>' + (has ? actionLabel : '暂无任务') + '</button>' +
      '</div>';
  }

  function renderHomePage() {
    const day = activeDay();
    const plan = planForDay(day);
    const newIds = availableNewCards();
    const dueIds = dueCards();
    const allIds = uniq(newIds.concat(dueIds));
    const quizIds = linkedQuestionIds(allIds, true).slice(0, 20);
    const fills = fillItemsForCards(allIds).slice(0, 20);
    const pending = mistakePendingCount();
    const ds = dailyToday();
    const accuracy = ds.total ? Math.round(ds.correct / ds.total * 100) + '%' : '—';
    const learned = CARDS.filter((c) => isLearned(c.id)).length;
    const mastered = CARDS.filter((c) => isMastered(c.id)).length;
    const pct = CARDS.length ? Math.round(learned / CARDS.length * 100) : 0;
    const forecast = forecastDue(7);
    const maxForecast = Math.max(1, ...forecast.map((x) => x.count));

    const newCardsHtml = newIds.length
      ? '<div class="mini-card-grid">' + newIds.map((id) => {
          const c = cardById.get(id);
          if (!c) return '';
          return '<button class="mini-card" type="button" data-action="openCard" data-id="' + c.id + '">' +
            '<div class="mini-meta"><span class="badge gray">' + escapeHtml(c.chapter) + '</span><span class="badge red">' + escapeHtml(c.kind || '卡片') + '</span></div>' +
            '<h4>' + escapeHtml(c.title) + '</h4>' +
            '<p>' + escapeHtml(c.cue) + '</p>' +
            '</button>';
        }).join('') + '</div>'
      : '<div class="empty"><strong>' + (plan.cards.length ? '今日新卡已完成' : '今天不安排新卡') + '</strong>' +
        (plan.cards.length ? '继续复习到期卡片，或到题库做一轮混合练习。' : '把时间留给全真模考、错题回炉和高频卡片速览。') + '</div>';

    const barsHtml = forecast.map((item, i) =>
      '<div class="bar-col ' + (i === 0 ? 'today' : '') + '">' +
        '<div class="bar-value">' + item.count + '</div>' +
        '<div class="bar-track"><div class="bar-fill" style="height:' + Math.max(3, Math.round(item.count / maxForecast * 100)) + '%"></div></div>' +
        '<div class="bar-label">' + item.label + '</div>' +
      '</div>'
    ).join('');

    return '' +
      '<div class="page-head">' +
        '<div><div class="eyebrow">12-DAY SPRINT</div><h1>先回忆，再核对</h1><p>每天新学一组知识卡，到期卡片自动进入复习；选择题、知识填空即时反馈，答错自动回炉。</p></div>' +
        '<div class="badge-row"><span class="badge green">间隔重复</span><span class="badge gold">主动回忆</span><span class="badge red">即时反馈</span></div>' +
      '</div>' +
      '<section class="panel hero">' +
        '<div class="hero-main">' +
          '<div class="hero-day"><span class="eyebrow">第' + day + '天 / 共' + PLAN.length + '天</span>' +
            (state.dayOverride == null ? '<span class="badge green">按日期自动</span>' : '<span class="badge gold">手动学习日</span>') +
          '</div>' +
          '<h1>' + escapeHtml(plan.title) + '</h1>' +
          '<p class="hero-focus">' + escapeHtml(plan.focus) + '</p>' +
          '<div class="hero-meta"><span>距离考试 <b>' + daysToExam() + '</b> 天</span><span>今日新学 <b>' + newIds.length + '</b> 张</span><span>到期复习 <b>' + dueIds.length + '</b> 张</span><span>待巩固错题 <b>' + pending + '</b> 项</span></div>' +
          '<div class="progress"><i style="width:' + pct + '%"></i></div>' +
          '<div class="hero-actions">' +
            '<button class="btn primary big" type="button" data-action="startDaily">开始今日训练</button>' +
            '<button class="btn ghost" type="button" data-action="startNewCards">先看今日新卡</button>' +
            '<button class="btn ghost" type="button" data-nav="exams">全真模考</button>' +
          '</div>' +
        '</div>' +
        '<aside class="hero-side">' +
          '<div class="ring" style="--p:' + pct + '"><div class="ring-inner"><strong>' + pct + '%</strong><span>全书卡片已学</span></div></div>' +
          '<div class="side-stats">' +
            '<div class="side-stat"><div class="label">已学</div><div class="value">' + learned + '<small> / ' + CARDS.length + '</small></div></div>' +
            '<div class="side-stat"><div class="label">已掌握</div><div class="value">' + mastered + '<small> / ' + CARDS.length + '</small></div></div>' +
            '<div class="side-stat"><div class="label">今日正确率</div><div class="value">' + accuracy + '</div></div>' +
            '<div class="side-stat"><div class="label">待巩固错题</div><div class="value">' + pending + '<small> 项</small></div></div>' +
          '</div>' +
        '</aside>' +
      '</section>' +

      '<div class="section-head"><h2>今日任务</h2><span>卡片 → 选择 → 填空 → 错题，按记忆节奏循环</span></div>' +
      '<div class="task-grid">' +
        taskCard('卡', '卡片记忆', '新学卡片先回忆再核对；到期卡片按间隔重复复习。', newIds.length + dueIds.length, '张', 'startCardsToday', '开始记忆') +
        taskCard('选', '选择练习', '与今日卡片关联的真题和补充题，作答后立即显示答案与解析。', quizIds.length, '道', 'startQuizToday', '开始做题') +
        taskCard('填', '知识填空', '从关联知识卡自动生成填空，检验关键表述是否记得住。', fills.length, '空', 'startFillToday', '开始填空') +
        taskCard('错', '错题回炉', '把答错的选择题、填空题重新做一遍；答对后自动标记为已订正。', pending, '项', 'startWrongReview', '开始回炉') +
      '</div>' +

      '<div class="home-grid">' +
        '<section>' +
          '<div class="section-head"><h2>今日新学</h2><span>' + newIds.length + ' 张</span></div>' +
          newCardsHtml +
        '</section>' +
        '<section>' +
          '<div class="section-head"><h2>未来7天到期</h2><span>间隔重复预测</span></div>' +
          '<div class="panel panel-pad">' +
            '<div class="bar-chart">' + barsHtml + '</div>' +
            '<div class="memory-note">' +
              '<b>记忆节奏：</b>先在脑中回忆，再核对要点；答错后 10 分钟回看，之后依次按 1 天、3 天、7 天、15 天、30 天拉长间隔。' +
              '<ul><li>新卡当天学，到期复习自动混入今日任务。</li><li>选择题和填空题都比重复阅读更能暴露记忆漏洞。</li><li>错题回炉后再次答对，会标记为“已订正”。</li></ul>' +
            '</div>' +
          '</div>' +
        '</section>' +
      '</div>';
  }

  /* ============================================================
     8. 卡片页
     ============================================================ */
  function filteredCards() {
    let list = cardOrder.slice();
    if (ui.cards.chapter) list = list.filter((c) => c.chapter === ui.cards.chapter);
    if (ui.cards.search.trim()) {
      const t = ui.cards.search.trim().toLowerCase();
      list = list.filter((c) => (c.title + ' ' + c.cue + ' ' + (c.points || []).join(' ') + ' ' + c.chapter).toLowerCase().includes(t));
    }
    const status = ui.cards.status;
    const todayNew = new Set(availableNewCards());
    if (status === 'new') list = list.filter((c) => !isLearned(c.id));
    else if (status === 'today') list = list.filter((c) => todayNew.has(c.id));
    else if (status === 'due') list = list.filter((c) => isDue(c.id));
    else if (status === 'mastered') list = list.filter((c) => isMastered(c.id));
    else if (status === 'star') list = list.filter((c) => state.cards[c.id] && state.cards[c.id].star);
    else if (status === 'wrong') list = list.filter((c) => cardHasUnresolvedMistake(c.id));
    return list;
  }

  function cardListHTML(list) {
    if (!list.length) return '<div class="empty"><strong>没有符合条件的卡片</strong>换个章节或状态筛选试试。</div>';
    return '<div class="card-grid">' + list.map((c) => {
      const st = state.cards[c.id];
      const qCount = (questionsByCard.get(c.id) || []).length;
      const statusText = !st || !st.seen ? '未学' : (st.box >= 4 ? '已掌握' : dueLabel(c.id));
      const statusClass = !st || !st.seen ? 'gray' : (st.box >= 4 ? 'green' : (isDue(c.id) ? 'red' : 'gold'));
      return '<div class="card-row" role="button" tabindex="0" data-action="openCard" data-id="' + c.id + '">' +
        '<div class="row-top"><div><h3>' + escapeHtml(c.title) + '</h3><p>' + escapeHtml(c.cue) + '</p></div>' +
        '<span class="badge ' + statusClass + '">' + statusText + '</span></div>' +
        '<div class="row-bottom"><span>' + escapeHtml(c.chapter) + ' · ' + escapeHtml(c.kind || '知识卡') + ' · 关联 ' + qCount + ' 题</span><span>' + (st && st.star ? '★ 已收藏' : '') + '</span></div>' +
        '</div>';
    }).join('') + '</div>';
  }

  function renderCardList() {
    const list = filteredCards();
    const el = document.getElementById('cardsList');
    if (el) el.innerHTML = cardListHTML(list);
    const cnt = document.getElementById('cardCount');
    if (cnt) cnt.textContent = list.length + ' 张';
  }

  function renderCardsPage() {
    const learned = CARDS.filter((c) => isLearned(c.id)).length;
    const due = dueCards().length;
    const todayNew = availableNewCards().length;
    const presentChapters = CHAPTERS.filter((ch) => CARDS.some((c) => c.chapter === ch));
    const statuses = [
      ['all', '全部'], ['new', '未学'], ['today', '今日新学'], ['due', '待复习'],
      ['mastered', '已掌握'], ['star', '星标'], ['wrong', '错题相关']
    ];
    const list = filteredCards();
    return '' +
      '<div class="page-head">' +
        '<div><div class="eyebrow">MEMORY CARDS</div><h1>记忆卡片</h1><p>77 张知识卡覆盖导论至第十七章。先看问题回忆，再核对要点；每张卡都链接着可练习的题目。</p></div>' +
        '<div class="badge-row"><span class="badge green">已学 ' + learned + ' / ' + CARDS.length + '</span><span class="badge red">到期 ' + due + '</span><span class="badge gold">今日新学 ' + todayNew + '</span></div>' +
      '</div>' +
      '<div class="panel panel-pad">' +
        '<div class="toolbar">' +
          '<div class="search-box"><input id="cardSearch" type="search" value="' + escapeHtml(ui.cards.search) + '" placeholder="搜索卡片标题、考点或关键词"></div>' +
          '<button class="btn soft" type="button" data-action="startCardsToday">开始今日卡片</button>' +
          '<button class="btn ghost" type="button" data-action="startDueCards">复习到期</button>' +
        '</div>' +
        '<div class="chapter-chips" style="margin-bottom:10px">' +
          '<button class="chip ' + (!ui.cards.chapter ? 'active' : '') + '" type="button" data-action="cardChapter" data-chapter="">全部章节</button>' +
          presentChapters.map((ch) => '<button class="chip ' + (ui.cards.chapter === ch ? 'active' : '') + '" type="button" data-action="cardChapter" data-chapter="' + escapeHtml(ch) + '">' + escapeHtml(ch) + '</button>').join('') +
        '</div>' +
        '<div class="chapter-chips">' +
          statuses.map(([id, label]) => '<button class="chip ' + (ui.cards.status === id ? 'active' : '') + '" type="button" data-action="cardStatus" data-status="' + id + '">' + label + '</button>').join('') +
        '</div>' +
      '</div>' +
      '<div class="section-head"><h2>卡片列表</h2><span id="cardCount">' + list.length + ' 张</span></div>' +
      '<div id="cardsList">' + cardListHTML(list) + '</div>';
  }

  /* ============================================================
     9. 题库页
     ============================================================ */
  function filteredChoiceQuestions() {
    let list = questionOrder.filter((q) => q.type !== 'subjective');
    if (ui.quiz.chapter) list = list.filter((q) => q.chapter === ui.quiz.chapter);
    if (ui.quiz.source) list = list.filter((q) => q.source === ui.quiz.source);
    if (ui.quiz.search.trim()) {
      const t = ui.quiz.search.trim().toLowerCase();
      list = list.filter((q) => (q.stem + ' ' + (q.options || []).join(' ') + ' ' + (q.explanation || '') + ' ' + q.chapter).toLowerCase().includes(t));
    }
    return list;
  }
  function filteredSubjectiveQuestions() {
    let list = questionOrder.filter((q) => q.type === 'subjective');
    if (ui.quiz.chapter) list = list.filter((q) => q.chapter === ui.quiz.chapter);
    if (ui.quiz.source) list = list.filter((q) => q.source === ui.quiz.source);
    if (ui.quiz.search.trim()) {
      const t = ui.quiz.search.trim().toLowerCase();
      list = list.filter((q) => (q.stem + ' ' + (q.explanation || '') + ' ' + q.chapter).toLowerCase().includes(t));
    }
    return list;
  }
  function filteredClozeItems() {
    let list = CLOZE_ITEMS.slice();
    if (ui.quiz.chapter) list = list.filter((item) => cardById.get(item.cardId).chapter === ui.quiz.chapter);
    if (ui.quiz.search.trim()) {
      const t = ui.quiz.search.trim().toLowerCase();
      list = list.filter((item) => {
        const c = cardById.get(item.cardId);
        return (item.stem + ' ' + c.title + ' ' + c.cue + ' ' + (c.points || []).join(' ')).toLowerCase().includes(t);
      });
    }
    return list;
  }
  function filteredClozeCards() {
    const ids = uniq(filteredClozeItems().map((item) => item.cardId));
    return ids.map((id) => cardById.get(id)).filter(Boolean);
  }

  function questionRowHTML(q) {
    const st = state.stats['q:' + q.id];
    const m = state.mistakes['q:' + q.id];
    const unresolved = isUnresolved(m);
    return '<button class="q-row" type="button" data-action="openQuestion" data-id="' + q.id + '">' +
      '<span class="q-row-main"><span class="badge ' + typeBadgeClass(q) + '">' + escapeHtml(typeLabel(q)) + '</span><span class="q-row-stem">' + escapeHtml(q.stem) + '</span></span>' +
      '<span class="q-row-meta"><span class="badge gray">' + escapeHtml(q.source || '补充题') + '</span>' +
        (st ? '<span class="stat">做过 ' + st.total + ' 次 · 对 ' + st.correct + '</span>' : '<span class="stat">未做</span>') +
        (unresolved ? '<span class="stat bad">待订正</span>' : '') +
      '</span>' +
      '</button>';
  }
  function fillCardRowsHTML(cards) {
    if (!cards.length) return '<div class="empty"><strong>没有符合条件的填空</strong>换个章节或关键词试试。</div>';
    return '<div class="stack">' + cards.map((c) => {
      const items = CLOZE_BY_CARD.get(c.id) || [];
      const wrong = items.filter((it) => isUnresolved(state.mistakes[it.key])).length;
      return '<button class="q-row" type="button" data-action="fillCard" data-id="' + c.id + '">' +
        '<span class="q-row-main"><span class="badge blue">填空</span><span class="q-row-stem">' + escapeHtml(c.title) + '</span></span>' +
        '<span class="q-row-meta"><span class="badge gray">' + items.length + ' 空</span>' + (wrong ? '<span class="stat bad">' + wrong + ' 空待订正</span>' : '<span class="stat">' + escapeHtml(c.chapter) + '</span>') + '</span>' +
        '</button>';
    }).join('') + '</div>';
  }
  function wrongRowHTML(entry) {
    const isQ = entry.type === 'q';
    const label = isQ ? typeLabel(entry.q) : '填空';
    const source = isQ ? (entry.q.source || '补充题') : (entry.card ? entry.card.chapter : '');
    const stem = isQ ? entry.q.stem : entry.item.stem.replace(/_{2,}/g, '____');
    return '<div class="wrong-row">' +
      '<div class="wrong-main">' +
        '<div class="badge-row"><span class="badge ' + (isQ ? typeBadgeClass(entry.q) : 'blue') + '">' + escapeHtml(label) + '</span><span class="badge gray">' + escapeHtml(source) + '</span>' +
          (entry.resolved ? '<span class="badge green">已订正</span>' : '<span class="badge red">待巩固</span>') + '</div>' +
        '<p class="wrong-stem">' + escapeHtml(stem) + '</p>' +
        '<div class="small muted">错误 ' + entry.m.wrong + ' 次 · 最近 ' + formatDateTime(entry.m.last || Date.now()) + '</div>' +
      '</div>' +
      '<div class="wrong-actions">' +
        '<button class="btn small soft" type="button" data-action="retryMistake" data-key="' + escapeHtml(entry.key) + '">重做</button>' +
        '<button class="btn small ghost" type="button" data-action="clearMistake" data-key="' + escapeHtml(entry.key) + '">移出</button>' +
      '</div>' +
    '</div>';
  }
  function quizListHTML() {
    if (ui.quiz.tab === 'fill') return fillCardRowsHTML(filteredClozeCards());
    if (ui.quiz.tab === 'subjective') {
      const list = filteredSubjectiveQuestions();
      return list.length ? '<div class="stack">' + list.map(questionRowHTML).join('') + '</div>' : '<div class="empty"><strong>没有符合条件的主观题</strong>换个筛选条件试试。</div>';
    }
    if (ui.quiz.tab === 'wrong') {
      const list = getMistakeEntries(ui.quiz.wrongFilter);
      return list.length ? '<div class="stack">' + list.map(wrongRowHTML).join('') + '</div>' : '<div class="empty"><strong>错题本是空的</strong>做错的题目和填空会自动出现在这里。</div>';
    }
    const list = filteredChoiceQuestions();
    return list.length ? '<div class="stack">' + list.map(questionRowHTML).join('') + '</div>' : '<div class="empty"><strong>没有符合条件的选择题</strong>换个筛选条件试试。</div>';
  }
  function refreshQuizList() {
    const box = document.getElementById('quizList');
    if (box) box.innerHTML = quizListHTML();
  }
  function filterToolbar(includeSource) {
    const presentChapters = CHAPTERS.filter((ch) => QUESTIONS.some((q) => q.chapter === ch) || CARDS.some((c) => c.chapter === ch));
    const sources = ['2025春真题', '2024春真题', '补充题'];
    return '<div class="toolbar">' +
      '<select class="select" id="quizChapter" aria-label="按章节筛选"><option value="">全部章节</option>' +
        presentChapters.map((ch) => '<option value="' + escapeHtml(ch) + '" ' + (ui.quiz.chapter === ch ? 'selected' : '') + '>' + escapeHtml(ch) + '</option>').join('') +
      '</select>' +
      (includeSource ? '<select class="select" id="quizSource" aria-label="按来源筛选"><option value="">全部来源</option>' +
        sources.map((s) => '<option value="' + escapeHtml(s) + '" ' + (ui.quiz.source === s ? 'selected' : '') + '>' + s + '</option>').join('') + '</select>' : '') +
      '<div class="search-box"><input id="quizSearch" type="search" value="' + escapeHtml(ui.quiz.search) + '" placeholder="搜索题干、选项或考点"></div>' +
      '</div>';
  }
  function renderQuizContent() {
    if (ui.quiz.tab === 'fill') {
      return '<div class="toolbar"><button class="btn soft" type="button" data-action="startRandomFill">随机 15 空</button></div>' +
        filterToolbar(false) +
        '<div id="quizList">' + quizListHTML() + '</div>';
    }
    if (ui.quiz.tab === 'subjective') {
      return '<div class="toolbar"><button class="btn soft" type="button" data-action="startRandomSubjective">随机 5 题</button></div>' +
        filterToolbar(true) +
        '<div id="quizList">' + quizListHTML() + '</div>';
    }
    if (ui.quiz.tab === 'wrong') {
      const pending = mistakePendingCount();
      return '<div class="wrong-head">' +
        '<div class="chapter-chips">' +
          '<button class="chip ' + (ui.quiz.wrongFilter === 'pending' ? 'active' : '') + '" type="button" data-action="wrongFilter" data-filter="pending">待巩固 ' + pending + '</button>' +
          '<button class="chip ' + (ui.quiz.wrongFilter === 'all' ? 'active' : '') + '" type="button" data-action="wrongFilter" data-filter="all">全部错题</button>' +
        '</div>' +
        '<div class="chapter-chips">' +
          '<button class="btn small soft" type="button" data-action="startWrongReview">全部重练</button>' +
          '<button class="btn small ghost" type="button" data-action="clearResolvedMistakes">清空已订正</button>' +
        '</div>' +
      '</div>' +
      '<div id="quizList">' + quizListHTML() + '</div>';
    }
    return '<div class="toolbar">' +
        '<button class="btn soft" type="button" data-action="startRandomChoice">随机 20 题</button>' +
        '<button class="btn ghost" type="button" data-action="startRealChoice">真题专项</button>' +
        '<button class="btn ghost" type="button" data-action="startExtraChoice">补充题</button>' +
      '</div>' +
      filterToolbar(true) +
      '<div id="quizList">' + quizListHTML() + '</div>';
  }
  function renderQuizPage() {
    const tabs = [
      ['choice', '选择题', questionOrder.filter((q) => q.type !== 'subjective').length],
      ['fill', '知识填空', CLOZE_ITEMS.length],
      ['subjective', '主观题', questionOrder.filter((q) => q.type === 'subjective').length],
      ['wrong', '错题本', mistakePendingCount()]
    ];
    return '' +
      '<div class="page-head">' +
        '<div><div class="eyebrow">PRACTICE & FEEDBACK</div><h1>题库与即时反馈</h1><p>选择、判断和多选按原题标准判分；填空接受常见写法；每道题都回链到知识卡，卡片也回链到题目。</p></div>' +
        '<div class="badge-row"><span class="badge red">2024 / 2025 真题</span><span class="badge green">补充题</span><span class="badge gold">错题自动回炉</span></div>' +
      '</div>' +
      '<div class="panel panel-pad">' +
        '<div class="chapter-chips">' + tabs.map(([id, label, count]) =>
          '<button class="chip ' + (ui.quiz.tab === id ? 'active' : '') + '" type="button" data-action="quizTab" data-tab="' + id + '">' + label + ' <span class="small">' + count + '</span></button>'
        ).join('') + '</div>' +
        '<div style="margin-top:18px">' + renderQuizContent() + '</div>' +
      '</div>';
  }

  /* ============================================================
     10. 模考页
     ============================================================ */
  function renderExamsPage() {
    const cards = EXAMS.map((exam) => {
      const qs = examQuestions(exam);
      const full = examFullScore(exam);
      const attempts = (state.exams || []).filter((r) => r.examId === exam.id);
      const best = attempts.reduce((m, r) => Math.max(m, Number(r.total) || 0), 0);
      return '<div class="panel exam-card">' +
        '<div class="exam-card-head"><div><div class="eyebrow">' + escapeHtml(exam.term) + ' · A卷</div><h3>' + escapeHtml(exam.title) + '</h3></div>' +
        '<div class="exam-score-big">' + full + '<span> 分</span></div></div>' +
        '<p class="exam-note">' + escapeHtml(exam.note) + '</p>' +
        '<div class="exam-meta"><span class="badge gray">' + qs.length + ' 题</span><span class="badge gray">' + exam.duration + ' 分钟</span>' +
          (attempts.length ? '<span class="badge green">已考 ' + attempts.length + ' 次 · 最高 ' + best + ' 分</span>' : '<span class="badge gold">尚未模考</span>') + '</div>' +
        '<div class="exam-actions"><button class="btn primary" type="button" data-action="startExam" data-id="' + exam.id + '">开始模考</button></div>' +
      '</div>';
    }).join('');

    const history = (state.exams || []).length
      ? '<div class="stack">' + state.exams.map((r) => {
          const exam = examById.get(r.examId);
          return '<button class="history-row" type="button" data-action="viewResult" data-id="' + escapeHtml(r.id) + '">' +
            '<span><span class="badge gray">' + escapeHtml(exam ? exam.short : r.examId) + '</span> <span class="small">' + formatDateTime(r.date) + '</span></span>' +
            '<span class="history-score">' + (Number(r.total) || 0) + '<small> / ' + (r.fullScore || 0) + '</small></span>' +
          '</button>';
        }).join('') + '</div>'
      : '<div class="empty"><strong>还没有模考记录</strong>先完成一套 2025 春真题，检验目前的记忆效果。</div>';

    return '' +
      '<div class="page-head">' +
        '<div><div class="eyebrow">MOCK EXAM</div><h1>全真模考</h1><p>120 分钟，按原卷题型与分值。客观题自动评分，主观题对照要点自评；错题自动进入错题本。</p></div>' +
        '<div class="badge-row"><span class="badge dark">闭卷 120 分钟</span><span class="badge green">即时反馈</span></div>' +
      '</div>' +
      '<div class="exam-grid">' + cards + '</div>' +
      '<div class="section-head"><h2>模考记录</h2><span>' + (state.exams || []).length + ' 次</span></div>' +
      history +
      '<div class="panel panel-pad" style="margin-top:18px">' +
        '<h3 style="margin-top:0;font-size:16px">答题说明</h3>' +
        '<p class="small muted" style="margin:0">2025 春原卷满分 100 分；2024 春原卷图片缺“多选题第3—5题”，可确认部分满分 94 分。选择/多选提交后自动判分；主观题写完后看参考答案，用 0—满分自评，总分实时更新。</p>' +
      '</div>';
  }

  /* ============================================================
     11. 计划页
     ============================================================ */
  function renderPlanPage() {
    const day = activeDay();
    const dayList = PLAN.map((p) => {
      const cards = (p.cards || []).map((id) => cardById.get(id)).filter(Boolean);
      const learned = cards.filter((c) => isLearned(c.id)).length;
      const current = p.day === day;
      const cardChips = cards.length
        ? cards.map((c) => '<button class="chip ' + (isLearned(c.id) ? 'green' : '') + '" type="button" data-action="openCard" data-id="' + c.id + '">' + (isLearned(c.id) ? '✓ ' : '') + escapeHtml(c.title) + '</button>').join('')
        : '<span class="small muted">本日不安排新卡</span>';
      const tasks = (p.tasks || []).map((t) => '<li>' + escapeHtml(t) + '</li>').join('');
      return '<div class="panel day-card ' + (current ? 'current' : '') + '">' +
        '<div class="day-head">' +
          '<div class="day-badge"><span>DAY</span><b>' + p.day + '</b></div>' +
          '<div class="day-title-wrap"><h3>' + escapeHtml(p.title) + '</h3><p>' + escapeHtml(p.focus) + '</p></div>' +
          '<div class="day-progress">' + learned + '/' + cards.length + '<small>已学 / 新卡</small></div>' +
        '</div>' +
        (tasks ? '<ul class="day-tasks">' + tasks + '</ul>' : '') +
        '<div class="day-cards">' + cardChips + '</div>' +
        '<div class="day-card-foot">' +
          (current ? '<span class="badge green">当前学习日</span>' : '<button class="btn small ghost" type="button" data-action="setDay" data-day="' + p.day + '">设为当前学习日</button>') +
          '<div class="badge-row">' +
            (p.examId ? '<button class="btn small primary" type="button" data-action="startExam" data-id="' + p.examId + '">开始模考</button>' : '') +
            '<span class="small muted">' + (current ? '按计划推进' : '可提前学') + '</span>' +
          '</div>' +
        '</div>' +
      '</div>';
    }).join('');

    return '' +
      '<div class="page-head">' +
        '<div><div class="eyebrow">12-DAY PLAN</div><h1>12天冲刺计划</h1><p>以 77 张知识卡覆盖导论至第十七章；每天新学 6—8 张，旧卡按间隔重复自动回流。</p></div>' +
        '<div class="badge-row"><span class="badge green">77 张卡</span><span class="badge red">' + QUESTIONS.length + ' 题</span><span class="badge gold">12 天</span></div>' +
      '</div>' +
      (state.dayOverride != null
        ? '<div class="feedback ok" style="margin-bottom:16px">你正在手动学习第 ' + day + ' 天。<button class="btn small ghost" type="button" data-action="clearOverride" style="margin-left:10px">恢复自动跟随日期</button></div>'
        : '') +
      '<div class="day-list">' + dayList + '</div>' +
      '<div class="section-head"><h2>计划设置</h2><span>本地保存，不上传</span></div>' +
      '<div class="panel panel-pad">' +
        '<div class="settings-grid">' +
          '<div class="setting-box"><label for="startDate">开始日期</label><input id="startDate" type="date" value="' + escapeHtml(state.startDate) + '"></div>' +
          '<div class="setting-box"><label for="examDate">考试日期</label><input id="examDate" type="date" value="' + escapeHtml(state.examDate) + '"></div>' +
          '<div class="setting-box"><label>当前自动进度</label><input type="text" value="第 ' + autoDay() + ' 天（按开始日期计算）" readonly></div>' +
        '</div>' +
        '<div class="form-row" style="margin-top:14px">' +
          '<button class="btn primary" type="button" data-action="saveSettings">保存日期设置</button>' +
          '<button class="btn ghost" type="button" data-action="resetAll">重置全部学习记录</button>' +
          '<span class="small muted">修改开始日期会清除手动选择的学习日。</span>' +
        '</div>' +
      '</div>' +
      '<div class="section-head"><h2>为什么这样安排</h2><span>记忆规律</span></div>' +
      '<div class="rule-grid">' +
        '<div class="rule-item"><h4>① 间隔重复</h4><p>答对后按 <span class="kbd">10分钟 → 1天 → 3天 → 7天 → 15天 → 30天</span> 拉长间隔；答错立即回到 10 分钟后再看。</p></div>' +
        '<div class="rule-item"><h4>② 主动回忆</h4><p>卡片正面只给问题和提示，先在脑中提取要点，再翻面核对；比反复阅读更容易发现记忆漏洞。</p></div>' +
        '<div class="rule-item"><h4>③ 测试效应</h4><p>选择题和知识填空必须“输出”答案，答完立即反馈并回链知识卡；这比“看懂了”更能巩固记忆。</p></div>' +
        '<div class="rule-item"><h4>④ 错题回炉</h4><p>错题和错空自动收集；正确答案后标记“已订正”，再次到期或再次做错都会重新进入错题本。</p></div>' +
        '<div class="rule-item"><h4>⑤ 交错练习</h4><p>每天新卡与到期旧卡混排，选择题和填空交替，避免只在同一章节、同一种题型里形成“顺序记忆”。</p></div>' +
        '<div class="rule-item"><h4>⑥ 睡前速览</h4><p>第 12 天只看标题、口诀和高频错题，不再大量输入新内容；让睡眠帮助巩固已经提取过的记忆。</p></div>' +
      '</div>';
  }

  /* ============================================================
     12. 卡片详情弹层
     ============================================================ */
  function openCardModal(cardId) {
    const c = cardById.get(cardId);
    if (!c) return;
    const s = state.cards[cardId];
    const questionList = questionsByCard.get(cardId) || [];
    const clozeList = CLOZE_BY_CARD.get(cardId) || [];
    const related = (c.related || []).map((id) => cardById.get(id)).filter(Boolean);

    const body = '<div class="card-detail">' +
      '<div class="detail-top"><div class="badge-row">' +
        '<span class="badge gray">' + escapeHtml(c.chapter) + '</span>' +
        '<span class="badge red">' + escapeHtml(c.kind || '知识卡') + '</span>' +
        (c.priority === 3 ? '<span class="badge gold">高频重点</span>' : '') +
        '<span class="badge ' + (s && s.seen ? (s.box >= 4 ? 'green' : 'gold') : 'gray') + '">' + (s && s.seen ? dueLabel(cardId) : '未学') + '</span>' +
      '</div>' +
      '<button class="icon-btn star ' + (s && s.star ? 'active' : '') + '" type="button" data-action="toggleStar" data-id="' + c.id + '" aria-label="收藏卡片">' + (s && s.star ? '★' : '☆') + '</button></div>' +
      '<p class="cue">' + escapeHtml(c.cue) + '</p>' +
      '<div class="detail-section"><h3>核心要点</h3><ol class="points">' + (c.points || []).map((p) => '<li>' + escapeHtml(p) + '</li>').join('') + '</ol></div>' +
      (c.mnemonic ? '<div class="mnemonic"><b>记忆钩子：</b>' + escapeHtml(c.mnemonic) + '</div>' : '') +
      (c.examRefs && c.examRefs.length ? '<div class="examrefs"><b>真题索引：</b>' + c.examRefs.map(escapeHtml).join(' · ') + '</div>' : '') +
      (related.length ? '<div class="detail-section"><h3>相关卡片</h3><div class="related-cards">' +
        related.map((x) => '<button class="chip" type="button" data-action="openCard" data-id="' + x.id + '">' + escapeHtml(x.title) + '</button>').join('') + '</div></div>' : '') +
      (clozeList.length ? '<div class="detail-section"><h3>自测填空 <span class="count">' + clozeList.length + ' 空</span></h3>' +
        '<button class="btn ghost small" type="button" data-action="fillCard" data-id="' + c.id + '">开始填空自测</button></div>' : '') +
      '<div class="detail-section"><h3>相关题目 <span class="count">' + questionList.length + ' 题</span></h3>' +
        (questionList.length ? '<div class="related-qs">' + questionList.map((q) =>
          '<button class="related-q" type="button" data-action="openQuestion" data-id="' + q.id + '">' +
          '<span><span class="q-label">' + escapeHtml(q.source || '补充题') + ' · ' + escapeHtml(typeLabel(q)) + (q.number ? '第' + q.number + '题' : '') + '</span>' + escapeHtml(q.stem) + '</span><span class="q-go">练 →</span></button>'
        ).join('') + '</div>' : '<span class="small muted">暂无关联题目</span>') +
      '</div>' +
      '<div class="detail-due">当前状态：' + (s && s.seen ? dueLabel(cardId) : '未学') + '。答对后会自动安排下一次复习。</div>' +
    '</div>';

    const footer = '<span class="grade-hint">' + (s && s.seen ? '下次复习：' + dueLabel(cardId) : '第一次学习：先回忆再核对') + '</span>' +
      '<button class="btn danger-soft" type="button" data-action="gradeCardModal" data-grade="again" data-id="' + c.id + '">忘记</button>' +
      '<button class="btn warn-soft" type="button" data-action="gradeCardModal" data-grade="hard" data-id="' + c.id + '">模糊</button>' +
      '<button class="btn success-soft" type="button" data-action="gradeCardModal" data-grade="good" data-id="' + c.id + '">记住了</button>';

    openModal({
      title: c.title,
      subtitle: c.chapter + ' · ' + (c.kind || '知识卡'),
      body,
      footer
    });
  }

  /* ============================================================
     13. 卡片回忆会话
     ============================================================ */
  function startCardSession(ids, opts) {
    opts = opts || {};
    const list = uniq((ids || []).filter((id) => cardById.has(id)));
    if (!list.length) {
      toast('当前没有可学习的卡片');
      return;
    }
    const entry = openModal({ title: opts.title || '卡片记忆', subtitle: '主动回忆 · 先想再看' });
    const session = {
      type: 'card', entry, ids: list, idx: 0, revealed: false,
      results: { again: 0, hard: 0, good: 0 }, title: opts.title || '卡片记忆',
      onDone: opts.onDone || null
    };
    entry.onClose = function () {
      const i = sessionStack.indexOf(session);
      if (i >= 0) sessionStack.splice(i, 1);
    };
    sessionStack.push(session);
    renderCardStep(session);
  }

  function renderCardStep(session) {
    const c = cardById.get(session.ids[session.idx]);
    const total = session.ids.length;
    const pct = Math.round(session.idx / total * 100);
    session.entry.setTitle(session.title, c.chapter + ' · ' + (c.kind || '知识卡'));
    const meta = '<div class="flash-meta"><span class="badge gray">' + escapeHtml(c.chapter) + '</span><span class="badge red">' + escapeHtml(c.kind || '知识卡') + '</span>' +
      (c.priority === 3 ? '<span class="badge gold">高频重点</span>' : '') + '<span class="badge gray">关联 ' + (questionsByCard.get(c.id) || []).length + ' 题</span></div>';

    if (!session.revealed) {
      const body = '<div class="session-progress"><span>' + (session.idx + 1) + '/' + total + '</span><div class="progress"><i style="width:' + pct + '%"></i></div></div>' +
        '<div class="flash-card">' + meta +
        '<h2 class="flash-title">' + escapeHtml(c.title) + '</h2>' +
        '<p class="flash-cue">' + escapeHtml(c.cue) + '</p>' +
        '<p class="flash-hint">先在脑中回忆要点，再点“显示要点”核对。</p></div>';
      session.entry.setBody(body);
      session.entry.setFooter('<span class="grade-hint">回忆优先：先想 5 秒，再看答案</span><button class="btn primary" type="button" data-action="revealCard">显示要点</button>');
    } else {
      const body = '<div class="session-progress"><span>' + (session.idx + 1) + '/' + total + '</span><div class="progress"><i style="width:' + pct + '%"></i></div></div>' +
        '<div class="flash-card">' + meta +
        '<h2 class="flash-title">' + escapeHtml(c.title) + '</h2>' +
        '<div class="flash-reveal"><ol class="points">' + (c.points || []).map((p) => '<li>' + escapeHtml(p) + '</li>').join('') + '</ol>' +
        (c.mnemonic ? '<div class="mnemonic"><b>记忆钩子：</b>' + escapeHtml(c.mnemonic) + '</div>' : '') +
        (c.examRefs && c.examRefs.length ? '<div class="examrefs"><b>真题索引：</b>' + c.examRefs.map(escapeHtml).join(' · ') + '</div>' : '') +
        '</div></div>';
      session.entry.setBody(body);
      session.entry.setFooter('<button class="btn danger-soft" type="button" data-action="gradeCard" data-grade="again">忘记 · 10分钟后</button>' +
        '<button class="btn warn-soft" type="button" data-action="gradeCard" data-grade="hard">模糊 · 明天</button>' +
        '<button class="btn success-soft" type="button" data-action="gradeCard" data-grade="good">记住了</button>');
    }
  }

  function renderCardSummary(session) {
    const total = session.ids.length;
    const good = session.results.good || 0;
    session.entry.setTitle(session.title, '本轮完成');
    session.entry.setBody('<div class="summary-box"><div class="summary-score">' + total + '<small> 张</small></div>' +
      '<h3>本轮卡片记忆完成</h3><p>已按回忆结果安排下一次复习：忘记 10 分钟后再看，模糊明天再看，记住按间隔拉长。</p>' +
      '<div class="summary-chips"><span class="badge green">记住 ' + good + '</span><span class="badge gold">模糊 ' + (session.results.hard || 0) + '</span><span class="badge red">忘记 ' + (session.results.again || 0) + '</span></div></div>');
    session.entry.setFooter('<button class="btn primary" type="button" data-action="sessionContinue">' + (session.onDone ? '继续' : '完成') + '</button>');
  }

  /* ============================================================
     14. 选择题会话
     ============================================================ */
  function startQuizSession(ids, opts) {
    opts = opts || {};
    const list = uniq((ids || []).filter((id) => {
      const q = qById.get(id);
      return q && q.type !== 'subjective';
    }));
    if (!list.length) {
      toast('当前没有可练习的题目');
      return;
    }
    const entry = openModal({ title: opts.title || '选择题练习', subtitle: '即时反馈 · 答错自动回炉' });
    const session = {
      type: 'quiz', entry, ids: list, idx: 0, selected: [], answered: false,
      answeredCount: 0, correctCount: 0, title: opts.title || '选择题练习',
      onDone: opts.onDone || null
    };
    entry.onClose = function () {
      const i = sessionStack.indexOf(session);
      if (i >= 0) sessionStack.splice(i, 1);
    };
    sessionStack.push(session);
    renderQuizStep(session);
  }

  function renderQuizStep(session) {
    const q = qById.get(session.ids[session.idx]);
    const total = session.ids.length;
    const pct = Math.round(session.idx / total * 100);
    const answered = session.answered;
    const selected = session.selected || [];
    const isMulti = q.type === 'multi';
    const correct = answered ? isCorrect(q, selected) : false;
    const letters = 'ABCDEFGH';
    const optionHtml = (q.options || []).map((opt, i) => {
      const letter = letters[i];
      const isAns = (q.answer || []).includes(letter);
      const isSel = selected.includes(letter);
      let cls = 'option';
      if (isMulti) cls += ' multi';
      if (answered) {
        cls += ' disabled';
        if (isAns) cls += ' correct';
        else if (isSel) cls += ' wrong';
      } else if (isSel) {
        cls += ' selected';
      }
      const mark = answered ? (isAns ? '✓' : (isSel ? '✗' : '')) : (isSel ? '●' : '');
      return '<button class="' + cls + '" type="button" data-action="' + (isMulti ? 'toggleOption' : 'pickOption') + '" data-index="' + i + '" aria-pressed="' + (isSel ? 'true' : 'false') + '">' +
        '<span class="opt-letter">' + letter + '</span><span class="opt-text">' + escapeHtml(opt) + '</span><span class="opt-mark">' + mark + '</span></button>';
    }).join('');

    let feedback = '';
    if (answered) {
      feedback = '<div class="feedback ' + (correct ? 'ok' : 'bad') + '">' +
        '<div class="feedback-title">' + (correct ? '✓ 回答正确' : '✗ 回答错误') + '</div>' +
        (isMulti ? '<p class="feedback-answer">正确答案：<b>' + escapeHtml((q.answer || []).join('')) + '</b>（多选需全部选对，少选/多选不得分）</p>' : '') +
        '<div class="explain">' + escapeHtml(q.explanation || '') + '</div>' +
        '<div class="feedback-cards"><div class="small muted" style="margin-bottom:5px">关联知识卡</div><div class="chip-row">' + questionChips(q) + '</div></div>' +
        '</div>';
    }

    const body = '<div class="session-progress"><span>' + (session.idx + 1) + '/' + total + '</span><div class="progress"><i style="width:' + pct + '%"></i></div></div>' +
      '<div class="question-block">' +
        '<div class="q-meta"><span class="badge ' + typeBadgeClass(q) + '">' + escapeHtml(typeLabel(q)) + '</span><span class="badge gray">' + escapeHtml(q.chapter || '') + '</span><span class="badge gray">' + escapeHtml(q.source || '补充题') + '</span>' +
          (q.number ? '<span class="badge gray">第' + q.number + '题</span>' : '') + '</div>' +
        '<p class="q-stem">' + escapeHtml(q.stem) + '</p>' +
        (isMulti ? '<p class="q-hint">多选题：选出所有正确选项后提交。</p>' : '<p class="q-hint">单选题：点击选项后立即判分。</p>') +
        '<div class="options">' + optionHtml + '</div>' +
        feedback +
      '</div>';
    session.entry.setTitle(session.title, '第 ' + (session.idx + 1) + '/' + total + ' 题 · ' + (q.source || '补充题'));
    session.entry.setBody(body);

    if (!answered && isMulti) {
      session.entry.setFooter('<span class="grade-hint">选好后提交答案</span><button class="btn primary" type="button" data-action="submitQuiz">提交答案</button>');
    } else if (!answered) {
      session.entry.setFooter('<span class="grade-hint">点击选项后立即判分</span>');
    } else {
      session.entry.setFooter('<span class="grade-hint">' + (correct ? '已答对' : '已自动加入错题本') + '</span>' +
        '<button class="btn primary" type="button" data-action="nextQuiz">' + (session.idx + 1 >= total ? '查看本轮结果' : '下一题') + '</button>');
    }
  }

  function renderQuizSummary(session) {
    const total = session.ids.length;
    const correct = session.correctCount || 0;
    const pct = total ? Math.round(correct / total * 100) : 0;
    session.entry.setTitle(session.title, '本轮完成');
    session.entry.setBody('<div class="summary-box"><div class="summary-score">' + correct + '<small> / ' + total + '</small></div>' +
      '<h3>本轮正确率 ' + pct + '%</h3><p>答错的题目已经进入错题本；点击题目解析里的知识卡即可回到对应考点。</p>' +
      '<div class="summary-chips"><span class="badge green">答对 ' + correct + '</span><span class="badge red">答错 ' + (total - correct) + '</span></div></div>');
    session.entry.setFooter('<button class="btn primary" type="button" data-action="sessionContinue">' + (session.onDone ? '继续' : '完成') + '</button>');
  }

  /* ============================================================
     15. 知识填空会话
     ============================================================ */
  function startFillSession(items, opts) {
    opts = opts || {};
    const list = [];
    const seen = new Set();
    for (const raw of (items || [])) {
      const item = typeof raw === 'string' ? CLOZE_BY_KEY.get(raw) : raw;
      if (item && !seen.has(item.key)) {
        seen.add(item.key);
        list.push(item);
      }
    }
    if (!list.length) {
      toast('当前没有可练习的填空');
      return;
    }
    const entry = openModal({ title: opts.title || '知识填空', subtitle: '输入答案 · 立即核对' });
    const session = {
      type: 'fill', entry, items: list, idx: 0, checked: false,
      inputValue: '', lastCorrect: false, correctCount: 0,
      title: opts.title || '知识填空', onDone: opts.onDone || null
    };
    entry.onClose = function () {
      const i = sessionStack.indexOf(session);
      if (i >= 0) sessionStack.splice(i, 1);
    };
    sessionStack.push(session);
    renderFillStep(session);
  }

  function renderFillStep(session) {
    const item = session.items[session.idx];
    const c = cardById.get(item.cardId);
    const total = session.items.length;
    const pct = Math.round(session.idx / total * 100);
    const parts = item.stem.split(/_{2,}/);
    const checked = session.checked;
    const inputClass = checked ? (session.lastCorrect ? ' correct' : ' wrong') : '';
    const input = '<input id="fillInput" class="fill-input' + inputClass + '" type="text" autocomplete="off" value="' + escapeHtml(session.inputValue || '') + '" ' + (checked ? 'disabled' : '') + ' aria-label="填空答案">';
    const stemHtml = escapeHtml(parts[0] || '') + input + escapeHtml(parts.slice(1).join('____'));
    let feedback = '';
    if (checked) {
      const answers = item.answers || [];
      const alt = answers.length > 1 ? '<span class="small muted">（也可接受：' + answers.slice(1).map(escapeHtml).join(' / ') + '）</span>' : '';
      const relatedQs = c ? questionChipsForCard(c.id) : '';
      feedback = '<div class="feedback ' + (session.lastCorrect ? 'ok' : 'bad') + ' fill-result">' +
        '<div class="feedback-title">' + (session.lastCorrect ? '✓ 填写正确' : '✗ 填写错误') + '</div>' +
        '<p class="feedback-answer">正确答案：<b>' + escapeHtml(answers[0] || '') + '</b> ' + alt + '</p>' +
        '<div class="explain"><b>记忆线索：</b>' + escapeHtml(c ? c.cue : '') + '</div>' +
        (relatedQs ? '<div class="feedback-cards"><div class="small muted" style="margin-bottom:5px">关联题目</div><div class="chip-row">' + relatedQs + '</div></div>' : '') +
        '</div>';
    }
    const body = '<div class="session-progress"><span>' + (session.idx + 1) + '/' + total + '</span><div class="progress green"><i style="width:' + pct + '%"></i></div></div>' +
      '<div class="flash-card">' +
        '<div class="flash-meta"><span class="badge gray">' + escapeHtml(c ? c.chapter : '') + '</span><span class="badge blue">知识填空</span>' +
          '<span class="badge gray">关联 ' + (c ? (questionsByCard.get(c.id) || []).length : 0) + ' 题</span></div>' +
        '<h3 class="flash-title" style="font-size:20px">' + escapeHtml(c ? c.title : '') + '</h3>' +
        '<div class="fill-stem">' + stemHtml + '</div>' +
        '<div class="fill-note">提示：' + escapeHtml(c ? c.cue : '') + '</div>' +
        feedback +
      '</div>';
    session.entry.setTitle(session.title, (c ? c.chapter + ' · ' : '') + '第 ' + (session.idx + 1) + '/' + total + ' 空');
    session.entry.setBody(body);
    if (!checked) {
      session.entry.setFooter('<span class="grade-hint">回车提交</span><button class="btn primary" type="button" data-action="submitFill">提交答案</button>');
      setTimeout(() => {
        const el = document.getElementById('fillInput');
        if (el) el.focus();
      }, 40);
    } else {
      session.entry.setFooter('<button class="btn ghost" type="button" data-action="openCard" data-id="' + item.cardId + '">看知识卡</button>' +
        '<button class="btn primary" type="button" data-action="nextFill">' + (session.idx + 1 >= total ? '查看本轮结果' : '下一空') + '</button>');
    }
  }

  function renderFillSummary(session) {
    const total = session.items.length;
    const correct = session.correctCount || 0;
    session.entry.setTitle(session.title, '本轮完成');
    session.entry.setBody('<div class="summary-box"><div class="summary-score">' + correct + '<small> / ' + total + '</small></div>' +
      '<h3>本轮填空正确率 ' + (total ? Math.round(correct / total * 100) : 0) + '%</h3><p>填写错误的空格已经进入错题本；点击知识卡回看完整要点。</p>' +
      '<div class="summary-chips"><span class="badge green">正确 ' + correct + '</span><span class="badge red">错误 ' + (total - correct) + '</span></div></div>');
    session.entry.setFooter('<button class="btn primary" type="button" data-action="sessionContinue">' + (session.onDone ? '继续' : '完成') + '</button>');
  }

  /* ============================================================
     16. 主观题会话
     ============================================================ */
  function startSubjectiveSession(ids, opts) {
    opts = opts || {};
    const list = uniq((ids || []).filter((id) => {
      const q = qById.get(id);
      return q && q.type === 'subjective';
    }));
    if (!list.length) {
      toast('当前没有可练习的主观题');
      return;
    }
    const entry = openModal({ title: opts.title || '主观题', subtitle: '先列提纲 · 再看要点' });
    const session = {
      type: 'subjective', entry, ids: list, idx: 0, revealed: false,
      answer: '', correctCount: 0, title: opts.title || '主观题', onDone: opts.onDone || null
    };
    entry.onClose = function () {
      const i = sessionStack.indexOf(session);
      if (i >= 0) sessionStack.splice(i, 1);
    };
    sessionStack.push(session);
    renderSubjectiveStep(session);
  }

  function renderSubjectiveStep(session) {
    const q = qById.get(session.ids[session.idx]);
    const c = q.answerCard ? cardById.get(q.answerCard) : null;
    const total = session.ids.length;
    const pct = Math.round(session.idx / total * 100);
    const body = '<div class="session-progress"><span>' + (session.idx + 1) + '/' + total + '</span><div class="progress"><i style="width:' + pct + '%"></i></div></div>' +
      '<div class="q-meta"><span class="badge red">' + escapeHtml(q.section) + '</span><span class="badge gray">' + escapeHtml(q.source || '') + '</span>' +
        (q.maxScore ? '<span class="badge gold">' + q.maxScore + ' 分</span>' : '') + '</div>' +
      '<p class="q-stem">' + escapeHtml(q.stem) + '</p>' +
      '<textarea id="subjectiveAnswer" class="subjective-answer" placeholder="先写下你的答题提纲或关键词（可选）">' + escapeHtml(session.answer || '') + '</textarea>' +
      (session.revealed ? referenceHTML(c) : '') +
      (session.revealed && q.explanation ? '<div class="fill-note">评分提示：' + escapeHtml(q.explanation) + '</div>' : '');
    session.entry.setTitle(session.title, '第 ' + (session.idx + 1) + '/' + total + ' 题 · ' + q.section);
    session.entry.setBody(body);
    if (!session.revealed) {
      session.entry.setFooter('<span class="grade-hint">先列提纲，再核对要点</span><button class="btn primary" type="button" data-action="revealSubjective">查看参考答案</button>');
    } else {
      session.entry.setFooter('<button class="btn danger-soft" type="button" data-action="gradeSubjective" data-grade="again">还不熟</button>' +
        '<button class="btn success-soft" type="button" data-action="gradeSubjective" data-grade="good">已掌握</button>');
    }
  }

  function renderSubjectiveSummary(session) {
    const total = session.ids.length;
    const correct = session.correctCount || 0;
    session.entry.setTitle(session.title, '本轮完成');
    session.entry.setBody('<div class="summary-box"><div class="summary-score">' + total + '<small> 题</small></div>' +
      '<h3>本轮主观题完成</h3><p>已掌握 ' + correct + ' 题；还不熟的题目已进入错题本，过几天再回来列一次提纲。</p>' +
      '<div class="summary-chips"><span class="badge green">已掌握 ' + correct + '</span><span class="badge red">还不熟 ' + (total - correct) + '</span></div></div>');
    session.entry.setFooter('<button class="btn primary" type="button" data-action="sessionContinue">' + (session.onDone ? '继续' : '完成') + '</button>');
  }

  /* ============================================================
     17. 模考 / 成绩
     ============================================================ */
  function startExam(examId) {
    const exam = examById.get(examId);
    if (!exam) return;
    if (activeExam && activeExam.entry && activeExam.entry.wrap.isConnected && !activeExam.submitted) {
      toast('当前考试尚未交卷，请先完成');
      return;
    }
    closeAllModals();
    const qs = examQuestions(exam);
    const entry = openModal({ title: exam.title, subtitle: '全真模考 · ' + exam.duration + ' 分钟 · 满分 ' + examFullScore(exam) + ' 分', className: 'wide' });
    const session = {
      type: 'exam', entry, exam, questions: qs, idx: 0, answers: {},
      submitted: false, startAt: Date.now(), endAt: Date.now() + exam.duration * 60 * 1000,
      timer: null, sheetOpen: false
    };
    entry.beforeClose = function () {
      if (session.submitted) return true;
      return window.confirm('退出考试？本次答题不会保存成绩。');
    };
    entry.onClose = function () {
      if (session.timer) clearInterval(session.timer);
      if (activeExam === session) activeExam = null;
    };
    activeExam = session;
    renderExam(session);
    session.timer = setInterval(() => {
      if (!session.submitted) updateExamTimer(session);
    }, 1000);
    entry.timer = session.timer;
  }

  function examAnswered(session, q) {
    const a = session.answers[q.id];
    if (q.type === 'subjective') return typeof a === 'string' && a.trim().length > 0;
    return Array.isArray(a) && a.length > 0;
  }
  function examAnsweredCount(session) {
    return session.questions.filter((q) => examAnswered(session, q)).length;
  }
  function renderExamTop(session, remaining) {
    return '<div class="exam-top">' +
      '<div class="exam-timer ' + (remaining < 10 * 60 * 1000 ? 'warn' : '') + '" id="examTimer">⏱ ' + formatTime(remaining) + '</div>' +
      '<div class="exam-count">第 ' + (session.idx + 1) + ' / ' + session.questions.length + ' 题 · 已答 ' + examAnsweredCount(session) + ' 题 · 满分 ' + examFullScore(session.exam) + ' 分</div>' +
      '</div>';
  }
  function renderExam(session) {
    const q = session.questions[session.idx];
    const selected = session.answers[q.id] || [];
    const letters = 'ABCDEFGH';
    const remaining = Math.max(0, session.endAt - Date.now());
    let body = renderExamTop(session, remaining);

    if (session.sheetOpen) {
      const groups = new Map();
      session.questions.forEach((item, i) => {
        if (!groups.has(item.section)) groups.set(item.section, []);
        groups.get(item.section).push({ q: item, i });
      });
      const ordered = Array.from(groups.entries()).sort((a, b) => SECTION_ORDER.indexOf(a[0]) - SECTION_ORDER.indexOf(b[0]));
      body += '<h3 class="exam-sheet-title">答题卡</h3>' +
        ordered.map(([section, items]) =>
          '<div class="exam-sheet-group"><h4>' + escapeHtml(section) + '</h4><div class="exam-sheet-grid">' +
          items.map(({ q: item, i }) =>
            '<button class="sheet-btn ' + (examAnswered(session, item) ? 'answered ' : '') + (i === session.idx ? 'current' : '') + '" type="button" data-action="examJump" data-index="' + i + '" aria-label="第' + (i + 1) + '题">' + (item.number || (i + 1)) + '</button>'
          ).join('') + '</div></div>'
        ).join('');
      session.entry.setBody(body);
      session.entry.setFooter('<button class="btn ghost" type="button" data-action="examSheet">返回题目</button><button class="btn primary" type="button" data-action="submitExam">交卷</button>');
      return;
    }

    body += '<div class="question-block">' +
      '<div class="q-meta"><span class="badge ' + typeBadgeClass(q) + '">' + escapeHtml(typeLabel(q)) + '</span><span class="badge gray">' + escapeHtml(q.chapter || '') + '</span>' +
        (q.number ? '<span class="badge gray">第' + q.number + '题</span>' : '') + '<span class="badge gold">' + maxScore(q) + ' 分</span></div>' +
      '<p class="q-stem">' + escapeHtml(q.stem) + '</p>';

    if (q.type === 'subjective') {
      body += '<textarea class="exam-text" data-exam-text="' + q.id + '" placeholder="在这里写下你的答案或提纲……">' + escapeHtml(session.answers[q.id] || '') + '</textarea>';
    } else {
      body += (q.type === 'multi' ? '<p class="q-hint">多选题：少选、多选均不得分。</p>' : '') +
        '<div class="options">' + (q.options || []).map((opt, i) => {
          const letter = letters[i];
          const isSel = selected.includes(letter);
          return '<button class="option ' + (q.type === 'multi' ? 'multi ' : '') + (isSel ? 'selected' : '') + '" type="button" data-action="' + (q.type === 'multi' ? 'examToggle' : 'examPick') + '" data-index="' + i + '" aria-pressed="' + (isSel ? 'true' : 'false') + '">' +
            '<span class="opt-letter">' + letter + '</span><span class="opt-text">' + escapeHtml(opt) + '</span><span class="opt-mark">' + (isSel ? '●' : '') + '</span></button>';
        }).join('') + '</div>';
    }
    body += '</div>';
    session.entry.setBody(body);
    session.entry.setFooter(
      '<button class="btn ghost" type="button" data-action="examNav" data-dir="-1" ' + (session.idx === 0 ? 'disabled' : '') + '>上一题</button>' +
      '<button class="btn ghost" type="button" data-action="examSheet">答题卡</button>' +
      '<button class="btn ghost" type="button" data-action="examNav" data-dir="1" ' + (session.idx >= session.questions.length - 1 ? 'disabled' : '') + '>下一题</button>' +
      '<button class="btn primary" type="button" data-action="submitExam">交卷</button>'
    );
  }
  function updateExamTimer(session) {
    const el = document.getElementById('examTimer');
    const remaining = Math.max(0, session.endAt - Date.now());
    if (el) {
      el.textContent = '⏱ ' + formatTime(remaining);
      el.classList.toggle('warn', remaining < 10 * 60 * 1000);
    }
    if (remaining <= 0) submitExam(session, true);
  }
  function buildResultRecord(session, auto) {
    const objective = [];
    let objectiveScore = 0;
    let objectiveFull = 0;
    let subjectiveFull = 0;
    for (const q of session.questions) {
      if (q.type === 'subjective') {
        subjectiveFull += maxScore(q);
        continue;
      }
      const selected = Array.isArray(session.answers[q.id]) ? session.answers[q.id].slice() : [];
      const correct = isCorrect(q, selected);
      const score = maxScore(q);
      objectiveFull += score;
      if (correct) objectiveScore += score;
      objective.push({ qid: q.id, selected, correct, score });
      recordAnswer('q:' + q.id, correct);
    }
    const fullScore = objectiveFull + subjectiveFull;
    return {
      id: 'r' + Date.now() + Math.random().toString(36).slice(2, 6),
      examId: session.exam.id,
      title: session.exam.title,
      date: Date.now(),
      elapsed: Math.min(session.exam.duration * 60, Math.round((Date.now() - session.startAt) / 1000)),
      answers: JSON.parse(JSON.stringify(session.answers || {})),
      objective,
      objectiveScore,
      objectiveFull,
      subjectiveScores: {},
      subjectiveScore: 0,
      subjectiveFull,
      fullScore,
      total: objectiveScore,
      autoSubmitted: !!auto
    };
  }
  function submitExam(session, auto) {
    if (!session || session.submitted) return;
    const ta = session.entry && session.entry.wrap.querySelector('[data-exam-text]');
    if (ta) session.answers[ta.dataset.examText] = ta.value;
    if (!auto) {
      const unanswered = session.questions.length - examAnsweredCount(session);
      if (unanswered > 0 && !window.confirm('还有 ' + unanswered + ' 题未作答，确定交卷吗？')) return;
    }
    session.submitted = true;
    if (session.timer) clearInterval(session.timer);
    if (session.entry.timer) clearInterval(session.entry.timer);
    const record = buildResultRecord(session, auto);
    const day = touchDaily();
    day.exams++;
    state.exams.unshift(record);
    if (state.exams.length > 50) state.exams.length = 50;
    saveState();
    const entry = session.entry;
    entry.close();
    openResultModal(record);
    if (auto) toast('时间到，已自动交卷');
  }

  function recalcResult(record) {
    const exam = examById.get(record.examId);
    let subjectiveScore = 0;
    if (exam) {
      for (const q of examQuestions(exam)) {
        if (q.type !== 'subjective') continue;
        const raw = record.subjectiveScores && record.subjectiveScores[q.id];
        const v = Number(raw);
        if (Number.isFinite(v)) subjectiveScore += clamp(v, 0, maxScore(q));
      }
    }
    record.subjectiveScore = subjectiveScore;
    record.total = (Number(record.objectiveScore) || 0) + subjectiveScore;
    return record;
  }

  function objectiveReviewHTML(record) {
    const exam = examById.get(record.examId);
    const wrong = (record.objective || []).filter((x) => !x.correct);
    if (!wrong.length) return '<div class="empty"><strong>客观题全部正确</strong>可以把时间留给主观题要点复述。</div>';
    return wrong.map((item) => {
      const q = qById.get(item.qid);
      if (!q) return '';
      const selectedText = item.selected && item.selected.length ? item.selected.join('') : '未作答';
      const isSub = q.type === 'subjective';
      return '<details class="review-item" open>' +
        '<summary><span class="rev-badge badge ' + (isSub ? 'red' : 'gray') + '">✗</span>' +
          escapeHtml(q.section) + (q.number ? ' 第' + q.number + '题' : '') + ' · ' + escapeHtml(typeLabel(q)) + ' · ' + maxScore(q) + '分</summary>' +
        '<div class="review-body">' +
          '<div><b>' + escapeHtml(q.stem) + '</b></div>' +
          '<div class="your-answer">你的答案：' + escapeHtml(selectedText) + '</div>' +
          '<div class="correct-answer">正确答案：' + escapeHtml((q.answer || []).join('')) + '</div>' +
          '<div class="explain">' + escapeHtml(q.explanation || '') + '</div>' +
          '<div class="chip-row">' + questionChips(q) + '</div>' +
        '</div></details>';
    }).join('');
  }

  function resultBodyHTML(record) {
    const exam = examById.get(record.examId);
    const qs = exam ? examQuestions(exam) : [];
    const subjectives = qs.filter((q) => q.type === 'subjective');
    const objectiveQs = qs.filter((q) => q.type !== 'subjective');
    const wrongCount = (record.objective || []).filter((x) => !x.correct).length;
    const subjHtml = subjectives.map((q) => {
      const card = q.answerCard ? cardById.get(q.answerCard) : null;
      const val = record.subjectiveScores && record.subjectiveScores[q.id] != null ? record.subjectiveScores[q.id] : '';
      const text = record.answers ? record.answers[q.id] : '';
      return '<div class="review-item">' +
        '<div class="badge-row"><span class="badge red">' + escapeHtml(q.section) + '</span><span class="badge gray">' + escapeHtml(q.source || '') + '</span><span class="badge gold">' + maxScore(q) + ' 分</span></div>' +
        '<p class="q-stem" style="font-size:14px;margin:8px 0 8px">' + escapeHtml(q.stem) + '</p>' +
        '<div class="your-answer small">你的回答：' + escapeHtml(text || '未作答') + '</div>' +
        '<details style="margin-top:8px"><summary class="small" style="cursor:pointer;color:var(--accent);font-weight:700">对照参考答案与要点</summary>' + referenceHTML(card) + '</details>' +
        '<div class="form-row" style="margin-top:10px"><label style="min-width:auto">主观题自评</label>' +
          '<input class="self-score" type="number" min="0" max="' + maxScore(q) + '" step="1" value="' + escapeHtml(val) + '" data-qid="' + q.id + '">' +
          '<span class="small muted">/ ' + maxScore(q) + ' 分</span></div>' +
      '</div>';
    }).join('');

    return '<div class="result-head">' +
        '<div><div class="eyebrow">SCORE</div><div class="result-score" id="resultTotal">' + (Number(record.total) || 0) + '<small> / ' + record.fullScore + '</small></div></div>' +
        '<div class="result-breakdown">客观题 <b id="resultObj">' + (Number(record.objectiveScore) || 0) + '</b> / ' + record.objectiveFull + ' 分<br>' +
          '主观题自评 <b id="resultSubj">' + (Number(record.subjectiveScore) || 0) + '</b> / ' + record.subjectiveFull + ' 分</div>' +
      '</div>' +
      (record.autoSubmitted ? '<p class="result-note">时间到自动交卷。</p>' : '') +
      '<p class="result-note">客观题已自动计分；主观题请对照要点自评。答错的客观题已自动加入错题本。正确率：' +
        (objectiveQs.length ? Math.round(((record.objective || []).filter((x) => x.correct).length) / objectiveQs.length * 100) + '%' : '—') +
        '，客观题错 ' + wrongCount + ' 题。</p>' +
      (subjHtml ? '<div class="result-section"><h3>主观题自评</h3>' + subjHtml + '</div>' : '') +
      '<div class="result-section"><h3>客观题错题回顾</h3>' + objectiveReviewHTML(record) + '</div>';
  }

  function openResultModal(record) {
    const exam = examById.get(record.examId);
    const entry = openModal({ title: '模考结果', subtitle: exam ? exam.title : (record.title || ''), className: 'wide' });
    activeResult = record;
    entry.onClose = function () {
      if (activeResult === record) activeResult = null;
    };
    recalcResult(record);
    entry.setBody(resultBodyHTML(record));
    entry.setFooter('<button class="btn ghost" type="button" data-action="closeModal">关闭</button>' +
      (exam ? '<button class="btn primary" type="button" data-action="startExam" data-id="' + exam.id + '">再做一次</button>' : ''));
  }

  /* ============================================================
     18. 每日流程与快捷入口
     ============================================================ */
  function startDaily() {
    const newIds = availableNewCards();
    const due = dueCards();
    const ids = uniq(newIds.concat(due));
    if (!ids.length) {
      toast('今天没有到期任务，去题库随机练习吧');
      return;
    }
    const quizIds = linkedQuestionIds(ids, true).slice(0, 20);
    const fills = fillItemsForCards(ids).slice(0, 20);
    const finish = function () {
      renderView();
      toast('今日训练完成，复习时间已自动安排');
    };
    const fillStage = function () {
      if (fills.length) startFillSession(fills, { title: '今日训练 · 知识填空', onDone: finish });
      else finish();
    };
    const quizStage = function () {
      if (quizIds.length) startQuizSession(quizIds, { title: '今日训练 · 选择题', onDone: fillStage });
      else fillStage();
    };
    startCardSession(ids, { title: '今日训练 · 卡片记忆', onDone: quizStage });
  }
  function startCardsToday() {
    const ids = uniq(availableNewCards().concat(dueCards()));
    if (!ids.length) return toast('今天没有到期卡片');
    startCardSession(ids, { title: '今日卡片记忆', onDone: renderView });
  }
  function startNewCards() {
    const ids = availableNewCards();
    if (!ids.length) return toast('今日新卡已经学完');
    startCardSession(ids, { title: '今日新学', onDone: renderView });
  }
  function startDueCards() {
    const ids = dueCards();
    if (!ids.length) return toast('目前没有到期卡片');
    startCardSession(ids, { title: '到期复习', onDone: renderView });
  }
  function startQuizToday() {
    const ids = linkedQuestionIds(uniq(availableNewCards().concat(dueCards())), true).slice(0, 20);
    if (!ids.length) return toast('今日卡片暂时没有关联的选择题');
    startQuizSession(ids, { title: '今日关联题', onDone: renderView });
  }
  function startFillToday() {
    const items = fillItemsForCards(uniq(availableNewCards().concat(dueCards()))).slice(0, 20);
    if (!items.length) return toast('今日卡片暂时没有关联的填空');
    startFillSession(items, { title: '今日知识填空', onDone: renderView });
  }
  function startRandomChoice() {
    const list = filteredChoiceQuestions();
    if (!list.length) return toast('当前筛选下没有题目');
    startQuizSession(shuffle(list).slice(0, 20).map((q) => q.id), { title: '随机选择练习', onDone: renderView });
  }
  function startRealChoice() {
    const list = questionOrder.filter((q) => q.type !== 'subjective' && q.source !== '补充题');
    if (!list.length) return toast('没有真题题目');
    startQuizSession(shuffle(list).slice(0, 20).map((q) => q.id), { title: '真题选择专项', onDone: renderView });
  }
  function startExtraChoice() {
    const list = questionOrder.filter((q) => q.type !== 'subjective' && q.source === '补充题');
    if (!list.length) return toast('没有补充题');
    startQuizSession(shuffle(list).slice(0, 20).map((q) => q.id), { title: '补充题专项', onDone: renderView });
  }
  function startRandomFill() {
    const list = filteredClozeItems();
    if (!list.length) return toast('当前筛选下没有填空题');
    startFillSession(shuffle(list).slice(0, 15), { title: '随机知识填空', onDone: renderView });
  }
  function startRandomSubjective() {
    const list = filteredSubjectiveQuestions();
    if (!list.length) return toast('当前筛选下没有主观题');
    startSubjectiveSession(shuffle(list).slice(0, 5).map((q) => q.id), { title: '主观题专项', onDone: renderView });
  }
  function startWrongReview() {
    const entries = getMistakeEntries('pending');
    if (!entries.length) return toast('错题本已经清空');
    const sub = entries.filter((e) => e.type === 'q' && e.q.type === 'subjective').map((e) => e.q.id);
    const obj = entries.filter((e) => e.type === 'q' && e.q.type !== 'subjective').map((e) => e.q.id);
    const fills = entries.filter((e) => e.type === 'c').map((e) => e.item);
    const finish = function () {
      renderView();
      toast('错题回炉完成');
    };
    const fillStage = function () {
      if (fills.length) startFillSession(fills, { title: '错题回炉 · 填空', onDone: finish });
      else finish();
    };
    const objStage = function () {
      if (obj.length) startQuizSession(obj, { title: '错题回炉 · 选择', onDone: fillStage });
      else fillStage();
    };
    const subStage = function () {
      if (sub.length) startSubjectiveSession(sub, { title: '错题回炉 · 主观', onDone: objStage });
      else objStage();
    };
    subStage();
  }

  /* ============================================================
     19. 全局事件
     ============================================================ */
  document.addEventListener('click', function (e) {
    const nav = e.target.closest('[data-nav]');
    if (nav) {
      if (nav.dataset.tab) {
        setView(nav.dataset.nav, { tab: nav.dataset.tab });
      } else {
        setView(nav.dataset.nav);
      }
      return;
    }

    const el = e.target.closest('[data-action]');
    if (!el) return;
    const action = el.dataset.action;
    const id = el.dataset.id;
    const session = currentSession();

    if (action === 'closeModal') { closeModal(); return; }

    /* --- 每日 / 快捷 --- */
    if (action === 'startDaily') { startDaily(); return; }
    if (action === 'startCardsToday') { startCardsToday(); return; }
    if (action === 'startNewCards') { startNewCards(); return; }
    if (action === 'startDueCards') { startDueCards(); return; }
    if (action === 'startQuizToday') { startQuizToday(); return; }
    if (action === 'startFillToday') { startFillToday(); return; }
    if (action === 'startRandomChoice') { startRandomChoice(); return; }
    if (action === 'startRealChoice') { startRealChoice(); return; }
    if (action === 'startExtraChoice') { startExtraChoice(); return; }
    if (action === 'startRandomFill') { startRandomFill(); return; }
    if (action === 'startRandomSubjective') { startRandomSubjective(); return; }
    if (action === 'startWrongReview') { startWrongReview(); return; }

    /* --- 导航与筛选 --- */
    if (action === 'openCard') { openCardModal(id); return; }
    if (action === 'openQuestion') { openQuestionPractice(id); return; }
    if (action === 'fillCard') {
      const items = CLOZE_BY_CARD.get(id) || [];
      if (!items.length) return toast('这张卡片暂未配置填空');
      startFillSession(items.slice(), { title: '知识填空 · ' + (cardById.get(id)?.title || ''), onDone: renderView });
      return;
    }
    if (action === 'cardChapter') { ui.cards.chapter = el.dataset.chapter || ''; renderView(); return; }
    if (action === 'cardStatus') { ui.cards.status = el.dataset.status || 'all'; renderView(); return; }
    if (action === 'quizTab') { ui.quiz.tab = el.dataset.tab || 'choice'; renderView(); return; }
    if (action === 'wrongFilter') { ui.quiz.wrongFilter = el.dataset.filter || 'pending'; renderView(); return; }

    /* --- 卡片会话 --- */
    if (action === 'revealCard') {
      if (session && session.type === 'card') { session.revealed = true; renderCardStep(session); }
      return;
    }
    if (action === 'gradeCard') {
      if (session && session.type === 'card') {
        const grade = el.dataset.grade || 'good';
        gradeCardState(session.ids[session.idx], grade);
        session.results[grade] = (session.results[grade] || 0) + 1;
        session.idx++;
        session.revealed = false;
        if (session.idx >= session.ids.length) renderCardSummary(session);
        else renderCardStep(session);
      }
      return;
    }
    if (action === 'sessionContinue') { finishCurrentSession(); return; }

    /* --- 选择题会话 --- */
    if (action === 'pickOption') {
      if (!session || session.type !== 'quiz' || session.answered) return;
      const q = qById.get(session.ids[session.idx]);
      const idx = Number(el.dataset.index);
      const letter = 'ABCDEFGH'[idx];
      session.selected = [letter];
      const correct = isCorrect(q, session.selected);
      session.answered = true;
      session.answeredCount++;
      if (correct) session.correctCount++;
      recordAnswer('q:' + q.id, correct);
      renderQuizStep(session);
      return;
    }
    if (action === 'toggleOption') {
      if (!session || session.type !== 'quiz' || session.answered) return;
      const idx = Number(el.dataset.index);
      const letter = 'ABCDEFGH'[idx];
      if (session.selected.includes(letter)) session.selected = session.selected.filter((x) => x !== letter);
      else session.selected.push(letter);
      session.selected.sort();
      renderQuizStep(session);
      return;
    }
    if (action === 'submitQuiz') {
      if (!session || session.type !== 'quiz' || session.answered) return;
      if (!session.selected.length) return toast('请先选择答案');
      const q = qById.get(session.ids[session.idx]);
      const correct = isCorrect(q, session.selected);
      session.answered = true;
      session.answeredCount++;
      if (correct) session.correctCount++;
      recordAnswer('q:' + q.id, correct);
      renderQuizStep(session);
      return;
    }
    if (action === 'nextQuiz') {
      if (!session || session.type !== 'quiz') return;
      session.idx++;
      session.selected = [];
      session.answered = false;
      if (session.idx >= session.ids.length) renderQuizSummary(session);
      else renderQuizStep(session);
      return;
    }

    /* --- 填空会话 --- */
    if (action === 'submitFill') {
      if (!session || session.type !== 'fill' || session.checked) return;
      const input = document.getElementById('fillInput');
      const value = input ? input.value.trim() : '';
      if (!value) return toast('请先填写答案');
      const item = session.items[session.idx];
      const correct = (item.answers || []).some((a) => normalizeAnswer(a) === normalizeAnswer(value));
      session.checked = true;
      session.inputValue = value;
      session.lastCorrect = correct;
      if (correct) session.correctCount++;
      recordAnswer(item.key, correct);
      renderFillStep(session);
      return;
    }
    if (action === 'nextFill') {
      if (!session || session.type !== 'fill') return;
      session.idx++;
      session.checked = false;
      session.inputValue = '';
      if (session.idx >= session.items.length) renderFillSummary(session);
      else renderFillStep(session);
      return;
    }

    /* --- 主观题 --- */
    if (action === 'revealSubjective') {
      if (session && session.type === 'subjective') {
        const ta = document.getElementById('subjectiveAnswer');
        if (ta) session.answer = ta.value;
        session.revealed = true;
        renderSubjectiveStep(session);
      }
      return;
    }
    if (action === 'gradeSubjective') {
      if (session && session.type === 'subjective') {
        const grade = el.dataset.grade || 'good';
        const q = qById.get(session.ids[session.idx]);
        const correct = grade === 'good';
        if (correct) session.correctCount++;
        recordAnswer('q:' + q.id, correct);
        session.idx++;
        session.revealed = false;
        session.answer = '';
        if (session.idx >= session.ids.length) renderSubjectiveSummary(session);
        else renderSubjectiveStep(session);
      }
      return;
    }

    /* --- 卡片详情自评 / 星标 --- */
    if (action === 'gradeCardModal') {
      const grade = el.dataset.grade || 'good';
      gradeCardState(id, grade);
      closeModal();
      toast(grade === 'again' ? '已安排 10 分钟后再复习' : grade === 'hard' ? '已安排明天再复习' : '已记住，下一次复习时间已延长');
      return;
    }
    if (action === 'toggleStar') {
      const s = ensureCard(id);
      s.star = !s.star;
      saveState();
      const btn = el.closest('.star');
      if (btn) {
        btn.textContent = s.star ? '★' : '☆';
        btn.classList.toggle('active', s.star);
      }
      toast(s.star ? '已收藏' : '已取消收藏');
      return;
    }

    /* --- 错题 --- */
    if (action === 'retryMistake') {
      const key = el.dataset.key;
      const entry = getMistakeEntries('all').find((x) => x.key === key);
      if (!entry) return toast('该错题已不存在');
      if (entry.type === 'q') openQuestionPractice(entry.q.id);
      else startFillSession([entry.item], { title: '错题重做 · 填空', onDone: renderView });
      return;
    }
    if (action === 'clearMistake') {
      delete state.mistakes[el.dataset.key];
      saveState();
      renderView();
      toast('已移出错题本');
      return;
    }
    if (action === 'clearResolvedMistakes') {
      let count = 0;
      for (const [key, m] of Object.entries(state.mistakes || {})) {
        if (m && m.wrong > 0 && m.correctAfter > 0) {
          delete state.mistakes[key];
          count++;
        }
      }
      saveState();
      renderView();
      toast(count ? '已清空 ' + count + ' 个订正项' : '没有已订正的错题');
      return;
    }

    /* --- 计划 --- */
    if (action === 'setDay') {
      state.dayOverride = clamp(Number(el.dataset.day) || 1, 1, PLAN.length);
      saveState();
      renderView();
      toast('已切换到第 ' + state.dayOverride + ' 天');
      return;
    }
    if (action === 'clearOverride') {
      state.dayOverride = null;
      saveState();
      renderView();
      toast('已恢复按日期自动安排');
      return;
    }
    if (action === 'saveSettings') {
      const start = document.getElementById('startDate');
      const exam = document.getElementById('examDate');
      if (!start || !exam) return;
      if (!start.value || !exam.value) return toast('请填写完整日期');
      if (start.value > exam.value) return toast('开始日期不能晚于考试日期');
      state.startDate = start.value;
      state.examDate = exam.value;
      state.dayOverride = null;
      saveState();
      renderView();
      toast('日期设置已保存');
      return;
    }
    if (action === 'resetAll') {
      if (!window.confirm('确定清空全部学习记录吗？卡片进度、错题本和模考成绩都会删除，且无法恢复。')) return;
      state = defaultState();
      saveState();
      ui.view = 'home';
      ui.cards = { search: '', chapter: '', status: 'all' };
      ui.quiz = { tab: 'choice', chapter: '', source: '', search: '', wrongFilter: 'pending' };
      renderView();
      toast('学习记录已重置');
      return;
    }

    /* --- 模考 --- */
    if (action === 'startExam') { startExam(id); return; }
    if (action === 'viewResult') {
      const record = (state.exams || []).find((r) => r.id === id);
      if (record) openResultModal(record);
      return;
    }
    if (action === 'examPick') {
      if (!activeExam || activeExam.submitted) return;
      const q = activeExam.questions[activeExam.idx];
      if (q.type === 'subjective') return;
      activeExam.answers[q.id] = ['ABCDEFGH'[Number(el.dataset.index)]];
      renderExam(activeExam);
      return;
    }
    if (action === 'examToggle') {
      if (!activeExam || activeExam.submitted) return;
      const q = activeExam.questions[activeExam.idx];
      if (q.type !== 'multi') return;
      const letter = 'ABCDEFGH'[Number(el.dataset.index)];
      const current = Array.isArray(activeExam.answers[q.id]) ? activeExam.answers[q.id].slice() : [];
      if (current.includes(letter)) activeExam.answers[q.id] = current.filter((x) => x !== letter);
      else activeExam.answers[q.id] = current.concat([letter]).sort();
      renderExam(activeExam);
      return;
    }
    if (action === 'examNav') {
      if (!activeExam || activeExam.submitted) return;
      activeExam.idx = clamp(activeExam.idx + Number(el.dataset.dir || 0), 0, activeExam.questions.length - 1);
      activeExam.sheetOpen = false;
      renderExam(activeExam);
      return;
    }
    if (action === 'examSheet') {
      if (!activeExam || activeExam.submitted) return;
      activeExam.sheetOpen = !activeExam.sheetOpen;
      renderExam(activeExam);
      return;
    }
    if (action === 'examJump') {
      if (!activeExam || activeExam.submitted) return;
      activeExam.idx = clamp(Number(el.dataset.index) || 0, 0, activeExam.questions.length - 1);
      activeExam.sheetOpen = false;
      renderExam(activeExam);
      return;
    }
    if (action === 'submitExam') {
      if (!activeExam) return;
      submitExam(activeExam, false);
      return;
    }
  });

  function openQuestionPractice(id) {
    const q = qById.get(id);
    if (!q) return;
    if (q.type === 'subjective') startSubjectiveSession([id], { title: '主观题', onDone: renderView });
    else startQuizSession([id], { title: '相关题目', onDone: renderView });
  }

  document.addEventListener('input', function (e) {
    const t = e.target;
    if (!t || !t.id && !t.classList) return;
    if (t.id === 'cardSearch') {
      ui.cards.search = t.value;
      renderCardList();
    } else if (t.id === 'quizSearch') {
      ui.quiz.search = t.value;
      refreshQuizList();
    } else if (t.matches && t.matches('[data-exam-text]') && activeExam) {
      activeExam.answers[t.dataset.examText] = t.value;
    } else if (t.matches && t.matches('.self-score') && activeResult) {
      const q = qById.get(t.dataset.qid);
      if (!q) return;
      const v = clamp(Number(t.value) || 0, 0, maxScore(q));
      activeResult.subjectiveScores = activeResult.subjectiveScores || {};
      activeResult.subjectiveScores[q.id] = v;
      recalcResult(activeResult);
      saveState();
      const totalEl = document.getElementById('resultTotal');
      const objEl = document.getElementById('resultObj');
      const subjEl = document.getElementById('resultSubj');
      if (totalEl) totalEl.innerHTML = activeResult.total + '<small> / ' + activeResult.fullScore + '</small>';
      if (objEl) objEl.textContent = String(activeResult.objectiveScore || 0);
      if (subjEl) subjEl.textContent = String(activeResult.subjectiveScore || 0);
    }
  });

  document.addEventListener('change', function (e) {
    const t = e.target;
    if (!t) return;
    if (t.id === 'quizChapter') {
      ui.quiz.chapter = t.value;
      refreshQuizList();
    } else if (t.id === 'quizSource') {
      ui.quiz.source = t.value;
      refreshQuizList();
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && modalStack.length) {
      e.preventDefault();
      closeModal();
      return;
    }
    if (e.key === 'Enter' && e.target && e.target.id === 'fillInput') {
      const s = currentSession();
      if (s && s.type === 'fill' && !s.checked) {
        e.preventDefault();
        const btn = document.querySelector('[data-action="submitFill"]');
        if (btn) btn.click();
      }
      return;
    }
    if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.matches && e.target.matches('[role="button"][data-action]')) {
      e.preventDefault();
      e.target.click();
    }
  });

  /* ============================================================
     20. 启动
     ============================================================ */
  window.addEventListener('beforeunload', saveState);
  renderView();
})();
