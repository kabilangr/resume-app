/* State machine, HTML twins, filters, kinetic type, grid toy and fold. Works with or without WebGL.
   Any failure leaves the static page intact.

   Port of the classic <script> in docs/site-build/redesign-b2/index.html (B2 lines 751-1525).
   The logic is unchanged. Only the plumbing differs:
   - it runs inside startPosterUI(), which returns a cleanup function;
   - every listener goes through on(), which passes { signal } from one AbortController and also records
     the listener so cleanup can remove it explicitly (backstop for engines that ignore `signal`);
   - timeouts, rAFs, observers and the WAAPI marquee are tracked and cancelled in cleanup;
   - async continuations (fonts, clipboard) are no-ops once cleanup has run;
   - cleanup restores what the script added to the DOM (html classes, the kinetic h1, footer padding,
     rulers and grid, is-linked and other transient classes) and deletes window.__posterUI.
   Calling start, cleanup and start again gives the same DOM as calling start once. */

var TRACKED_HTML_CLASSES = ['has-ink', 'hs-anim', 'is-still', 'is-folded'];

export function startPosterUI() {
  var doc = document, html = doc.documentElement;

  /* ---------- lifecycle plumbing ---------- */
  var dead = false;
  var ac = typeof AbortController === 'function' ? new AbortController() : null;
  var bound = [], timers = {}, rafs = {}, observers = [], anims = [];
  var htmlClassSnap = {};
  TRACKED_HTML_CLASSES.forEach(function (c) { htmlClassSnap[c] = html.classList.contains(c); });
  var h1Snaps = [];
  function on(target, type, fn, opts) {
    var o = { signal: ac ? ac.signal : undefined };
    if (opts && opts.passive) o.passive = true;
    target.addEventListener(type, fn, o);
    bound.push([target, type, fn]);
  }
  function later(fn, ms) {
    if (dead) return 0;
    var id = window.setTimeout(function () { delete timers[id]; if (!dead) fn(); }, ms);
    timers[id] = 1;
    return id;
  }
  function unlater(id) { window.clearTimeout(id); delete timers[id]; }
  function frame(fn) {
    if (dead) return 0;
    var id = window.requestAnimationFrame(function (t) { delete rafs[id]; if (!dead) fn(t); });
    rafs[id] = 1;
    return id;
  }
  function observe(o) { observers.push(o); return o; }

  /* Variables that cleanup reads. B2 declares them inside the try; here they are hoisted so cleanup
     works even if the setup threw halfway. */
  var stage, caption, gridLabel, overlay, gridBar, rulerLayer, rulers = [], plateBtn, navInk, footEl;
  var mags = [], copyBtns = [], footAnim = null, KIN = [], stageHiddenSnap = null, api = null;
  var evalTimer = 0, tapTimer = 0, ctaTimer = 0, rt = 0;
  var scrollRaf = 0, kinRaf = 0, inkRaf = 0, magRaf = 0, padRaf = 0;

  try {
    var $ = function (s, r) { return (r || doc).querySelector(s); };
    var $$ = function (s, r) { return Array.prototype.slice.call((r || doc).querySelectorAll(s)); };
    stage = $('#stage'); caption = $('#stage-caption');
    var tools = $('.stage-tools');
    if (stage) stageHiddenSnap = stage.hidden;
    var pauseBtn = $('#pause'), pauseLabel = $('#pause .btn-label');
    var gridBtn = $('#grid-btn'), foldBtn = $('#fold-btn');
    gridLabel = $('#grid-btn .btn-label');
    var showAll = $('#skills-all'), count = $('#count');
    var contactCta = $('#contact-cta'), valamLink = $('#valam-link'), featured = $('.featured');
    var sections = $$('[data-section]'), secByName = {};
    sections.forEach(function (s) { secByName[s.getAttribute('data-section')] = s; });
    var groupBtns = $$('.group-btn'), entryBtns = $$('.entry-btn'), filterBtns = $$('.filter'), rows = $$('.project');
    var navLinks = $$('.brand, .nav-links a'), targetLinks = $$('a[data-target]');
    var hoverMq = window.matchMedia('(hover: hover)'), fineMq = window.matchMedia('(hover: hover) and (pointer: fine)');
    var rmq = window.matchMedia('(prefers-reduced-motion: reduce)'), smallMq = window.matchMedia('(max-width: 1023px)');
    var STILL_CAPTION = 'Portrait of Kabilan GR on a hanging poster.';
    var STOPS = ['softsuave', 'altradimension', 'zoho', 'fountain-hills', 'xpulsar'];
    var FLAG_IDS = groupBtns.map(function (b) { return b.getAttribute('data-flag'); });
    var FILTER_LABEL = { all: 'All', web: 'Web', mobile: 'Mobile', ai: 'AI', crm: 'CRM' };

    var emit = function (name, detail) { try { doc.dispatchEvent(new CustomEvent(name, { detail: detail })); } catch (e) {} };
    var groupBtn = function (id) { return $('.group-btn[data-flag="' + id + '"]'); };
    var flagRow = function (id) { return $('.skill-row[data-flag="' + id + '"]'); };
    var entryBtn = function (id) { return $('.entry-btn[data-stop="' + id + '"]'); };
    var entryLi = function (id) { return $('.entry[data-stop="' + id + '"]'); };
    var projectRow = function (id) { return $('.project[data-poster="' + id + '"]'); };
    var matches = function (row, f) { return f === 'All' || row.getAttribute('data-cats').split(' ').indexOf(f) >= 0; };
    var pressedOf = function (list, attr) {
      for (var i = 0; i < list.length; i++) if (list[i].getAttribute('aria-pressed') === 'true') return list[i].getAttribute(attr);
      return null;
    };
    var currentFilter = function () { return pressedOf(filterBtns, 'data-filter') || 'All'; };

    var captionFor = function (name) {
      var p = String(name).split(':'), b = p[0], sub = p[1];
      if (b === 'hero') return 'Portrait of Kabilan GR, screen-printed on a hanging cloth. Drag the cloth or click for a ripple.';
      if (b === 'about') return 'The poster turns over to its printed back: 6+ years, 5 companies, Web, Android, iOS and Desktop.';
      if (b === 'skills') {
        if (sub && flagRow(sub)) {
          var row = flagRow(sub);
          return row.querySelector('.group-title').textContent + ' flag raised: ' + row.querySelectorAll('.tags li').length + ' skills.';
        }
        return 'Eight flags, one per skill group. Choose a flag or a group to raise it.';
      }
      if (b === 'work') {
        if (sub && entryLi(sub)) {
          var li = entryLi(sub);
          return 'Ribbon at ' + li.getAttribute('data-company') + ', ' + li.querySelector('.dates-text').textContent + '.';
        }
        return 'Ribbon of five companies from SoftSuave in 2020 to Xpulsar now. Drag it sideways.';
      }
      if (b === 'projects') {
        if (sub === 'valam') return 'Valam poster up close: No backend, No account, No analytics.';
        if (sub && sub !== 'all' && FILTER_LABEL[sub]) {
          var n = rows.filter(function (r) { return matches(r, FILTER_LABEL[sub]); }).length;
          return n + ' of 6 project posters hanging for ' + FILTER_LABEL[sub] + ', plus Valam.';
        }
        return 'Seven posters: Valam and six projects.';
      }
      if (b === 'contact') return 'Portrait poster with a printed band: Message me on LinkedIn, linkedin.com/in/kabilan-gr-9749631b5.';
      return STILL_CAPTION;
    };
    var setCaption = function (t) { caption.textContent = t; caption.setAttribute('title', t); };

    /* ---------- links (is-linked from several sources) ---------- */
    var linkSrc = {};
    var setLink = function (src, el) {
      var prev = linkSrc[src] || null;
      linkSrc[src] = el || null;
      var els = [];
      Object.keys(linkSrc).forEach(function (k) { if (linkSrc[k] && els.indexOf(linkSrc[k]) < 0) els.push(linkSrc[k]); });
      if (prev && els.indexOf(prev) < 0) prev.classList.remove('is-linked');
      els.forEach(function (e) { e.classList.add('is-linked'); });
    };

    /* ---------- state ---------- */
    var current = null, lockUntil = 0;
    var isLive = function () { return stage.classList.contains('is-live'); };
    var setState = function (name, source) {
      if (name === current) return;
      var prev = current;
      current = name;
      stage.setAttribute('data-board-state', name);
      if (isLive()) setCaption(captionFor(name));
      var b = name.split(':')[0];
      navLinks.forEach(function (a) {
        var t = a.getAttribute('data-target');
        if ((t === 'top' ? 'hero' : t) === b) a.setAttribute('aria-current', 'true');
        else a.removeAttribute('aria-current');
      });
      if (b !== 'work') { setLink('settle', null); setLink('auto', null); }
      if (b !== 'projects') { setHighlight(null, true); }
      emit('posterstate', { name: name, prev: prev, source: source });
      if (source !== 'scroll') lockUntil = window.performance.now() + 900;
      try { inkTo(b); } catch (e) {}
    };
    var derive = function (section) {
      if (section === 'skills') { var g = pressedOf(groupBtns, 'data-flag'); return g ? 'skills:' + g : 'skills'; }
      if (section === 'work') { var e = pressedOf(entryBtns, 'data-stop'); return e ? 'work:' + e : 'work'; }
      if (section === 'projects') {
        if (featured.contains(doc.activeElement)) return 'projects:valam';
        return 'projects:' + currentFilter().toLowerCase();
      }
      return section;
    };

    /* ---------- motion mode ---------- */
    var paused = false, playOverride = false;
    var store = function () { try { return window.localStorage; } catch (e) { return null; } };
    var sget = function (k) { try { var s = store(); return s ? s.getItem(k) : null; } catch (e) { return null; } };
    var sset = function (k, v) { try { var s = store(); if (!s) return; if (v) s.setItem(k, v); else s.removeItem(k); } catch (e) {} };
    var mv = sget('ks-b2-motion');
    if (mv === 'paused') paused = true; else if (mv === 'play') playOverride = true;
    var mode = function () { var rm = rmq.matches; return ((!rm && !paused) || (rm && playOverride)) ? 'full' : 'still'; };
    var applyMode = function () {
      var m = mode();
      html.classList.toggle('is-still', m === 'still');
      pauseLabel.textContent = m === 'full' ? 'Pause motion' : 'Play motion';
      if (m === 'still') { kinReset(); kinWave = null; magReset(); }
      emit('postermotion', { mode: m });
      try { footMq(); inkTo(base(), true); } catch (e) {}
    };
    on(pauseBtn, 'click', function () {
      if (rmq.matches) playOverride = !playOverride; else paused = !paused;
      sset('ks-b2-motion', rmq.matches ? (playOverride ? 'play' : '') : (paused ? 'paused' : ''));
      applyMode();
    });
    if (rmq.addEventListener) on(rmq, 'change', applyMode);

    /* ---------- skills ---------- */
    var pressGroup = function (id, source) {
      groupBtns.forEach(function (b) {
        var on = b.getAttribute('data-flag') === id;
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        b.closest('.skill-row').classList.toggle('is-selected', on);
      });
      showAll.disabled = !id;
      setState(id ? 'skills:' + id : 'skills', source);
    };
    groupBtns.forEach(function (b) {
      on(b, 'click', function () {
        pressGroup(b.getAttribute('aria-pressed') === 'true' ? null : b.getAttribute('data-flag'), 'control');
      });
    });
    on(showAll, 'click', function () {
      var was = pressedOf(groupBtns, 'data-flag');
      pressGroup(null, 'control');
      var back = was ? groupBtn(was) : groupBtns[0];
      if (back) back.focus({ preventScroll: true });
    });

    /* ---------- work ---------- */
    var pressEntry = function (id, source) {
      entryBtns.forEach(function (b) {
        var on = b.getAttribute('data-stop') === id;
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        b.closest('.entry').classList.toggle('is-selected', on);
      });
      if (!id || source !== 'drag') setLink('settle', null);
      setState(id ? 'work:' + id : 'work', source);
    };
    entryBtns.forEach(function (b) {
      on(b, 'click', function () {
        pressEntry(b.getAttribute('aria-pressed') === 'true' ? null : b.getAttribute('data-stop'), 'control');
      });
    });

    /* ---------- projects ---------- */
    var hiId = null;
    var setHighlight = function (id, silent) {
      hiId = id;
      setLink('hi', id && id !== 'valam' ? projectRow(id) : null);
      if (!silent) emit('posterhighlight', { id: id });
    };
    var hangingIds = function () {
      var f = currentFilter();
      return rows.filter(function (r) { return matches(r, f); }).map(function (r) { return r.getAttribute('data-poster'); });
    };
    var setFilter = function (f, source) {
      var n = 0;
      filterBtns.forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-filter') === f ? 'true' : 'false'); });
      rows.forEach(function (r) {
        var show = matches(r, f), was = r.hidden;
        r.hidden = !show;
        if (show) {
          n++;
          if (was && mode() === 'full') { r.classList.remove('fade-in'); void r.offsetWidth; r.classList.add('fade-in'); }
        }
      });
      count.textContent = 'Showing ' + n + ' of ' + rows.length + ' projects';
      if (hiId && hiId !== 'valam' && hangingIds().indexOf(hiId) < 0) setHighlight(null);
      var name = 'projects:' + f.toLowerCase();
      setState(name, source);
    };
    filterBtns.forEach(function (b) { on(b, 'click', function () { setFilter(b.getAttribute('data-filter'), 'control'); }); });
    rows.forEach(function (r) { on(r, 'animationend', function () { r.classList.remove('fade-in'); }); });

    /* ---------- nav, focus, Esc ---------- */
    targetLinks.forEach(function (a) {
      on(a, 'click', function () {
        var t = a.getAttribute('data-target');
        setState(derive(t === 'top' ? 'hero' : t), 'nav');
      });
    });
    sections.forEach(function (s) {
      on(s, 'focusin', function () { setState(derive(s.getAttribute('data-section')), 'focus'); });
    });

    /* ---------- stage keys and tools ---------- */
    var base = function () { return (current || 'hero').split(':')[0]; };
    var step = function (dir) {
      var b = base(), i, id;
      emit('posteruser', {});
      if (b === 'skills') {
        id = pressedOf(groupBtns, 'data-flag'); i = FLAG_IDS.indexOf(id);
        i = i < 0 ? (dir > 0 ? 0 : FLAG_IDS.length - 1) : (i + dir + FLAG_IDS.length) % FLAG_IDS.length;
        pressGroup(FLAG_IDS[i], 'key');
      } else if (b === 'work') {
        id = pressedOf(entryBtns, 'data-stop'); i = STOPS.indexOf(id);
        i = i < 0 ? (dir > 0 ? 0 : STOPS.length - 1) : (i + dir + STOPS.length) % STOPS.length;
        pressEntry(STOPS[i], 'key');
      } else if (b === 'projects') {
        var list = ['valam'].concat(hangingIds());
        i = list.indexOf(hiId);
        i = i < 0 ? (dir > 0 ? 0 : list.length - 1) : (i + dir + list.length) % list.length;
        setHighlight(list[i]);
        if (list[i] === 'valam') setState('projects:valam', 'key');
        else setState('projects:' + currentFilter().toLowerCase(), 'key');
      } else {
        emit('posterripple', { where: dir < 0 ? 'left' : 'right' });
      }
    };
    var ripple = function () { emit('posteruser', {}); emit('posterripple', { where: 'centre', hi: hiId }); };
    var clearSel = function (home) {
      var b = base();
      if (b === 'skills') pressGroup(null, 'key');
      else if (b === 'work') { pressEntry(null, 'key'); if (home) emit('posterhome', {}); }
      else if (b === 'projects') { setHighlight(null); setState('projects:' + currentFilter().toLowerCase(), 'key'); }
    };
    on(stage, 'keydown', function (e) {
      if (e.target !== stage) return;
      var k = e.key;
      if (k === 'ArrowLeft' || k === 'ArrowRight') step(k === 'ArrowRight' ? 1 : -1);
      else if (k === 'Enter' || k === ' ' || k === 'Spacebar') ripple();
      else if (k === 'Home') clearSel(true);
      else if ((k === 'Escape' || k === 'Esc') && !gridOn) clearSel(false);
      else return;
      e.preventDefault();
    });
    $$('.stage-tools .tool').forEach(function (btn) {
      on(btn, 'click', function () {
        var t = btn.getAttribute('data-tool');
        if (t === 'prev') step(-1); else if (t === 'next') step(1); else ripple();
      });
    });

    /* ---------- scroll tracking: IntersectionObserver plus rects, scrollY is never read ---------- */
    var stageCol = $('.stage-col'), navTop = $('.nav-top'), navEl = $('.nav');
    /* Bottom of the sticky band that hides content: the nav, plus the stage strip on T and P,
       but only while the strip is actually stuck under the nav (not while it sits below the hero). */
    var coveredBottom = function () {
      try {
        if (smallMq.matches) {
          var nb = navTop.getBoundingClientRect().bottom, sr = stageCol.getBoundingClientRect();
          return sr.top <= nb + 1 ? Math.max(nb, sr.bottom) : nb;
        }
        return navEl.getBoundingClientRect().bottom;
      } catch (e) { return 0; }
    };
    if ('IntersectionObserver' in window) {
      var rects = {}, thresholds = [];
      for (var ti = 0; ti <= 20; ti++) thresholds.push(ti / 20);
      var evaluate = function () {
        var now = window.performance.now();
        if (now < lockUntil) {
          unlater(evalTimer);
          evalTimer = later(evaluate, lockUntil - now + 20);
          return;
        }
        var cover = coveredBottom(), visible = {}, best = null, bestH = 0;
        sections.forEach(function (sec) {
          var k = sec.getAttribute('data-section'), r = rects[k];
          var h = r ? Math.max(0, r.bottom - Math.max(r.top, cover)) : 0;
          visible[k] = h;
          if (h > bestH) { bestH = h; best = k; }
        });
        if (!best) {
          /* Nothing is visible below the sticky band: if the hero is still on screen, the page is at the top. */
          var hr = rects.hero;
          if (hr && hr.bottom > 0) best = 'hero'; else return;
          bestH = Infinity;
        }
        var b = base();
        if (best === b) return;
        if (bestH - (visible[b] || 0) < 48) return;
        setState(derive(best), 'scroll');
      };
      var io = observe(new IntersectionObserver(function (entries) {
        if (dead) return;
        entries.forEach(function (en) {
          var r = en.intersectionRect;
          rects[en.target.getAttribute('data-section')] = en.isIntersecting ? { top: r.top, bottom: r.bottom } : null;
        });
        evaluate();
      }, { threshold: thresholds }));
      sections.forEach(function (sec) { io.observe(sec); });
      /* Tall sections keep a constant ratio while they fill the view, so refresh their rects on scroll.
         In a frame sized to its content no scroll event fires here and the observer rects are used as they are. */
      on(window, 'scroll', function () {
        var now = window.performance.now();
        if (now < lockUntil) lockUntil = Math.max(lockUntil, now + 200);
        if (scrollRaf) return;
        scrollRaf = frame(function () {
          scrollRaf = 0;
          var vh = window.innerHeight;
          sections.forEach(function (sec) {
            var k = sec.getAttribute('data-section');
            if (!rects[k]) return;
            var r = sec.getBoundingClientRect(), t = Math.max(0, r.top), bt = Math.min(vh, r.bottom);
            rects[k] = bt > t ? { top: t, bottom: bt } : null;
          });
          evaluate();
        });
      }, { passive: true });
    }

    /* ---------- HTML to cloth previews ---------- */
    var preview = function (key, ids) { emit('posterpreview', { key: key, ids: ids }); };
    var hoverable = function (e) { return hoverMq.matches && e.pointerType !== 'touch'; };
    var bindPreview = function (el, key, ids, focusEl) {
      on(el, 'pointerenter', function (e) { if (hoverable(e)) preview('h:' + key, ids); });
      on(el, 'pointerleave', function () { preview('h:' + key, null); });
      if (focusEl) {
        on(focusEl, 'focus', function () { preview('f:' + key, ids); });
        on(focusEl, 'blur', function () { preview('f:' + key, null); });
      }
    };
    $$('.skill-row').forEach(function (r) { var id = r.getAttribute('data-flag'); bindPreview(r, 'flag-' + id, ['flag:' + id], r.querySelector('.group-btn')); });
    $$('.entry').forEach(function (li) { var id = li.getAttribute('data-stop'); bindPreview(li, 'stop-' + id, ['stop:' + id], li.querySelector('.entry-btn')); });
    rows.forEach(function (r) { var id = r.getAttribute('data-poster'); bindPreview(r, 'poster-' + id, ['poster:' + id]); });
    on(featured, 'pointerenter', function (e) { if (hoverable(e)) emit('posterripple', { where: 'valam' }); });
    on(featured, 'focusin', function (e) {
      if (!e.relatedTarget || !featured.contains(e.relatedTarget)) emit('posterripple', { where: 'valam' });
      setState('projects:valam', 'focus');
    });
    on(contactCta, 'pointerenter', function (e) { if (hoverable(e)) emit('posterripple', { where: 'band' }); });
    on(contactCta, 'focus', function () { emit('posterripple', { where: 'band' }); });
    var heroCta = $('#hero-cta');
    if (heroCta) on(heroCta, 'pointerenter', function (e) { if (hoverable(e)) emit('posterripple', { where: 'hero-bottom' }); });

    /* ---------- cloth to HTML ---------- */
    var twinOf = function (pickId) {
      if (!pickId) return null;
      var p = pickId.split(':');
      if (p[0] === 'flag') return flagRow(p[1]);
      if (p[0] === 'poster') return p[1] === 'valam' ? featured : projectRow(p[1]);
      return null;
    };
    var scrollOpts = function () { return { block: 'nearest', behavior: mode() === 'still' ? 'auto' : 'smooth' }; };
    var pick = function (pickId) {
      if (!pickId) return;
      var p = pickId.split(':');
      if (p[0] === 'flag') {
        var b = groupBtn(p[1]);
        if (!b) return;
        pressGroup(b.getAttribute('aria-pressed') === 'true' ? null : p[1], 'chip');
        b.focus({ preventScroll: true });
        flagRow(p[1]).scrollIntoView(scrollOpts());
      } else if (p[0] === 'poster' && p[1] === 'valam') {
        setState('projects:valam', 'chip');
        valamLink.focus({ preventScroll: true });
        valamLink.scrollIntoView(scrollOpts());
      } else if (p[0] === 'poster') {
        var r = projectRow(p[1]);
        if (!r) return;
        unlater(tapTimer);
        setLink('tap', r);
        tapTimer = later(function () { setLink('tap', null); }, 1600);
        r.scrollIntoView({ block: 'nearest', behavior: scrollOpts().behavior });
      }
    };
    var settleStop = function (id) {
      var b = entryBtn(id);
      if (!b) return;
      if (b.getAttribute('aria-pressed') !== 'true') pressEntry(id, 'drag');
      setLink('settle', entryLi(id));
    };
    var onLive = function (isOn) {
      setCaption(isOn ? captionFor(current || 'hero') : STILL_CAPTION);
      tools.hidden = !isOn;
      if (plateBtn) { plateBtn.hidden = !isOn; if (!isOn && plateOn) setPlate(false); }
    };

    /* ---------- fold (T and P) ---------- */
    var folded = sget('ks-b2-fold') === '1';
    var applyFold = function () {
      var isOn = folded && smallMq.matches;
      html.classList.toggle('is-folded', folded);
      stage.hidden = isOn;
      foldBtn.textContent = folded ? 'Unfold poster' : 'Fold poster';
      emit('posterfold', { folded: isOn });
    };
    on(foldBtn, 'click', function () {
      folded = !folded;
      sset('ks-b2-fold', folded ? '1' : '');
      applyFold();
    });
    if (smallMq.addEventListener) on(smallMq, 'change', applyFold);

    /* ---------- kinetic headline weight ---------- */
    var kinPtr = null, kinDirty = true, kinLast = 0;
    var kinReset = function () {
      KIN.forEach(function (k) { k.letters.forEach(function (l, i) { l.style.fontWeight = ''; k.w[i] = k.rest; }); });
    };
    var el = function (tag, cls, text) { var e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    var splitKin = function (h, rest) {
      var text = h.textContent.replace(/\s+/g, ' ').trim();
      var vis = el('span', 'kin-vis'), letters = [], words = [];
      vis.setAttribute('aria-hidden', 'true');
      text.split(' ').forEach(function (word, wi) {
        if (wi) vis.appendChild(doc.createTextNode(' '));
        var w = el('span', 'w');
        Array.from(word).forEach(function (ch) { var l = el('span', 'l', ch); w.appendChild(l); letters.push(l); });
        vis.appendChild(w); words.push(w);
      });
      h.textContent = '';
      h.appendChild(el('span', 'sr-only', text));
      h.appendChild(vis);
      return { h: h, rest: rest, text: text, vis: vis, words: words, letters: letters, w: letters.map(function () { return rest; }), c: [], rect: null };
    };
    var unsplit = function (k) { k.h.textContent = k.text; k.h.style.blockSize = ''; k.h.style.contain = ''; k.h.classList.remove('is-locked'); };
    var lockKin = function (k) {
      var h = k.h;
      h.style.blockSize = ''; h.style.contain = ''; h.classList.remove('is-locked');
      $$('br', k.vis).forEach(function (br) { br.parentNode.replaceChild(doc.createTextNode(' '), br); });
      k.letters.forEach(function (l) { l.style.fontWeight = '900'; });
      var h9 = h.getBoundingClientRect().height;
      var tops = k.words.map(function (w) { return w.offsetTop; });
      k.letters.forEach(function (l) { l.style.fontWeight = ''; });
      var hr = h.getBoundingClientRect().height;
      if (Math.abs(h9 - hr) > 1.5) { unsplit(k); return false; }
      for (var i = 1; i < k.words.length; i++) {
        if (tops[i] > tops[i - 1] + 2) {
          var sp = k.words[i].previousSibling;
          if (sp && sp.nodeType === 3) sp.parentNode.replaceChild(doc.createElement('br'), sp);
        }
      }
      h.classList.add('is-locked');
      h.style.blockSize = Math.ceil(Math.max(h9, hr)) + 'px';
      h.style.contain = 'layout';
      k.w = k.letters.map(function () { return k.rest; });
      kinDirty = true;
      return true;
    };
    var kinCache = function () {
      KIN.forEach(function (k) {
        k.rect = k.h.getBoundingClientRect();
        k.c = k.letters.map(function (l) { var r = l.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
      });
      kinDirty = false;
    };
    var bez = function (x1, y1, x2, y2) {
      return function (x) {
        if (x <= 0) return 0; if (x >= 1) return 1;
        var t = x;
        for (var i = 0; i < 8; i++) {
          var cx = 3 * x1 * t * (1 - t) * (1 - t) + 3 * x2 * t * t * (1 - t) + t * t * t - x;
          var dx = 3 * x1 * (1 - t) * (1 - t) + 6 * (x2 - x1) * t * (1 - t) + 3 * (1 - x2) * t * t;
          if (Math.abs(cx) < 1e-5 || !dx) break;
          t = Math.max(0, Math.min(1, t - cx / dx));
        }
        return 3 * y1 * t * (1 - t) * (1 - t) + 3 * y2 * t * t * (1 - t) + t * t * t;
      };
    };
    var easeUp = bez(0.2, 0, 0, 1), easeDown = bez(0.4, 0, 0.2, 1);
    var kinWave = null;
    var waveW = function (i, now) {
      if (!kinWave) return null;
      var e = now - kinWave.t0 - 45 * i;
      if (e < 0) return 700;
      if (e < 200) return 700 + 200 * easeUp(e / 200);
      if (e < 520) return 900 - 200 * easeDown((e - 200) / 320);
      return null;
    };
    var kinActive = function () { return KIN.length && mode() === 'full' && (kinWave || fineMq.matches); };
    var kinKick = function () { if (!kinRaf && kinActive()) { kinLast = 0; kinRaf = frame(kinFrame); } };
    var smooth = function (a, b, x) { var t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    var kinFrame = function (t) {
      kinRaf = 0;
      if (!kinActive()) { kinReset(); return; }
      var dt = kinLast ? Math.min(0.05, (t - kinLast) / 1000) : 1 / 60;
      kinLast = t;
      if (kinDirty) kinCache();
      var a = 1 - Math.exp(-dt / 0.09), busy = false, now = window.performance.now(), waving = false;
      var swell = fineMq.matches;
      KIN.forEach(function (k) {
        var r = k.rect, near = swell && kinPtr && kinPtr[0] > r.left - 220 && kinPtr[0] < r.right + 220 && kinPtr[1] > r.top - 220 && kinPtr[1] < r.bottom + 220;
        k.letters.forEach(function (l, i) {
          var tgt = k.rest;
          if (near) {
            var d = Math.hypot(kinPtr[0] - k.c[i][0], kinPtr[1] - k.c[i][1]);
            tgt = k.rest + (900 - k.rest) * Math.pow(1 - smooth(0, 220, d), 1.5);
          }
          var w = k.w[i], ww = waveW(i, now);
          if (ww !== null) { w = Math.max(ww, tgt); waving = true; }
          else if (Math.abs(tgt - w) <= 0.5) w = tgt; else { w += (tgt - w) * a; busy = true; }
          if (Math.round(w) !== Math.round(k.w[i]) || w === tgt) l.style.fontWeight = w === k.rest ? '' : String(Math.round(w));
          k.w[i] = w;
        });
      });
      if (kinWave && !waving) kinWave = null;
      if (busy || waving) kinRaf = frame(kinFrame);
    };
    var relock = function () { kinReset(); KIN = KIN.filter(lockKin); kinDirty = true; };
    var setupKinetic = function () {
      $$('h1').forEach(function (h) {
        /* Snapshot before the split, so cleanup can put the original heading back. */
        h1Snaps.push({ h: h, inner: h.innerHTML, cls: h.getAttribute('class'), style: h.getAttribute('style') });
        h.classList.add('kin');
        var k = splitKin(h, 700);
        if (lockKin(k)) KIN.push(k);
      });
      on(doc, 'pointermove', function (e) {
        if (e.pointerType === 'touch' || !fineMq.matches) return;
        kinPtr = [e.clientX, e.clientY];
        kinKick();
      }, { passive: true });
      on(window, 'scroll', function () { kinDirty = true; if (kinPtr) kinKick(); }, { passive: true });
      on(window, 'resize', function () {
        unlater(rt);
        rt = later(relock, 150);
      });
      if (doc.fonts && doc.fonts.load) {
        var waited = window.performance.now();
        Promise.race([
          doc.fonts.load('900 100px "Big Shoulders Display"').then(function () { return 'ok'; }),
          new Promise(function (r) { later(function () { r('late'); }, Math.max(0, 1200 - waited)); })
        ]).then(function (res) {
          if (dead) return;
          relock();
          if (res === 'ok' && mode() === 'full' && KIN.length) { kinWave = { t0: window.performance.now() + 120 }; kinKick(); }
        }).catch(function () {});
      }
      if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(function () { if (dead) return; if (!kinWave) relock(); else kinDirty = true; }).catch(function () {});
    };

    /* ---------- grid-reveal toy ---------- */
    var gridOn = false;
    overlay = $('.grid-overlay'); gridBar = $('.grid-bar'); rulerLayer = $('.ruler-layer');
    var setGrid = function (isOn) {
      gridOn = isOn;
      overlay.hidden = !isOn; gridBar.hidden = !isOn;
      gridLabel.textContent = isOn ? 'Hide grid' : 'Show grid';
      if (!isOn) { clearRulers(); setPlate(false); }
      else rulerLayer.style.height = doc.documentElement.scrollHeight + 'px';
      emit('postergrid', { on: isOn });
    };
    var clearRulers = function () { rulers.forEach(function (r) { r.forEach(function (n) { n.remove(); }); }); rulers = []; };
    var dropRuler = function (x, y) {
      rulerLayer.style.height = doc.documentElement.scrollHeight + 'px';
      if (rulers.length >= 4) rulers.shift().forEach(function (n) { n.remove(); });
      var hL = el('div', 'ruler-h'); hL.style.top = y + 'px';
      var vL = el('div', 'ruler-v'); vL.style.left = x + 'px';
      var plus = el('div', 'ruler-plus'); plus.style.left = x + 'px'; plus.style.top = y + 'px';
      var tag = el('div', 'ruler-tag', 'x ' + Math.round(x) + ' · y ' + Math.round(y)); tag.style.left = x + 'px'; tag.style.top = y + 'px';
      [hL, vL, plus, tag].forEach(function (n) { rulerLayer.appendChild(n); });
      rulers.push([hL, vL, plus, tag]);
    };
    on(gridBtn, 'click', function () { setGrid(!gridOn); });
    on($('#grid-hide'), 'click', function () { setGrid(false); gridBtn.focus({ preventScroll: true }); });
    on($('#rulers-clear'), 'click', function () { clearRulers(); });
    plateBtn = $('#plate-btn');
    var plateOn = false;
    var setPlate = function (isOn) {
      plateOn = !!isOn;
      plateBtn.textContent = plateOn ? 'Show photo' : 'Show print plate';
      emit('posterplate', { on: plateOn });
    };
    on(plateBtn, 'click', function () { setPlate(!plateOn); });
    on(doc, 'click', function (e) {
      if (!gridOn) return;
      if (e.target.closest && e.target.closest('a,button,input,select,textarea,[tabindex]:not([tabindex="-1"]),#stage')) return;
      dropRuler(e.pageX, e.pageY);
    });
    on(doc, 'keydown', function (e) {
      var t = e.target, tag = t && t.tagName;
      var typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable);
      if (e.altKey && e.code === 'KeyG' && !typing) { e.preventDefault(); setGrid(!gridOn); return; }
      if (e.key !== 'Escape' && e.key !== 'Esc') return;
      if (gridOn) { setGrid(false); return; }
      if (t === stage) return;
      if (secByName.skills.contains(t)) pressGroup(null, 'key');
      else if (secByName.work.contains(t)) pressEntry(null, 'key');
    });

    /* ---------- one scalar spring for DOM motion (semi-implicit Euler) ---------- */
    var DSpring = function (x, resp, zeta) { this.x = x; this.v = 0; this.t = x; this.resp = resp; this.zeta = zeta; };
    DSpring.prototype.step = function (dt) {
      var k = Math.pow(2 * Math.PI / this.resp, 2), c = 4 * Math.PI * this.zeta / this.resp, left = dt;
      while (left > 1e-6) { var h = Math.min(left, 1 / 120); this.v += (k * (this.t - this.x) - c * this.v) * h; this.x += this.v * h; left -= h; }
      if (Math.abs(this.t - this.x) < 0.01 && Math.abs(this.v) < 0.05) { this.x = this.t; this.v = 0; }
      return this.x !== this.t || this.v !== 0;
    };
    DSpring.prototype.snap = function (t) { if (t !== undefined) this.t = t; this.x = this.t; this.v = 0; };

    /* ---------- nav ink slider ---------- */
    navInk = $('.nav-ink');
    var inkX = new DSpring(0, 0.35, 1), inkS = new DSpring(0, 0.35, 1), inkLast = 0, inkShown = false;
    if (navInk) html.classList.add('has-ink');
    var inkPaint = function () { navInk.style.transform = 'translateX(' + inkX.x.toFixed(2) + 'px) scaleX(' + Math.max(0, inkS.x).toFixed(4) + ')'; };
    var inkFrame = function (t) {
      inkRaf = 0;
      var dt = inkLast ? Math.min(0.05, (t - inkLast) / 1000) : 1 / 60;
      inkLast = t;
      var a = inkX.step(dt), b = inkS.step(dt);
      inkPaint();
      if (a || b) inkRaf = frame(inkFrame);
    };
    var inkTo = function (b, snapIt) {
      if (!navInk) return;
      var link = b === 'hero' ? null : $('.nav-links a[data-target="' + b + '"]');
      navInk.classList.toggle('is-on', !!link);
      if (!link) return;
      var x = link.offsetLeft + 12, s = (link.offsetWidth - 24) / 100;
      inkX.t = x; inkS.t = s;
      if (!inkShown || snapIt || mode() === 'still') { inkX.snap(); inkS.snap(); inkShown = true; inkPaint(); return; }
      if (!inkRaf) { inkLast = 0; inkRaf = frame(inkFrame); }
    };
    on(window, 'resize', function () { inkTo(base(), true); });
    if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(function () { if (dead) return; inkTo(base(), true); }).catch(function () {});

    /* ---------- magnetic CTAs ---------- */
    mags = $$('.mag').map(function (el) { return { el: el, x: new DSpring(0, 0.35, 0.7), y: new DSpring(0, 0.35, 0.7) }; });
    var magLast = 0, magPtr = null;
    var magOn = function () { return fineMq.matches && mode() === 'full'; };
    var magReset = function () {
      mags.forEach(function (m) { m.x.snap(0); m.y.snap(0); m.el.style.translate = ''; });
    };
    var magFrame = function (t) {
      magRaf = 0;
      if (!magOn()) { magReset(); return; }
      var dt = magLast ? Math.min(0.05, (t - magLast) / 1000) : 1 / 60, busy = false;
      magLast = t;
      mags.forEach(function (m) {
        var tx = 0, ty = 0;
        if (magPtr) {
          var r = m.el.getBoundingClientRect(), ox = m.x.x, oy = m.y.x;
          var L = r.left - ox, T = r.top - oy, R = r.right - ox, B = r.bottom - oy;
          var dx = Math.max(L - magPtr[0], 0, magPtr[0] - R), dy = Math.max(T - magPtr[1], 0, magPtr[1] - B);
          if (Math.hypot(dx, dy) <= 80) {
            tx = Math.max(-6, Math.min(6, 0.18 * (magPtr[0] - (L + R) / 2)));
            ty = Math.max(-6, Math.min(6, 0.18 * (magPtr[1] - (T + B) / 2)));
          }
        }
        m.x.t = tx; m.y.t = ty;
        if (m.x.step(dt)) busy = true;
        if (m.y.step(dt)) busy = true;
        m.el.style.translate = (m.x.x || m.y.x) ? m.x.x.toFixed(2) + 'px ' + m.y.x.toFixed(2) + 'px' : '';
      });
      if (busy) magRaf = frame(magFrame);
    };
    if (mags.length) {
      on(doc, 'pointermove', function (e) {
        if (e.pointerType !== 'mouse' || !magOn()) return;
        magPtr = [e.clientX, e.clientY];
        if (!magRaf) { magLast = 0; magRaf = frame(magFrame); }
      }, { passive: true });
      on(doc, 'pointerleave', function () { magPtr = null; if (!magRaf && magOn()) { magLast = 0; magRaf = frame(magFrame); } });
    }

    /* ---------- copy buttons ---------- */
    var copyStatus = $('#copy-status');
    $$('.copy').forEach(function (btn) {
      var rec = { btn: btn, label: btn.textContent, timer: 0 };
      copyBtns.push(rec);
      var show = function (label, msg, ms) {
        btn.textContent = label;
        if (copyStatus) copyStatus.textContent = msg;
        unlater(rec.timer);
        rec.timer = later(function () { btn.textContent = 'Copy'; }, ms);
      };
      var blocked = function () { if (dead) return; show('Select to copy', 'Copy is blocked here. Select the address text instead.', 2000); };
      on(btn, 'click', function () {
        var what = btn.getAttribute('data-what') || 'Address';
        try {
          if (!navigator.clipboard || !navigator.clipboard.writeText) { blocked(); return; }
          /* a frame without clipboard-write would log a policy violation; skip the call there */
          var pol = doc.permissionsPolicy || doc.featurePolicy;
          if (pol && pol.allowsFeature && !pol.allowsFeature('clipboard-write')) { blocked(); return; }
          navigator.clipboard.writeText(btn.getAttribute('data-copy')).then(function () {
            if (dead) return;
            show('Copied', what + ' address copied.', 1600);
          }, blocked);
        } catch (e) { blocked(); }
      });
    });

    /* ---------- footer marquee ---------- */
    var mqTrack = $('.mq-track'), mqLink = $('.foot-marquee'), footSeen = false;
    var footMq = function () {
      if (!mqTrack || !footAnim) return;
      if (mode() === 'still') { footAnim.pause(); footAnim.currentTime = 0; return; }
      if (footSeen) footAnim.play(); else footAnim.pause();
    };
    try {
      if (mqTrack && mqTrack.animate) {
        footAnim = mqTrack.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-50%)' }], { duration: 30000, iterations: Infinity, easing: 'linear' });
        anims.push(footAnim);
        footAnim.pause();
        if ('IntersectionObserver' in window) {
          observe(new IntersectionObserver(function (en) { if (dead) return; footSeen = en[en.length - 1].isIntersecting; footMq(); })).observe(mqLink);
        } else { footSeen = true; footMq(); }
        var slow = function () { if (footAnim) footAnim.updatePlaybackRate(0.25); };
        var fast = function () { if (footAnim) footAnim.updatePlaybackRate(1); };
        on(mqLink, 'pointerenter', slow); on(mqLink, 'pointerleave', fast);
        on(mqLink, 'focus', slow); on(mqLink, 'blur', fast);
      }
    } catch (e) { footAnim = null; }

    /* ---------- flag glyph wave ---------- */
    $$('.skill-row').forEach(function (row) {
      var g = row.querySelector('.flag-glyph'), btn = row.querySelector('.group-btn');
      if (!g) return;
      var wave = function () {
        if (mode() !== 'full' || g.classList.contains('is-waving')) return;
        g.classList.add('is-waving');
      };
      on(g, 'animationend', function () { g.classList.remove('is-waving'); });
      on(row, 'pointerenter', function (e) { if (hoverable(e)) wave(); });
      if (btn) on(btn, 'focus', wave);
    });

    /* ---------- whole-pixel page height (so the bottom scroll stop is a whole px and the sticky stage paints on whole px) ---------- */
    footEl = $('.foot');
    var padDoc = function () {
      padRaf = 0;
      footEl.style.paddingBottom = '';
      var h = html.getBoundingClientRect().height, f = Math.ceil(h - 0.001) - h;
      if (f > 0.001) footEl.style.paddingBottom = 'calc(var(--space-7) + ' + f.toFixed(3) + 'px)';
    };
    if (footEl && 'ResizeObserver' in window) observe(new ResizeObserver(function () { if (dead) return; if (!padRaf) padRaf = frame(padDoc); })).observe(doc.body);
    /* ---------- API for the 3D module ---------- */
    api = {
      get state() { return current; },
      mode: mode,
      filter: function () { return currentFilter().toLowerCase(); },
      highlighted: function () { return hiId; },
      captionFor: captionFor,
      link: function (pickId) { setLink('hover', twinOf(pickId)); },
      pick: pick,
      settleStop: settleStop,
      autoLink: function (id) { setLink('auto', id ? entryLi(id) : null); },
      onLive: onLive,
      contactTap: function () {
        unlater(ctaTimer);
        setLink('cta', contactCta);
        ctaTimer = later(function () { setLink('cta', null); }, 1600);
        try { contactCta.scrollIntoView({ block: 'nearest', behavior: scrollOpts().behavior }); } catch (e) {}
      },
      folded: function () { return folded && smallMq.matches; }
    };
    window.__posterUI = api;

    /* ---------- init ---------- */
    applyMode();
    applyFold();
    if (mode() === 'full' && !rmq.matches) html.classList.add('hs-anim');
    try { setupKinetic(); } catch (e) { KIN = []; }
    var start = 'hero', hash = (window.location.hash || '').slice(1);
    if (hash && hash !== 'top' && secByName[hash]) start = derive(hash);
    setState(start, 'init');
  } catch (err) {
    /* The HTML stays complete and the anchors still work. */
  }

  /* ---------- cleanup ---------- */
  function safe(fn) { try { fn(); } catch (e) {} }
  return function cleanup() {
    if (dead) return;
    dead = true;
    safe(function () { if (ac) ac.abort(); });
    bound.forEach(function (b) { safe(function () { b[0].removeEventListener(b[1], b[2]); }); });
    bound = [];
    Object.keys(timers).forEach(function (id) { window.clearTimeout(Number(id)); });
    timers = {};
    Object.keys(rafs).forEach(function (id) { safe(function () { window.cancelAnimationFrame(Number(id)); }); });
    rafs = {};
    [evalTimer, tapTimer, ctaTimer, rt].forEach(function (id) { if (id) window.clearTimeout(id); });
    copyBtns.forEach(function (r) { if (r.timer) window.clearTimeout(r.timer); });
    [scrollRaf, kinRaf, inkRaf, magRaf, padRaf].forEach(function (id) { if (id) safe(function () { window.cancelAnimationFrame(id); }); });
    observers.forEach(function (o) { safe(function () { o.disconnect(); }); });
    observers = [];
    anims.forEach(function (a) { safe(function () { a.cancel(); }); });
    anims = []; footAnim = null;
    KIN = [];

    /* DOM the script added */
    safe(function () {
      TRACKED_HTML_CLASSES.forEach(function (c) { html.classList.toggle(c, htmlClassSnap[c]); });
    });
    h1Snaps.forEach(function (s) {
      safe(function () {
        s.h.innerHTML = s.inner;
        if (s.cls === null) s.h.removeAttribute('class'); else s.h.setAttribute('class', s.cls);
        if (s.style === null) s.h.removeAttribute('style'); else s.h.setAttribute('style', s.style);
      });
    });
    h1Snaps = [];
    safe(function () { if (footEl) footEl.style.paddingBottom = ''; });
    safe(function () {
      rulers.forEach(function (r) { r.forEach(function (n) { n.remove(); }); });
      rulers = [];
      if (rulerLayer) { rulerLayer.textContent = ''; rulerLayer.style.height = ''; }
    });
    safe(function () { if (overlay) overlay.hidden = true; });
    safe(function () { if (gridBar) gridBar.hidden = true; });
    safe(function () { if (gridLabel) gridLabel.textContent = 'Show grid'; });
    safe(function () { if (plateBtn) plateBtn.textContent = 'Show print plate'; });
    safe(function () {
      Array.prototype.slice.call(doc.querySelectorAll('.is-linked')).forEach(function (e) { e.classList.remove('is-linked'); });
      Array.prototype.slice.call(doc.querySelectorAll('.project.fade-in')).forEach(function (e) { e.classList.remove('fade-in'); });
      Array.prototype.slice.call(doc.querySelectorAll('.flag-glyph.is-waving')).forEach(function (e) { e.classList.remove('is-waving'); });
    });
    safe(function () { mags.forEach(function (m) { m.el.style.translate = ''; }); });
    safe(function () { if (navInk) { navInk.style.transform = ''; navInk.classList.remove('is-on'); } });
    copyBtns.forEach(function (r) { safe(function () { r.btn.textContent = r.label; }); });
    safe(function () { if (stage && stageHiddenSnap !== null) stage.hidden = stageHiddenSnap; });
    if (window.__posterUI === api) delete window.__posterUI;
  };
}
