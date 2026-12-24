// ==UserScript==
// @name         Royal Road Buchmodus
// @namespace    rr-buchmodus
// @version      3.6
// @description  Liest Kapitel auf Royal Road, Scribble Hub und Patreon wie ein Buch: umblättern, Doppelseite, Serifenschrift, Sepia/Dunkel, Bilder, nahtlos ins nächste Kapitel, Lesestand.
// @match        https://www.royalroad.com/fiction/*/chapter/*
// @match        https://royalroad.com/fiction/*/chapter/*
// @match        https://www.patreon.com/*
// @match        https://www.scribblehub.com/read/*
// @match        https://www.scribblehub.com/series/*
// @homepageURL  https://github.com/Intertwined4/Royal-Road-als-Buch
// @updateURL    https://raw.githubusercontent.com/Intertwined4/Royal-Road-als-Buch/main/royalroad-buchmodus.user.js
// @downloadURL  https://raw.githubusercontent.com/Intertwined4/Royal-Road-als-Buch/main/royalroad-buchmodus.user.js
// @grant        none
// @inject-into  auto
// @run-at       document-start
// ==/UserScript==

(function () {
  'use strict';

  // ===== Tastaturschutz =====================================================
  // Läuft schon beim Seitenstart, also vor Royal Roads eigenen Tastenbefehlen (Pfeiltasten = Kapitel
  // wechseln). Solange der Buchmodus offen ist, werden seine Tasten beim Drücken UND Loslassen geschluckt.
  let keyHandler = null;
  const guard = e => { if (keyHandler && keyHandler(e)) { e.preventDefault(); e.stopImmediatePropagation(); } };
  ['keydown', 'keyup', 'keypress'].forEach(t => window.addEventListener(t, guard, true));

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(main, 0), { once: true });
  else main();

  async function main() {

    // ===== Einstellungen =====================================================
    const STORE = 'rrBook.settings', FLAG = 'rrBook.openAt';
    const FONTS = ['"Iowan Old Style","Palatino Linotype",Palatino,"Book Antiqua",Georgia,serif',
      'Georgia,"Times New Roman",serif', 'system-ui,-apple-system,"Segoe UI",Roboto,sans-serif'];
    const THEMES = ['sepia', 'light', 'dark'];
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
    const isTouch = matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints > 1 && /Macintosh|iPad/.test(navigator.userAgent));
    const fsOK = !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
    const defaults = { open: false, mode: 'paged', theme: 'sepia', font: 0, spread: 'auto', view: 'dock', // view: 'dock' | 'fs'
      size: Math.min(screen.width, screen.height) < 640 ? 18 : 20 };
    const tryDo = (f, fb) => { try { return f(); } catch (e) { return fb; } };
    let s = Object.assign({}, defaults, tryDo(() => JSON.parse(localStorage.getItem(STORE) || '{}'), {}));
    const save = () => tryDo(() => localStorage.setItem(STORE, JSON.stringify(s)));
    // Merkt sich über ein Neuladen hinweg, ob am Anfang oder Ende eines Kapitels geöffnet werden soll
    const flag = v => tryDo(() => v ? sessionStorage.setItem(FLAG, v)
      : (v = sessionStorage.getItem(FLAG), sessionStorage.removeItem(FLAG), v), null);

    const txt = el => (el ? el.textContent : '').replace(/ /g, ' ').trim();
    const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };

    // ===== Textanpassung (nur in der eigenen Ansicht) ==========================
    // Singular „they“ einer benannten Figur → he/she, mit Anpassung des Verbs (they stay → he stays).
    // Voreinstellung für Spark; pro Geschichte über den ✎-Knopf in der Fußzeile änderbar.
    const RW = (() => {
      const PRON = {
        he: { they: 'he', them: 'him', their: 'his', theirs: 'his', themself: 'himself', themselves: 'himself', s: 's' },
        she: { they: 'she', them: 'her', their: 'her', theirs: 'hers', themself: 'herself', themselves: 'herself', s: 's' },
      };
      const AUX = { are: 'is', were: 'was', have: 'has', do: 'does', "aren't": "isn't", "weren't": "wasn't", "haven't": "hasn't", "don't": "doesn't", "ain't": "ain't" };
      const KEEP = new Set(('can could will would shall should may might must cannot did had was is has does used ought need dare ' +
        "can't couldn't won't wouldn't shan't shouldn't mightn't mustn't didn't hadn't wasn't isn't hasn't doesn't " +
        'said went came saw took made got gave knew thought told felt left kept began ran sat stood held brought bought found heard meant met ' +
        'put read set slept spoke spent threw understood woke wore won wrote fell flew grew hid hit hurt let led lost paid rode rose sang sank ' +
        'shook shot shut sold sent swam swore taught tore wept became forgot forgave froze bit bled blew broke built burnt caught chose clung ' +
        'crept dealt dug drew drank drove ate fed fought fled flung forbade hung knelt laid leapt lent lit sought slid spat split spun sprang ' +
        'stole stuck stung strode struck strove sought swept swung wound withdrew all both each who that which and or but too also not never ' +
        'a an the to of in on at by for with as so no nor if when while because though although since until after before ' +
        'there here yet soon either neither').split(' '));
      const ADV = new Set(('just really also still always never only even often usually sometimes finally quickly slowly suddenly actually ' +
        'probably simply clearly certainly definitely barely hardly almost already rarely seldom immediately quietly gently softly ' +
        'apparently obviously basically literally totally completely absolutely truly kinda sorta totally then now ' +
        'no longer more ever so first once again together even mostly mainly kind sort of course both all each').split(' '));
      const IRR = { be: 'is', go: 'goes', do: 'does', have: 'has', say: 'says' };
      const conj = v => IRR[v] || (/(s|x|z|ch|sh|o)$/.test(v) ? v + 'es' : /[^aeiou]y$/.test(v) ? v.slice(0, -1) + 'ies' : v + 's');
      const cap = (src, out) => (/^[A-Z]/.test(src) ? out[0].toUpperCase() + out.slice(1) : out);
      const APO = "['’]";

      // Worauf bezieht sich ein Pronomen? Entscheidend ist, was zuletzt davor genannt wurde (bis zu zwei Sätze zurück):
      //  – Sani: der Name oder ein schon umgestelltes Pronomen  → umstellen
      //  – eine Mehrzahl: „Guardians“, „her long red locks“, „those“, „Sani and Nargol“ oder ein stehen gelassenes they → Original
      // Mehrzahl-Wörter hinter Präpositionen („with a few head pats“, „in the mornings“) zählen nicht: fast nie gemeint.
      const NOT_PLURAL = new Set(('is was has does yes thanks sometimes perhaps this his its hers us always besides unless plus ' +
        'afterwards towards nevertheless regardless less across ones').split(' '));
      const DET = /^(the|these|those|some|many|several|both|all|other|few|most|two|three|four|five|six|ten|any|her|his|my|our|your|their|its|a)$/;
      const PREP = /^(with|in|on|at|of|for|to|into|from|about|over|under|by|through|across|onto|off|around|between|among|without|after|before|during|like)$/;
      const PRON_ALL = /^(they|them|their|theirs|themself|themselves|they're|they've|they'd|they'll)$/;

      // Zerlegt ein Textstück in Segmente: unveränderte Strings und Paare [original, neu]
      function segments(text, to, names = []) {
        const P = PRON[to];
        const wrap = (orig, neu) => (orig === neu ? orig : [orig, neu]);
        const nm = names.map(x => x.toLowerCase());
        const toks = [];
        const word = /[A-Za-z’']+/g;
        let m;
        while ((m = word.exec(text))) toks.push({ w: m[0], i: m.index });
        const out = toks.map(t => t.w);
        const low = i => (toks[i] ? toks[i].w.toLowerCase().replace(/’/g, "'") : '');
        const gap = (a, b) => text.slice(toks[a].i + toks[a].w.length, toks[b].i); // Text zwischen zwei Wörtern

        // Kandidaten, auf die sich ein Pronomen beziehen kann: [Position, 'one' | 'many']
        const cand = [];
        const isPl = k => { const x = toks[k] && toks[k].w; return !!x && /^[a-z]+(s|es)$/i.test(x) && !/(ss|us|is)$/i.test(x) &&
          !NOT_PLURAL.has(x.toLowerCase()) && !nm.includes(x.toLowerCase()); };
        for (let k = 0; k < toks.length; k++) {
          const x = toks[k].w, lx = low(k);
          if (nm.includes(lx)) {
            // „Sani and Nargol“: zwei Namen = Gruppe
            if (low(k + 1) === 'and' && /^[A-Z]/.test(toks[k + 2] ? toks[k + 2].w : '') && toks[k + 2].w !== 'I') cand.push([k + 2, 'many']);
            else cand.push([k, 'one']);
            continue;
          }
          if (lx === 'and' && /^[A-Z]/.test(toks[k - 1] ? toks[k - 1].w : '') && /^[A-Z]/.test(toks[k + 1] ? toks[k + 1].w : '') &&
              toks[k + 1].w !== 'I' && !nm.includes(low(k - 1))) { cand.push([k + 1, 'many']); continue; }
          // „a few of those (for …)“: those/these allein, nicht als Begleitwort wie in „those big guys“
          if (/^(those|these)$/.test(lx) && !isPl(k + 1) && !(isPl(k + 2) && !PREP.test(low(k + 1)) && !/[.!?,;:]/.test(gap(k, k + 1)))) { cand.push([k, 'many']); continue; }
          if (/^[A-Z][a-z]+s$/.test(x) && isPl(k) && k > 0 && !/[.!?]["”’']?\s*$/.test(text.slice(0, toks[k].i))) { cand.push([k, 'many']); continue; } // „Guardians“
          if (isPl(k)) {
            // Mehrzahl mit Begleitwort davor („the gangers“, „her long red locks“), nicht hinter einer Präposition
            let d = -1;
            for (let q = k - 1; q >= Math.max(0, k - 4); q--) { if (DET.test(low(q))) { d = q; break; } if (/[.!?,;:]/.test(gap(q, q + 1))) break; }
            if (d < 0) continue;
            let pre = d - 1; while (pre >= 0 && /^(a|the|of)$/.test(low(pre)) && pre >= d - 2) pre--;
            if (PREP.test(low(d - 1)) || PREP.test(low(pre)) || (low(d - 1) === 'of' && PREP.test(low(d - 2)))) continue;
            if (low(d) === 'a' && low(d + 1) !== 'few') continue;
            cand.push([k, 'many']);
          }
        }

        const sentStart = pos => { let k = pos - 1; while (k >= 0 && !/[.!?]/.test(text[k])) k--; return k + 1; };
        const decided = []; // [Position, 'one' | 'many'] für schon entschiedene Pronomen
        const refersToGroup = idx => {
          // Rückblick: aktueller Satz + bis zu zwei Sätze davor
          let st = sentStart(toks[idx].i);
          for (let n = 0; n < 2 && st > 0; n++) st = sentStart(st - 1);
          const all = cand.concat(decided).filter(([k]) => k < idx && toks[k].i >= st).sort((x, y) => y[0] - x[0]);
          return all.length ? all[0][1] === 'many' : false;
        };
        const groupAfter = i => /^(all|both|each)$/.test(low(i + 1));

        for (let i = 0; i < toks.length; i++) {
          const w = low(i);
          if (!PRON_ALL.test(w)) continue;
          const singularOnly = w === 'themself';
          const group = !singularOnly && (groupAfter(i) || refersToGroup(i) ||
            (w === 'them' && /^(of)$/.test(low(i - 1)) && /^(all|both|each|some|none|most|many|few|two|three|four|one|either|neither)$/.test(low(i - 2))));
          decided.push([i, group ? 'many' : 'one']);
          if (group) continue;
          // Kurzformen: they're / they've → he's, they'd / they'll → he'd / he'll
          const c = w.match(/^they'(re|ve|d|ll)$/);
          if (c) { const ap = toks[i].w.match(/['’]/)[0]; out[i] = wrap(toks[i].w, cap(toks[i].w, P.they + ap + (c[1] === 're' || c[1] === 've' ? 's' : c[1]))); continue; }
          if (w !== 'they') { out[i] = wrap(toks[i].w, cap(toks[i].w, P[w])); continue; }
          out[i] = wrap(toks[i].w, cap(toks[i].w, P.they));
          // Frage-Umstellung: „are they“ → „is he“
          const pv = low(i - 1);
          if (AUX[pv] && toks[i - 1] && /^\s*$/.test(gap(i - 1, i)))
            out[i - 1] = wrap(toks[i - 1].w, cap(toks[i - 1].w, AUX[pv].replace("'", toks[i - 1].w.includes('’') ? '’' : "'")));
          // Verb danach anpassen (Füllwörter überspringen) – nicht bei Fragen, dort steht das Hilfsverb schon vorne („are they okay“)
          if (AUX[pv] || /^(can|could|will|would|shall|should|may|might|must|did|does|had|has|is|was)$/.test(pv)) continue;
          let j = i + 1;
          while (j < toks.length && (ADV.has(low(j)) || /^[a-z]+ly$/.test(low(j))) && low(j) !== 'only') j++;
          if (j < toks.length && !/[.!?;:,"“”]/.test(text.slice(toks[i].i, toks[j].i))) {
            const v = low(j);
            if (AUX[v]) out[j] = wrap(toks[j].w, cap(toks[j].w, AUX[v].replace("'", toks[j].w.includes('’') ? '’' : "'")));
            else if (!KEEP.has(v) && !/ed$/.test(v) && /^[a-z]+$/.test(v) && (v.length > 2 || IRR[v])) out[j] = wrap(toks[j].w, cap(toks[j].w, conj(v)));
          }
        }
        const segs = []; let pos = 0;
        toks.forEach((t, k) => { segs.push(text.slice(pos, t.i), out[k]); pos = t.i + t.w.length; });
        segs.push(text.slice(pos));
        return segs;
      }
      const rewriteText = (text, to, names) => segments(text, to, names).map(x => (Array.isArray(x) ? x[1] : x)).join('');

      // Wendet die Regel auf einen Kapitel-Block an. cfg: { names: [...], to: 'he'|'she', scope: 'near'|'all' }
      // Markiert jede Änderung als <span class="rw" data-o="original"> (für „Original anzeigen“)
      function apply(body, cfg, doc) {
        const names = (cfg.names || []).map(s => s.trim()).filter(Boolean);
        if (!names.length && cfg.scope !== 'all') return 0;
        const nameRe = new RegExp('\\b(' + names.map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')\\b', 'i');
        const WINDOW = 6;
        let active = cfg.scope === 'all' ? Infinity : 0, total = 0;
        const blocks = [...body.querySelectorAll('p, li, .para, h2, h3, h4, blockquote, td')].filter(b => !b.querySelector('p, li, .para'));
        blocks.forEach(b => {
          if (b.classList.contains('scene')) { if (cfg.scope !== 'all') active = 0; return; }
          if (cfg.scope !== 'all') active = nameRe.test(b.textContent) ? WINDOW : Math.max(0, active - 1);
          if (!active) return;
          const walker = doc.createTreeWalker(b, 4 /* Text */);
          const nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
          nodes.forEach(tn => {
            const segs = segments(tn.nodeValue, cfg.to || 'he', names);
            if (!segs.some(Array.isArray)) return;
            const frag = doc.createDocumentFragment();
            segs.forEach(x => {
              if (!Array.isArray(x)) { if (x) frag.appendChild(doc.createTextNode(x)); return; }
              const sp = doc.createElement('span');
              sp.className = 'rw'; sp.dataset.o = x[0]; sp.dataset.n = x[1]; sp.textContent = x[1];
              frag.appendChild(sp); total++;
            });
            tn.parentNode.replaceChild(frag, tn);
          });
        });
        return total;
      }
      return { rewriteText, apply };
    })();
    const RWKEY = 'rrBook.rewrite';
    const RW_PRESETS = [{ series: /^spark\b/i, names: ['Sani'], to: 'he', scope: 'near' }];
    const rwKey = d => (d.ficTitle || '').toLowerCase().replace(/\s*\[.*$/, '').trim(); // „Spark [Cyberpunk litrpg]“ → „spark“
    const rwAll = () => tryDo(() => JSON.parse(localStorage.getItem(RWKEY) || '{}'), {});
    const rwCfg = d => { const st = rwAll()[rwKey(d)]; if (st) return st;
      const pr = RW_PRESETS.find(x => x.series.test(d.ficTitle || '')); return pr ? { on: true, names: pr.names, to: pr.to, scope: pr.scope } : null; };
    const rwSave = (d, cfg) => tryDo(() => { const a = rwAll(); a[rwKey(d)] = cfg; localStorage.setItem(RWKEY, JSON.stringify(a)); });
    let showOrig = false;

    // ===== Kapitel aus einer Seite auslesen ==================================
    // CSS-Regeln, mit denen Royal Road Text versteckt (Kopierschutz-Sätze)
    const hiddenSelectors = doc => [...doc.querySelectorAll('style')].flatMap(st =>
      [...st.textContent.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
        .filter(m => /display\s*:\s*none|speak\s*:\s*never|visibility\s*:\s*hidden/i.test(m[2])).map(m => m[1].trim()));

    const STRIP = ['font-family', 'font-size', 'line-height', 'color', 'background', 'background-color', 'width', 'max-width',
      'min-width', 'height', 'min-height', 'border-color', 'white-space', 'text-indent', 'margin', 'margin-top', 'margin-bottom',
      'margin-left', 'margin-right', 'padding', 'padding-top', 'padding-bottom', 'padding-left', 'padding-right'];
    const scene = () => make('p', 'scene', '⁂');

    // Kopie eines Textblocks: ohne Verstecktes und Fremdformatierung, Absätze wie im Buch
    function cleanClone(el, live, hideSels, base) {
      const hasPic = n => /^(IMG|PICTURE)$/.test(n.nodeName) || !!n.querySelector('img, picture');
      if (live) el.querySelectorAll('*').forEach(n => {
        const cs = getComputedStyle(n);
        if ((cs.display === 'none' || cs.visibility === 'hidden') && !hasPic(n)) n.setAttribute('data-rr-hide', '');
      });
      const c = el.cloneNode(true);
      if (live) el.querySelectorAll('[data-rr-hide]').forEach(n => n.removeAttribute('data-rr-hide'));
      hideSels.forEach(sel => tryDo(() => c.querySelectorAll(sel).forEach(n => { if (!hasPic(n)) n.remove(); })));
      c.querySelectorAll('[data-rr-hide], script, style, iframe, ins, noscript, button, link').forEach(n => n.remove());

      // Bilder: spät ladende Bilder auflösen, Adressen absolut machen, sofort laden
      c.querySelectorAll('img').forEach(img => {
        const lazy = ['data-src', 'data-lazy-src', 'data-original', 'data-url', 'data-lazy'].map(a => img.getAttribute(a)).find(Boolean);
        const src = img.getAttribute('src') || '';
        if (lazy && (!src || /^data:|placeholder|blank|spacer|lazy|pixel/i.test(src))) img.setAttribute('src', lazy);
        const lss = img.getAttribute('data-srcset') || img.getAttribute('data-lazy-srcset');
        if (lss) img.setAttribute('srcset', lss);
        tryDo(() => img.setAttribute('src', new URL(img.getAttribute('src'), base).href));
        img.setAttribute('loading', 'eager'); img.setAttribute('decoding', 'async');
        img.classList.remove('lazyload', 'lazyloading', 'lazy');
        ['opacity', 'visibility', 'display'].forEach(p => img.style.removeProperty(p));
      });
      c.querySelectorAll('source[data-srcset]').forEach(so => so.setAttribute('srcset', so.getAttribute('data-srcset')));

      // Schrift, Farben, Abstände und Einzüge des Autors entfernen – die setzt der Buchmodus selbst
      c.querySelectorAll('[style]').forEach(n => STRIP.forEach(p => n.style.removeProperty(p)));
      c.querySelectorAll('[width]').forEach(n => n.removeAttribute('width'));
      c.querySelectorAll('font').forEach(n => ['face', 'size', 'color'].forEach(a => n.removeAttribute(a)));

      // Blöcke, deren Absätze nur durch <br><br> getrennt sind, in echte Absätze zerlegen
      const isBr = n => n.nodeName === 'BR', isWs = n => n.nodeType === 3 && !txt(n);
      [c, ...c.querySelectorAll('p, div')].forEach(b => {
        if ((b !== c && !c.contains(b)) || b.querySelector('p, div, table, ul, ol, blockquote, h1, h2, h3, h4')) return;
        const kids = [...b.childNodes];
        const dbl = kids.some((k, i) => { if (!isBr(k)) return false; let j = i + 1; while (j < kids.length && isWs(kids[j])) j++; return j < kids.length && isBr(kids[j]); });
        if (!dbl) return;
        const frag = document.createDocumentFragment(), style = b.getAttribute('style');
        let p = null, brs = 0, pend = [];
        const flush = () => { if (p && (txt(p) || p.querySelector('img, picture, svg'))) frag.appendChild(p); p = null; };
        kids.forEach(k => {
          if (isBr(k)) { brs++; pend.push(k); return; }
          if (isWs(k)) { pend.push(k); return; }
          if (brs >= 2) { flush(); if (brs >= 3) frag.appendChild(scene()); } else if (p) p.append(...pend);
          brs = 0; pend = [];
          if (!p) { p = make('p'); if (style) p.setAttribute('style', style); }
          p.appendChild(k);
        });
        flush();
        if (b === c) c.replaceChildren(frag); else b.replaceWith(frag);
      });

      // Leerzeilen entfernen; mehrere hintereinander = Szenenwechsel
      const blank = el => /^(P|DIV)$/.test(el.nodeName) && !txt(el) && !el.querySelector('img, picture, table, hr, iframe, svg');
      [c, ...c.querySelectorAll('div, blockquote')].forEach(box => {
        if (box !== c && !c.contains(box)) return;
        let run = [];
        const end = () => { if (run.length >= 2) run.shift().replaceWith(scene()); run.forEach(x => x.remove()); run = []; };
        [...box.children].forEach(el => blank(el) ? run.push(el) : end());
        end();
      });

      // Szenentrenner aus Sternchen & Co. vereinheitlichen, Text-Divs wie Absätze behandeln
      c.querySelectorAll('p, div').forEach(p => {
        const t = txt(p);
        if (!p.querySelector('img, table, hr') && (/^([*~#•·◇◆✦=\-–—_]\s*){3,}$/.test(t) || /^[*~#◇◆✦⁂]$/.test(t))) { p.className = 'scene'; p.textContent = '⁂'; }
        else if (p.nodeName === 'DIV' && t && !p.querySelector('p, div, table, ul, ol, blockquote, img')) p.classList.add('para');
      });
      c.querySelectorAll('.scene + .scene').forEach(x => x.remove());
      c.removeAttribute('class'); c.removeAttribute('id');
      return c;
    }

    // Bausteine der Kapitelseiten je Webseite
    const DOMSITE = /(^|\.)scribblehub\.com$/.test(location.hostname) || document.documentElement.dataset.rrSite === 'scribblehub' ? {
      name: 'scribblehub', content: '#chp_raw', title: '.chapter-title', fic: '.chp_byauthor a, .wi_breadcrumb a[href*="/series/"]',
      next: 'a.btn-next', prev: 'a.btn-prev', notes: '.wi_authornotes', noteBody: '.wi_authornotes_body',
      ids: url => ({ id: (url.match(/\/chapter\/(\d+)/) || [])[1], series: (url.match(/\/read\/(\d+)/) || [])[1] }),
    } : {
      name: 'royalroad', content: '.chapter-inner.chapter-content, .chapter-content', title: '.fic-header h1, h1', fic: '.fic-header h2',
      next: 'next chapter', prev: 'previous chapter', notes: '.author-note-portlet', noteBody: '.author-note',
    };

    function extract(doc, live, url) {
      const C = DOMSITE, content = doc.querySelector(C.content);
      if (!content) return null;
      const hs = hiddenSelectors(doc);
      const plain = u => u.replace(/[#?].*$/, '').replace(/\/$/, '');
      const nav = key => {
        const a = /^a\./.test(key) ? [...doc.querySelectorAll(key)].find(el => el.getAttribute('href') && !el.classList.contains('disabled'))
          : [...doc.querySelectorAll('a')].find(el => txt(el).toLowerCase().includes(key) && el.getAttribute('href') &&
            !el.hasAttribute('disabled') && !el.classList.contains('disabled'));
        const u = a && new URL(a.getAttribute('href'), url).href;
        return u && plain(u) !== plain(url) ? u : null; // Scribble Hub: „Previous“ auf Kapitel 1 zeigt auf sich selbst
      };
      // Autorennotizen: bei Royal Road neben dem Text, bei Scribble Hub mitten im Textbereich
      const notes = [...doc.querySelectorAll(C.notes)];
      const textBefore = n => { const r = doc.createRange(); r.setStart(content, 0); r.setEndBefore(n); return !!r.toString().trim(); };
      const before = n => content.contains(n) ? !textBefore(n) : !!(n.compareDocumentPosition(content) & Node.DOCUMENT_POSITION_FOLLOWING);
      const note = n => cleanClone(n.querySelector(C.noteBody) || n, live, hs, url);
      const body = cleanClone(content, live, hs, url);
      body.querySelectorAll(C.notes).forEach(n => n.remove());
      const ids = C.ids ? C.ids(url) : {};
      return {
        url, docTitle: doc.title,
        chapTitle: txt(doc.querySelector(C.title)) || doc.title,
        ficTitle: txt(doc.querySelector(C.fic)),
        nextUrl: nav(C.next), prevUrl: nav(C.prev),
        before: notes.filter(before).map(note), body, after: notes.filter(n => !before(n)).map(note),
        // Lesestand im Browser (Scribble Hub hat kein „Continue Reading“ zum Abfragen)
        id: ids.id, seriesKey: ids.series ? 'sh' + ids.series : undefined,
      };
    }

    // Seiten im Hintergrund laden (in Firefox-Content-Scripts über den Seiten-Fetch)
    const pageFetch = typeof content === 'object' && content && typeof content.fetch === 'function' ? content.fetch.bind(content) : window.fetch.bind(window);
    const cache = new Map();
    const once = (key, f) => { if (!cache.has(key)) { const p = f(); p.catch(() => cache.delete(key)); cache.set(key, p); } return cache.get(key); };

    // ===== Royal Road: Kapitel aus der Seite, Reihenfolge über die Kapitel-Links ======
    const fetchHtml = url => once(url, () => pageFetch(url, { credentials: 'include' }).then(r => r.ok ? r.text() : Promise.reject(r.status)));
    const royalroad = {
      init: async () => extract(document, true, location.href),
      load: async url => extract(new DOMParser().parseFromString(await fetchHtml(url), 'text/html'), false, url),
      prefetch: url => fetchHtml(url).catch(() => {}),
    };

    // ===== Patreon: Kapitel über Patreons Daten-Schnittstelle, Lesestand im Browser ===
    const PROG = 'rrBook.progress';
    const progress = {
      all: () => tryDo(() => JSON.parse(localStorage.getItem(PROG) || '{}'), {}),
      get: key => progress.all()[key] || { read: [] },
      put(key, f) { const a = progress.all(); a[key] = f(a[key] || { read: [] }); tryDo(() => localStorage.setItem(PROG, JSON.stringify(a))); },
      // Wo weiterlesen? Das zuletzt geöffnete Kapitel – oder das danach, wenn es schon fertig gelesen ist
      latest() {
        const p = Object.values(progress.all()).sort((x, y) => (y.t || 0) - (x.t || 0))[0];
        if (!p || !p.url) return null;
        return p.read.includes(p.id) && p.nextUrl ? { url: p.nextUrl, title: p.nextTitle || 'nach „' + p.title + '“' } : { url: p.url, title: p.title };
      },
    };
    const visit = d => d.seriesKey && progress.put(d.seriesKey, p => Object.assign(p, { id: d.id, url: d.url, title: d.chapTitle,
      series: d.ficTitle, nextUrl: d.nextUrl, nextTitle: d.nextTitle, t: Date.now() }));
    const markRead = d => d.seriesKey && progress.put(d.seriesKey, p => { if (!p.read.includes(d.id)) p.read.push(d.id); return p; });

    const patreon = (() => {
      const postId = u => (String(u || '').match(/\/posts\/(?:[^/?#]*-)?(\d+)(?:[/?#]|$)/) || [])[1] || null;
      const api = path => pageFetch(location.origin + '/api/' + path, { credentials: 'include', headers: { Accept: 'application/vnd.api+json' } })
        .then(r => r.ok ? r.json() : Promise.reject(r.status));
      const FIELDS = 'fields[post]=title,content,content_json_string,url,published_at,current_user_can_view,post_type' +
        '&include=campaign,collections&fields[campaign]=name,vanity&fields[collection]=title,num_posts';

      // Neuere Posts speichern den Text im Format des Patreon-Editors (Absatz-Bausteine) statt als HTML
      const esc = v => String(v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
      const MARK = { bold: 'strong', strong: 'strong', italic: 'em', em: 'em', underline: 'u', strike: 's', code: 'code' };
      const pm = n => {
        if (!n) return '';
        if (Array.isArray(n)) return n.map(pm).join('');
        const a = n.attrs || {}, kids = pm(n.content);
        switch (n.type) {
          case 'text': return (n.marks || []).reduce((t, m) => m.type === 'link' && m.attrs && m.attrs.href ? `<a href="${esc(m.attrs.href)}">${t}</a>`
            : MARK[m.type] ? `<${MARK[m.type]}>${t}</${MARK[m.type]}>` : t, esc(n.text || ''));
          case 'paragraph': return `<p${/^(center|right)$/.test(a.textAlign) ? ` style="text-align:${a.textAlign}"` : ''}>${kids}</p>`;
          case 'heading': { const l = Math.min(4, Math.max(2, +a.level || 2)); return `<h${l}>${kids}</h${l}>`; }
          case 'hardBreak': return '<br>';
          case 'horizontalRule': return '<hr>';
          case 'blockquote': return `<blockquote>${kids}</blockquote>`;
          case 'bulletList': return `<ul>${kids}</ul>`;
          case 'orderedList': return `<ol>${kids}</ol>`;
          case 'listItem': return `<li>${kids}</li>`;
          case 'image': return a.src ? `<p><img src="${esc(a.src)}" alt="${esc(a.alt || '')}"></p>` : '';
          default: return kids;
        }
      };

      // Kapitelliste: aus der Sammlung des Autors, sonst alle Posts mit gleichem Titelanfang („Spark – Chapter …“)
      const KW = /\b(?:chapter|chap\.?|ch\.?|kapitel|part|episode|ep\.?)\s*\d+|#\s*\d+/i;
      const prefix = t => (KW.test(t) ? t.slice(0, t.search(KW)) : (t.match(/^(.*?)\d/) || ['', ''])[1]).replace(/[\s\-–—:|·,([]+$/, '').trim();
      const sameSeries = (a, b) => prefix(a).toLowerCase() === prefix(b).toLowerCase() && KW.test(a) === KW.test(b);
      async function fetchList(query, maxPages) {
        const out = [];
        let path = `posts?${query}&fields[post]=title,url,published_at&page[count]=50&json-api-use-default-includes=false&include=[]`;
        for (let i = 0; path && i < maxPages; i++) {
          const j = await api(path);
          (j.data || []).forEach(d => out.push({ id: d.id, url: d.attributes.url, title: d.attributes.title || '', date: d.attributes.published_at || '' }));
          const nx = j.links && j.links.next;
          path = nx ? nx.replace(/^https?:\/\/[^/]+\/api\//, '') : null;
        }
        return out;
      }
      function series(id, title, campaignId, collection) {
        if (collection) return { key: 'c' + collection.id, title: collection.attributes.title || '',
          list: once('list:c' + collection.id, () => fetchList(`filter[campaign_id]=${campaignId}&filter[collection_id]=${collection.id}&sort=collection_order`, 20)
            .then(l => (l.length > 1 && l[0].date > l[l.length - 1].date ? l.reverse() : l))) };
        const pre = prefix(title);
        if (!pre && !KW.test(title)) return { key: 'p' + id, title: '', list: Promise.resolve([]) };
        return { key: 'p' + campaignId + ':' + pre.toLowerCase(), title: pre,
          list: once('list:p' + campaignId + pre, () => fetchList(`filter[campaign_id]=${campaignId}&filter[contains_exclusive_posts]=true&sort=-published_at`, 12)
            .then(l => l.filter(x => sameSeries(x.title, title)).reverse())) };
      }

      // Kapiteltext aus der angezeigten Seite (Patreon baut sie erst nach dem Laden auf, daher kurz warten)
      const domText = async () => {
        const best = () => {
          let el = document.querySelector('[data-tag="post-content"]'), n = 0;
          if (!el) document.querySelectorAll('main div, article div, #__next div, #renderPageContentWrapper div').forEach(d => {
            const k = [...d.children].filter(c => c.tagName === 'P').length; if (k > n) { n = k; el = d; } });
          return el && (n >= 5 || el.matches('[data-tag="post-content"]')) ? el : null;
        };
        for (let i = 0; i < 40; i++) {
          const el = best();
          if (el && txt(el).length > 300) return el.innerHTML;
          await new Promise(r => setTimeout(r, 250));
        }
        return null;
      };

      // pageHtml: Text aus der Seite, falls die Schnittstelle ihn nicht liefert (z. B. ohne Anmeldung abgefragt)
      const load = (url, pageHtml) => {
        const id = postId(url);
        return !id ? Promise.resolve(null) : once('post:' + id + (pageHtml ? ':dom' : ''), async () => {
          const j = await api(`posts/${id}?${FIELDS}`), a = j.data.attributes, inc = j.included || [];
          const apiHtml = a.current_user_can_view ? a.content || pm(tryDo(() => JSON.parse(a.content_json_string), null)) : '';
          const html = apiHtml && txt(new DOMParser().parseFromString(apiHtml, 'text/html').body) ? apiHtml : pageHtml;
          if (!html) return null;
          const el = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html').body.firstChild;
          if (!txt(el)) return null; // kein Text, z. B. reiner Bild- oder Video-Post
          const campaignId = ((j.data.relationships || {}).campaign || {}).data?.id;
          const campaign = inc.find(x => x.type === 'campaign');
          const collection = inc.filter(x => x.type === 'collection').sort((x, y) => (y.attributes.num_posts || 0) - (x.attributes.num_posts || 0))[0];
          const ser = series(id, a.title || '', campaignId, collection);
          const list = await ser.list.catch(() => []), i = list.findIndex(x => x.id === id);
          const nb = k => (i >= 0 && list[i + k]) || null;
          const postUrl = new URL(a.url || url, location.origin).href;
          return { url: postUrl, docTitle: (a.title || '') + ' | Patreon', chapTitle: a.title || '',
            ficTitle: ser.title || (campaign && campaign.attributes.name) || '',
            nextUrl: nb(1) && nb(1).url, nextTitle: nb(1) && nb(1).title, prevUrl: nb(-1) && nb(-1).url,
            before: [], body: cleanClone(el, false, [], postUrl), after: [], id, seriesKey: ser.key, toc: list };
        });
      };
      return {
        // erst die Schnittstelle, sonst den Text aus der angezeigten Seite
        init: async () => (await load(location.href)) || (postId(location.href) && load(location.href, await domText())) || null,
        load: url => load(url).then(d => d || Promise.reject('kein Kapitel')), // ohne Text: Notlösung lädt die Seite klassisch
        prefetch: url => load(url).catch(() => {}),
        isPost: () => !!postId(location.href),
      };
    })();

    const SITE = /(^|\.)patreon\.com$/.test(location.hostname) || document.documentElement.dataset.rrSite === 'patreon' ? 'patreon' : DOMSITE.name;
    const site = SITE === 'patreon' ? patreon : royalroad;
    let startUrl = location.href, cur = null, rendered = null;

    // ===== Vollbild ==========================================================
    const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
    const call = (obj, ...names) => { const f = names.map(n => obj[n]).find(Boolean); if (f) tryDo(() => { const p = f.call(obj); if (p && p.catch) p.catch(() => {}); }); };
    const enterFs = () => { if (!fsEl()) call(host, 'requestFullscreen', 'webkitRequestFullscreen'); }; // der Leser selbst, nicht die Seite
    const exitFs = () => { if (fsEl()) call(document, 'exitFullscreen', 'webkitExitFullscreen'); };
    const ensureFs = () => { if (fsOK && s.view === 'fs' && isOpen && !fsEl()) enterFs(); };

    // ===== Oberfläche ========================================================
    const CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    .theme-sepia { --bg:#f4ecd8; --fg:#3b2f22; --muted:#8f7f66; --line:#e0d2b2; --accent:#8a5a1f; --btn:#ebe0c6; }
    .theme-light { --bg:#fbfaf7; --fg:#1f1e1c; --muted:#8a857a; --line:#e6e2d9; --accent:#7a5c2e; --btn:#f0ede6; }
    .theme-dark  { --bg:#191816; --fg:#d8d2c6; --muted:#7d776c; --line:#2f2d29; --accent:#c9a46a; --btn:#24221f; }
    .ui { font: 13px/1.3 system-ui, -apple-system, "Segoe UI", sans-serif; }
    .wrap { background: var(--bg); }
    .reader { position: absolute; inset: 0; display: flex; flex-direction: column; background: var(--bg); color: var(--fg); -webkit-font-smoothing: antialiased; }

    /* Leisten */
    .bar { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 8px 16px; min-height: 44px; line-height: 1.2;
      color: var(--muted); border-bottom: 1px solid var(--line); transition: opacity .2s; }
    .bar.hidden, .foot.hidden { opacity: 0; pointer-events: none; }
    .reader.fs .bar { padding-left: 84px; } /* Platz für Safaris Vollbild-✕ */
    .titles { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
    .titles b { color: var(--fg); font-weight: 600; }
    .ctrls { display: flex; gap: 4px; flex-shrink: 0; flex-wrap: wrap; justify-content: flex-end; }
    button, .end a { font: inherit; color: var(--fg); background: var(--btn); border: 1px solid var(--line); border-radius: 6px;
      padding: 5px 9px; cursor: pointer; text-decoration: none; }
    .ctrls button:hover, .end a:hover, .ctrls button.on { border-color: var(--accent); }
    .ctrls button.on { color: var(--accent); }
    .ctrls button:disabled { opacity: .35; cursor: default; }
    .foot { display: flex; align-items: center; gap: 14px; padding: 0 5vw max(14px, env(safe-area-inset-bottom)); color: var(--muted);
      font-size: 12px; line-height: 1; transition: opacity .2s; }
    .prog { flex: 1; height: 2px; background: var(--line); border-radius: 2px; overflow: hidden; }
    .prog i { display: block; height: 100%; width: 0; background: var(--accent); transition: width .15s; }
    .help { position: absolute; right: 16px; top: 52px; display: none; background: var(--btn); border: 1px solid var(--line);
      border-radius: 8px; padding: 12px 16px; line-height: 1.7; color: var(--fg); }
    .help.show { display: block; }
    .tocp { position: absolute; right: 16px; top: 52px; bottom: 48px; width: min(420px, calc(100% - 32px)); z-index: 6; display: none;
    flex-direction: column; overflow: auto; background: var(--btn); border: 1px solid var(--line); border-radius: 10px; padding: 8px;
    box-shadow: 0 8px 24px rgba(0,0,0,.18); }
  .tocp.show { display: flex; }
  .tocp .tt { font-weight: 600; padding: 6px 8px 8px; color: var(--fg); }
  .tocp button { flex-shrink: 0; position: relative; text-align: left; border: 0; background: none; padding: 7px 8px 7px 28px; }
  .tocp button:hover, .tocp button.cur { background: var(--bg); }
  .tocp button.cur { font-weight: 600; }
  .tocp button.done { color: var(--muted); }
  .tocp button.done::before { content: "✓"; position: absolute; left: 9px; color: var(--accent); }
  .rwc { margin-left: 4px; padding: 2px 9px; border-radius: 999px; background: none; color: var(--muted); font-size: 12px; line-height: 1.4; }
  .rwc.on { color: var(--accent); border-color: var(--accent); }
  .rwp { position: absolute; left: max(16px, 5vw); bottom: 44px; z-index: 7; display: none; flex-direction: column; gap: 12px;
    width: min(380px, calc(100% - 32px)); background: var(--btn); border: 1px solid var(--line); border-radius: 10px; padding: 14px;
    box-shadow: 0 8px 24px rgba(0,0,0,.18); color: var(--fg); }
  .rwp.show { display: flex; }
  .rwp .row { display: flex; gap: 10px; align-items: flex-end; flex-wrap: wrap; }
  .rwp label { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: var(--muted); flex: 1; min-width: 140px; }
  .rwp label.chk { flex-direction: row; align-items: center; gap: 8px; font-size: 14px; color: var(--fg); }
  .rwp input[type=text], .rwp select { font: 16px system-ui, sans-serif; padding: 6px 8px; border: 1px solid var(--line); border-radius: 6px; background: var(--bg); color: var(--fg); }
  .rwp .seg button.sel { border-color: var(--accent); color: var(--accent); }
  .rwp .info { font-size: 12px; color: var(--muted); }
  .help kbd { font: 12px ui-monospace, monospace; border: 1px solid var(--line); border-radius: 4px; padding: 0 5px; }
    .toast { position: absolute; left: 50%; bottom: 54px; z-index: 5; display: flex; align-items: center; gap: 12px;
      max-width: min(560px, calc(100% - 32px)); padding: 10px 12px 10px 16px; background: var(--fg); color: var(--bg);
      border-radius: 12px; box-shadow: 0 8px 24px rgba(0,0,0,.25); font-size: 14px;
      opacity: 0; pointer-events: none; transform: translate(-50%, 12px); transition: opacity .25s, transform .25s; }
    .toast.show { opacity: 1; pointer-events: auto; transform: translate(-50%, 0); }
    .toast button { flex-shrink: 0; font-weight: 600; color: var(--fg); background: var(--bg); border: 0; border-radius: 8px; padding: 8px 12px; }
    .lb { position: absolute; inset: 0; z-index: 20; display: none; align-items: center; justify-content: center;
      background: rgba(10,10,10,.94); cursor: zoom-out; padding: 16px; }
    .lb.show { display: flex; }
    .lb img { max-width: 100%; max-height: 100%; object-fit: contain; border-radius: 3px; }

    /* Andock-Modus (Tablet/Handy): Rand oben, Buch rastet darunter ein */
    .spacer { display: none; }
    .wrap.dock .spacer { display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 14px;
      height: 160px; padding-bottom: 18px; color: var(--muted); border-bottom: 1px dashed var(--line); }
    .spacer button { border-radius: 999px; padding: 6px 14px; }
    .sp-hint { font-size: 14px; }
    .sp-hint b { display: block; text-align: center; font-size: 20px; line-height: 1; margin-top: 4px; animation: nudge 1.6s ease-in-out infinite; }
    @keyframes nudge { 50% { transform: translateY(5px); } }
    .wrap.dock .reader { position: relative; height: 100vh; height: 100lvh; transition: transform .25s ease; }
    .wrap.dock.dvh .reader { height: 100dvh; } /* Android: Buch passt sich an, falls die Adressleiste stehen bleibt */
    .tail { display: none; }
    .wrap.dock .tail { display: block; height: 96px; } /* angedockt nicht am Seitenende: dort holt Firefox die Leiste zurück */
    .wrap.dock .reader.dragging { transition: none; }
    .pull { position: absolute; left: 0; right: 0; top: -54px; height: 54px; display: flex; align-items: center; justify-content: center;
      color: var(--muted); pointer-events: none; }
    .pull.ready { color: var(--accent); font-weight: 600; }

    /* Seiten */
    .viewport { flex: 1; min-height: 0; padding: 40px 5vw 28px; display: flex; justify-content: center; }
    .clip { height: 100%; width: 100%; }
    .paged .clip { overflow: hidden; }
    .paged .pages { height: 100%; column-fill: auto; column-count: var(--cols); column-gap: var(--gap); }
    .paged.reader-spread .pages { column-rule: 1px solid var(--line); }
    .scroll .viewport { padding: 0; }
    .scroll .clip { overflow-y: auto; }
    .scroll .pages { max-width: 34em; margin: 0 auto; padding: 3em 1.5em 6em; }

    /* Satz */
    .pages { font-family: var(--font); font-size: var(--size); line-height: 1.62; text-align: justify;
      hyphens: auto; -webkit-hyphens: auto; widows: 2; orphans: 2; overflow-wrap: break-word; }
    .pages p, .pages div { margin: 0; }
    .pages p, .pages .para { text-indent: 1.4em; }
    .pages .scene + p, .pages .scene + .para, .pages .sub + p, .pages .sub + .para, .pages hr + p, .pages h1 + p, .pages h2 + p,
    .pages h3 + p, .pages table + p, .pages .lead, .pages [style*="center"], .pages [align="center"],
    .pages td p, .pages th p, .pages li p { text-indent: 0; }
    .pages h1.ct { font-size: 1.5em; font-weight: normal; text-align: center; line-height: 1.25; margin: 2.2em 0 .3em; letter-spacing: .02em; break-after: avoid; }
    .pages .ft { text-align: center; font-variant: small-caps; letter-spacing: .08em; color: var(--muted); font-size: .8em; margin: 0 0 2.4em; text-indent: 0; }
    .pages .orn { text-align: center; color: var(--muted); margin: -1.6em 0 2em; text-indent: 0; }
    .pages .sub { text-align: center; text-indent: 0 !important; margin: 0 0 1.2em; font-size: 1.05em; }
    .pages .lead::first-letter { float: left; font-size: 3.1em; line-height: .85; padding: .06em .08em 0 0; color: var(--accent); }
    .pages .scene, .pages hr { display: block; border: 0; text-align: center; color: var(--muted); text-indent: 0 !important; margin: .9em 0; letter-spacing: .3em; }
    .pages hr::after { content: "⁂"; }
    .pages h2, .pages h3, .pages h4 { font-size: 1.1em; text-align: center; margin: 1.2em 0 .6em; text-indent: 0; break-after: avoid; }
    .pages img { display: block; max-width: 100%; max-height: calc(var(--h) - 2.5em); width: auto; height: auto; object-fit: contain;
      margin: 1.2em auto; break-inside: avoid; border-radius: 3px; box-shadow: 0 2px 10px rgba(0,0,0,.12); cursor: zoom-in; }
    .pages p:has(> img:only-child), .pages p:has(> a:only-child > img) { text-indent: 0; text-align: center; }
    .scroll .pages img { max-height: 85vh; }
    .pages table { width: 100%; border-collapse: collapse; margin: 1em 0; font: .82em/1.4 ui-monospace, "SF Mono", Menlo, Consolas, monospace;
      text-align: left; break-inside: avoid; }
    .pages td, .pages th { border: 1px solid var(--line); padding: .35em .6em; vertical-align: top; }
    .pages blockquote { margin: 1em 1.5em; font-style: italic; }
    .pages ul, .pages ol { margin: .6em 0 .6em 1.5em; padding: 0; text-align: left; }
    .pages a { color: var(--accent); }
    .note { font: .78em/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; color: var(--muted); text-align: left; hyphens: manual;
      border-block: 1px solid var(--line); padding: .8em 0; margin: 1.6em 0; break-inside: avoid; }
    .note p { text-indent: 0 !important; margin: .35em 0 !important; }
    .note .lbl { font-size: .85em; text-transform: uppercase; letter-spacing: .08em; margin-bottom: .4em; }
    .end { text-align: center; color: var(--muted); margin: 2.5em 0 1em; text-indent: 0; break-inside: avoid; font: .8em system-ui, sans-serif; }
    .end a { display: inline-block; margin-top: 1em; }

    /* Handy: kompakte Leiste mit allen Knöpfen, schmalere Ränder */
    @media (max-width: 640px) {
      .bar { padding: 6px 8px; min-height: 0; }
      .reader.fs .bar { padding-left: 8px; }
      .titles, [data-a="help"], [data-a="spread"] { display: none !important; }
      .ctrls { width: 100%; flex-wrap: nowrap; justify-content: space-between; }
      .ctrls button { min-width: 30px; padding: 7px 0; font-size: 15px; text-align: center; }
      .viewport { padding: 26px 22px 14px; }
      .foot { padding: 0 22px max(10px, env(safe-area-inset-bottom)); gap: 10px; }
      .help { left: 8px; right: 8px; top: 48px; font-size: 12px; }
      .wrap.dock .spacer { height: 130px; }
      .pages h1.ct { margin-top: 1.4em; }
    }`;

    // Knöpfe: [Aktion, langer Text, kurzer Text (Handy), Tooltip]
    const BUTTONS = [['prevch', '‹ Kap.', '‹', 'Vorheriges Kapitel (P)'], ['smaller', 'A−', 'A−', 'Kleiner (−)'],
      ['bigger', 'A+', 'A+', 'Größer (+)'], ['font', 'Schrift', 'Aa', 'Schriftart (F)'], ['theme', 'Farbe', '◐', 'Farbe (T)'],
      ['mode', '', '', 'Blättern / Scrollen (M)'], ['spread', '▯▯', '▯▯', 'Doppelseite (D)'], ['fs', '⛶', '⛶', 'Vollbild (V)'],
      ['nextch', 'Kap. ›', '›', 'Nächstes Kapitel (N)'], ['toc', '☰ Inhalt', '☰', 'Inhaltsverzeichnis (I)'], ['help', '?', '?', 'Tastenkürzel'], ['close', '✕', '✕', 'Schließen (Esc)']];

    let dockStyle = null;
    let host, root, $, btn, wrap, reader, bar, foot, viewport, clip, pages, pullEl;
    let page = 0, pageCount = 1, step = 1, isOpen = false, loading = false, closing = false;

    function build() {
      host = make('div'); host.id = 'rr-buchmodus';
      root = host.attachShadow({ mode: 'open' });
      root.innerHTML = `<style>${CSS}</style>
        <div class="wrap ui">
          <div class="spacer"><button data-a="close">✕ Buchmodus beenden</button><div class="sp-hint">Zum Lesen nach unten scrollen<b>⌄</b></div></div>
          <div class="reader">
            <div class="pull"></div>
            <header class="bar"><div class="titles"><b></b><span></span></div><div class="ctrls">
              ${BUTTONS.map(([a, , , t]) => `<button data-a="${a}" title="${t}"></button>`).join('')}</div></header>
            <div class="help">
              <kbd>→</kbd> <kbd>Leertaste</kbd> weiterblättern &nbsp; <kbd>←</kbd> zurück<br>
              Tippen rechts / links oder wischen: blättern · Mitte: Leisten ein/aus<br>
              <kbd>N</kbd> / <kbd>P</kbd> nächstes / vorheriges Kapitel · <kbd>I</kbd> Inhaltsverzeichnis (Patreon)<br>
              <kbd>+</kbd> <kbd>−</kbd> Schriftgröße · <kbd>F</kbd> Schrift · <kbd>T</kbd> Farbe<br>
              Tablet/Handy: kräftig nach unten ziehen = zurück zum Rand oben<br>
              ✎ unten: Pronomen anpassen · <kbd>O</kbd> Original / angepasst<br>
            <kbd>M</kbd> Blättern/Scrollen · <kbd>D</kbd> Doppelseite · <kbd>V</kbd> Vollbild · <kbd>Esc</kbd> schließen<br>
              <kbd>B</kbd> auf der Kapitelseite: Buchmodus öffnen
            </div>
            <div class="tocp"></div>
          <div class="viewport"><div class="clip"><article class="pages"></article></div></div>
            <div class="lb"><img alt=""></div>
            <div class="toast" role="status"><span></span><button type="button"></button></div>
            <footer class="foot"><span class="pi">&nbsp;</span><div class="prog"><i></i></div><span class="pr">&nbsp;</span><button class="rwc" type="button" title="Textanpassung (O: Original)">✎</button></footer>
          <div class="rwp">
            <div class="row seg"><button type="button" data-rw="adj">Angepasst</button><button type="button" data-rw="orig">Original</button><span class="info"></span></div>
            <label class="chk"><input type="checkbox" class="rw-on"> they für eine Figur anpassen</label>
            <label>Figur, mehrere Namen mit Komma<input type="text" class="rw-names" placeholder="z. B. Sani" autocomplete="off"></label>
            <div class="row">
              <label>they wird zu<select class="rw-to"><option value="he">he / him / his</option><option value="she">she / her / hers</option></select></label>
              <label>Wo<select class="rw-scope"><option value="near">in der Nähe des Namens</option><option value="all">überall</option></select></label>
            </div>
            <div class="row"><button type="button" class="rw-save">Übernehmen</button></div>
          </div>
          </div>
          <div class="tail"></div>
        </div>`;
      $ = sel => root.querySelector(sel);
      btn = a => bar.querySelector(`[data-a="${a}"]`);
      [wrap, reader, bar, foot, viewport, clip, pages, pullEl] = ['.wrap', '.reader', '.bar', '.foot', '.viewport', '.clip', '.pages', '.pull'].map($);
      if (!fsOK) btn('fs').style.display = 'none';
      if (!isIOS) wrap.classList.add('dvh');

      root.addEventListener('click', e => { const b = e.target.closest('button[data-a]'); if (b) act(b.dataset.a); });
      // Textanpassung
      const rwp = $('.rwp');
      $('.rwc').addEventListener('click', () => {
        if (rwp.classList.toggle('show')) {
          const c = rwCfg(cur) || { on: false, names: [], to: 'he', scope: 'near' };
          $('.rw-on').checked = !!c.on; $('.rw-names').value = (c.names || []).join(', ');
          $('.rw-to').value = c.to || 'he'; $('.rw-scope').value = c.scope || 'near';
          rwSegs();
        }
      });
      rwp.addEventListener('click', e => { const b = e.target.closest('[data-rw]'); if (b) setOrig(b.dataset.rw === 'orig'); });
      $('.rw-save').addEventListener('click', () => {
        rwSave(cur, { on: $('.rw-on').checked, names: $('.rw-names').value.split(',').map(x => x.trim()).filter(Boolean),
          to: $('.rw-to').value, scope: $('.rw-scope').value });
        showOrig = false; render(cur); layout(true); rwSegs();
      });
      const lb = $('.lb');
      lb.addEventListener('click', () => lb.classList.remove('show'));
      viewport.addEventListener('click', e => {
        ensureFs();
        const im = e.target.closest('img');
        if (im) { e.preventDefault(); lb.querySelector('img').src = im.currentSrc || im.src; lb.classList.add('show'); return; }
        if (e.target.closest('a, button, .note')) return;
        const r = viewport.getBoundingClientRect(), x = (e.clientX - r.left) / r.width;
        if (s.mode === 'paged' && x < 0.3) prev(); else if (s.mode === 'paged' && x > 0.7) next(); else bars('toggle');
      });

      // Wischen = blättern; im Andock-Modus kräftig nach unten ziehen = zurück zum Rand
      const PULL = 130;
      let t0 = null;
      const resetPull = () => { reader.classList.remove('dragging'); reader.style.transform = ''; pullEl.classList.remove('ready'); };
      reader.addEventListener('touchstart', e => {
        const p = e.touches[0];
        t0 = { x: p.clientX, y: p.clientY, docked: isDocked(), clipTop: clip.scrollTop, inBar: e.composedPath().includes(bar) };
      }, { passive: true });
      reader.addEventListener('touchmove', e => {
        if (!t0 || !t0.docked) return; // nicht angedockt: Seite scrollt normal (zum Einrasten)
        const p = e.touches[0], dx = p.clientX - t0.x, dy = p.clientY - t0.y, vertical = Math.abs(dy) > Math.abs(dx);
        if (t0.inBar) { if (vertical) e.preventDefault(); return; }
        const innerTop = s.mode !== 'scroll' || clip.scrollTop <= 0;
        if (s.mode === 'paged' || (dy > 0 && innerTop)) e.preventDefault(); // Seite bleibt stehen, Browserleiste bleibt weg
        if (dy > 12 && vertical && innerTop && t0.clipTop <= 0) {
          reader.classList.add('dragging');
          reader.style.transform = 'translateY(' + Math.round(Math.min(dy * 0.45, 80)) + 'px)';
          pullEl.classList.toggle('ready', dy > PULL);
          pullEl.textContent = dy > PULL ? '↑ Loslassen – zurück zum Rand' : 'Weiter ziehen, um den Buchmodus zu verlassen';
        }
      }, { passive: false });
      reader.addEventListener('touchend', e => {
        if (!t0) return;
        const p = e.changedTouches[0], dx = p.clientX - t0.x, dy = p.clientY - t0.y, st = t0, pulled = reader.classList.contains('dragging');
        t0 = null; resetPull();
        if (st.docked && pulled && dy > PULL) window.scrollTo({ top: 0, behavior: 'smooth' });
        else if (!st.inBar && s.mode === 'paged' && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) { ensureFs(); dx < 0 ? next() : prev(); }
      }, { passive: true });
      reader.addEventListener('touchcancel', () => { t0 = null; resetPull(); }, { passive: true });

      let wheelLock = 0;
      viewport.addEventListener('wheel', e => {
        if (s.mode !== 'paged' || (isDock() && !isDocked())) return; // im Andock-Modus erst einrasten lassen
        e.preventDefault();
        const now = Date.now(); if (now - wheelLock < 350 || Math.abs(e.deltaY) < 8) return;
        wheelLock = now; e.deltaY > 0 ? next() : prev();
      }, { passive: false });
      clip.addEventListener('scroll', () => { if (s.mode === 'scroll') updateInfo(); }, { passive: true });
      let rt, lastH = 0;
      const relayout = () => { clearTimeout(rt); rt = setTimeout(() => isOpen && layout(true), 150); };
      window.addEventListener('resize', relayout);
      // Höhe ändert sich auch ohne resize-Ereignis (Adressleiste ein/aus bei 100dvh)
      if (window.ResizeObserver) new ResizeObserver(() => { const h = viewport.clientHeight; if (h && h !== lastH) { lastH = h; relayout(); } }).observe(viewport);

      const onFs = () => {
        if (!fsEl() && !closing && isOpen) { s.view = 'dock'; save(); } // selbst verlassen: nicht wieder erzwingen
        applyView();
        if (isOpen && isDock()) window.scrollTo(0, 0);
        btn('fs').classList.toggle('on', !!fsEl());
        reader.classList.toggle('fs', !!fsEl() && isTouch);
        if (isOpen) setTimeout(() => layout(true), 250);
      };
      document.addEventListener('fullscreenchange', onFs);
      document.addEventListener('webkitfullscreenchange', onFs);
      window.addEventListener('popstate', () => location.reload());

      // Einrasten nach Richtung: leicht nach unten → Buch, nach oben → Rand
      let lastY = 0, dir = 1, snapT;
      window.addEventListener('scroll', () => {
        if (!isOpen || !isDock()) return;
        const y = window.scrollY; if (y !== lastY) dir = y > lastY ? 1 : -1; lastY = y;
        clearTimeout(snapT);
        snapT = setTimeout(() => {
          const top = Math.round(reader.getBoundingClientRect().top + window.scrollY), y2 = window.scrollY;
          if (Math.abs(y2 - top) > 2 && y2 > 2) window.scrollTo({ top: y2 > top || dir > 0 ? top : 0, behavior: 'smooth' });
        }, 140);
      }, { passive: true });

      const st = dockStyle = make('style');
      st.textContent = `html.rr-dock { overflow-y: auto !important; overflow-x: hidden !important; height: auto !important; }
        html.rr-dock body { margin: 0 !important; padding: 0 !important; overflow: visible !important; height: auto !important; min-height: 0 !important; transform: none !important; }
        html.rr-dock body > *:not(#rr-buchmodus) { display: none !important; }`;
      document.head.appendChild(st);
      document.body.appendChild(host);
    }

    // Ansicht: Andock-Modus (Tablet/Handy ohne Vollbild) oder fest über der Seite (PC / Vollbild)
    const BASE_CSS = 'width:100%!important;margin:0!important;padding:0!important;transform:none!important;display:block;';
    const FIXED_CSS = BASE_CSS + 'position:fixed!important;inset:0!important;height:100%!important;z-index:2147483647!important;';
    const DOCK_CSS = BASE_CSS + 'position:relative!important;';
    const isDock = () => !!wrap && wrap.classList.contains('dock');
    const isDocked = () => isDock() && Math.abs(reader.getBoundingClientRect().top) < 8;
    function applyView() {
      const dock = isOpen && isTouch && !fsEl();
      document.documentElement.classList.toggle('rr-dock', dock);
      wrap.classList.toggle('dock', dock);
      host.style.cssText = !isOpen ? FIXED_CSS + 'display:none!important;' : dock ? DOCK_CSS : FIXED_CSS;
      document.documentElement.style.overflow = isOpen && !dock ? 'hidden' : '';
    }

    function render(d) {
      $('.titles b').textContent = d.chapTitle;
      $('.titles span').textContent = d.ficTitle ? '  ·  ' + d.ficTitle : '';
      btn('prevch').disabled = !d.prevUrl;
      btn('nextch').disabled = !d.nextUrl;
      btn('toc').style.display = d.toc && d.toc.length > 1 ? '' : 'none';
      visit(d);
      const note = n => { const box = make('aside', 'note'); box.append(make('div', 'lbl', 'Anmerkung des Autors'), n.cloneNode(true)); return box; };
      const body = d.body.cloneNode(true); body.className = 'first';
      pages.lang = document.documentElement.lang || 'en';
      pages.replaceChildren(make('h1', 'ct', d.chapTitle), ...(d.ficTitle ? [make('p', 'ft', d.ficTitle)] : []), make('p', 'orn', '❦'),
        ...d.before.map(note), body, ...d.after.map(note));

      // Textanpassung anwenden (nur Kapiteltext, nicht Titel und Autorenanmerkungen)
      const rc = rwCfg(d), changed = rc && rc.on ? RW.apply(body, rc, document) : 0;
      if (showOrig) body.querySelectorAll('.rw').forEach(x => { x.textContent = x.dataset.o; });
      const chip = $('.rwc');
      chip.textContent = changed ? (showOrig ? '✎ Original' : '✎ ' + rc.to + ' · ' + changed) : '✎';
      chip.classList.toggle('on', !!changed && !showOrig);
      chip.dataset.n = changed;

      // Fette Zwischentitel am Anfang zentrieren (oder weglassen, wenn sie nur den Kapiteltitel wiederholen);
      // der große Anfangsbuchstabe kommt erst beim ersten richtigen Textabsatz
      const norm = x => x.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
      const headLike = p => { const t = txt(p); return t.length <= 140 && /[\p{L}\p{N}]/u.test(t) && !!p.querySelector('strong, b, u, h1, h2, h3, h4') &&
        norm([...p.querySelectorAll('strong, b, u, h1, h2, h3, h4')].map(txt).join('')) === norm(t); };
      for (const p of body.querySelectorAll('p, .para')) {
        if (p.classList.contains('scene') || p.closest('table') || !txt(p)) continue;
        if (headLike(p)) { if (norm(txt(p)) === norm(d.chapTitle)) p.remove(); else p.classList.add('sub'); continue; }
        if (!/center/.test(p.getAttribute('style') || '')) { p.classList.add('lead'); break; }
      }

      const end = pages.appendChild(make('div', 'end', '— Ende des Kapitels —'));
      if (d.nextUrl) {
        const a = make('a', '', 'Nächstes Kapitel ›'); a.href = d.nextUrl;
        a.addEventListener('click', e => { e.preventDefault(); loadChapter(d.nextUrl, 'start'); });
        end.append(make('br'), a);
      }
      pages.querySelectorAll('img').forEach(img => { if (!img.complete) img.addEventListener('load', () => layout(true)); });
    }

    // ===== Layout & Blättern =================================================
    function apply() {
      const keep = ['reader-spread', 'fs'].filter(c => reader.classList.contains(c));
      reader.className = ['reader', 'theme-' + s.theme, s.mode, ...keep].join(' ');
      THEMES.forEach(t => wrap.classList.toggle('theme-' + t, t === s.theme));
      reader.style.setProperty('--font', FONTS[s.font % FONTS.length]);
      reader.style.setProperty('--size', s.size + 'px');
      const short = window.innerWidth <= 640;
      BUTTONS.forEach(([a, long, sh]) => { if (long) btn(a).textContent = short ? sh : long; });
      btn('mode').textContent = s.mode === 'paged' ? (short ? '↕' : 'Scrollen') : (short ? '⇆' : 'Blättern');
      btn('spread').style.display = s.mode === 'paged' ? '' : 'none';
    }

    function layout(keep) {
      const ratio = !keep ? 0 : s.mode === 'paged' ? (pageCount > 1 ? page / (pageCount - 1) : 0)
        : (clip.scrollHeight > clip.clientHeight ? clip.scrollTop / (clip.scrollHeight - clip.clientHeight) : 0);
      apply();
      pages.style.transform = ''; clip.scrollLeft = 0; // vor dem Messen zurücksetzen
      if (s.mode !== 'paged') {
        clip.style.width = clip.style.height = '';
        clip.scrollTop = ratio * (clip.scrollHeight - clip.clientHeight);
        return updateInfo();
      }
      const cs = getComputedStyle(viewport);
      const vw = viewport.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const vh = Math.floor(viewport.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom));
      const cols = (s.spread === 'on' || (s.spread === 'auto' && vw >= s.size * 52)) && vw >= s.size * 30 ? 2 : 1;
      const gap = Math.round(s.size * (cols === 2 ? 3.6 : 2.4));
      let W = Math.min(vw, (cols === 2 ? 68 : 34) * s.size);
      W = Math.floor((W - gap * (cols - 1)) / cols) * cols + gap * (cols - 1); // ganzzahlige Spaltenbreite, sonst verrutschen Seiten
      clip.style.width = W + 'px'; clip.style.height = vh + 'px';
      reader.style.setProperty('--cols', cols);
      reader.style.setProperty('--gap', gap + 'px');
      reader.style.setProperty('--h', vh + 'px');
      reader.classList.toggle('reader-spread', cols === 2);
      step = W + gap;
      pageCount = Math.max(1, Math.ceil((clip.scrollWidth + gap) / step - 0.02));
      go(Math.round(ratio * (pageCount - 1)));
    }

    // Blättern per Verschieben statt Scrollen: Scrollen bleibt hängen, wenn die letzte
    // Doppelseite nur eine Spalte hat, und zeigt dann die vorige Seite doppelt
    function go(p) {
      page = Math.max(0, Math.min(pageCount - 1, p));
      pages.style.transform = page ? 'translateX(' + (-page * step) + 'px)' : '';
      updateInfo();
    }

    function updateInfo() {
      let pct, left = '';
      if (s.mode === 'paged') {
        pct = pageCount > 1 ? page / (pageCount - 1) : 1;
        const n = pageCount - page - 1;
        $('.pi').textContent = `Seite ${page + 1} von ${pageCount}`;
        left = n ? `noch ${n} ${n === 1 ? 'Seite' : 'Seiten'}` : cur.nextUrl ? 'weiter → nächstes Kapitel' : 'Ende';
      } else {
        const max = clip.scrollHeight - clip.clientHeight;
        pct = max > 0 ? clip.scrollTop / max : 1;
        $('.pi').textContent = Math.round(pct * 100) + ' %';
        if (pct >= 0.999 && cur.nextUrl) left = 'weiter → nächstes Kapitel';
      }
      $('.pr').textContent = left || '\u00a0';
      $('.prog i').style.width = (pct * 100).toFixed(1) + '%';
      if (cur.nextUrl && pct > 0.6) site.prefetch(cur.nextUrl); // nächstes Kapitel vorladen
      if (pct >= 0.999 && !cur.done) { cur.done = true; markRead(cur); } // Ende erreicht: als gelesen abhaken
    }

    function turn(dirn) {
      const fwd = dirn > 0;
      if (s.mode === 'scroll') {
        const atEdge = fwd ? clip.scrollTop + clip.clientHeight >= clip.scrollHeight - 2 : clip.scrollTop <= 0;
        if (atEdge) loadChapter(fwd ? cur.nextUrl : cur.prevUrl, fwd ? 'start' : 'end');
        else clip.scrollBy({ top: dirn * clip.clientHeight * 0.9, behavior: 'smooth' });
        return;
      }
      bars('hide');
      const target = page + dirn;
      if (target >= 0 && target < pageCount) go(target); else loadChapter(fwd ? cur.nextUrl : cur.prevUrl, fwd ? 'start' : 'end');
    }
    const next = () => turn(1), prev = () => turn(-1);

    // Kapitel nachladen, ohne die Seite neu zu laden (Vollbild und Andock-Position bleiben)
    async function loadChapter(url, at) {
      if (!url || loading) return;
      loading = true;
      $('.pr').textContent = 'lädt …';
      try {
        const d = await site.load(url);
        if (!d) throw new Error('kein Kapiteltext');
        cur = rendered = d;
        tryDo(() => history.pushState({ rrBook: 1 }, '', url));
        if (d.docTitle) document.title = d.docTitle;
        render(d);
        layout(false);
        if (s.mode === 'scroll') { clip.scrollTop = at === 'end' ? clip.scrollHeight : 0; updateInfo(); }
        else go(at === 'end' ? pageCount - 1 : 0);
        if (d.nextUrl) site.prefetch(d.nextUrl);
      } catch (e) {
        flag(at); location.href = url; // Notlösung: klassisch neu laden
      } finally {
        loading = false;
      }
    }

    function bars(how) {
      const hide = how === 'hide' || (how === 'toggle' && !bar.classList.contains('hidden'));
      bar.classList.toggle('hidden', hide); foot.classList.toggle('hidden', hide);
      $('.help').classList.remove('show'); $('.tocp').classList.remove('show'); $('.rwp').classList.remove('show');
    }

    function setOrig(on) {
      showOrig = on;
      pages.querySelectorAll('.rw').forEach(x => { x.textContent = on ? x.dataset.o : x.dataset.n; });
      const chip = $('.rwc'), n = +chip.dataset.n || 0;
      if (n) { chip.textContent = on ? '✎ Original' : '✎ ' + (rwCfg(cur) || {}).to + ' · ' + n; chip.classList.toggle('on', !on); }
      rwSegs(); layout(true);
    }
    function rwSegs() {
      $('.rwp [data-rw="orig"]').classList.toggle('sel', showOrig);
      $('.rwp [data-rw="adj"]').classList.toggle('sel', !showOrig);
      const n = +$('.rwc').dataset.n || 0;
      $('.rwp .info').textContent = n ? n + ' Stellen angepasst' : 'keine Stellen angepasst';
    }

    function showToc() {
      const p = $('.tocp');
      if (!cur.toc || cur.toc.length < 2 || !p.classList.toggle('show')) return;
      const read = new Set(progress.get(cur.seriesKey).read);
      p.replaceChildren(make('div', 'tt', cur.ficTitle || 'Kapitel'), ...cur.toc.map(c => {
        const b = make('button', [c.id === cur.id && 'cur', read.has(c.id) && 'done'].filter(Boolean).join(' '), c.title);
        b.onclick = () => { p.classList.remove('show'); if (c.id !== cur.id) loadChapter(c.url, 'start'); };
        return b;
      }));
      const c = p.querySelector('.cur'); if (c) c.scrollIntoView({ block: 'center' });
    }

    function act(a) {
      const cycle = (list, v) => list[(list.indexOf(v) + 1) % list.length];
      switch (a) {
        case 'close': return close();
        case 'prevch': return loadChapter(cur.prevUrl, 'start');
        case 'nextch': return loadChapter(cur.nextUrl, 'start');
        case 'help': return $('.help').classList.toggle('show');
        case 'toc': return showToc();
        case 'orig': return +$('.rwc').dataset.n ? setOrig(!showOrig) : undefined;
        case 'fs': s.view = fsEl() ? 'dock' : 'fs'; fsEl() ? exitFs() : enterFs(); return save();
        case 'bigger': s.size = Math.min(34, s.size + 1); break;
        case 'smaller': s.size = Math.max(13, s.size - 1); break;
        case 'font': s.font = (s.font + 1) % FONTS.length; break;
        case 'theme': s.theme = cycle(THEMES, s.theme); break;
        case 'mode': s.mode = cycle(['paged', 'scroll'], s.mode); break;
        case 'spread': s.spread = cycle(['auto', 'off', 'on'], s.spread); break;
      }
      save(); layout(true);
    }

    function open(at) {
      if (!cur) return;
      if (!host) build();
      if (rendered !== cur) { render(cur); rendered = cur; }
      isOpen = s.open = true; save();
      applyView();
      if (isDock()) window.scrollTo(0, 0);
      (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => requestAnimationFrame(() => {
        layout(false); if (at === 'end' && s.mode === 'paged') go(pageCount - 1); syncCheck(true);
      }));
    }
    function close() {
      closing = true; exitFs(); setTimeout(() => (closing = false), 500);
      isOpen = s.open = false; save();
      applyView();
      if (cur.url !== startUrl) location.reload(); // darunterliegende Seite auf das aktuelle Kapitel bringen
    }

    // ===== Weiterlesen auf anderen Geräten (über Royal Roads „Continue Reading“) =====
    const chapId = u => (String(u || '').match(/\/chapter\/(\d+)/) || [])[1] || null;
    const ficBase = (location.pathname.match(/^\/fiction\/\d+/) || [])[0];
    let lastSync = 0, declined = null, toastT;
    function toast(msg, label, fn) {
      const el = $('.toast'), b = el.querySelector('button');
      el.querySelector('span').textContent = msg;
      b.textContent = label; b.onclick = () => { el.classList.remove('show'); fn(); };
      el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 9000);
    }
    async function syncCheck(force) {
      if (!ficBase || !isOpen || loading || (!force && Date.now() - lastSync < 15000)) return;
      lastSync = Date.now();
      try {
        const r = await pageFetch(location.origin + ficBase, { credentials: 'include', cache: 'no-store' });
        if (!r.ok) return;
        const doc = new DOMParser().parseFromString(await r.text(), 'text/html');
        const a = [...doc.querySelectorAll('a')].find(el => /continue reading/i.test(el.textContent) && chapId(el.getAttribute('href')));
        if (!a) return;
        const target = new URL(a.getAttribute('href'), location.origin).href, tId = chapId(target), cId = chapId(cur.url);
        if (!tId || !cId || tId === cId || tId === declined) return;
        // Reihenfolge aus dem Inhaltsverzeichnis, sonst nach Kapitelnummer
        const toc = [...doc.querySelectorAll('#chapters a[href*="/chapter/"]')];
        const links = toc.length ? toc : [...doc.querySelectorAll('a[href*="/chapter/"]')]
          .filter(x => x !== a && !/continue|start reading|first chapter|latest chapter/i.test(x.textContent));
        const order = [...new Set(links.map(x => chapId(x.getAttribute('href'))).filter(Boolean))];
        const ti = order.indexOf(tId), ci = order.indexOf(cId);
        if (!(ti >= 0 && ci >= 0 ? ti > ci : +tId > +cId) || loading || !isOpen) return;
        const from = cur.url;
        await loadChapter(target, 'start');
        if (chapId(cur.url) === tId) toast('Auf einem anderen Gerät weitergelesen – weiter mit „' + cur.chapTitle + '“.', 'Zurück',
          () => { declined = tId; loadChapter(from, 'start'); });
      } catch (e) {}
    }
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncCheck(); });
    window.addEventListener('pageshow', () => syncCheck());
    window.addEventListener('focus', () => syncCheck());

    // ===== Tastatur ==========================================================
    const lastKey = {};
    const KEYS = { o: 'orig', i: 'toc', n: 'nextch', p: 'prevch', v: 'fs', '+': 'bigger', '=': 'bigger', '-': 'smaller', f: 'font', t: 'theme', m: 'mode', d: 'spread', '?': 'help' };
    // Gibt true zurück, wenn die Taste dem Buchmodus gehört; ausgeführt wird nur beim Drücken
    keyHandler = e => {
      const t = (e.composedPath && e.composedPath()[0]) || e.target, k = e.key || '', down = e.type === 'keydown';
      if (e.ctrlKey || e.metaKey || e.altKey || (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)))) return false;
      if (!isOpen) { if (k.toLowerCase() !== 'b' || !cur) return false; if (down) open(); return true; }
      const lb = $('.lb.show');
      if (lb) { if (!['Escape', ' ', 'Enter'].includes(k)) return false; if (down) lb.classList.remove('show'); return true; }
      const paged = s.mode === 'paged';
      const map = {
        ArrowRight: () => paged && next(), ArrowLeft: () => paged && prev(), PageDown: next, PageUp: prev,
        ' ': () => e.shiftKey ? prev() : next(), Escape: close,
        ArrowDown: () => paged ? next() : clip.scrollBy(0, 60), ArrowUp: () => paged ? prev() : clip.scrollBy(0, -60),
        Home: () => paged ? go(0) : (clip.scrollTop = 0), End: () => paged ? go(pageCount - 1) : (clip.scrollTop = clip.scrollHeight),
      };
      const fn = map[k] || (KEYS[k.toLowerCase()] && (() => act(KEYS[k.toLowerCase()])));
      if (!fn) return false;
      // Gedrückt gehaltene Tasten nicht wiederholen und sehr schnelle Doppelanschläge derselben Taste (z. B. Rapid
      // Trigger bei Hall-Effekt-Tastaturen) nur einmal zählen – sonst blättert ein Druck mehrere Seiten weiter
      if (down && !e.repeat && !(e.timeStamp - (lastKey[k] ?? -1e9) < 150)) { lastKey[k] = e.timeStamp; fn(); }
      return true;
    };

    // ===== Startknopf ===========================================================
    // Auf einer Kapitelseite: Buchmodus öffnen. Auf anderen Patreon-Seiten: dort weiterlesen, wo du warst.
    const fab = make('button');
    fab.style.cssText = 'position:fixed;right:18px;bottom:18px;z-index:2147483646;padding:10px 14px;font:600 14px system-ui,sans-serif;' +
      'color:#3b2f22;background:#f4ecd8;border:1px solid #d8c8a4;border-radius:999px;box-shadow:0 4px 14px rgba(0,0,0,.25);cursor:pointer;' +
      'max-width:min(80vw,380px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:none;'; // erst zeigen, wenn klar ist, was er anzeigt
    fab.addEventListener('click', () => {
      if (cur) { open(); if (fsOK && s.view === 'fs') enterFs(); }
      else if (fab.dataset.url) { flag('start'); location.href = fab.dataset.url; }
    });
    // unten rechts sitzen Patreons Sammlungsfenster bzw. Scribble Hubs Hochscroll-Knopf
    if (SITE !== 'royalroad') Object.assign(fab.style, { right: 'auto', left: '50%', transform: 'translateX(-50%)' });
    document.body.appendChild(fab);
    async function refresh() {
      startUrl = location.href;
      let problem = '';
      cur = await tryDo(() => site.init(), Promise.resolve(null)).catch(e => { problem = 'Patreon-Daten nicht geladen (' + e + ')'; return null; });
      // Hinweis auf Kapitelseiten, wenn es nicht geklappt hat – damit man sieht, woran es liegt
      if (!cur && !problem && SITE === 'patreon' && site.isPost() && /\b(chapter|ch\.?|kapitel)\s*\d+/i.test(document.title)) problem = 'kein Kapiteltext gefunden (gesperrt?)';
      const resume = !cur && SITE !== 'royalroad' ? progress.latest() : null;
      fab.textContent = cur ? '📖 Buchmodus' : problem ? '⚠︎ Buchmodus: ' + problem : resume ? '📖 Weiterlesen: ' + resume.title : '';
      fab.title = cur ? 'Buchmodus öffnen (B)' : problem || (resume ? resume.title : '');
      fab.dataset.url = !problem && resume ? resume.url : '';
      fab.style.display = cur || problem || resume ? '' : 'none';
    }
    await refresh();
    if (SITE === 'patreon') {
      let href = location.href;
      setInterval(() => {
        // Patreon baut die Seite nach dem Laden neu auf und entfernt dabei fremde Elemente: wieder einsetzen
        if (!fab.isConnected) document.body.appendChild(fab);
        if (host && !host.isConnected) document.body.appendChild(host);
        if (dockStyle && !dockStyle.isConnected) document.head.appendChild(dockStyle);
        // Patreon wechselt Seiten ohne Neuladen
        if (!isOpen && !loading && location.href !== href) { href = location.href; refresh(); }
      }, 1000);
    }

    const at = flag();
    if (cur && (at || s.open)) open(at);
  }
})();
