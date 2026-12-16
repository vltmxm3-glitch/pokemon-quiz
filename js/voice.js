// 소리 내어 읽기: 문제·보기·글자 이름을 또박또박 읽어 줍니다 (기기에 들어 있는 음성 사용)
//  - 가장 자연스러운 한국어 음성을 고름 (예: Edge "SunHi Online (Natural)", 크롬 "Google 한국의")
//  - 문장을 조각으로 나눠 천천히 읽고, 조각 사이를 잠깐 쉼
//  - 영어 낱말은 영어 음성으로 읽음
(function () {
  'use strict';
  var synth = window.speechSynthesis || null, voices = [], token = 0;
  var RATE_KO = 1.15, RATE_EN = 0.8, RATE_LETTER = 0.9; // 한국어·글자 이름은 처음보다 약 1.5배 빠르게, 영어는 또박또박 느리게

  function load() { try { voices = synth.getVoices() || []; } catch (e) { voices = []; } }
  if (synth) {
    load();
    try { synth.addEventListener('voiceschanged', load); } catch (e) { synth.onvoiceschanged = load; }
  }
  function pick(lang) { // 자연스러운 음성 우선
    var pre = lang.slice(0, 2).toLowerCase(), best = null, bestScore = -1;
    voices.forEach(function (v) {
      if (!v.lang || v.lang.toLowerCase().replace('_', '-').indexOf(pre) !== 0) return;
      var n = v.name || '', s = 0;
      if (/natural|neural|online/i.test(n)) s += 4;
      if (/google/i.test(n)) s += 3;
      if (/sunhi|yuna|sora|heami|seoyeon|jihun|injoon|aria|jenny|samantha/i.test(n)) s += 2;
      if (v.localService === false) s += 1;
      if (s > bestScore) { bestScore = s; best = v; }
    });
    return best;
  }
  function enabled() { return !(window.SFX && !window.SFX.isEnabled()); }

  function stop() { token++; try { if (synth) synth.cancel(); } catch (e) {} }

  // 아이폰 사파리 등은 사용자가 화면을 터치한 적이 있어야 자동으로 읽을 수 있음
  // → 처음 터치할 때 소리 없는 짧은 읽기로 미리 깨워 둠 (그 뒤 문제가 나오면 저절로 읽힘)
  (function unlockOnFirstTouch() {
    if (!synth || typeof window.SpeechSynthesisUtterance !== 'function') return;
    var done = false;
    function unlock() {
      if (done) return; done = true;
      try { var u = new SpeechSynthesisUtterance(' '); u.volume = 0; u.lang = 'ko-KR'; synth.speak(u); } catch (e) {}
      ['pointerdown', 'touchend', 'keydown'].forEach(function (ev) { window.removeEventListener(ev, unlock, true); });
    }
    ['pointerdown', 'touchend', 'keydown'].forEach(function (ev) { window.addEventListener(ev, unlock, true); });
  })();

  // 문제가 생기면 게임에 알림: 'nosupport'(이 브라우저는 읽기 불가) 'nostart'(소리가 시작 안 됨)
  // 'nolang'(한국어 음성 없음) 'blocked'(브라우저가 막음)
  var problemCb = null;
  function report(kind) { try { if (problemCb) problemCb(kind); } catch (e) {} }
  var live = []; // 크롬이 읽는 도중 문장 객체를 지워 끝 알림이 안 오는 문제 방지

  // items: [{ t: 글, lang: 'ko'|'en', rate, gap: 다음 조각까지 쉬는 ms }]
  function say(items, opts) {
    var busy = false;
    try { busy = !!(synth && (synth.speaking || synth.pending)); } catch (e) {}
    stop();
    if (!synth || typeof window.SpeechSynthesisUtterance !== 'function') { report('nosupport'); return; }
    if (!enabled() || !items || !items.length) return;
    var my = token, i = 0, heard = false;
    try { synth.resume(); } catch (e) {}
    // 4.5초 안에 소리가 시작되지 않으면 안내
    setTimeout(function () { if (my === token && !heard) report('nostart'); }, 4500);

    function speakItem(it, useVoice) {
      var lang = it.lang === 'en' ? 'en-US' : 'ko-KR';
      var u = new SpeechSynthesisUtterance(it.t);
      u.lang = lang; u.rate = it.rate || (lang === 'en-US' ? RATE_EN : RATE_KO); u.pitch = 1; u.volume = 1;
      var v = useVoice ? pick(lang) : null; if (v) u.voice = v;
      var done = false;
      var fin = function () {
        if (done) return; done = true;
        live = live.filter(function (x) { return x !== u; });
        setTimeout(next, it.gap == null ? 350 : it.gap);
      };
      u.onstart = function () { heard = true; };
      u.onend = fin;
      u.onerror = function (e) {
        var er = e && e.error;
        if (done || my !== token) return;
        if (er === 'interrupted' || er === 'canceled') { fin(); return; }
        if (useVoice && v) { // 고른 음성이 이 기기에서 안 되면 기본 음성으로 한 번 더
          done = true; live = live.filter(function (x) { return x !== u; });
          speakItem(it, false); return;
        }
        if (er === 'not-allowed') report('blocked');
        else if (er === 'language-unavailable' || er === 'voice-unavailable' || er === 'synthesis-unavailable') report('nolang');
        fin();
      };
      // 끝 알림이 안 오는 기기 대비 (글자 수에 맞춘 넉넉한 시간)
      setTimeout(fin, 3000 + it.t.length * 450 / u.rate);
      live.push(u);
      synth.speak(u);
    }
    function next() {
      if (my !== token) return;
      if (i >= items.length) { if (opts && opts.onend) opts.onend(); return; }
      var it = items[i++];
      if (!it.t) { setTimeout(next, it.gap || 0); return; }
      speakItem(it, true);
    }
    // 일부 안드로이드 크롬: 읽던 것을 멈추자마자 새로 읽으면 소리가 안 남 → 멈춘 직후엔 잠깐 쉬고 시작
    if (busy) setTimeout(next, 150); else next();
  }
  // 어른용 설정에 보여 줄 읽기 음성 상태
  function status() {
    if (!synth) return { supported: false, ko: [], total: 0 };
    load();
    var ko = voices.filter(function (v) { return v.lang && /^ko/i.test(v.lang); }).map(function (v) { return v.name; });
    var best = pick('ko-KR');
    return { supported: true, ko: ko, total: voices.length, chosen: best ? best.name : '' };
  }

  // ---------- 읽기 좋게 바꾸기 ----------
  var BEON = ['일번', '이번', '삼번', '사번', '오번', '육번'];
  var NUM = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열', '열한', '열두'];
  var EMOJI = { '⭐': '별', '🍎': '사과', '🎈': '풍선', '🐟': '물고기', '🍓': '딸기', '🌸': '꽃', '🍪': '쿠키',
    '🐥': '병아리', '🔺': '세모', '🟦': '네모', '⭕': '동그라미', '❤️': '하트', '❤': '하트', '💎': '다이아몬드', '🔴': '빨간색', '🟠': '주황색', '🟡': '노란색', '🟢': '초록색', '🔵': '파란색', '🟣': '보라색', '⚫': '검은색', '⚪': '하얀색', '🟤': '갈색' };
  function emojiName(e) {
    var k = e.replace(/️/g, '');
    if (EMOJI[k]) return EMOJI[k];
    var V = (window.QUIZ && window.QUIZ.vocab) || [];
    for (var i = 0; i < V.length; i++) if (V[i][0].replace(/️/g, '') === k) return V[i][2];
    return '그림';
  }
  function graphemes(s) {
    try { if (window.Intl && Intl.Segmenter) return Array.from(new Intl.Segmenter('ko', { granularity: 'grapheme' }).segment(s), function (x) { return x.segment; }); } catch (e) {}
    return Array.from(s);
  }
  var isEmoji = function (g) { return /\p{Extended_Pictographic}|[\u{1F7E0}-\u{1F7EB}]/u.test(g); };
  // 한국어·영어가 섞인 글을 조각으로 (영어는 영어 음성)
  // 한국어 조각을 문장·쉼표 단위로 끊어 사이를 잠깐 쉼 (몰아서 읽으면 잘 안 들림)
  // 예) "누구일까? 잘 보고 골라 봐!" → "누구일까?" (0.3초) "잘 보고 골라 봐!"
  function phrases(t, out) {
    t.replace(/([?!.,])\s+/g, '$1\u0001').split('\u0001').forEach(function (p) { p = p.trim(); if (p) out.push({ t: p, gap: 300 }); });
  }
  function mixed(text, gap) {
    var out = [], re = /[A-Za-z][A-Za-z' ]*[A-Za-z]|[A-Za-z]/g, last = 0, m;
    // 「」는 지우고(조사와 붙여 읽게: 「안녕!」을 → 안녕!을), 기호는 말로
    text = text.replace(/[「」]/g, '').replace(/♀/g, ' 암컷').replace(/♂/g, ' 수컷').replace(/\s+/g, ' ').trim();
    while ((m = re.exec(text))) {
      if (m.index > last) phrases(text.slice(last, m.index), out);
      out.push({ t: m[0].trim(), lang: 'en', gap: 200 });
      last = m.index + m[0].length;
    }
    if (last < text.length) phrases(text.slice(last), out);
    out = out.filter(function (x) { return x.t; });
    if (out.length) out[out.length - 1].gap = gap;
    return out;
  }
  // 그림·식(e): 🍎🍎🍎 ➕ 🍎🍎 → "사과 세 개 더하기 사과 두 개", 3 + ❓ = 7 → "3 더하기 얼마는 7"
  function expr(e) {
    var g = graphemes(e), parts = [], i = 0;
    while (i < g.length) {
      var c = g[i];
      if (/\s/.test(c)) { i++; continue; }
      if (c === '➕' || c === '+') { parts.push('더하기'); i++; continue; }
      if (c === '➖' || c === '-') { parts.push('빼기'); i++; continue; }
      if (c === '=') { parts.push('는'); i++; continue; }
      if (c === '❓') { parts.push('얼마'); i++; continue; }
      if (c === '▢' || c === '_') { parts.push('빈칸'); i++; continue; }
      if (isEmoji(c)) {
        var n = 1; while (g[i + n] === c) n++;
        parts.push(n > 1 ? emojiName(c) + ' ' + (NUM[n] || n) + ' 개' : emojiName(c));
        i += n; continue;
      }
      var w = ''; while (i < g.length && !/\s/.test(g[i]) && !isEmoji(g[i]) && '➕+➖-=❓▢_'.indexOf(g[i]) < 0) w += g[i++];
      if (w) parts.push(/^[A-Za-z]+$/.test(w) ? w.split('').join(' ') : w); // 영어 낱말 조각은 한 글자씩 (p p l e)
    }
    return parts.join(' ').replace(/ 는/g, '는');
  }
  function choiceText(c) {
    var s = String(c), g = graphemes(s).filter(function (x) { return !/\s/.test(x); });
    if (g.length && g.every(isEmoji)) return [{ t: g.map(emojiName).join(' ') }];
    return mixed(s, 0);
  }

  // 문제 읽기: "누구일까?" (0.5초) "일번 아무개" (0.5초) "이번 아무개" …
  // 번호와 보기는 띄어쓰기처럼 붙여서 한 번에 읽고, 보기와 보기 사이만 0.5초 쉼
  function question(o) {
    var GAP = 500;
    // lead: 질문 앞에 먼저 읽을 조각 (예: 영어 첫 글자 문제 "늑대" → "wolf")
    var items = (o.lead || []).concat(mixed(o.q, GAP));
    if (o.e) items = items.concat(mixed(expr(o.e), GAP));
    if (o.after) items = items.concat(o.after); // 질문 다음에 읽을 조각 (예: "늑대" "wolf")
    if (items.length) items[items.length - 1].gap = GAP;
    (o.choices || []).forEach(function (c, i) {
      var no = BEON[i] || (i + 1) + '번'; // '1번'은 음성이 '한 번'으로 읽어서 글자로 '일번, 이번…'
      var ct = choiceText(c);
      if (ct.length === 1 && ct[0].lang !== 'en') items.push({ t: no + ' ' + ct[0].t, gap: GAP }); // 한국어 보기: 한 덩어리로
      else { // 영어가 섞인 보기: 번호는 한국어, 영어는 영어 음성으로 바로 이어서
        items.push({ t: no, gap: 0 });
        ct.forEach(function (x, k) { x.gap = k === ct.length - 1 ? GAP : 0; items.push(x); });
      }
    });
    say(items);
  }
  // 글자 이름: 처음엔 "이 글자는, 시옷 … 시옷" (천천히 두 번), once 면 한 번만 (다 쓰고 났을 때)
  function letter(name, intro, once) {
    var items = [{ t: intro === false ? '' : '이 글자는', gap: 250 }, { t: name, rate: RATE_LETTER, gap: 600 }];
    if (!once) items.push({ t: name, rate: RATE_LETTER, gap: 0 });
    say(items);
  }
  function text(t) { say([{ t: t }]); }

  window.VOICE = { onProblem: function (fn) { problemCb = fn; }, status: status, say: say, stop: stop, question: question, letter: letter, text: text, expr: expr, pickVoice: pick };
})();
