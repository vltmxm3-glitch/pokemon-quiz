// 기록 저장 (브라우저 localStorage). 잡은 포켓몬, 출석 도장, 설정.
(function () {
  'use strict';
  var KEY = 'pokemonQuiz.save.v1';
  var AREAS = ['math', 'korean', 'write', 'english'];
  function blank() {
    return { caught: {}, stamps: [], settings: { sound: true, areas: { math: true, korean: true, write: true, english: true } }, stats: { battles: 0, sinceGold: 0, seq: 0 }, trace: {}, decks: {} };
  }
  function load() {
    var d = null;
    try { d = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { d = null; }
    var b = blank();
    if (!d || typeof d !== 'object') return b;
    b.caught = d.caught && typeof d.caught === 'object' ? d.caught : {};
    b.stamps = Array.isArray(d.stamps) ? d.stamps : [];
    if (d.settings) {
      if (typeof d.settings.sound === 'boolean') b.settings.sound = d.settings.sound;
      if (d.settings.areas) AREAS.forEach(function (a) { if (typeof d.settings.areas[a] === 'boolean') b.settings.areas[a] = d.settings.areas[a]; });
    }
    if (d.trace && typeof d.trace === 'object') b.trace = d.trace;
    if (d.decks && typeof d.decks === 'object') b.decks = d.decks; // 문제 덱(고르게 내기) 위치
    if (d.stats) { b.stats.battles = d.stats.battles | 0; b.stats.sinceGold = d.stats.sinceGold | 0; b.stats.seq = d.stats.seq | 0; }
    if (!AREAS.some(function (a) { return b.settings.areas[a]; })) b.settings.areas.math = true;
    return b;
  }
  var data = load();
  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  window.SAVE = {
    data: data,
    KEY: KEY,
    today: today,
    persist: function () { try { localStorage.setItem(KEY, JSON.stringify(data)); return true; } catch (e) { return false; } },
    // 오늘 처음 열었으면 도장을 찍고 true
    stampToday: function () {
      var t = today();
      if (data.stamps.indexOf(t) >= 0) return false;
      data.stamps.push(t); this.persist(); return true;
    },
    // 잡기: 처음 잡을 때 지역(region, 그 지역의 집에서 살게 됨)과 잡은 순서(seq)를 함께 저장
    catchMon: function (id, region) {
      var c = data.caught[id];
      var isNew = !c;
      if (!c) c = data.caught[id] = { n: 0, first: today(), region: region || 'forest', seq: ++data.stats.seq };
      c.n++;
      this.persist();
      return isNew;
    },
    // 따라쓰기 연습: 단계별로 다 쓴 글자 번호
    traceDone: function (stageId) { return data.trace[stageId] || []; },
    markTrace: function (stageId, i) {
      var a = data.trace[stageId] || (data.trace[stageId] = []);
      if (a.indexOf(i) < 0) { a.push(i); this.persist(); }
    },
    // ---------- 기록 옮기기 (다른 브라우저·기기·주소로) ----------
    // 기록은 브라우저마다, 주소마다 따로 저장돼서 링크에 담아 옮김. 문제 덱 위치처럼 다시 만들 수 있는 것은 뺌
    exportCode: function () {
      var c = {};
      Object.keys(data.caught).forEach(function (id) { var x = data.caught[id]; c[id] = [x.n, x.first, x.region || '', x.seq || 0]; });
      var o = { v: 1, c: c, s: data.stamps, t: data.trace, b: data.stats.battles | 0, set: data.settings };
      var json = JSON.stringify(o), bytes = new TextEncoder().encode(json), bin = '';
      for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    },
    // 가져오기: 덮어쓰지 않고 합침 (잡은 포켓몬은 합치고, 잡은 횟수는 큰 쪽, 처음 잡은 날은 빠른 쪽)
    importCode: function (code) {
      var o;
      try {
        var b = atob(String(code).replace(/-/g, '+').replace(/_/g, '/')), arr = new Uint8Array(b.length);
        for (var i = 0; i < b.length; i++) arr[i] = b.charCodeAt(i);
        o = JSON.parse(new TextDecoder().decode(arr));
      } catch (e) { return null; }
      if (!o || o.v !== 1 || typeof o.c !== 'object') return null;
      var added = 0, wasEmpty = !Object.keys(data.caught).length;
      // 잡은 순서대로 넣기 (원래 기록이 비어 있으면 순서 번호를 그대로, 아니면 뒤에 이어서)
      Object.keys(o.c).sort(function (a, b) { return (o.c[a][3] || 0) - (o.c[b][3] || 0); }).forEach(function (id) {
        var x = o.c[id], cur = data.caught[id];
        if (!Array.isArray(x)) return;
        if (!cur) {
          data.caught[id] = { n: Math.max(1, x[0] | 0), first: String(x[1] || today()), region: x[2] || 'forest',
            seq: wasEmpty && x[3] ? x[3] : ++data.stats.seq };
          added++;
        } else {
          cur.n = Math.max(cur.n | 0, x[0] | 0);
          if (x[1] && String(x[1]) < String(cur.first)) cur.first = String(x[1]);
        }
      });
      Object.keys(data.caught).forEach(function (id) { data.stats.seq = Math.max(data.stats.seq, data.caught[id].seq || 0); });
      (Array.isArray(o.s) ? o.s : []).forEach(function (d) { if (data.stamps.indexOf(d) < 0) data.stamps.push(d); });
      data.stamps.sort();
      if (o.t && typeof o.t === 'object') Object.keys(o.t).forEach(function (k) {
        var a = data.trace[k] || (data.trace[k] = []);
        (Array.isArray(o.t[k]) ? o.t[k] : []).forEach(function (n) { if (a.indexOf(n) < 0) a.push(n); });
      });
      data.stats.battles = Math.max(data.stats.battles | 0, o.b | 0);
      if (wasEmpty && o.set && o.set.areas) AREAS.forEach(function (k) { if (typeof o.set.areas[k] === 'boolean') data.settings.areas[k] = o.set.areas[k]; });
      this.persist();
      return { added: added, total: Object.keys(data.caught).length };
    },
    isCaught: function (id) { return !!data.caught[id]; },
    caughtCount: function () { return Object.keys(data.caught).length; },
    reset: function () {
      var keepStamps = data.stamps.slice();
      var fresh = blank();
      Object.keys(data).forEach(function (k) { delete data[k]; });
      Object.keys(fresh).forEach(function (k) { data[k] = fresh[k]; });
      data.stamps = keepStamps;
      data.trace = {};
      this.persist();
    }
  };
})();
