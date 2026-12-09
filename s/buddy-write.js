/**
 * BuddyWrite — client library for buddy-server
 *
 * Drop-in replacement for the old per-page ghApi() that pasted Dave's GitHub
 * token into the browser. Now the token lives in the buddy-server Cloud
 * Function (Secret Manager); this library signs Dave in with Firebase
 * (email link, one tap per device) and routes the same calls through it.
 *
 * Usage on a page:
 *   <script src="https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js"></script>  (lazy-loaded below if absent)
 *   <script src="/buddy-system/s/buddy-write.js"></script>
 *   async function ghApi(path, method, body){ return BuddyWrite.call(path, method, body); }
 *
 * BuddyWrite.call throws like the old ghApi did, so every page's existing
 * localStorage queue + "what happens next" copy keeps working unchanged.
 */
(function (global) {
  'use strict';

  /* ============ CONFIG — filled in after firebase deploy ============ */
  var CONFIG = {
    functionUrl: 'https://us-central1-buddy-server-40a5a.cloudfunctions.net/githubWrite',
    firebase: {
      apiKey: 'AIzaSyB-77EJ2jtZnIabKY2t_yMkXIweXb7Tdz0',
      authDomain: 'buddy-server-40a5a.firebaseapp.com',
      projectId: 'buddy-server-40a5a',
    },
    // Where the email-link sign-in returns to. Each page passes its own URL.
    signInUrl: null,
  };
  /* =================================================================== */

  var EMAIL_KEY = 'buddyWrite.emailForSignIn';
  var sdkLoading = null;

  function configured() {
    return CONFIG.functionUrl.indexOf('REPLACE-WITH') === -1;
  }

  function loadSdk() {
    if (global.firebase && global.firebase.auth) return Promise.resolve();
    if (sdkLoading) return sdkLoading;
    sdkLoading = new Promise(function (resolve, reject) {
      function add(src, done) {
        var s = document.createElement('script');
        s.src = src; s.onload = done; s.onerror = function () { reject(new Error('sdk')); };
        document.head.appendChild(s);
      }
      add('https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js', function () {
        add('https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js', resolve);
      });
    });
    return sdkLoading;
  }

  function app() {
    if (!global.firebase.apps.length) global.firebase.initializeApp(CONFIG.firebase);
    return global.firebase.app();
  }

  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function lsDel(k) { try { localStorage.removeItem(k); } catch (e) {} }

  var api = {
    /** Fill config at runtime (used until the CONFIG block is edited). */
    configure: function (c) {
      if (c.functionUrl) CONFIG.functionUrl = c.functionUrl;
      if (c.firebase) CONFIG.firebase = c.firebase;
      if (c.signInUrl) CONFIG.signInUrl = c.signInUrl;
    },

    /** Call on every page load. Completes an email-link sign-in if returning from one. */
    init: async function () {
      if (!configured()) return { status: 'not-configured' };
      try {
        await loadSdk();
        var auth = app().auth();
        if (auth.isSignInWithEmailLink(window.location.href)) {
          var email = lsGet(EMAIL_KEY);
          if (!email) {
            email = window.prompt('What email did you sign in with?');
          }
          if (email) {
            await auth.signInWithEmailLink(email, window.location.href);
            lsDel(EMAIL_KEY);
            // Clean the link params out of the URL.
            window.history.replaceState({}, document.title, window.location.pathname + window.location.search.replace(/[?&]oobCode=[^&]*/, '').replace(/[?&]mode=[^&]*/, ''));
          }
        }
        return { status: auth.currentUser ? 'signed-in' : 'signed-out' };
      } catch (e) {
        return { status: 'error', error: e };
      }
    },

    /** 'signed-in' | 'signed-out' | 'not-configured' (sync; null user counts as signed-out). */
    status: function () {
      if (!configured()) return 'not-configured';
      try {
        if (global.firebase && global.firebase.apps.length) {
          return global.firebase.auth().currentUser ? 'signed-in' : 'signed-out';
        }
      } catch (e) {}
      return 'signed-out';
    },

    /** Send Dave a one-tap email sign-in link. */
    signIn: async function (email) {
      if (!configured()) throw new Error('BuddyWrite is not configured yet.');
      await loadSdk();
      var auth = app().auth();
      var actionCodeSettings = { url: CONFIG.signInUrl || window.location.href, handleCodeInApp: true };
      await auth.sendSignInLinkToEmail(email, actionCodeSettings);
      lsSet(EMAIL_KEY, email);
      return true;
    },

    signOut: async function () {
      try { await loadSdk(); await app().auth().signOut(); } catch (e) {}
    },

    /**
     * Same signature as the old ghApi(path, method, body).
     * Throws on not-signed-in / not-configured / server error, so each
     * page's existing queue-and-explain logic behaves exactly as before.
     */
    call: async function (path, method, body) {
      if (!configured()) throw new Error('BuddyWrite is not configured yet — the server has not been deployed.');
      await loadSdk();
      var user = app().auth().currentUser;
      if (!user) throw new Error('Sign in to sync. (Your notes are queued on this device and will send after you sign in.)');
      var idToken = await user.getIdToken();
      var r = await fetch(CONFIG.functionUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + idToken },
        body: JSON.stringify({ method: method || 'GET', path: path, body: body || null }),
      });
      var json = null;
      try { json = await r.json(); } catch (e) {}
      if (!r.ok) {
        var msg = (json && json.error) || ('Server ' + r.status);
        throw new Error(msg);
      }
      return json;
    },
  };

  global.BuddyWrite = api;
})(window);
