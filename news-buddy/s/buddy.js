/* BuddyWrite boot — pilot migration (2026-12-09). The GitHub token now lives
   server-side in buddy-server; pages sign Dave in with a Firebase email link
   (one tap per device) and write through the shared buddy-write.js library.
   This boot loads that library once per page, completes any email-link
   sign-in (BuddyWrite.init), and exposes window.__nbwBoot:
     .call(path, method, body) — drop-in for the old token ghApi; throws the
                                 same way, so local queues keep working
     .signedIn() -> Promise<boolean>
     .signIn(email)            — sends the one-tap email link
   Signed out or offline, .call throws and every module keeps its existing
   on-device queue / explain-in-place behavior. */
(function(){
  if (window.__nbwBoot) return;
  var libUrl = 'https://davedellaquila.github.io/buddy-system/s/buddy-write.js';
  try {
    var sc = document.querySelector('script[src$="s/buddy.js"]');
    if (sc && sc.src) { var derived = sc.src.replace(/news-buddy\/s\/buddy\.js.*$/, 's/buddy-write.js'); if (derived !== sc.src) libUrl = derived; }
  } catch(e){}
  var libP = null, authP = null;
  function loadLib(){
    if (window.BuddyWrite) return Promise.resolve(window.BuddyWrite);
    if (libP) return libP;
    libP = new Promise(function(res, rej){
      var s = document.createElement('script');
      s.src = libUrl;
      s.onload = function(){ if (window.BuddyWrite) res(window.BuddyWrite); else rej(new Error('Sign-in library failed to load.')); };
      s.onerror = function(){ rej(new Error('Sign-in library failed to load.')); };
      document.head.appendChild(s);
    });
    return libP;
  }
  function auth(){
    if (!authP) authP = loadLib().then(function(bw){ return bw.init(); }).catch(function(e){ return {status: 'error', error: e}; });
    return authP;
  }
  window.__nbwBoot = {
    call: function(path, method, body){
      return loadLib().then(function(bw){ return auth().then(function(){ return bw.call(path, method, body); }); });
    },
    signedIn: function(){ return auth().then(function(r){ return !!(r && r.status === 'signed-in'); }); },
    signIn: function(email){ return loadLib().then(function(bw){ return bw.signIn(email); }); }
  };
  auth();
})();

;
/* Attention action buttons — the fleet-standard set (Dave 2026-11-20):
   Done / Need more info / Later / Drop it on the item itself, with Undo,
   plus a free-text note (✎ Add a note…). Every disposition is stamped
   (kind · date · Dave), remembered on this device (buddyTree.v3 attnState /
   attnDone / attnNotes), and written to the buddy repo's docs/ingest.md via
   BuddyWrite — the same server-side write path as the brain-dump box.
   A dispositioned item stays visible in place with its stamp and leaves the
   open counts. Reference: hot-tub-buddy custom page + gen_basic_homepages.py. */
(function(){
  var tiles = document.querySelectorAll('.attn');
  if (!tiles.length) return;
  var dumpbox = document.querySelector('.dumpbox');
  var bid = (dumpbox && dumpbox.getAttribute('data-buddy-id')) || (function(){
    var p = location.pathname.replace(/\/+$/, '');
    return p.substring(p.lastIndexOf('/') + 1);
  })();
  function lsGet(){ try { return JSON.parse(localStorage.getItem('buddyTree.v3') || '{}'); } catch(e){ return {}; } }
  function lsSet(patch){ try { var s = lsGet(); for (var k in patch) s[k] = patch[k]; localStorage.setItem('buddyTree.v3', JSON.stringify(s)); } catch(e){} }
  function b64encode(str){
    var bytes = new TextEncoder().encode(str), bin = '';
    bytes.forEach(function(b){ bin += String.fromCharCode(b); });
    return btoa(bin);
  }
  async function ghApi(path, method, body){
    return window.__nbwBoot.call(path, method, body);
  }
  async function ghGetFile(repo, path){
    try {
      var j = await ghApi('/repos/davedellaquila/' + repo + '/contents/' + path);
      if (j && j.content) return {
        text: new TextDecoder().decode(Uint8Array.from(atob(j.content.replace(/\n/g, '')), function(c){ return c.charCodeAt(0); })),
        sha: j.sha
      };
    } catch(e){}
    return null;
  }
  var repo = null, buddyName = bid;
  async function resolveBuddy(){
    try {
      var r = await fetch('../buddies.json', {cache: 'no-store'});
      var d = await r.json();
      var buds = d.buddies || [];
      for (var i = 0; i < buds.length; i++) {
        if (buds[i].id === bid) {
          if (buds[i].repo) repo = buds[i].repo;
          if (buds[i].name) buddyName = buds[i].name;
          break;
        }
      }
    } catch(e){}
  }
  function rkey(aid, text){ return bid + '|' + (aid || ('text:' + text.slice(0, 60))); }
  function isResolved(aid, text){ var m = lsGet().attnDone || {}; return !!m[rkey(aid, text)]; }
  function setResolved(aid, text){ var s = lsGet(); var m = s.attnDone || {}; m[rkey(aid, text)] = 1; s.attnDone = m; lsSet(s); }
  function unsetResolved(aid, text){ var s = lsGet(); var m = s.attnDone || {}; delete m[rkey(aid, text)]; s.attnDone = m; lsSet(s); }
  /* Disposition stamps (Dave 2026-11-20): kind + date, remembered per item so
     a reload paints the state Dave chose; every tap also leaves a matching
     entry in this buddy's ingest through the same token-gated write. */
  function getState(aid, text){ var m = lsGet().attnState || {}; var v = m[rkey(aid, text)] || ''; var p = v.split('|'); return {kind: p[0] || '', date: p[1] || ''}; }
  function setState(aid, text, kind, date){ var s = lsGet(); var m = s.attnState || {}; if (kind) m[rkey(aid, text)] = kind + '|' + (date || ''); else delete m[rkey(aid, text)]; s.attnState = m; lsSet(s); }
  function todayStr(){ var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function stampText(kind, date){
    var tail = date ? ' · ' + date : '';
    if (kind === 'later') return 'Later — snoozed by Dave' + tail;
    if (kind === 'drop') return 'Dropped by Dave' + tail;
    return '✓ Cleared by Dave' + tail;
  }
  function paintResolved(tile, msg){
    tile.classList.add('resolved');
    var st = tile.querySelector('.attn-status');
    if (st) st.textContent = msg;
    if (st && !tile.querySelector('[data-act="undo"]')) {
      var ub = document.createElement('button');
      ub.type = 'button'; ub.className = 'attn-btn attn-undo'; ub.setAttribute('data-act', 'undo'); ub.textContent = 'Undo';
      st.parentNode.insertBefore(ub, st.nextSibling);
    }
  }
  function paintOpen(tile){
    tile.classList.remove('resolved');
    var st = tile.querySelector('.attn-status');
    if (st) st.textContent = '';
    var ub = tile.querySelector('[data-act="undo"]');
    if (ub) ub.remove();
  }
  /* Saved notes show on the card itself (Dave 2026-11-20), not just in the
     ingest: the latest note per item renders under the status and persists
     in localStorage (attnNotes) across reloads. */
  function paintNote(tile, aid, text){
    var m = lsGet().attnNotes || {}; var n = m[rkey(aid, text)];
    var el = tile.querySelector('.attn-note-shown');
    if (!n) { if (el) el.remove(); return; }
    if (!el) {
      el = document.createElement('div'); el.className = 'attn-note-shown';
      var st = tile.querySelector('.attn-status');
      if (st) st.parentNode.insertBefore(el, st.nextSibling); else tile.appendChild(el);
    }
    el.textContent = '📝 “' + n.text + '” — Dave' + (n.date ? ' · ' + n.date : '');
  }
  function saveNote(aid, text, note){
    var s = lsGet(); var m = s.attnNotes || {};
    m[rkey(aid, text)] = {text: note, date: todayStr()};
    s.attnNotes = m; lsSet(s);
  }
  async function sendAction(tile, entry, okMsg){
    var st = tile.querySelector('.attn-status');
    var btns = tile.querySelectorAll('.attn-btn');
    if (!await window.__nbwBoot.signedIn()) { st.textContent = 'Sign in using the Brain dump section above to enable actions.'; return false; }
    if (!repo) { st.textContent = 'No repo linked for this buddy yet.'; return false; }
    btns.forEach(function(b){ b.disabled = true; });
    st.textContent = 'Working…';
    try {
      var NL = String.fromCharCode(10);
      var stamp = new Date().toLocaleString();
      var cur = await ghGetFile(repo, 'docs/ingest.md');
      var base = cur ? cur.text : '# Ingest log — ' + buddyName + NL + NL;
      var body = {message: 'Attention action for ' + bid, content: b64encode(base + '## ' + stamp + NL + NL + entry + NL + NL)};
      if (cur && cur.sha) body.sha = cur.sha;
      await ghApi('/repos/davedellaquila/' + repo + '/contents/docs/ingest.md', 'PUT', body);
      st.textContent = okMsg;
      return true;
    } catch(err){
      st.textContent = 'Save failed: ' + (err.message || err);
      btns.forEach(function(b){ b.disabled = false; });
      return false;
    }
  }
  function enableUndo(tile){ var ub = tile.querySelector('[data-act="undo"]'); if (ub) ub.disabled = false; }
  function enableAll(tile){ tile.querySelectorAll('.attn-btn').forEach(function(b){ b.disabled = false; }); }
  tiles.forEach(function(tile){
    var aid = tile.getAttribute('data-attn-id') || '';
    var textEl = tile.querySelector('.attn-text');
    var text = textEl ? textEl.textContent.trim().replace(/\s+/g, ' ') : '';
    var st0 = getState(aid, text);
    if (st0.kind) paintResolved(tile, stampText(st0.kind, st0.date));
    else if (isResolved(aid, text)) paintResolved(tile, '✓ Cleared by Dave');
    paintNote(tile, aid, text);
    tile.addEventListener('click', function(ev){
      var btn = ev.target.closest ? ev.target.closest('.attn-btn') : null;
      if (!btn || btn.disabled) return;
      var act = btn.getAttribute('data-act');
      var idBit = aid ? ' (attention id: ' + aid + ')' : '';
      if (act === 'done') {
        var d1 = todayStr();
        setResolved(aid, text); setState(aid, text, 'done', d1);
        paintResolved(tile, stampText('done', d1));
        sendAction(tile,
          'DONE — Dave marked this done on the homepage: "' + text + '"' + idBit + '. Stamp: cleared · ' + d1 + ' · Dave. Please remove it from the attention section of the homepage.',
          stampText('done', d1)).then(function(){ enableUndo(tile); });
      } else if (act === 'later') {
        var d2 = todayStr();
        setState(aid, text, 'later', d2);
        paintResolved(tile, stampText('later', d2));
        sendAction(tile,
          'LATER — Dave snoozed this item on the homepage: "' + text + '"' + idBit + '. Stamp: later · ' + d2 + ' · Dave. Resurface it later.',
          stampText('later', d2)).then(function(){ enableUndo(tile); });
      } else if (act === 'drop') {
        var d3 = todayStr();
        setResolved(aid, text); setState(aid, text, 'drop', d3);
        paintResolved(tile, stampText('drop', d3));
        sendAction(tile,
          'DROPPED — Dave dropped this item on the homepage: "' + text + '"' + idBit + '. Stamp: dropped · ' + d3 + ' · Dave. Remove it from the open list.',
          stampText('drop', d3)).then(function(){ enableUndo(tile); });
      } else if (act === 'undo') {
        unsetResolved(aid, text); setState(aid, text, '');
        paintOpen(tile);
        var st = tile.querySelector('.attn-status');
        if (st) st.textContent = 'Reopened — it needs attention again.';
        sendAction(tile,
          'REOPENED — Dave undid the disposition on: "' + text + '"' + idBit + '. It needs attention again.',
          'Reopened — it needs attention again.').then(function(){ enableAll(tile); });
      } else if (act === 'info') {
        sendAction(tile,
          'FOLLOW-UP — Dave needs more info on: "' + text + '"' + idBit + '. Please follow up with him.',
          'Sent — ' + buddyName + ' will follow up.').then(function(){ enableAll(tile); });
      } else if (act === 'note') {
        var nb = tile.querySelector('.attn-notebox');
        if (nb) { nb.classList.toggle('open'); var ta = nb.querySelector('textarea'); if (ta && nb.classList.contains('open')) ta.focus(); }
      } else if (act === 'note-cancel') {
        var nb2 = tile.querySelector('.attn-notebox');
        if (nb2) nb2.classList.remove('open');
      } else if (act === 'note-save') {
        var nb3 = tile.querySelector('.attn-notebox');
        var ta3 = nb3 ? nb3.querySelector('textarea') : null;
        var note = ta3 ? ta3.value.trim() : '';
        var st4 = tile.querySelector('.attn-status');
        if (!note) { if (st4) st4.textContent = 'Write the note first, then save.'; return; }
        saveNote(aid, text, note);
        paintNote(tile, aid, text);
        sendAction(tile,
          'NOTE — Dave added a note on: "' + text + '"' + idBit + ': "' + note + '"',
          'Note saved — ' + buddyName + ' has it.').then(function(ok){
            enableAll(tile);
            if (ok && nb3) { nb3.classList.remove('open'); ta3.value = ''; }
          });
      }
    });
  });
  resolveBuddy();
})();

;

/* NBVoice: the read-aloud voice picker. First Listen click opens the picker.
   The free set is 10 voices re-dealt at random on every page load (so non-tippers
   get variety); the rest unlock with a tip. Choice saved in localStorage.
   embedList() renders the same picker UI inline (used by the settings dialog).
   Owner bypass (Dave 2026-10-20): opening any page once with ?owner=1 sets a
   per-device localStorage flag that unlocks every voice on that device, so the
   owner can audition the whole set. Public visitors keep the tip-jar gate. */
window.NBVoice = (function(){
  var KEY = 'newsBuddyVoiceURI';
  var TIP_URL = 'https://ko-fi.com/davedellaquila';
  var FREE_N = 10;
  var OWNER_KEY = 'newsBuddyOwner';
  /* Owner bypass: ?owner=1 on any page persists the unlock flag on this device. */
  function ownerMode(){
    try {
      if (/[?&]owner=1(?:&|#|$)/.test(window.location.search || '')) {
        localStorage.setItem(OWNER_KEY, '1');
        return true;
      }
      return localStorage.getItem(OWNER_KEY) === '1';
    } catch(e){ return false; }
  }
  /* Hand-written persona for each newsreader voice: a 1-2 sentence description
     (shown in the picker) and a signature sample line (spoken on preview). */
  var VOICE_PERSONAS = {
    'cellos': {
      desc: 'Deep, unhurried, and reassuring — the evening-bulletin voice. Cellos reads every story like it matters, because to him it does.',
      sample: 'Good morning. Here is what the world did while you were sleeping.'
    },
    'yuna': {
      desc: 'Bright and precise with a morning-show spark. Yuna delivers the headlines at a clip — for listeners who like their news quick and clean.',
      sample: '좋은 아침입니다. 오늘의 주요 뉴스를 전해드리겠습니다.'
    },
    'lana': {
      desc: 'Warm and melodic, like a friend catching you up over coffee. Lana softens the hard news without ever hiding it.',
      sample: 'Dobro jutro. Evo što se događa u svijetu.'
    },
    'satu': {
      desc: 'Calm, dry, and wonderfully deadpan — "satu" means fairy tale, and she reads the news like one for grown-ups. Nothing rattles her.',
      sample: 'Hyvää huomenta. Tässä päivän uutiset, rauhallisesti.'
    },
    'mónica': {
      desc: 'Vivid and expressive with a storyteller\u2019s flair. Mónica doesn\u2019t just read the news — she performs it.',
      sample: 'Buenos días. Estas son las noticias que no te puedes perder.'
    }
  };
  function languageName(code){
    var m = {en:'English', ko:'Korean', hr:'Croatian', fi:'Finnish', es:'Spanish', de:'German',
      fr:'French', it:'Italian', pt:'Portuguese', nl:'Dutch', sv:'Swedish', da:'Danish',
      nb:'Norwegian', zh:'Chinese', ja:'Japanese', ru:'Russian', ar:'Arabic', hi:'Hindi',
      pl:'Polish', tr:'Turkish', cs:'Czech', el:'Greek', he:'Hebrew', hu:'Hungarian',
      ro:'Romanian', sk:'Slovak', th:'Thai', uk:'Ukrainian', vi:'Vietnamese', id:'Indonesian',
      ms:'Malay'};
    var p = String(code || '').split(/[-_]/)[0].toLowerCase();
    return m[p] || 'another language';
  }
  function baseName(v){ return String(v.name).split('(')[0].trim(); }
  /* Dave 2026-10-19: every voice gets a one-sentence description that leads with
     its accent, so he can tell what it will sound like before previewing. */
  function accentName(lang){
    var p = String(lang || '').toLowerCase().replace('_', '-');
    var m = {
      'en-us':'American English', 'en-gb':'British English', 'en-au':'Australian English',
      'en-ie':'Irish English', 'en-za':'South African English', 'en-in':'Indian English',
      'en-ca':'Canadian English', 'en-nz':'New Zealand English', 'en-scotland':'Scottish English',
      'es-es':'Spanish (Spain)', 'es-mx':'Spanish (Mexican)', 'es-us':'Spanish (US)',
      'fr-fr':'French', 'fr-ca':'Canadian French', 'de-de':'German', 'it-it':'Italian',
      'pt-br':'Brazilian Portuguese', 'pt-pt':'Portuguese', 'nl-nl':'Dutch', 'sv-se':'Swedish',
      'da-dk':'Danish', 'nb-no':'Norwegian', 'no-no':'Norwegian', 'fi-fi':'Finnish',
      'ko-kr':'Korean', 'ja-jp':'Japanese', 'zh-cn':'Mandarin Chinese',
      'zh-tw':'Taiwanese Mandarin', 'zh-hk':'Cantonese', 'ru-ru':'Russian', 'ar-sa':'Arabic',
      'hi-in':'Hindi', 'pl-pl':'Polish', 'tr-tr':'Turkish', 'cs-cz':'Czech', 'el-gr':'Greek',
      'he-il':'Hebrew', 'hu-hu':'Hungarian', 'ro-ro':'Romanian', 'sk-sk':'Slovak',
      'th-th':'Thai', 'uk-ua':'Ukrainian', 'vi-vn':'Vietnamese', 'id-id':'Indonesian',
      'ms-my':'Malay', 'hr-hr':'Croatian'
    };
    if (m[p]) return m[p];
    var base = languageName(p);
    return base === 'another language' ? '' : base;
  }
  var VOICE_NOTES = {
    'samantha': 'a warm, natural female voice — the classic iPhone default',
    'alex': 'a crisp male voice with a polished broadcast tone',
    'daniel': 'a measured male voice, calm and authoritative',
    'karen': 'a friendly female voice, bright and clear',
    'moira': 'a female voice with a soft lilt',
    'tessa': 'a female voice, warm and unhurried',
    'fiona': 'a female voice with a gentle burr',
    'fred': 'a flat, robotic male voice — charmingly old-school',
    'victoria': 'a bright female voice, slightly formal',
    'allison': 'a clear female voice, even and professional',
    'ava': 'a smooth female voice with a relaxed, modern tone',
    'susan': 'a steady female voice, calm and clear',
    'tom': 'a male voice, casual and plain-spoken',
    'aaron': 'a younger-sounding male voice',
    'nicky': 'a female voice, upbeat and conversational',
    'google us english': 'Google\u2019s clean, neutral American voice',
    'google uk english female': 'Google\u2019s crisp, even British female voice',
    'google uk english male': 'Google\u2019s crisp, even British male voice'
  };
  function voicePersona(v){
    var hit = VOICE_PERSONAS[baseName(v).toLowerCase()];
    if (hit) return hit;
    var accent = accentName(v.lang);
    var note = VOICE_NOTES[baseName(v).toLowerCase()];
    var d;
    if (note) d = (accent ? accent + ' — ' : '') + note + '.';
    else if (accent) d = 'Reads the edition in ' + accent + ' with a steady broadcast cadence.';
    else d = 'Reads your morning briefing with a steady broadcast cadence.';
    return { desc: d, sample: 'Good morning. Here are today\u2019s headlines.' };
  }
  var voices = [], loaded = false, waiters = [];
  var freeVoices = [], lockedVoices = [];
  var supported = ('speechSynthesis' in window);
  function savedURI(){ try { return localStorage.getItem(KEY) || ''; } catch(e){ return ''; } }
  /* Dave 2026-10-20: quality first. Raw getVoices() order buries the good
     voices among foreign-language and novelty ones (Cellos was the shipped
     mascot persona), and the old random deal could leave Samantha out of
     the free set entirely. rankVoices puts the high-quality natural
     English voices first (Enhanced/Premium builds, Samantha, then the
     named natural set, then other English), other languages next, and the
     novelty set last. Quality is tagged for the picker rows. */
  var HQ_NAMES = {samantha:1, alex:1, allison:1, ava:1, susan:1, nicky:1, aaron:1, tom:1,
    daniel:1, karen:1, moira:1, tessa:1, fiona:1, serena:1, kate:1, oliver:1, lee:1,
    'google us english':1, 'google uk english female':1, 'google uk english male':1,
    'microsoft zira':1, 'microsoft david':1, 'microsoft aria':1, 'microsoft jenny':1,
    'microsoft guy':1, 'microsoft christopher':1};
  var NOVELTY = {albert:1, 'bad news':1, bahh:1, bells:1, boing:1, bubbles:1, cellos:1,
    'deranged':1, fred:1, 'good news':1, hysterical:1, 'pipe organ':1, trinoids:1,
    whisper:1, zarvox:1, 'junior':1, kathy:1, 'princess':1, ralph:1, vicki:1, victoria:1,
    agon:1, 'organ':1};
  function voiceQuality(v){
    var n = baseName(v).toLowerCase();
    if (/enhanced|premium/.test(n)) return {t:0, label:'Enhanced'};
    if (/natural|neural/.test(n)) return {t:0, label:'High quality'};
    if (n === 'samantha') return {t:1, label:'High quality'};
    if (HQ_NAMES[n]) return {t:2, label:'High quality'};
    if (/^en([-_]|$)/i.test(v.lang || '')) return {t:3, label:''};
    if (NOVELTY[n]) return {t:5, label:'Novelty'};
    return {t:4, label:''};
  }
  function rankVoices(list){
    return list.map(function(v, i){ return {v: v, i: i, q: voiceQuality(v)}; })
      .sort(function(a, b){ return (a.q.t - b.q.t) || (a.i - b.i); })
      .map(function(x){ return x.v; });
  }
  function shuffled(){
    var a = voices.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function deal(){
    var all = rankVoices(voices);
    var cur = savedURI(), sv = null, i;
    for (i = 0; i < all.length; i++) if (all[i].voiceURI === cur) { sv = all.splice(i, 1)[0]; break; }
    if (ownerMode()) { freeVoices = all; lockedVoices = []; }
    else { freeVoices = all.slice(0, FREE_N); lockedVoices = all.slice(FREE_N); }
    if (sv) freeVoices.unshift(sv);
  }
  var grabRetries = 0;
  function grab(){
    if (!supported) return;
    try {
      var v = window.speechSynthesis.getVoices();
      if (!v || !v.length) return;
      if (!loaded) {
        loaded = true; voices = v; deal();
        waiters.forEach(function(w){ try { w(); } catch(e){} }); waiters = [];
        /* The first list can be a stub: Safari often answers with a single
           voice and delivers the full inventory a moment later. Re-arm a
           few times so the stub gets replaced by the real list. */
        if (v.length <= 2 && grabRetries < 3) {
          grabRetries++;
          setTimeout(function(){ loaded = false; grab(); }, 900);
        }
      } else if (v.length > voices.length) {
        voices = v; deal();
      }
    } catch(e){}
  }
  if (supported) {
    grab();
    window.speechSynthesis.onvoiceschanged = grab;
    setTimeout(grab, 1500);
  }
  function ready(fn){
    if (!supported) { fn([]); return; }
    if (loaded) fn(voices); else waiters.push(function(){ fn(voices); });
  }
  function pick(){
    var uri = savedURI();
    var i;
    if (uri) for (i = 0; i < voices.length; i++) if (voices[i].voiceURI === uri) return voices[i];
    /* No saved choice: default to the best voice the device has: an Enhanced
       or Premium English build first, then Samantha, then any high-quality
       named voice, then any en-US, then any English. (Dave 2026-10-20: the
       old fallback could land on a compact en-US voice that sounded awful.) */
    var tiers = [
      function(v){ return /enhanced|premium|natural|neural/i.test(v.name) && /^en([-_]|$)/i.test(v.lang || ''); },
      function(v){ return /samantha/i.test(v.name) && /^en([-_]US)?$/i.test(v.lang || ''); },
      function(v){ return voiceQuality(v).t <= 2; },
      function(v){ return /^en([-_]US)?$/i.test(v.lang || ''); },
      function(v){ return /^en([-_]|$)/i.test(v.lang || ''); }
    ];
    for (var t = 0; t < tiers.length; t++)
      for (i = 0; i < voices.length; i++) if (tiers[t](voices[i])) return voices[i];
    return null;
  }
  function preview(v){
    if (!supported) return;
    try {
      window.speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(voicePersona(v).sample);
      u.voice = v;
      window.speechSynthesis.speak(u);
    } catch(e){}
  }
  function closePicker(){
    var ov = document.getElementById('vpOverlay');
    if (ov && ov.parentNode) ov.parentNode.removeChild(ov);
    try { window.speechSynthesis.cancel(); } catch(e){}
  }
  function row(v, isCurrent, locked){
    var r = document.createElement('div');
    r.className = 'vp-row' + (isCurrent ? ' current' : '') + (locked ? ' locked' : '');
    r.dataset.vuri = v.voiceURI;
    if (locked) {
      var lk = document.createElement('div'); lk.className = 'vp-check'; lk.textContent = '🔒';
      var nm = document.createElement('div'); nm.className = 'nm';
      var b = document.createElement('b'); b.textContent = baseName(v);
      var s = document.createElement('span'); var qL = voiceQuality(v); var tagL = qL.label || (VOICE_NOTES[baseName(v).toLowerCase()] ? 'High quality' : ''); s.textContent = (v.lang || '') + (tagL ? ' · ' + tagL : '') + ' · unlock with a tip';
      nm.appendChild(b); nm.appendChild(s);
      var dl = document.createElement('div'); dl.className = 'vp-desc'; dl.textContent = voicePersona(v).desc;
      r.appendChild(lk); r.appendChild(nm); r.appendChild(dl);
    } else {
      var pv = document.createElement('button');
      pv.className = 'vp-prev'; pv.textContent = '▶'; pv.title = 'Preview this voice'; pv.setAttribute('aria-label', 'Preview ' + v.name);
      pv.addEventListener('click', function(ev){ ev.stopPropagation(); preview(v); });
      var nm2 = document.createElement('div'); nm2.className = 'nm';
      var b2 = document.createElement('b'); b2.textContent = baseName(v);
      var s2 = document.createElement('span'); var q2 = voiceQuality(v); var tag2 = q2.label || (VOICE_NOTES[baseName(v).toLowerCase()] ? 'High quality' : ''); s2.textContent = (v.lang || '') + (tag2 ? ' · ' + tag2 : '') + (v.default ? ' · device default' : '');
      nm2.appendChild(b2); nm2.appendChild(s2);
      var d2 = document.createElement('div'); d2.className = 'vp-desc'; d2.textContent = voicePersona(v).desc;
      var ck = document.createElement('div'); ck.className = 'vp-check'; ck.textContent = isCurrent ? '✓' : '';
      r.appendChild(pv); r.appendChild(nm2); r.appendChild(d2); r.appendChild(ck);
    }
    return r;
  }
  function refreshChecks(list, curURI){
    list.querySelectorAll('.vp-row').forEach(function(r){
      if (r.classList.contains('locked')) return;
      var on = r.dataset.vuri === curURI;
      r.classList.toggle('current', on);
      var ck = r.querySelector('.vp-check');
      if (ck) ck.textContent = on ? '✓' : '';
    });
  }
  /* Render the picker list UI into any container. onPick(v) fires on selection. */
  function embedList(container, onPick){
    ready(function(){
      while (container.firstChild) container.removeChild(container.firstChild);
      var cur = savedURI();
      var sub = document.createElement('div'); sub.className = 'vp-sub';
      sub.textContent = freeVoices.length ? 'Tap ▶ to preview a voice — tap the row to choose it' : 'No voices found on this device yet';
      container.appendChild(sub);
      var list = document.createElement('div'); list.className = 'vp-list';
      freeVoices.forEach(function(v){
        var r = row(v, v.voiceURI === cur, false);
        r.addEventListener('click', function(){
          try { localStorage.setItem(KEY, v.voiceURI); } catch(e){}
          refreshChecks(list, v.voiceURI);
          if (onPick) onPick(v);
        });
        list.appendChild(r);
      });
      if (lockedVoices.length) {
        var sub2 = document.createElement('div'); sub2.className = 'vp-sub';
        sub2.textContent = '🔒 ' + lockedVoices.length + ' more voices';
        list.appendChild(sub2);
        lockedVoices.forEach(function(v){ list.appendChild(row(v, false, true)); });
      }
      container.appendChild(list);
      var tip = document.createElement('div'); tip.className = 'vp-tip';
      if (ownerMode()) {
        tip.textContent = 'Owner mode is on for this device — every voice is unlocked here. Visitors still see the tip-jar set.';
      } else {
        tip.innerHTML = 'Enjoying the paper? <a href="' + TIP_URL + '" target="_blank" rel="noopener">Tip the jar</a> to unlock every voice.';
      }
      container.appendChild(tip);
    });
  }
  function openPicker(onDone){
    ready(function(){
      closePicker();
      var ov = document.createElement('div');
      ov.className = 'vp-overlay'; ov.id = 'vpOverlay';
      ov.addEventListener('click', function(ev){ if (ev.target === ov) closePicker(); });
      var card = document.createElement('div');
      card.className = 'vp-card'; card.setAttribute('role','dialog'); card.setAttribute('aria-label','Choose a reading voice');
      var head = document.createElement('div'); head.className = 'vp-head';
      var h = document.createElement('h3'); h.textContent = '🎙 Choose your newsreader';
      var x = document.createElement('button'); x.className = 'vp-close'; x.textContent = '✕'; x.setAttribute('aria-label','Close');
      x.addEventListener('click', closePicker);
      head.appendChild(h); head.appendChild(x); card.appendChild(head);
      var wrap = document.createElement('div');
      card.appendChild(wrap);
      ov.appendChild(card);
      document.body.appendChild(ov);
      embedList(wrap, function(){ closePicker(); if (onDone) onDone(); });
    });
  }
  function ensure(fn){
    if (!supported) { if (fn) fn(); return; }
    ready(function(){
      if (savedURI() && pick()) { if (fn) fn(); }
      else openPicker(fn);
    });
  }
  return {pick: pick, chosen: function(){ return !!savedURI(); }, openPicker: openPicker, ensure: ensure, embedList: embedList, supported: supported};
})();

;

/* Read-aloud: whole edition + per-story + full article, via the device's speech
   engine (no network, no tokens, nothing pre-generated). Buttons are injected so
   the daily refresh never has to rebuild them.
   Play flow: every play click opens the voice picker panel (saved voice
   pre-checked); choosing a voice starts the audio; dismissing plays nothing. */
(function(){
  if (!('speechSynthesis' in window)) return;
  var synth = window.speechSynthesis;
  var editionBtn = null, sectionBtn = null, articleBtn = null;
  var queue = [], qIndex = 0;
  var editionMode = false, sectionMode = false, articleMode = false;
  var currentBtn = null, detailArticle = null;

  function clean(t){ return String(t || '').trim().replace(/\s+/g, ' '); }
  function headText(h3){
    if (!h3) return '';
    var c = h3.cloneNode(true);
    c.querySelectorAll('.thin,.story-listen,.story-vote,.story-controls').forEach(function(s){ s.remove(); });
    return clean(c.textContent);
  }
  /* Headline + summary: homepage cards (h3 + .dek) and section items (h3 + p.body). */
  function storyText(el){
    var head = headText(el.querySelector('h3'));
    var body = '';
    var dek = el.querySelector('.dek');
    if (dek) body = clean(dek.textContent);
    else {
      var parts = [];
      el.querySelectorAll('p.body').forEach(function(p){ var t = clean(p.textContent); if (t) parts.push(t); });
      body = parts.join(' ');
    }
    return (head + '. ' + body).trim();
  }
  /* Full article detail page: headline + every section (what it's about, why it
     matters, about the source). */
  function articleFullText(article){
    var parts = [headText(article.querySelector('h3'))];
    article.querySelectorAll('h4.sec, p.body').forEach(function(el){
      var t = clean(el.textContent);
      if (t) parts.push(t);
    });
    return parts.filter(Boolean).join('. ');
  }
  function chunkText(text){
    var sentences = text.match(/[^.!?]+[.!?]+/g) || [text];
    var chunks = [], cur = '';
    sentences.forEach(function(s){
      if (cur && (cur + s).length > 220) { chunks.push(cur.trim()); cur = s; }
      else cur += s;
    });
    if (cur.trim()) chunks.push(cur.trim());
    return chunks;
  }
  function speak(text, onend){
    var chunks = chunkText(text), i = 0;
    (function next(){
      if (i >= chunks.length) { if (onend) onend(); return; }
      var u = new SpeechSynthesisUtterance(chunks[i++]);
      u.onend = next; u.onerror = next;
      try { var pv = (window.NBVoice && NBVoice.pick()); if (pv) u.voice = pv; } catch(e){}
      synth.speak(u);
    })();
  }
  function paintOff(){
    document.querySelectorAll('article.story.reading, .storyitem.reading').forEach(function(a){ a.classList.remove('reading'); });
    document.querySelectorAll('.story-listen.playing').forEach(function(b){ b.classList.remove('playing'); b.textContent = '\uD83C\uDFA7'; });
    if (editionBtn) { editionBtn.classList.remove('playing'); editionBtn.textContent = '\uD83C\uDFA7 Listen to this edition'; }
    if (sectionBtn) { sectionBtn.classList.remove('playing'); sectionBtn.textContent = '\uD83C\uDFA7 Listen to this section'; }
    if (articleBtn) { articleBtn.classList.remove('playing'); articleBtn.textContent = '\uD83C\uDFA7 Listen to this article'; }
    currentBtn = null;
  }
  function stopAll(){ synth.cancel(); queue = []; qIndex = 0; editionMode = false; sectionMode = false; articleMode = false; paintOff(); }
  function playQueue(){
    if (qIndex >= queue.length) { stopAll(); return; }
    var item = queue[qIndex++];
    document.querySelectorAll('article.story.reading, .storyitem.reading').forEach(function(a){ a.classList.remove('reading'); });
    if (item.el) item.el.classList.add('reading');
    if (item.btn) { document.querySelectorAll('.story-listen.playing').forEach(function(b){ b.classList.remove('playing'); b.textContent = '\uD83C\uDFA7'; }); item.btn.classList.add('playing'); item.btn.textContent = '\u23F9'; }
    speak(item.text, playQueue);
  }
  function withVoice(fn){
    if (!window.NBVoice) { fn(); return; }
    NBVoice.openPicker(fn);
  }
  function storyControls(h3){
    /* Controls live in the card's .card-top row above the headline, NOT in
       the h3 (Dave fix, 2026-11-15: controls inside the flex h3 squeezed
       headlines into a narrow column on phone-width cards). */
    var card = h3.closest('article.story, .storyitem') || h3.parentNode;
    var row = card ? card.querySelector('.card-top') : null;
    if (!row) { row = document.createElement('div'); row.className = 'card-top'; h3.parentNode.insertBefore(row, h3); }
    var c = row.querySelector('.story-controls');
    if (!c) { c = document.createElement('span'); c.className = 'story-controls'; row.appendChild(c); }
    return c;
  }
  function playStory(el, btn){
    if (currentBtn === btn) { stopAll(); return; }
    withVoice(function(){
      stopAll();
      var text = storyText(el);
      if (!text) return;
      currentBtn = btn;
      el.classList.add('reading');
      btn.classList.add('playing'); btn.textContent = '\u23F9';
      speak(text, stopAll);
    });
  }
  function playEdition(){
    if (editionMode) { stopAll(); return; }
    withVoice(function(){
      stopAll();
      editionMode = true;
      if (editionBtn) { editionBtn.classList.add('playing'); editionBtn.textContent = '\u23F9 Stop'; }
      queue = [];
      document.querySelectorAll('section').forEach(function(sec){
        var h2 = sec.querySelector('.sec-head h2');
        if (!h2) return;
        var articles = sec.querySelectorAll('article.story');
        if (!articles.length) return;
        queue.push({text: clean(h2.textContent) + '.', el: null, btn: null});
        articles.forEach(function(a){
          queue.push({text: storyText(a), el: a, btn: a.querySelector('.story-listen')});
        });
      });
      playQueue();
    });
  }
  function playSection(){
    if (sectionMode) { stopAll(); return; }
    withVoice(function(){
      stopAll();
      sectionMode = true;
      if (sectionBtn) { sectionBtn.classList.add('playing'); sectionBtn.textContent = '\u23F9 Stop'; }
      queue = [];
      var h1 = document.querySelector('main.secpage h1');
      if (h1) queue.push({text: clean(h1.textContent) + '.', el: null, btn: null});
      document.querySelectorAll('.storyitem').forEach(function(si){
        queue.push({text: storyText(si), el: si, btn: si.querySelector('.story-listen')});
      });
      playQueue();
    });
  }
  function playArticle(){
    if (!detailArticle) return;
    if (articleMode) { stopAll(); return; }
    withVoice(function(){
      stopAll();
      var text = articleFullText(detailArticle);
      if (!text) return;
      articleMode = true;
      detailArticle.classList.add('reading');
      if (articleBtn) { articleBtn.classList.add('playing'); articleBtn.textContent = '\u23F9 Stop'; }
      speak(text, stopAll);
    });
  }
  function listenButton(label, aria){
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'listen-edition';
    b.textContent = '\uD83C\uDFA7 ' + label;
    b.setAttribute('aria-label', aria);
    return b;
  }
  /* Homepage: edition button + voice switcher in the dateline. */
  var dateline = document.querySelector('.dateline');
  if (dateline) {
    editionBtn = listenButton('Listen to this edition', 'Read the whole edition aloud');
    editionBtn.addEventListener('click', playEdition);
    dateline.appendChild(editionBtn);
    var vb = document.createElement('button');
    vb.type = 'button';
    vb.className = 'voice-change';
    vb.textContent = '\uD83C\uDFA4';
    vb.title = 'Change reading voice';
    vb.setAttribute('aria-label', 'Change reading voice');
    vb.addEventListener('click', function(){ if (window.NBVoice) NBVoice.openPicker(); });
    dateline.appendChild(vb);
  }
  /* Section pages: "Listen to this section" after the lede. */
  var secpage = document.querySelector('main.secpage');
  if (secpage) {
    sectionBtn = listenButton('Listen to this section', 'Read this section aloud');
    sectionBtn.addEventListener('click', playSection);
    var lede = secpage.querySelector('p.lede') || secpage.querySelector('h1');
    if (lede && lede.after) lede.after(sectionBtn);
    else secpage.insertBefore(sectionBtn, secpage.firstChild);
  }
  /* Article detail pages: the article with h4.sec sections gets a full-article button. */
  document.querySelectorAll('article.story').forEach(function(a){
    if (a.querySelector('h4.sec')) detailArticle = a;
  });
  if (detailArticle) {
    articleBtn = listenButton('Listen to this article', 'Read this article aloud');
    articleBtn.addEventListener('click', playArticle);
    var byline = detailArticle.querySelector('p.byline');
    if (byline && byline.after) byline.after(articleBtn);
    else detailArticle.insertBefore(articleBtn, detailArticle.firstChild);
  }
  /* Per-story speaker buttons: homepage cards and section-page items.
     A named, re-runnable decoration (window.__nbDecorate.listen) so the
     per-section refresh can wire up fresh-batch cards swapped in later. */
  function decorateListen(root){
    (root || document).querySelectorAll('article.story h3, .storyitem h3').forEach(function(h3){
      if (h3.querySelector('.story-listen')) return;
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'story-listen';
      b.textContent = '\uD83C\uDFA7';
      b.title = 'Read this story aloud';
      b.setAttribute('aria-label', 'Read this story aloud');
      b.addEventListener('click', function(ev){
        ev.preventDefault(); ev.stopPropagation();
        var el = h3.closest('article.story, .storyitem');
        if (el) playStory(el, b);
      });
      storyControls(h3).appendChild(b);
    });
  }
  window.__nbDecorate = window.__nbDecorate || {};
  window.__nbDecorate.listen = decorateListen;
  decorateListen(document);
  window.addEventListener('pagehide', function(){ try { synth.cancel(); } catch(e){} });
})();

;
/* Story votes: thumbs up/down per article. Instant state in localStorage; durable log appended to the repo's docs/story-votes.md (via BuddyWrite — same write path as the brain-dump box). */
(function(){
  var box = document.querySelector('.dumpbox');
  var bid = (box && box.getAttribute('data-buddy-id')) || 'news-buddy';
  function lsGet(){ try { return JSON.parse(localStorage.getItem('buddyTree.v3') || '{}'); } catch(e){ return {}; } }
  function lsSet(patch){ try { var s = lsGet(); for (var k in patch) s[k] = patch[k]; localStorage.setItem('buddyTree.v3', JSON.stringify(s)); } catch(e){} }
  function b64encode(str){
    var bytes = new TextEncoder().encode(str), bin = '';
    bytes.forEach(function(b){ bin += String.fromCharCode(b); });
    return btoa(bin);
  }
  async function ghApi(path, method, body){
    return window.__nbwBoot.call(path, method, body);
  }
  async function ghGetFile(repo, path){
    try {
      var j = await ghApi('/repos/davedellaquila/' + repo + '/contents/' + path);
      if (j && j.content) return {
        text: new TextDecoder().decode(Uint8Array.from(atob(j.content.replace(/\n/g, '')), function(c){ return c.charCodeAt(0); })),
        sha: j.sha
      };
    } catch(e){}
    return null;
  }
  var repo = null;
  fetch('../buddies.json', {cache: 'no-store'}).then(function(r){ return r.json(); }).then(function(d){
    var buds = d.buddies || [];
    for (var i = 0; i < buds.length; i++) if (buds[i].id === bid && buds[i].repo) { repo = buds[i].repo; break; }
  }).catch(function(){});
  function vkey(article){
    var dc = article.getAttribute('data-canonical');
    if (dc) return 'vote|' + dc;
    var a = article.querySelector('h3 a');
    var url = a ? a.getAttribute('href') : '';
    if (url) return 'vote|' + url;
    var h3 = article.querySelector('h3');
    return 'vote|text:' + (h3 ? h3.textContent.trim().slice(0, 60) : '');
  }
  function getVote(k){ var m = lsGet().storyVotes || {}; return m[k] || 0; }
  function setVote(k, v){ var s = lsGet(); var m = s.storyVotes || {}; if (v) m[k] = v; else delete m[k]; s.storyVotes = m; lsSet(s); }
  function meta(article){
    var h3 = article.querySelector('h3'), head = '';
    if (h3) { var c = h3.cloneNode(true); c.querySelectorAll('.thin,.story-listen,.story-vote,.story-controls').forEach(function(s){ s.remove(); }); head = c.textContent.trim().replace(/\s+/g, ' '); }
    var dc = article.getAttribute('data-canonical');
    var a = article.querySelector('h3 a');
    var sec = article.closest('section');
    var h2 = sec ? sec.querySelector('.sec-head h2') : null;
    return {headline: head, url: dc || (a ? a.getAttribute('href') : ''), section: h2 ? h2.textContent.trim() : ''};
  }
  async function logVote(action, m){
    if (!repo) return;
    try {
      var NL = String.fromCharCode(10);
      var stamp = new Date().toLocaleString();
      var cur = await ghGetFile(repo, 'docs/story-votes.md');
      var base = cur ? cur.text : '# Story votes \u2014 News Buddy' + NL + NL + 'Dave\u2019s thumbs up/down on newspaper stories. +1 = more like this, -1 = less like this.' + NL + NL;
      var line = '## ' + stamp + NL + action + ' | ' + m.section + ' | "' + m.headline.replace(/"/g, "'") + '"' + (m.url ? ' | ' + m.url : '') + NL + NL;
      var body = {message: 'Story vote for ' + bid, content: b64encode(base + line)};
      if (cur && cur.sha) body.sha = cur.sha;
      await ghApi('/repos/davedellaquila/' + repo + '/contents/docs/story-votes.md', 'PUT', body);
    } catch(e){}
  }
  function paint(article){
    var v = getVote(vkey(article));
    var up = article.querySelector('.story-vote.up'), dn = article.querySelector('.story-vote.dn');
    if (up) up.classList.toggle('on-up', v === 1);
    if (dn) dn.classList.toggle('on-down', v === -1);
  }
  function decorateVotes(root){
    (root || document).querySelectorAll('article.story h3').forEach(function(h3){
    var article = h3.closest('article');
    if (!article) return;
    if (article.querySelector('.story-vote')) return;
    function mk(cls, label, emoji, val){
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'story-vote ' + cls; b.textContent = emoji;
      b.title = label; b.setAttribute('aria-label', label);
      b.addEventListener('click', function(ev){
        ev.preventDefault(); ev.stopPropagation();
        var k = vkey(article), cur = getVote(k);
        var next = (cur === val) ? 0 : val;
        setVote(k, next);
        paint(article);
        var m = meta(article);
        logVote(next === 1 ? 'UPVOTE +1' : next === -1 ? 'DOWNVOTE -1' : 'UNVOTE', m);
      });
      return b;
    }
    var row = article.querySelector('.card-top');
    if (!row) { row = document.createElement('div'); row.className = 'card-top'; article.insertBefore(row, h3); }
    var vc = row.querySelector('.story-controls');
    if (!vc) { vc = document.createElement('span'); vc.className = 'story-controls'; row.appendChild(vc); }
    vc.appendChild(mk('up', 'More like this', '\uD83D\uDC4D', 1));
    vc.appendChild(mk('dn', 'Less like this', '\uD83D\uDC4E', -1));
    paint(article);
    });
  }
  window.__nbDecorate = window.__nbDecorate || {};
  window.__nbDecorate.vote = decorateVotes;
  decorateVotes(document);
})();

;

/* Settings dialog: topic pills (Money-Buddy-style multi-select), thumbnail toggle, embedded voice picker. Homepage only. */
(function(){
  var dateline = document.querySelector('.dateline');
  if (!dateline) return;
  var TOPICS = [
    ['top-stories','Top Stories'],['ai-technology','AI & Technology'],
    ['markets','Markets'],['product-design','Product Design'],
    ['engineering','Engineering'],['motorsport','Motorsport'],
    ['live-music','Live Music'],['amador-county','Amador County']
  ];
  function jget(k, d){ try { var v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch(e){ return d; } }
  function jset(k, v){ try { localStorage.setItem(k, JSON.stringify(v)); } catch(e){} }
  function sectionSlug(sec){
    var a = sec.querySelector('.sec-head h2 a');
    if (!a) return '';
    var m = /sections\/(.+)\.html/.exec(a.getAttribute('href') || '');
    return m ? m[1] : '';
  }
  function applyTopics(){
    var on = jget('newsBuddyTopics', null);
    document.querySelectorAll('section').forEach(function(sec){
      var slug = sectionSlug(sec);
      if (!slug) return;
      sec.style.display = (on && on.indexOf(slug) === -1) ? 'none' : '';
    });
  }
  function applyThumbs(){
    document.body.classList.toggle('no-thumbs', !jget('newsBuddyThumbs', true));
  }
  applyTopics(); applyThumbs();

  var btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'voice-change';
  btn.textContent = '⚙ Settings'; btn.title = 'Newspaper settings';
  btn.setAttribute('aria-label', 'Open newspaper settings');
  btn.addEventListener('click', openSettings);
  dateline.appendChild(btn);

  function closeSettings(){
    var ov = document.getElementById('setOverlay');
    if (ov && ov.parentNode) ov.parentNode.removeChild(ov);
    try { window.speechSynthesis.cancel(); } catch(e){}
  }
  function openSettings(){
    closeSettings();
    var ov = document.createElement('div');
    ov.className = 'vp-overlay'; ov.id = 'setOverlay';
    ov.addEventListener('click', function(ev){ if (ev.target === ov) closeSettings(); });
    var card = document.createElement('div');
    card.className = 'vp-card'; card.setAttribute('role','dialog'); card.setAttribute('aria-label','Newspaper settings');
    var head = document.createElement('div'); head.className = 'vp-head';
    var h = document.createElement('h3'); h.textContent = '⚙ Newspaper settings';
    var x = document.createElement('button'); x.className = 'vp-close'; x.textContent = '✕'; x.setAttribute('aria-label','Close');
    x.addEventListener('click', closeSettings);
    head.appendChild(h); head.appendChild(x); card.appendChild(head);

    var ts = document.createElement('div'); ts.className = 'set-sec';
    var th = document.createElement('h4'); th.textContent = 'Topics'; ts.appendChild(th);
    var pills = document.createElement('div'); pills.className = 'tpills';
    var cur = jget('newsBuddyTopics', null);
    TOPICS.forEach(function(t){
      var slug = t[0], name = t[1];
      var p = document.createElement('button');
      p.type = 'button'; p.className = 'tpill'; p.textContent = name;
      p.setAttribute('aria-pressed', (!cur || cur.indexOf(slug) !== -1) ? 'true' : 'false');
      p.addEventListener('click', function(){
        var now = jget('newsBuddyTopics', null);
        var list = now ? now.slice() : TOPICS.map(function(x){ return x[0]; });
        var ix = list.indexOf(slug);
        if (ix === -1) list.push(slug); else list.splice(ix, 1);
        jset('newsBuddyTopics', list);
        p.setAttribute('aria-pressed', ix === -1 ? 'true' : 'false');
        applyTopics();
      });
      pills.appendChild(p);
    });
    ts.appendChild(pills); card.appendChild(ts);

    var hs = document.createElement('div'); hs.className = 'set-sec';
    var hh = document.createElement('h4'); hh.textContent = 'Article images'; hs.appendChild(hh);
    var row = document.createElement('label'); row.className = 'set-row';
    var lab = document.createElement('span');
    lab.innerHTML = 'Show thumbnails<small>Pull the article\u2019s image into the card when one is available.</small>';
    var cb = document.createElement('input'); cb.type = 'checkbox';
    cb.checked = !!jget('newsBuddyThumbs', true);
    cb.addEventListener('change', function(){ jset('newsBuddyThumbs', cb.checked); applyThumbs(); });
    row.appendChild(lab); row.appendChild(cb); hs.appendChild(row); card.appendChild(hs);

    var vs = document.createElement('div'); vs.className = 'set-sec set-voice';
    var vh = document.createElement('h4'); vh.textContent = 'Reading voice'; vs.appendChild(vh);
    var vl = document.createElement('div'); vs.appendChild(vl); card.appendChild(vs);
    ov.appendChild(card);
    document.body.appendChild(ov);
    if (window.NBVoice) NBVoice.embedList(vl);
  }
})();

;

/* Per-section refresh (Dave, 2026-12-24, clarified): each section's
   button replaces the section's articles with a FRESH BATCH — the bench
   rendered with the morning edition (extra researched stories held in
   the section's .sec-bench) swaps into the stack in place, decorated
   and re-wired to the section's slider count. When the bench is empty
   the button says so honestly under the section header. Every tap also
   sends the fresh-batch request to the newsroom via docs/ingest.md
   (signed-in), which is what refills the bench in the next edition. */
(function(){
  var heads = document.querySelectorAll('.sec-head');
  if (!heads.length) return;
  function lsGet(){ try { return JSON.parse(localStorage.getItem('buddyTree.v3') || '{}'); } catch(e){ return {}; } }
  function b64encode(str){
    var bytes = new TextEncoder().encode(str), bin = '';
    bytes.forEach(function(b){ bin += String.fromCharCode(b); });
    return btoa(bin);
  }
  async function ghApi(path, method, body){
    return window.__nbwBoot.call(path, method, body);
  }
  async function ghGetFile(repo, path){
    try {
      var j = await ghApi('/repos/davedellaquila/' + repo + '/contents/' + path);
      if (j && j.content) return {
        text: new TextDecoder().decode(Uint8Array.from(atob(j.content.replace(/\n/g, '')), function(c){ return c.charCodeAt(0); })),
        sha: j.sha
      };
    } catch(e){}
    return null;
  }
  var box = document.querySelector('.dumpbox');
  var bid = (box && box.getAttribute('data-buddy-id')) || 'news-buddy';
  var repo = null;
  fetch('../buddies.json', {cache: 'no-store'}).then(function(r){ return r.json(); }).then(function(d){
    var buds = d.buddies || [];
    for (var i = 0; i < buds.length; i++) if (buds[i].id === bid && buds[i].repo) { repo = buds[i].repo; break; }
  }).catch(function(){});
  heads.forEach(function(head){
    var h2 = head.querySelector('h2'); if (!h2) return;
    var a = h2.querySelector('a'); if (!a) return;
    var name = h2.textContent.trim();
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'sec-refresh'; b.textContent = '↻';
    b.title = 'Fresh batch of ' + name + ' stories';
    b.setAttribute('aria-label', 'Refresh ' + name + ' stories');
    b.addEventListener('click', async function(){
      b.disabled = true;
      var reduced = false;
      try { reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch(e){}
      if (reduced) b.textContent = '\u2026'; else b.classList.add('spinning');
      // Queue the next fresh batch with the newsroom (signed-in only,
      // fire-and-forget) — this is what refills the bench tomorrow.
      if (repo && window.__nbwBoot) {
        window.__nbwBoot.signedIn().then(async function(ok){
          if (!ok) return;
          try {
            var NL = String.fromCharCode(10);
            var stamp = new Date().toLocaleString();
            var cur = await ghGetFile(repo, 'docs/ingest.md');
            var base = cur ? cur.text : '# News Buddy ingest' + NL + NL;
            var line = '## ' + stamp + NL + 'SECTION-REFRESH-REQUEST | ' + name + NL +
              'Dave tapped refresh on the ' + name + ' section \u2014 research a fresh batch of stories for this section.' + NL + NL;
            var body = {message: 'Section refresh request: ' + name, content: b64encode(base + line)};
            if (cur && cur.sha) body.sha = cur.sha;
            await ghApi('/repos/davedellaquila/' + repo + '/contents/docs/ingest.md', 'PUT', body);
          } catch(e){}
        }).catch(function(){});
      }
      // Swap in the fresh batch, if this morning's bench has one.
      var sec = head.closest('section');
      var bench = sec ? sec.querySelector('.sec-bench') : null;
      var stack = sec ? sec.querySelector('.stack') : null;
      var fresh = bench ? bench.querySelectorAll('article.card.story').length : 0;
      b.classList.remove('spinning');
      if (bench && stack && fresh) {
        stack.innerHTML = bench.innerHTML;
        bench.remove();
        if (window.__nbDecorate) {
          if (window.__nbDecorate.listen) window.__nbDecorate.listen(stack);
          if (window.__nbDecorate.vote) window.__nbDecorate.vote(stack);
        }
        if (window.__nbReadMark) window.__nbReadMark.decorate(stack);
        if (window.__nbWireSeccount) {
          sec.querySelectorAll('.seccount').forEach(function(ctl){ window.__nbWireSeccount(ctl); });
        }
        var old = sec.querySelector('.sec-refresh-note'); if (old) old.remove();
        b.textContent = '\u2713';
        if (!reduced) b.classList.add('landed');
        setTimeout(function(){ b.textContent = '\u21bb'; b.classList.remove('landed'); }, 2500);
      } else {
        // Honest exhaustion: no bench left today — say so, in the page.
        if (sec && !sec.querySelector('.sec-refresh-note')) {
          var note = document.createElement('p');
          note.className = 'sec-refresh-note';
          note.setAttribute('role', 'status');
          note.textContent = 'No more fresh ' + name + ' stories today \u2014 a fresh batch is queued for the next edition.';
          head.after(note);
          setTimeout(function(){ note.remove(); }, 8000);
        }
        b.textContent = '\u21bb';
      }
      b.disabled = false;
    });
    head.appendChild(b);
  });
})();

;

/* Suggestions box (section pages): like the brain dump, but writes to
   docs/suggestions.md \u2014 a separate box for readers' suggestions, not Dave's notes.
   Signed-out behavior: queue in a localStorage outbox, auto-flush once signed in. */
(function(){
  var box = document.querySelector('.suggestbox');
  if (!box || box.dataset.sugInit) return;
  box.dataset.sugInit = '1';
  var bid = box.getAttribute('data-buddy-id') || 'news-buddy';
  var ta = box.querySelector('textarea'),
      btn = box.querySelector('.sug-btn'),
      st = box.querySelector('.sug-status');
  var OUTBOX = 'nb_sug_outbox_v1';
  function lsGet(){ try { return JSON.parse(localStorage.getItem('buddyTree.v3') || '{}'); } catch(e){ return {}; } }
  function getOutbox(){ try { var a = JSON.parse(localStorage.getItem(OUTBOX) || '[]'); return Array.isArray(a) ? a : []; } catch(e){ return []; } }
  function setOutbox(a){ try { localStorage.setItem(OUTBOX, JSON.stringify(a)); } catch(e){} }
  function b64encode(str){
    var bytes = new TextEncoder().encode(str), bin = '';
    bytes.forEach(function(b){ bin += String.fromCharCode(b); });
    return btoa(bin);
  }
  async function ghApi(path, method, body){
    return window.__nbwBoot.call(path, method, body);
  }
  async function ghGetFile(repo, path){
    try {
      var j = await ghApi('/repos/davedellaquila/' + repo + '/contents/' + path);
      if (j && j.content) return {
        text: new TextDecoder().decode(Uint8Array.from(atob(j.content.replace(/\n/g, '')), function(c){ return c.charCodeAt(0); })),
        sha: j.sha
      };
    } catch(e){}
    return null;
  }
  var repo = null;
  fetch('../buddies.json', {cache: 'no-store'}).then(function(r){ return r.json(); }).then(function(d){
    var buds = d.buddies || [];
    for (var i = 0; i < buds.length; i++) if (buds[i].id === bid && buds[i].repo) { repo = buds[i].repo; break; }
    flushOutbox(true);
  }).catch(function(){});
  async function sendItem(item){
    var NL = String.fromCharCode(10);
    var cur = await ghGetFile(repo, 'docs/suggestions.md');
    var base = cur ? cur.text : '# Suggestions \u2014 News Buddy' + NL + NL +
      'Reader suggestions from the newspaper\u2019s section pages. Separate from Dave\u2019s brain dump (docs/ingest.md).' + NL + NL;
    var line = '## ' + item.stamp + NL + 'Page: ' + item.page + NL + NL + item.text + NL + NL;
    var body = {message: 'Reader suggestion for ' + bid, content: b64encode(base + line)};
    if (cur && cur.sha) body.sha = cur.sha;
    await ghApi('/repos/davedellaquila/' + repo + '/contents/docs/suggestions.md', 'PUT', body);
  }
  async function flushOutbox(quiet){
    var q = getOutbox();
    if (!q.length || !repo || !await window.__nbwBoot.signedIn()) return 0;
    var sent = 0;
    for (var i = 0; i < q.length; i++){
      try { await sendItem(q[i]); sent++; }
      catch(e){ break; }
    }
    if (sent) setOutbox(q.slice(sent));
    if (sent && !quiet) st.textContent = 'Sent ' + sent + ' saved suggestion' + (sent > 1 ? 's' : '') + ' to the newsroom.';
    return sent;
  }
  btn.addEventListener('click', async function(){
    var text = ta.value.trim();
    if (!text) { st.textContent = 'Write something first.'; return; }
    var item = {text: text, page: document.title || '', section: bid,
                stamp: new Date().toLocaleString()};
    if (!repo || !await window.__nbwBoot.signedIn()){
      var q = getOutbox(); q.push(item); setOutbox(q); ta.value = '';
      var n = q.length;
      st.textContent = 'Saved on this device (' + n + ' queued) \u2014 it\u2019ll be delivered to the newsroom inbox automatically once this device is connected. Nothing is lost.';
      return;
    }
    st.textContent = 'Sending\u2026'; btn.disabled = true;
    try {
      var sent = await flushOutbox(true);
      await sendItem(item);
      ta.value = '';
      var extra = sent ? ' (plus ' + sent + ' saved earlier)' : '';
      st.textContent = 'Thanks \u2014 suggestion sent to the newsroom.' + extra;
    } catch(e){ st.textContent = 'Couldn\u2019t send. Try again in a bit.'; }
    btn.disabled = false;
  });
  window.__nbwBoot.signedIn().then(function(signedIn){
    if (signedIn) return;
    var pending = getOutbox().length;
    st.textContent = pending
      ? pending + ' suggestion' + (pending > 1 ? 's' : '') + ' saved on this device \u2014 ' + (pending > 1 ? 'they' : 'it') + '\u2019ll send automatically once the newsroom inbox is connected.'
      : 'No account needed \u2014 suggestions are delivered to the newsroom inbox.';
  });
})();

;
/* Card navigation: clicking a story card (outside links/buttons) opens its article detail page. */
(function(){
  document.querySelectorAll('article.story[data-article]').forEach(function(a){
    a.classList.add('clickable');
    a.addEventListener('click', function(ev){
      if (ev.target.closest('a,button')) return;
      window.location.href = a.getAttribute('data-article');
    });
  });
})();

;
/* Pull-to-refresh + self-update check — fleet standard (Dave, 2026-11-29 /
   2026-12-06): every living page ships both. This paper is static, so a pull
   at the top re-fetches the page itself fresh (cache-busted reload), and the
   self-update check compares this copy's "Last refreshed" stamp against the
   served page on load and on foreground return, reloading once when a newer
   edition is live. Guards: no pull while a dialog is open; the update reload
   fires at most once per newer edition (sessionStorage). */
(function(){
  if (window.__nbFresh) return; window.__nbFresh = true;
  function norm(s){ return s ? s.replace(/&middot;/g, '·').replace(/\s+/g, ' ').trim() : null; }
  function stampOf(html){ var m = /Last refreshed[^<]+/.exec(html || ''); return m ? norm(m[0]) : null; }
  function myStamp(){ return stampOf(document.documentElement.innerHTML); }
  function freshUrl(){ var u = new URL(location.href); u.searchParams.set('v', Date.now().toString(36)); return u.toString(); }
  function reloadFresh(){ location.replace(freshUrl()); }

  /* ---- self-update check ---- */
  function checkUpdate(){
    try {
      var last = +(sessionStorage.getItem('nbUpdAt') || 0);
      if (Date.now() - last < 60000) return;
      sessionStorage.setItem('nbUpdAt', Date.now().toString());
    } catch(e){}
    fetch(location.pathname, {cache: 'no-store'}).then(function(r){ return r.text(); }).then(function(html){
      var served = stampOf(html), mine = myStamp();
      if (!served || !mine || served === mine) return;
      try {
        if (sessionStorage.getItem('nbUpdFor') === served) return;
        sessionStorage.setItem('nbUpdFor', served);
      } catch(e){}
      reloadFresh();
    }).catch(function(){});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', checkUpdate);
  else checkUpdate();
  document.addEventListener('visibilitychange', function(){ if (!document.hidden) checkUpdate(); });

  /* ---- pull-to-refresh ---- */
  var pill = document.createElement('div');
  pill.id = 'nb-ptr';
  pill.textContent = 'Pull to refresh';
  pill.style.cssText = 'position:fixed;top:10px;left:50%;transform:translate(-50%,-60px);z-index:9999;pointer-events:none;background:rgba(24,22,18,.88);color:#f7f1e3;border:1px solid rgba(247,241,227,.35);border-radius:999px;padding:6px 14px;font:13px/1.3 -apple-system,system-ui,sans-serif;opacity:0;transition:opacity .18s ease;';
  function ensurePill(){ if (!pill.parentNode && document.body) document.body.appendChild(pill); }
  var startY = null, pull = 0, armed = false;
  function dialogOpen(){ return !!document.querySelector('dialog[open]'); }
  document.addEventListener('touchstart', function(e){
    if (dialogOpen() || window.scrollY > 0 || e.touches.length !== 1) { startY = null; return; }
    startY = e.touches[0].clientY; pull = 0; armed = false; ensurePill();
  }, {passive: true});
  document.addEventListener('touchmove', function(e){
    if (startY === null) return;
    if (window.scrollY > 0) { startY = null; pill.style.opacity = '0'; return; }
    pull = e.touches[0].clientY - startY;
    if (pull <= 0) { pill.style.opacity = '0'; return; }
    if (pull > 8 && e.cancelable) e.preventDefault();
    var shown = Math.min(pull * 0.5, 64);
    pill.style.opacity = '1';
    pill.style.transform = 'translate(-50%,' + (shown - 60) + 'px)';
    armed = pull > 80;
    pill.textContent = armed ? 'Release to refresh' : 'Pull to refresh';
  }, {passive: false});
  function endPull(){
    if (startY === null) return;
    startY = null;
    if (armed) {
      pill.textContent = 'Refreshing…';
      pill.style.transform = 'translate(-50%,0px)';
      setTimeout(reloadFresh, 250);
    } else {
      pill.style.opacity = '0';
      pill.style.transform = 'translate(-50%,-60px)';
    }
    armed = false; pull = 0;
  }
  document.addEventListener('touchend', endPull, {passive: true});
  document.addEventListener('touchcancel', endPull, {passive: true});
})();
;
/* Mark as read (Dave, 2026-12-30): every story card (homepage) and
   section item (section pages) carries a "✓ Mark read" control in its
   top row — visible without hover, since Dave reads on the iPad.
   Marking stores the state on this device (localStorage
   "nb-read:<article path>") and the card leaves the page: .is-read
   takes it out of the flow and the article-count sliders exclude it.
   The state is keyed by the edition-dated article path, so it is
   scoped to the live edition — archived editions stay as they ran —
   and read keys older than 21 days are pruned. Judgment calls (named
   in the delivery report): the control sits in the card's top row at
   the left, labeled "✓ Mark read"; emptying a section or an outlet
   group leaves an honest "All caught up" note in its place rather
   than collapsing the section; escape hatches are an Undo toast after
   each mark and a "Show read (N)" toggle in the dateline / mini-mast
   that brings read cards back dimmed with a "Mark unread" control.
   window.__nbReadMark.decorate(root) is re-runnable — the bench swap
   calls it before re-wiring the sliders. */
(function(){
  if (window.__nbReadMark) return;
  var PREFIX = "nb-read:";
  function keyOf(el){
    var p = el.getAttribute("data-article");
    if (p) return p;
    var a = el.querySelector("h3 a[href]");
    if (a) { var h = a.getAttribute("href") || ""; return h.replace(/^\.\.\//, ""); }
    return null;
  }
  function isRead(k){ try { return localStorage.getItem(PREFIX + k) === "1"; } catch(e){ return false; } }
  function setRead(k, on){ try { if (on) localStorage.setItem(PREFIX + k, "1"); else localStorage.removeItem(PREFIX + k); } catch(e){} }
  function prune(){
    try {
      var cut = new Date(Date.now() - 21 * 864e5).toISOString().slice(0, 10);
      var drop = [];
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf(PREFIX + "articles/") === 0) {
          var d = k.slice(PREFIX.length + 9, PREFIX.length + 19);
          if (d && d < cut) drop.push(k);
        }
      }
      drop.forEach(function(k){ localStorage.removeItem(k); });
    } catch(e){}
  }
  function rewire(){
    if (window.__nbWireSeccount) {
      document.querySelectorAll(".seccount").forEach(function(ctl){ window.__nbWireSeccount(ctl); });
    }
    if (window.__nbWireSeccountPage) window.__nbWireSeccountPage();
  }
  function refreshNotes(){
    document.querySelectorAll(".stack, .outlet-group").forEach(function(box){
      if (box.closest(".sec-bench")) return;
      var direct = box.querySelectorAll(":scope > article.card.story");
      if (!direct.length) return;
      var live = box.querySelectorAll(":scope > article.card.story:not(.is-read)").length;
      var note = box.querySelector(":scope > .read-empty");
      if (live === 0 && !note) {
        note = document.createElement("p");
        note.className = "read-empty";
        note.textContent = "All caught up — every story here is marked read.";
        box.appendChild(note);
      }
      if (note) note.style.display = live === 0 ? "" : "none";
    });
    var main = document.querySelector("main.secpage");
    if (main) {
      var live2 = main.querySelectorAll(".storyitem:not(.is-read)").length;
      var note2 = main.querySelector(":scope > .read-empty");
      if (live2 === 0 && !note2) {
        note2 = document.createElement("p");
        note2.className = "read-empty";
        note2.textContent = "All caught up — every story in this section is marked read.";
        var sb = main.querySelector(".suggestbox");
        if (sb) main.insertBefore(note2, sb); else main.appendChild(note2);
      }
      if (note2) note2.style.display = live2 === 0 ? "" : "none";
    }
  }
  var toggle = null;
  function readCount(){
    return document.querySelectorAll("article.card.story.is-read, .secpage .storyitem.is-read").length;
  }
  function syncToggle(){
    if (!toggle) return;
    var showing = document.body.classList.contains("nb-show-read");
    toggle.textContent = showing ? "Hide read" : "Show read (" + readCount() + ")";
    toggle.style.display = (readCount() === 0 && !showing) ? "none" : "";
  }
  function mountToggle(){
    var host = document.querySelector(".dateline") || document.querySelector(".mini-mast");
    if (!host || host.querySelector(".read-toggle")) { toggle = host ? host.querySelector(".read-toggle") : null; return; }
    toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "read-toggle";
    toggle.addEventListener("click", function(){
      document.body.classList.toggle("nb-show-read");
      syncToggle();
    });
    host.appendChild(toggle);
    syncToggle();
  }
  var toast = null, toastTimer = null, lastAction = null;
  function hideToast(){ if (toast) toast.classList.remove("show"); lastAction = null; }
  function showToast(card, key){
    if (!toast) {
      toast = document.createElement("div");
      toast.className = "read-toast";
      toast.setAttribute("role", "status");
      toast.innerHTML = "<span>Marked read.</span> <button type=\"button\">Undo</button>";
      toast.querySelector("button").addEventListener("click", function(){
        if (lastAction) unmark(lastAction.card, lastAction.key);
        hideToast();
      });
      document.body.appendChild(toast);
    }
    lastAction = { card: card, key: key };
    requestAnimationFrame(function(){ toast.classList.add("show"); });
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, 6000);
  }
  function afterChange(){ rewire(); refreshNotes(); syncToggle(); }
  function mark(card, key){
    setRead(key, true);
    card.classList.add("is-read");
    var b = card.querySelector(".read-btn"); if (b) b.textContent = "Mark unread";
    afterChange();
    showToast(card, key);
  }
  function unmark(card, key){
    setRead(key, false);
    card.classList.remove("is-read");
    var b = card.querySelector(".read-btn"); if (b) b.textContent = "✓ Mark read";
    afterChange();
  }
  function decorate(root){
    (root || document).querySelectorAll("article.card.story, .secpage .storyitem").forEach(function(card){
      var k = keyOf(card);
      if (!k) return;
      if (isRead(k)) card.classList.add("is-read");
      var top = card.querySelector(".card-top");
      if (!top || top.querySelector(".read-btn")) return;
      var b = document.createElement("button");
      b.type = "button";
      b.className = "read-btn";
      b.textContent = card.classList.contains("is-read") ? "Mark unread" : "✓ Mark read";
      b.addEventListener("click", function(ev){
        ev.stopPropagation();
        if (card.classList.contains("is-read")) unmark(card, k); else mark(card, k);
      });
      top.appendChild(b);
    });
    refreshNotes();
    syncToggle();
  }
  window.__nbReadMark = { decorate: decorate };
  prune();
  decorate(document);
  rewire();
  mountToggle();
})();
