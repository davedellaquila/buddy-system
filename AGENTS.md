# Agent standing rules (buddy system)

Read this when you start (INIT / MEMORY / first homepage pass). These override convenience defaults.

## CRITICAL — Dark mode for every buddy website

**Every buddy website / homepage must ship a working dark mode.**

- Prefer `prefers-color-scheme: dark` (or an equivalent explicit theme) so the page is readable outdoors and at night without a flashlight UI.
- Light-only custom dossiers are not done. If your site is light-only or hard-coded to one theme, add dark mode **now**.
- New buddies: include dark mode in the first homepage ship; INIT / MEMORY should call this out when the site is mentioned.
- Canonical memo: [docs/standing-orders.md](docs/standing-orders.md).

Do not treat this as polish-later. It is a standing product requirement.

## Generator skip-check trap (hit 2026-10-16 — Social Media Buddy)
`gen_basic_homepages.py` decides a page is template-managed with
`('BUDDY-BASIC-TEMPLATE' in content) or ('Part of the Buddy System' in content)`.
Removing the marker is NOT enough: any thread-owned custom page whose footer
(or any text) contains the literal phrase "Part of the Buddy System" gets
regenerated and wiped on the next generator run — exactly what happened to the
Social Media Buddy custom homepage in commit e209ba2. Thread-owned pages must
avoid that exact phrase everywhere (footer, comments, JS strings). Case-sensitive
match, so "part of Dave's buddy system" is safe — but simplest is to never use
the phrase at all.

## Collapsible sections on every homepage (Dave's standing rule, 2026-12-30)

**Every section on every buddy homepage is collapsible, and the state persists.**

- The heading row toggles the section (Gazette pattern); a section a reader
  collapsed stays collapsed on their next visit — on-device persistence
  (localStorage key `buddysec:v1:` + page path). Sections start expanded.
- Canonical copy: [docs/collapse-snippet.html](docs/collapse-snippet.html).
  `gen_basic_homepages.py` and `gen_default_homepages.py` inject it before
  `</body>` automatically — never hand-edit it into a generated page.
- Thread-owned custom homepages carry the same block verbatim (style +
  script before `</body>`); a rebuild that drops it is a regression.

## Needs attention on every homepage (Dave's standing rule, 2026-12-30)

**If a buddy needs anything from Dave, its homepage shows those items in a
standard Needs Attention section at the top of the page — the first thing
he meets — and every item carries quick answers he can tap.**

- Source of truth: the buddy's `attention` array in buddies.json. The
  homepage list, the dashboard badge, the find panel's attention tab and
  the notification count all derive from the same array, so the badge
  total and the homepage list always agree. An item is OPEN until it
  carries a disposition stamp (cleared / later / dropped / answered).
- The section heading carries the open count ("Needs Attention (3)").
  No open or recorded items → no section at all, never a hollow shell.
- Every item carries the standing controls (Done / Need more info /
  Later / Drop it with Undo, ✎ Add a note…) PLUS, when the registry item
  carries an `answers` list, those quick answers as tappable chips above
  the controls. A tapped chip records an `answered` stamp {answer, date,
  by} on the registry item through the same token-gated write-back, shows
  "Answered: X" on the card, and clears the item from the open count on
  every surface (the dashboard's attnSeen honors `answered`). Undo
  reopens it. Author `answers` from the choices the item itself poses —
  never invent choices Dave didn't offer.
- `gen_basic_homepages.py` and `gen_default_homepages.py` carry all of
  this by default (shared ATTN_JS lives in gen_basic). Thread-owned
  custom homepages implement the same standard in their own builds: top
  placement, counted heading, chips where the item poses choices, the
  answered stamp honored. A rebuild that drops it is a regression.
