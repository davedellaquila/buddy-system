/* BuddyAdmin — shared Google sign-in + admin reveal for the static
   buddy-system pages (GitHub Pages) that sit on the fiddletown-events
   Firebase project. Drop-in component; see buddy-admin.md in this folder
   for the full pattern (page adoption + the matching firestore.rules
   isAdmin() check in the fiddletown-data-admin repo).

   A page includes the Firebase compat SDKs and this file, marks up an
   organizer row with data attributes, and calls BuddyAdmin.init():

     <script src="https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js"></script>
     <script src="https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js"></script>
     <script src="../s/buddy-admin.js?v=1"></script>
     ...
     <span data-ba-state>Organizer?</span>
     <button data-ba-auth>Sign in with Google</button>
     <button data-ba-admin style="display:none">Admin-only control</button>
     <script>BuddyAdmin.init({ onError: function (e) { ... } });</script>

   Behavior:
   - [data-ba-auth] signs in (Google popup) / signs out.
   - [data-ba-state] shows the authored text when signed out, and
     "Signed in as <email>" when signed in.
   - [data-ba-admin] elements are shown ONLY when the signed-in email is
     the admin email; hidden for everyone else, signed in or not.
   - BuddyAdmin.user(), BuddyAdmin.isAdmin(), BuddyAdmin.auth() expose
     the state; pages that need Firestore load firebase-firestore-compat
     themselves and call firebase.firestore() (the app is initialized
     here, exactly once).

   THE ONE NAMED VALUE: DEFAULT_ADMIN_EMAIL below — the page-side copy of
   the admin email. Its server-side twin is isAdmin() in
   fiddletown-data-admin/firestore.rules. If Dave's Google sign-in ever
   presents a different email, change BOTH (and redeploy the rules).

   The Firebase web config values are public client identifiers (they
   ship in every Firebase web app); the security rules are the actual
   protection. Project: fiddletown-events. To port this component to
   another project (e.g. buddy-server-40a5a for the Cabin Checklist),
   pass that project's config to init({ config: {...} }). */
(function () {
  var DEFAULT_ADMIN_EMAIL = 'dave@dellaquila.com';
  var DEFAULT_CONFIG = {
    apiKey: 'AIzaSyCT-Du027bA4qVDN5HMnAc_J1rs_B7K0r8',
    authDomain: 'fiddletown-events.firebaseapp.com',
    projectId: 'fiddletown-events',
    appId: '1:111929275474:web:0db6ca051022105f5d5b8b'
  };

  var state = { user: null, adminEmail: DEFAULT_ADMIN_EMAIL, onChange: null, auth: null };

  function els(attr) { return Array.prototype.slice.call(document.querySelectorAll('[' + attr + ']')); }

  function syncUI() {
    var user = state.user;
    var isAdmin = !!user && (user.email || '').toLowerCase() === state.adminEmail;
    els('data-ba-admin').forEach(function (el) { el.style.display = isAdmin ? '' : 'none'; });
    els('data-ba-state').forEach(function (el) {
      if (!el.hasAttribute('data-ba-authored')) el.setAttribute('data-ba-authored', el.textContent);
      el.textContent = user ? ('Signed in as ' + (user.email || 'organizer')) : el.getAttribute('data-ba-authored');
    });
    els('data-ba-auth').forEach(function (el) {
      if (!el.hasAttribute('data-ba-authored')) el.setAttribute('data-ba-authored', el.textContent);
      el.textContent = user ? 'Sign out' : el.getAttribute('data-ba-authored');
    });
    if (state.onChange) state.onChange(user, isAdmin);
  }

  var BuddyAdmin = {
    init: function (opts) {
      opts = opts || {};
      if (opts.adminEmail) state.adminEmail = String(opts.adminEmail).toLowerCase();
      state.onChange = opts.onChange || null;
      if (typeof firebase === 'undefined' || !firebase.auth) {
        if (opts.onUnavailable) opts.onUnavailable();
        return BuddyAdmin;
      }
      try {
        if (!firebase.apps || !firebase.apps.length) firebase.initializeApp(opts.config || DEFAULT_CONFIG);
      } catch (e) { /* already initialized by another component */ }
      state.auth = firebase.auth();
      state.auth.onAuthStateChanged(function (user) { state.user = user; syncUI(); });
      els('data-ba-auth').forEach(function (el) {
        el.addEventListener('click', function () {
          if (state.user) { BuddyAdmin.signOut(); return; }
          BuddyAdmin.signIn().catch(function (err) { if (opts.onError) opts.onError(err); });
        });
      });
      syncUI();
      return BuddyAdmin;
    },
    signIn: function () {
      return state.auth.signInWithPopup(new firebase.auth.GoogleAuthProvider());
    },
    signOut: function () { return state.auth ? state.auth.signOut() : Promise.resolve(); },
    user: function () { return state.user; },
    isAdmin: function () {
      return !!state.user && (state.user.email || '').toLowerCase() === state.adminEmail;
    },
    auth: function () { return state.auth; }
  };

  window.BuddyAdmin = BuddyAdmin;
})();
