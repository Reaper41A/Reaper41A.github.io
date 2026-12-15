/* Shared by the three app pages: the season, the pinned scenes, the app previews and small behaviours.
   No libraries. Scenes only write transform and opacity, and only run while they are on screen. */
(function () {
  'use strict';
  var html = document.documentElement;
  html.classList.add('js');
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  var mix = function (a, b, t) { return a + (b - a) * t; };
  var ease = function (t) { return t * t * (3 - 2 * t); };
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* ---- The season: the app's own rules (md-app, lib/season-core). ?season=off|advent|christmas|newyear previews one. ---- */
  var Season = (function () {
    var d = new Date(), m = d.getMonth(), day = d.getDate(), phase = 'off';
    if (m === 11) phase = day <= 24 ? 'advent' : day <= 26 ? 'christmas' : day <= 30 ? 'holidays' : 'newyear';
    else if (m === 0 && day <= 6) phase = 'newyear';
    var ask = (location.search.match(/[?&]season=(\w+)/) || [])[1];
    if (ask) phase = ask;
    var left = 25 - day, greet = '';
    if (phase === 'advent') greet = m !== 11 || day === 24 ? 'Happy Christmas Eve' : left === 1 ? 'Christmas is tomorrow' : left + ' days to Christmas';
    if (phase === 'christmas') greet = day === 26 ? 'Happy Boxing Day' : 'Merry Christmas';
    if (phase === 'holidays') greet = 'Happy holidays';
    if (phase === 'newyear') greet = m === 11 ? 'Happy New Year’s Eve' : 'Happy New Year';
    if (phase !== 'off') html.setAttribute('data-season', phase);
    return { phase: phase, on: phase !== 'off', greeting: greet };
  })();

  var idle = window.requestIdleCallback ? function (f) { requestIdleCallback(f, { timeout: 1500 }); } : function (f) { setTimeout(f, 60); };
  /* Calls fn once, when the element is about to come into view. */
  function near(el, fn, margin) {
    new IntersectionObserver(function (e, o) { if (e[0].isIntersecting) { o.disconnect(); fn(); } }, { rootMargin: margin || '900px 0px' }).observe(el);
  }
  /* The previews' stylesheet is large and only the previews need it, so the page doesn't wait for it. */
  function previewStyles() {
    return new Promise(function (ok, no) {
      var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/previews/previews.css'; l.onload = ok; l.onerror = no;
      $('link[href="/site.css"]').after(l);
    });
  }

  /* ---- App previews: the apps' real screens, copied from the running apps into /previews. ---- */
  function Phone(el) {
    var view = $('.view', el), bar = $('.sbar', el), clock = $('.sbar span', el);
    var want = null, screens = {}, waiting = [];
    function add(s) { waiting.splice(waiting.indexOf(s), 1); screens[s.getAttribute('data-screen')] = s; view.appendChild(s); }
    var file = el.getAttribute('data-preview');
    if (file === 'stock' && Season.on) file = 'stock-xmas';
    var html = fetch('/previews/' + file + '.html').then(function (r) { if (!r.ok) throw new Error(r.status); return r.text(); });
    Promise.all([html, previewStyles()]).then(function (got) {
      var t = document.createElement('template'); t.innerHTML = got[0];
      var list = $$('[data-screen]', t.content);
      // The countdown on StockFlow's Home follows today's date.
      if (Season.on) {
        var w = document.createTreeWalker(t.content, 4), n;
        while ((n = w.nextNode())) if (n.nodeValue === '10 days to Christmas') n.nodeValue = Season.greeting;
      }
      // The screen on show goes in first. The rest follow one at a time, while the page is idle.
      waiting = list;
      if (want) api.show(want.name, want.time, want.light);
      (function next() { if (waiting.length) idle(function () { if (waiting.length) add(waiting[0]); next(); }); })();
    }).catch(function () { /* The frame stays; the words beside it still tell the story. */ });
    var api = {
      el: el,
      show: function (name, time, light) {
        if (want && want.name === name && screens[name] && screens[name].classList.contains('on')) return;
        want = { name: name, time: time, light: light };
        if (time) clock.textContent = time;
        bar.classList.toggle('light', !!light);
        // Scrolled here before its turn came: add it now.
        waiting.slice().forEach(function (s) { if (s.getAttribute('data-screen') === name) add(s); });
        for (var k in screens) screens[k].classList.toggle('on', k === name);
      }
    };
    return api;
  }

  /* ---- A pinned scene. `p` runs from 0 to the number of beats as you scroll, and glides to a stop. ---- */
  function Stage(root, opt) {
    var pin = $('.pin', root), beats = $$('.beat', root), n = beats.length - 1;
    var cur = null, target = 0, last = 0, raf = 0, seen = false, at = -1, W = 0, H = 0, top = 0, span = 1;
    function measure() {
      W = pin.clientWidth; H = $('.pin-ui', root).clientHeight;
      var r = root.getBoundingClientRect(); top = r.top + scrollY; span = Math.max(1, r.height - pin.offsetHeight);
      if (opt.measure) opt.measure(W, H);
      read(); cur = target; draw(0);
    }
    function read() { target = clamp((scrollY - top) / span, 0, 1) * n; }
    function draw(dt) {
      var p = cur;
      for (var i = 0; i <= n; i++) {
        var d = p - i, a = Math.abs(d), o = clamp((.44 - a) / .16, 0, 1);
        if (i === 0 && d < 0) o = 1;
        if (i === n && d > 0) o = 1;
        var b = beats[i], on = o > 0;
        if (on !== b._on) { b._on = on; b.classList.toggle('on', on); }
        if (on) { b.style.opacity = o; b.style.transform = reduce ? '' : 'translate3d(0,' + (d * -90).toFixed(1) + 'px,0)'; }
      }
      var now = Math.round(p);
      if (now !== at) { at = now; if (opt.beat) opt.beat(now, beats[now]); }
      opt.draw(p, n, W, H, dt);
    }
    function tick(t) {
      raf = 0;
      var dt = Math.min(64, t - (last || t)); last = t;
      var gap = target - cur;
      cur = reduce || Math.abs(gap) < .0006 ? target : cur + gap * (1 - Math.exp(-dt / 110));
      draw(dt);
      if (seen && (opt.alive || Math.abs(target - cur) > .0006)) raf = requestAnimationFrame(tick); else last = 0;
    }
    function wake() { if (!raf && seen) raf = requestAnimationFrame(tick); }
    addEventListener('scroll', function () { if (!seen) return; read(); wake(); }, { passive: true });
    var rw = 0;
    addEventListener('resize', function () { if (innerWidth === rw && 'ontouchstart' in window) return; rw = innerWidth; measure(); });
    rw = innerWidth;
    new IntersectionObserver(function (e) { seen = e[0].isIntersecting; if (seen) { read(); wake(); } }).observe(root);
    measure();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure);
    addEventListener('load', measure);
  }
  /* Reads a pose from a list of [p, x, y, s, rx, ry, rz] rows. */
  function pose(rows, p) {
    var i = 0; while (i < rows.length - 2 && p > rows[i + 1][0]) i++;
    var a = rows[i], b = rows[i + 1] || a, t = b === a ? 0 : ease(clamp((p - a[0]) / (b[0] - a[0]), 0, 1));
    return a.map(function (v, k) { return mix(v, b[k], t); });
  }
  function place(el, W, H, q) {
    // x, y: where the middle of the phone sits, as a share of the scene.
    var s = q[3], x = W * q[1] - 207.5 * s, y = H * q[2] - 437 * s;
    el.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0) scale(' + s.toFixed(4) + ') translate(207.5px,437px) perspective(1700px) rotateX(' + q[4].toFixed(2) + 'deg) rotateY(' + q[5].toFixed(2) + 'deg) rotateZ(' + q[6].toFixed(2) + 'deg) translate(-207.5px,-437px)';
    // Straight to the shine's own layer. As a variable on the phone, it restyled every element in the preview on every frame.
    var g = el._glint || (el._glint = $('.glint', el)), gx = (q[5] * 5 + 20).toFixed(1);
    if (gx !== el._gx) { el._gx = gx; g.style.transform = 'translate3d(' + gx + '%,0,0)'; }
  }

  /* ---- Snow (gold at New Year). One small canvas per scene, at 1x, only while in view.
     It is drawn in a worker where the browser can, so falling snow never competes with scrolling. ---- */
  function flakes(x, gold) {
    var f = [], W = 0, H = 0, on = false, last = 0, raf = 0;
    function go(t) {
      raf = 0; if (!on) return;
      raf = requestAnimationFrame(go);
      if (t - last < 30) return;
      var dt = Math.min(60, t - last) / 1000; last = t;
      x.clearRect(0, 0, W, H); x.fillStyle = gold ? '#FFD873' : '#fff';
      for (var i = 0; i < f.length; i++) {
        var s = f[i]; s.y += (gold ? 16 : 30) * s.z * dt; s.w += dt * .7; s.x += Math.sin(s.w) * 9 * s.z * dt;
        if (s.y > H + 4) { s.y = -4; s.x = Math.random() * W; }
        x.globalAlpha = gold ? (.35 + .5 * Math.abs(Math.sin(s.w * 1.4))) * s.z : .85 * s.z; x.beginPath(); x.arc(s.x, s.y, (gold ? 1.5 : 2.6) * s.z, 0, 6.29); x.fill();
      }
    }
    return {
      size: function (w, h) { W = x.canvas.width = w; H = x.canvas.height = h; f = []; for (var i = Math.min(90, Math.round(W * H / 11000)); i--;) f.push({ x: Math.random() * W, y: Math.random() * H, z: .35 + Math.random() * .65, w: Math.random() * 6.3 }); },
      run: function (v) { on = v; if (on && !raf) { last = 0; raf = requestAnimationFrame(go); } }
    };
  }
  function snow(c) {
    if (!Season.on || reduce) { c.remove(); return; }
    var gold = Season.phase === 'newyear', api = null, w = 0, h = 0;
    function start() {
      if (c.transferControlToOffscreen && window.Worker) {
        try {
          var src = 'var s;onmessage=function(e){var d=e.data;if(d.c)s=(' + flakes + ')(d.c.getContext("2d"),d.gold);if(d.w)s.size(d.w,d.h);if("on" in d)s.run(d.on)}';
          var wk = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' }))), off = c.transferControlToOffscreen();
          wk.postMessage({ c: off, gold: gold }, [off]);
          return { size: function (a, b) { wk.postMessage({ w: a, h: b }); }, run: function (v) { wk.postMessage({ on: v }); } };
        } catch (e) { /* Blocked: draw it here, unless the canvas has already been handed over. */ if (off) return { size: function () {}, run: function () {} }; }
      }
      return flakes(c.getContext('2d'), gold);
    }
    new ResizeObserver(function (e) {
      var r = e[0].contentRect, a = Math.round(r.width), b = Math.round(r.height);
      // A phone's address bar changes the height a little as you scroll; only a real change starts the snow again.
      if (!a || !b || a === w && Math.abs(b - h) < 120) return;
      w = a; h = b; if (api) api.size(w, h);
    }).observe(c);
    new IntersectionObserver(function (e) {
      var v = e[e.length - 1].isIntersecting;
      if (v && !api) { api = start(); if (w) api.size(w, h); }
      if (api) api.run(v);
    }).observe(c);
  }

  /* ---- Small things ---- */
  function ready() {
    $$('.greet').forEach(function (g) { $('span', g).textContent = Season.greeting; });
    if (Season.on) {
      var bulbs = function (k) {
        var cols = Season.phase === 'newyear' ? ['#FFD873', '#FFE9AE', '#F5B73B', '#FFD873'] : ['#FF4B45', '#FFC53A', '#2FCB80', '#4FB2FF'], s = '';
        for (var i = 0; i < 4; i++) { if (i % 2 !== k) continue; var px = 15 + i * 30, py = 8 + 9 * Math.sin(Math.PI * px / 120); s += '<circle cx="' + px + '" cy="' + (py + 5) + '" r="7" fill="' + cols[i] + '" opacity=".25"/><ellipse cx="' + px + '" cy="' + (py + 5) + '" rx="3.2" ry="4.6" fill="' + cols[i] + '"/>'; }
        return 'url("data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 26"><path d="M0 3Q60 24 120 3" fill="none" stroke="' + (k ? 'none' : 'rgba(60,80,70,.6)') + '" stroke-width="1.4"/>' + s + '</svg>') + '")';
      };
      html.style.setProperty('--garland', bulbs(0)); html.style.setProperty('--garland-b', bulbs(1));
    }
    $$('canvas.snow').forEach(snow);
    beta();
    $$('[data-year]').forEach(function (y) { y.textContent = new Date().getFullYear(); });
    var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }); }, { rootMargin: '0px 0px -10% 0px', threshold: .12 });
    $$('.rise, [data-in]').forEach(function (e) { io.observe(e); });
    // The bar turns dark over the dark sections (data-nav="dark").
    var nav = $('#nav'), dark = [], tone = function () { nav.classList.toggle('dark', dark.length > 0); };
    var dio = new IntersectionObserver(function (es) { es.forEach(function (e) { var i = dark.indexOf(e.target); if (e.isIntersecting && i < 0) dark.push(e.target); else if (!e.isIntersecting && i > -1) dark.splice(i, 1); }); tone(); }, { rootMargin: '-44px 0px ' + (45 - innerHeight) + 'px 0px' });
    $$('[data-nav]').forEach(function (e) { dio.observe(e); });
    // The parcel moves along the order as the section passes by.
    $$('.order').forEach(function (o) { follow(o, function (k) { o.style.setProperty('--k', reduce ? 1 : k.toFixed(3)); }, .82, .34); });
    // Smooth jumps to a section, unless motion is turned down.
    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a[href^="#"]'); if (!a) return;
      var t = document.getElementById(a.getAttribute('href').slice(1)); if (!t) return;
      e.preventDefault(); t.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' }); history.replaceState(null, '', a.getAttribute('href'));
    });
  }
  /* Beta sign-in and What's new sit far down the page, so their scripts load on the way there.
     They load at once for someone coming back from signing in, or heading straight to the section. */
  function beta() {
    var box = $('#beta'), begun = false; if (!box) return;
    function load() {
      if (begun) return; begun = true;
      var next = function () { var b = document.createElement('script'); b.src = '/beta.js'; document.body.appendChild(b); };
      var s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js'; s.onload = s.onerror = next; document.body.appendChild(s);
    }
    var back = /[?&#](code|error|error_description|access_token)=/.test(location.search + location.hash) || /^#(beta|whats-new)/.test(location.hash);
    try { for (var i = 0; i < sessionStorage.length; i++) if (/\.beta\.return$/.test(sessionStorage.key(i))) back = true; } catch (e) { /* storage blocked */ }
    if (back) return load();
    document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('a[href="#beta"], a[href="#whats-new"]')) load(); });
    near(box, load, '2400px 0px');
  }
  /* Calls fn(0..1) as an element travels from `from` to `to` of the window's height. */
  function follow(el, fn, from, to) {
    var on = false, q = 0;
    var run = function () { q = 0; var r = el.getBoundingClientRect(), a = innerHeight * from, b = innerHeight * to; fn(clamp((a - r.top) / (a - b + r.height * .4), 0, 1)); };
    var ask = function () { if (on && !q) q = requestAnimationFrame(run); };
    addEventListener('scroll', ask, { passive: true });
    new IntersectionObserver(function (e) { on = e[0].isIntersecting; ask(); }, { rootMargin: '20% 0px' }).observe(el);
    run();
  }
  window.Flow = { Season: Season, Phone: Phone, Stage: Stage, pose: pose, place: place, follow: follow, near: near, idle: idle, clamp: clamp, mix: mix, ease: ease, reduce: reduce, $: $, $$: $$ };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready); else ready();
})();
