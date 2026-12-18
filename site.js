/* Shared by the three app pages: the season, the pinned scenes, the app previews and small behaviours.
   No libraries. Scene motion follows the current scroll position while a stage is visible. */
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
    var want = null, screens = {};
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
      // Leave unseen previews in the inert template until a beat actually needs them.
      list.forEach(function (s) { screens[s.getAttribute('data-screen')] = s; });
      if (want) api.show(want.name, want.time, want.light);
    }).catch(function () { /* The frame stays; the words beside it still tell the story. */ });
    var api = {
      el: el,
      show: function (name, time, light) {
        var next = screens[name];
        want = { name: name, time: time, light: light };
        if (time && clock.textContent !== time) clock.textContent = time;
        bar.classList.toggle('light', !!light);
        if (!next || next.parentNode === view) return;
        // Only one screen participates in style and layout, also when scrolling back.
        next.classList.add('on');
        view.replaceChildren(next);
      }
    };
    return api;
  }

  /* ---- A pinned scene. Scroll is the clock, even when a swipe skips several beats. ---- */
  function Stage(root, opt) {
    var pin = $('.pin', root), ui = $('.pin-ui', root), beats = $$('.beat', root), n = beats.length - 1;
    var W, H, top, span, seen = false, raf = 0, at = -1, last = -1;
    var tour = $('.chapters, .route', root), start = $('.start-tour', root);
    var stops = $$('button', tour);
    function jump(step) {
      var target = top + span * step / n;
      var adjacent = Math.abs(target - scrollY) <= span / n * 1.25;
      scrollTo({ top: target, behavior: !reduce && adjacent ? 'smooth' : 'auto' });
    }
    start.addEventListener('click', function () { jump(1); });
    stops.forEach(function (button, i) {
      button.addEventListener('click', function () { jump(i + 1); });
    });
    function measure() {
      W = pin.clientWidth; H = ui.clientHeight;
      var r = root.getBoundingClientRect();
      top = r.top + scrollY; span = Math.max(1, r.height - pin.offsetHeight);
      // Size the phone for the longest caption, then take inactive steps out of layout.
      root.classList.add('measuring');
      if (opt.measure) opt.measure(W, H);
      root.classList.remove('measuring');
      last = -1;
      draw();
    }
    function draw() {
      var p = clamp((scrollY - top) / span, 0, 1) * n, now = Math.round(p);
      // Use still poses for reduced motion, with the same screens and captions.
      if (reduce) p = now;
      if (p === last) return;
      last = p;
      var b = beats[now];
      if (now !== at) {
        var entering = document.activeElement === start, leaving = tour.contains(document.activeElement);
        tour.hidden = now === 0;
        stops.forEach(function (button, i) {
          if (i + 1 === now) button.setAttribute('aria-current', 'step');
          else button.removeAttribute('aria-current');
          button.classList.toggle('past', i + 1 < now);
        });
        if (at >= 0) beats[at].classList.remove('on');
        b.classList.add('on');
        if (entering && now) stops[now - 1].focus({ preventScroll: true });
        if (leaving && !now) start.focus({ preventScroll: true });
        at = now;
        if (opt.beat) opt.beat(now, b);
      }
      // Keep a readable caption even when scrolling stops exactly between beats.
      var d = p - now;
      b.style.opacity = 1 - .18 * ease(clamp((Math.abs(d) - .32) / .18, 0, 1));
      if (!reduce) b.style.transform = 'translate3d(0,' + (d * -20).toFixed(1) + 'px,0)';
      opt.draw(p, n, W, H);
    }
    function frame() { raf = 0; if (seen) draw(); }
    function wake() { if (seen && !raf) raf = requestAnimationFrame(frame); }
    addEventListener('scroll', wake, { passive: true });
    // Observe the actual viewport units, so mobile browser chrome doesn't force a relayout.
    var size = new ResizeObserver(measure);
    size.observe(ui); size.observe(root);
    new IntersectionObserver(function (entries) {
      seen = entries[entries.length - 1].isIntersecting;
      wake();
    }).observe(pin);
    measure();
    if (document.fonts) document.fonts.ready.then(measure);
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

  /* ---- Snow (gold at New Year). One pixel-budgeted canvas per visible scene.
     Use a worker for the animation where available. ---- */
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
      size: function (w, h) {
        // Keep positions in CSS pixels, even when a large display uses a smaller bitmap.
        var scale = Math.min(1, Math.sqrt(480000 / (w * h)));
        x.canvas.width = Math.round(w * scale); x.canvas.height = Math.round(h * scale);
        x.setTransform(x.canvas.width / w, 0, 0, x.canvas.height / h, 0, 0);
        W = w; H = h; f = [];
        for (var i = Math.min(90, Math.round(W * H / 11000)); i--;) {
          f.push({ x: Math.random() * W, y: Math.random() * H, z: .35 + Math.random() * .65, w: Math.random() * 6.3 });
        }
      },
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
    var visible = false;
    function sync() {
      var active = visible && !document.hidden;
      if (active && !api) { api = start(); if (w) api.size(w, h); }
      if (api) api.run(active);
    }
    new IntersectionObserver(function (e) { visible = e[e.length - 1].isIntersecting; sync(); }).observe(c);
    document.addEventListener('visibilitychange', sync);
  }

  function navigation() {
    var nav = $('#nav'), button = $('.menu', nav), links = $$('.nav-links a', nav);
    var small = matchMedia('(max-width: 1040px)');
    function expand(open) { button.setAttribute('aria-expanded', open); }
    button.hidden = false;
    button.addEventListener('click', function () { expand(button.getAttribute('aria-expanded') !== 'true'); });
    document.addEventListener('click', function (e) { if (!button.contains(e.target)) expand(false); });
    document.addEventListener('focusin', function (e) { if (!nav.contains(e.target)) expand(false); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && button.getAttribute('aria-expanded') === 'true') {
        expand(false); button.focus();
      }
    });
    // Rebuild both observation bands after rotation. Their pixel margins depend on viewport height.
    var tone, active, height, compact;
    function observe() {
      if (compact === small.matches && Math.abs(height - innerHeight) < 80) return;
      height = innerHeight;
      if (compact !== small.matches) expand(false);
      compact = small.matches;
      if (tone) { tone.disconnect(); active.disconnect(); }
      function band(y) { return { rootMargin: -y + 'px 0px ' + (y + 1 - height) + 'px 0px' }; }
      var dark = new Set();
      tone = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) { if (e.isIntersecting) dark.add(e.target); else dark.delete(e.target); });
        nav.classList.toggle('dark', dark.size > 0);
      }, band(44));
      $$('[data-nav]').forEach(function (el) { tone.observe(el); });
      active = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          var a = $('.nav-links a[href="#' + e.target.id + '"]', nav);
          if (e.isIntersecting) a.setAttribute('aria-current', 'location');
          else a.removeAttribute('aria-current');
        });
      }, band(Math.round(height * .32)));
      links.forEach(function (a) { active.observe($(a.hash)); });
    }
    observe();
    addEventListener('resize', observe);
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
    navigation();
    // The parcel moves along the order as the section passes by.
    $$('.order').forEach(function (o) {
      var line = $('.parcel-line', o), parcel = $('.pc', o), stops = $$('.stop', o);
      follow(o, function (k) {
        var progress = reduce ? 1 : k.toFixed(3);
        line.style.setProperty('--k', progress);
        parcel.style.setProperty('--k', progress);
        stops.forEach(function (el, i) { el.classList.toggle('reached', progress >= i / (stops.length - 1)); });
      }, .82, .34);
    });
    // Smooth jumps to a section, unless motion is turned down.
    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a[href^="#"]'); if (!a) return;
      var t = document.getElementById(a.getAttribute('href').slice(1)); if (!t) return;
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.defaultPrevented) return;
      e.preventDefault();
      // Don't run through a whole pinned animation to reach the form or footer.
      var far = Math.abs(t.getBoundingClientRect().top) > innerHeight * 2;
      t.scrollIntoView({ behavior: reduce || far ? 'auto' : 'smooth' });
      if (!t.hasAttribute('tabindex')) t.setAttribute('tabindex', '-1');
      t.focus({ preventScroll: true });
      history.replaceState(null, '', a.hash);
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
    addEventListener('resize', ask);
    run();
  }
  window.Flow = { Season: Season, Phone: Phone, Stage: Stage, pose: pose, place: place, follow: follow, near: near, idle: idle, clamp: clamp, mix: mix, ease: ease, reduce: reduce, $: $, $$: $$ };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready); else ready();
})();
