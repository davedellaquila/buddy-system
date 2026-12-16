# BuddyAdmin — the shared sign-in / admin pattern

For the static buddy-system pages (GitHub Pages) backed by the
**fiddletown-events** Firebase project. First consumer: the Gazette
postcard poll (`postcard-poll/`), whose Reset votes control is the
worked example. Built Dec 16, 2026 (Developer Buddy) so the next page
doesn't reinvent it.

## The idea

Public pages stay public and read-only for the world. Admin powers
(a reset button, future moderation tools) appear only when the visitor
is signed in with Google **as Dave** — and the real enforcement is
server-side, in Firestore rules. The component is convenience; the
rules are the boundary.

## The one named value

Dave's admin email: **dave@dellaquila.com**. It lives in exactly two
places, which must always agree:

1. `s/buddy-admin.js` — `DEFAULT_ADMIN_EMAIL` (page-side: decides what
   to reveal).
2. `fiddletown-data-admin/firestore.rules` — `isAdmin()` (server-side:
   decides what to allow).

If Dave's Google sign-in ever presents a different email, change both
and redeploy the rules (Dave deploys: pull fiddletown-data-admin,
`firebase deploy --only firestore:rules`).

## Adopting the component on a page

1. Include the Firebase compat SDKs, then the component (bump the
   `?v=` when the component changes):

   ```html
   <script src="https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js"></script>
   <script src="https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js"></script>
   <!-- only if the page needs Firestore writes: -->
   <script src="https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore-compat.js"></script>
   <script src="../s/buddy-admin.js?v=1"></script>
   ```

2. Mark up the organizer row. The component drives these attributes:

   ```html
   <span data-ba-state>Organizer?</span>
   <button data-ba-auth>Sign in with Google</button>
   <button data-ba-admin style="display:none">Admin-only control</button>
   ```

   - `data-ba-state` — authored text when signed out; "Signed in as
     <email>" when signed in.
   - `data-ba-auth` — the sign-in/out button (text managed).
   - `data-ba-admin` — shown only for the admin account.

3. Initialize once, after the markup:

   ```js
   BuddyAdmin.init({
     onError: function (err) { /* surface err.code in the page's notice */ },
     onUnavailable: function () { /* SDK blocked/offline */ },
     onChange: function (user, isAdmin) { /* optional */ }
     // adminEmail: '…'  // only to override the default
     // config: {...}     // only for a different Firebase project
   });
   ```

   `BuddyAdmin.user()`, `BuddyAdmin.isAdmin()`, `BuddyAdmin.auth()`
   expose state. For Firestore, call `firebase.firestore()` directly —
   the component initializes the app exactly once.

4. Console prerequisites (one-time, per serving domain): Firebase
   Console → Authentication → **Sign-in method: Google enabled**, and
   **Settings → Authorized domains** must include the page's domain
   (e.g. `davedellaquila.github.io`). Without the domain, sign-in fails
   with `auth/unauthorized-domain`.

## Adopting the rules check on a collection

In `fiddletown-data-admin/firestore.rules`, `isAdmin()` is defined
once beside `signedIn()` at the top of the documents match. A
collection adopts it with one line, e.g.:

```
allow delete: if isAdmin();
```

Current state: only `postcardVotes` uses it (delete). The other
collections (events, locations, keywords, routes, wineries,
eventCandidates, eventSources) still use `signedIn()` for writes —
they can adopt `isAdmin()` the same way whenever Dave decides their
writes should be Dave-only rather than any-signed-in-user. That call
is per-collection and was deliberately NOT made in the pattern pass.

## Porting to another project

The Cabin Checklist runs on **buddy-server-40a5a** (out of scope for
the first pass). The component ports by passing that project's web
config to `init({ config: {...} })`; the rules side needs the same
one-function `isAdmin()` defined in that project's rules file, with
the same email value.
