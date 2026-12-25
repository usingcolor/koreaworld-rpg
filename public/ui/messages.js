// 화면 메시지를 한곳에서 거른다 (번들 밖 모듈, src/main.js가 시작할 때 받는다). 알림 줄(#toast)로 가는 글은 모두 gate()를 지난다.
//   받는 정도(설정, 알림):  all 모두 | normal 보통(기본) | min 최소
//   글의 종류:  answer 방금 누른 일의 답 | must 경찰, 부상, 사고, 연료처럼 놓치면 안 되는 것 | info 하던 일의 진행 | reward 보상 | tip 소식, 혼잣말, 구경거리
//     all     모두 보인다
//     normal  tip은 지난 메시지로만. info와 reward는 1분에 BUDGET개까지, 같은 말(숫자만 다른 것 포함)은 REPEAT 동안 한 번
//     min     answer와 must만
//   화면에 띄우지 않은 글도 지난 메시지(설정)에 남는다. 물음, 카드, 경찰의 정지 명령과 붙잡힘(#subdue), 쓰러짐(#health)은 여기서 숨기지 않는다.
// 오래 떠 있는 안내 카드는 3초 뒤 제자리에서 작은 단추로 접힌다. 누르거나 글이 바뀌면 다시 펼쳐지고, 만지는 동안은 접히지 않는다.
//
//   toast(msg, 'must' | 'tip')   the caller may name the kind when the leading emoji does not tell it.   toast(msg, true): an answer
//   <card>.dataset.fold = 1      #carried and #bus-bar say themselves when they may fold: never while they ask for something
//
// Every line for the message slot passes gate(). Whatever a level holds back is kept in the list of past messages, and long-standing cards fold into a button.
export const LEVELS = ['all', 'normal', 'min'], KEY = 'koopMessages', BUDGET = 4, REPEAT = 6e5, KEEP = 40, FOLD = 3000, OPEN = 8000;
const MUST = /^(🚨|👮|🚔|🛡|📢|⚡|🚑|🚒|🔥|💥|💨|🚁|🚧|⚠|🔌|😵|🏥|⛽|🔋|🛞|🧊|🚫|😡|⚖|💸)/u, TIP = /^(📰|💡|🌫|📻|🏄|👪)/u, REWARD = /XP|\d원|^(🎉|🏆|🗺|🎁|💰|🏅|🥇)/u;
const FOLDS = ['skip', 'cat', 'errand', 'jegi', 'yut', 'kite', 'fish', 'busk', 'picnic', 'snow', 'fire', 'stone', 'puddle', 'bubble', 'plane', 'top', 'pinwheel', 'tuho', 'meteor', 'bell', 'boat', 'echo'].map(k => 'journey-' + k);

export const kindOf = (msg, tag, answer) => answer || tag === true ? 'answer' : tag === 'must' || tag === 'tip' || tag === 'info' ? tag : MUST.test(msg) ? 'must' : TIP.test(msg) ? 'tip' : REWARD.test(msg) ? 'reward' : 'info';
/** 숫자만 바뀐 같은 말 */
export const same = s => String(s).replace(/\d[\d.,:]*/g, '#');
/** 카드의 글에서 남은 거리와 시간만 뺀 것: 이것이 바뀌면 다시 펼친다 */
export const steady = s => String(s).replace(/\d[\d.,:]*\s*(km|m|초|분|s|min)?(?![\d번])/g, '#').replace(/\s+/g, ' ').trim();
/** 읽을 시간: 3초, 긴 글은 14자에 1초, 6초까지 */
export const readMs = s => Math.min(6000, Math.max(FOLD, String(s).length / 14 * 1000));

export function createMessages({ store = globalThis.localStorage, now = () => performance.now(), onLevel = null } = {}) {
  let level = 'normal'; try { const v = store?.getItem(KEY); if (LEVELS.includes(v)) level = v; } catch {}
  const log = [], said = new Map(); let shown = [];
  const allow = (msg, kind) => {
    if (kind === 'answer' || kind === 'must' || level === 'all') return true;
    if (level === 'min') return kind === 'info' && !/^\p{Extended_Pictographic}/u.test(msg); // 그림 글자 없는 글은 대개 '저장하지 못했어요' 같은 실패 안내다
    if (kind === 'tip') return false;
    const t = now(), k = same(msg); if (t - (said.get(k) ?? -1e9) < REPEAT) return false;
    shown = shown.filter(x => t - x < 6e4); return shown.length < BUDGET;
  };
  return {
    log, allow,
    get level() { return level; },
    /** 전국 여정(journey/toast-level.js)의 정도. 여정 창에서 따로 고르면 그쪽이 먼저다 */
    get journey() { return level === 'all' ? 'all' : level === 'min' ? 'off' : 'quiet'; },
    setLevel(v) { if (!LEVELS.includes(v)) return false; level = v; try { store?.setItem(KEY, v); store?.removeItem?.('koreaJourneyToasts'); } catch {} onLevel?.(v); return true; },
    /** 알림 줄에 띄울까. 띄우지 않아도 지난 메시지에 남긴다 */
    gate(msg, tag, answer = false) {
      msg = String(msg); const kind = kindOf(msg, tag, answer), ok = allow(msg, kind), t = now(), k = same(msg);
      if (ok) { said.set(k, t); if (said.size > 200) said.delete(said.keys().next().value); if (kind === 'info' || kind === 'reward') shown.push(t); }
      if (kind !== 'answer' && !(log[0] && same(log[0].msg) === k)) { log.unshift({ msg, at: Date.now(), kind, shown: ok }); log.length = Math.min(log.length, KEEP); }
      return ok;
    },
  };
}

/** 카드 하나가 접히는 때. play: 놀이 칸(연, 낚시처럼 글이 줄곧 바뀌는 것)은 만진 뒤 글이 움직이는 동안 펼쳐 둔다. see()를 자주 불러 준다. 'open' | 'tucked' | '' (떠 있지 않음) */
export function folding(play = false) {
  let key = null, raw = '', until = 0, used = -1e9, tucked = false;
  return {
    get tucked() { return tucked; },
    see(on, text, t) {
      if (!on) { key = null; tucked = false; used = -1e9; return ''; }
      const k = steady(text);
      if (k !== key) { key = k; tucked = false; until = t + readMs(text); }
      if (raw !== text) { raw = text; if (play && t - used < 1500) { used = t; tucked = false; until = t + OPEN; } }
      if (!tucked && t > until) tucked = true;
      return tucked ? 'tucked' : 'open';
    },
    /** 펼치거나, 펼친 카드를 만졌다 */
    touch(t) { used = t; tucked = false; until = t + OPEN; }, press(t) { if (key != null) used = t; },
  };
}

const CSS = `.msg-tuck{box-sizing:border-box!important;display:grid;place-items:center!important;place-content:center!important;gap:0!important;width:44px!important;min-width:0!important;height:44px!important;min-height:0!important;max-width:none!important;padding:0!important;border-radius:50%!important;
border:1px solid rgb(255 255 255 / 22%)!important;background:rgb(10 17 28 / 62%)!important;color:#f6f9fd!important;font-size:0!important;cursor:pointer;pointer-events:auto!important;touch-action:manipulation}
.msg-tuck>*{display:none!important}.msg-tuck::before{content:attr(data-tuck);font:600 20px/1 system-ui,sans-serif}.msg-tuck:is(:hover,:active){background:rgb(10 17 28 / 88%)!important}
.msg-tuck:focus-visible{outline:2px solid #9ed0ff;outline-offset:2px}
body.ui-modal :is(.msg-tuck,#carried){display:none!important}
body.mb-touch:not(.mb-land) :is(#carried,#bus-bar).msg-tuck{left:16px!important;right:auto!important;transform:none!important}
body.msg-min :is(#nw-here,#gov-chip,#rail-card,#view-hint,#god-me-peek,#god-wake){display:none!important}`;

export function installMessages(D = document) {
  const mark = v => D.body.classList.toggle('msg-min', v === 'min');
  const M = createMessages({ onLevel: v => { mark(v); dispatchEvent(new CustomEvent('koop:messages', { detail: v })); } });
  D.head.append(Object.assign(D.createElement('style'), { textContent: CSS })); mark(M.level);
  const cards = [['carried', '»'], ['bus-bar', '🚌'], ...FOLDS.map(id => [id, ''])].map(([id, icon]) => ({ id, icon, f: folding(!icon), el: null }));
  const word = s => globalThis.__i18n?.tr?.(s) ?? s;
  function paint(c, on) {
    const e = c.el; if (e.classList.contains('msg-tuck') === on) return;
    e.classList.toggle('msg-tuck', on);
    if (!on) { e.removeAttribute('tabindex'); e.removeAttribute('aria-label'); e.setAttribute('role', 'status'); return; }
    const text = e.textContent.trim(), skip = c.id !== 'carried' || [...e.querySelectorAll('button')].some(b => !b.hidden);
    e.dataset.tuck = c.icon && skip ? c.icon : c.icon ? 'i' : text.match(/\p{Extended_Pictographic}/u)?.[0] || 'i';
    e.setAttribute('role', 'button'); e.tabIndex = 0; e.setAttribute('aria-label', `${word('안내 펼치기')}: ${e.querySelector('strong, b, span')?.textContent || text.slice(0, 40)}`);
  }
  // '주변 활동' 목록(ui/side-dock.js) 안의 놀이 칸은 목록이 이미 접어 두므로 여기서 접지 않는다
  const look = () => {
    const t = performance.now();
    for (const c of cards) {
      const e = c.el?.isConnected ? c.el : c.el = D.getElementById(c.id); if (!e) continue;
      const on = c.id[0] === 'j' ? e.classList.contains('on') && !e.closest('#ui-nearby') : !e.hidden && !!e.dataset.fold;
      paint(c, c.f.see(on, on ? e.textContent : '', t) === 'tucked');
    }
  };
  setInterval(look, 300);
  const owner = e => { const x = e.target.closest?.('#carried,#bus-bar,[id^="journey-"]'); return x && cards.find(c => c.el === x); };
  // 접힌 단추를 누르면 펼치기만 한다. 그 안의 단추(건너뛰기)는 펼친 뒤에 누른다
  let opened = false; // 펼친 손짓의 click이 막 나타난 건너뛰기 단추에 닿지 않게
  const press = e => {
    const same = e.type === 'click' && opened; opened = false;
    const c = owner(e); if (!c) return;
    const was = c.el.classList.contains('msg-tuck') || same; c.f.touch(performance.now());
    if (was && e.type === 'pointerdown') opened = true;
    if (was) { e.preventDefault(); e.stopImmediatePropagation(); if (e.type !== 'pointerdown') paint(c, false); }
  };
  addEventListener('pointerdown', press, true); addEventListener('click', press, true);
  addEventListener('keydown', e => {
    if ((e.code === 'Enter' || e.code === 'Space') && e.target.classList?.contains('msg-tuck')) return press(e);
    if (!e.repeat && e.shiftKey && /^Key[^WASD]/.test(e.code)) for (const c of cards) c.f.press(performance.now());
  }, true);
  return globalThis.__koopMsg = M;
}
