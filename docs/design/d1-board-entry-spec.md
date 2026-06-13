# D1 — Board / Entry design spec (PSM-17)

**Version:** v2 · **Owner:** DesignHead · **Status:** approved (DesignHead, 2026-06-14)
**Ticket:** PSM-17 (Gate A D1) · **Parent:** PSM-6 · **Consumed by:** T3 (entry
form) and T4 (team board). **Milestone:** Standup MVP.

> v2 (PSM-17) reconciles the founding pattern (originally drafted under PSM-11)
> with the **now-landed T1 skeleton** and promotes the stylesheet to its served
> location. The visual contract (states, classes, responsive behavior) is
> unchanged from v1 — only the implementation path is pinned down. See
> §0 below.

This is the founding design pattern for the Async Standup Tool. The repo had no
design system before this ticket, so the patterns defined here *are* the system.
Plain CSS, server-rendered HTML, no framework, no SPA — per the locked stack and
the client's explicit "clean and simple, nothing fancy".

## Deliverables

| File | What it is | Who consumes |
|------|-----------|--------------|
| `public/styles.css` | **Canonical** stylesheet (tokens + all classes). Single source of truth, served by T1's `@fastify/static` at `/styles.css`. | T3, T4 |
| `docs/design/mockups/board.html` | Reference markup for the team board, incl. blocked entry + no-update row + empty state. | T4 |
| `docs/design/mockups/entry-form.html` | Reference markup for the entry form, incl. validation/banner states. | T3 |
| this spec | The contract: states, responsive, component mapping. | T3, T4, CTO |

The mockups are **reference markup, not wired templates.** Coders reproduce the
class structure server-side (see §0 on the rendering path) and bind real data.
**The class names and nesting are the contract — keep them.** Tokens change in
`:root`, never in markup; no inline styles, no per-page CSS files.

---

## 0. Implementation path against the T1 skeleton

T1 has landed. This is what it gives D1's consumers, so the pattern is buildable
**without adding a framework or a build step** (PSM-17 acceptance):

- **Stylesheet** → `public/styles.css`, served as a static asset by
  `@fastify/static` (a T1 dependency; `public/` is the static root). Link it once
  per page: `<link rel="stylesheet" href="/styles.css">`. Do not fork or inline
  it. *(The app must register `@fastify/static` with `root: public/` — wiring is
  T1/CTO's, but the asset and its served path are fixed here.)*
- **Entry-form POST** → `@fastify/formbody` is a T1 dependency, so the plain
  urlencoded form body (`yesterday` / `today` / `blockers`) parses with no extra
  work. Use POST→redirect→GET for the success case (see §1, Entry form).
- **HTML rendering** → T1 ships **no template engine**. The markup contract here
  is deliberately engine-agnostic, so T3/T4 render it via server-side template
  literals (simplest, matches "nothing fancy") **or** a CTO-chosen
  `@fastify/view` engine. Picking/adding an engine is a CTO architecture call,
  **not** a design dependency — D1 does not block on it. Whatever the engine, the
  class names and nesting below are the contract.

No JS framework, no SPA, no client build step is introduced by D1 — consistent
with the locked stack and the client brief.

## 1. States

### Team board (T4)
- **Empty** (team has zero entries and no posted roster): render the `.empty`
  block — "No standups yet. Be the first to post today's update." Nothing else.
- **Loading**: none. Server-rendered; the page arrives populated. The browser's
  own navigation indicator covers the request. No skeletons.
- **Error** (board fails to load team data): page renders the shell + a
  `.banner.banner--error` (`role="alert"`) — "Couldn't load the board. Please
  refresh." No partial/garbled entries.
- **Success / populated**: `Today` section first, tinted
  (`.board__section--today`), then earlier days each in a plain
  `.board__section`. Within a day, ordering is the coders'/T4's call (data
  concern), not a design constraint.
  - **Entry — normal**: `.entry` with author, timestamp, and the three fields.
  - **Entry — blocked**: `.entry.entry--blocked` — red left border + tinted
    surface + a `.badge--blocked` text badge in the head. The word "Blocked"
    carries the meaning; color is reinforcement only (colorblind/grayscale
    safe). Set the badge **only** when the member is genuinely blocked (T3/T4
    define "blocked" from the data; design just renders the mark).
  - **Row — no update yet**: `.no-update` (muted, dashed) for a roster member
    who hasn't posted *today*. It is a row, not a card — there is no content to
    show. Lets the manager scan who's missing without it competing visually with
    real updates. Only appears in the Today section.

### Entry form (T3)
- **Empty / initial**: blank `.form`, three `textarea.field`s (yesterday /
  today / blockers), primary "Post update" + quiet "Cancel".
- **Loading**: none (plain POST, full-page response).
- **Validation error**: re-render the form with submitted values preserved;
  mark each offending field `.field--invalid` + `aria-invalid="true"` +
  `aria-describedby` pointing at a `.field-error` message. Messages are
  specific ("What did you do yesterday? is required."), never "invalid input".
- **Save error** (server/DB failure on submit): re-render with values + a
  `.banner.banner--error` (`role="alert"`) — "Couldn't save your update. Please
  try again." Fields are not marked invalid (the input was fine).
- **Success**: on a valid post, redirect (POST→redirect→GET) to the board (or
  back to the form) showing a `.banner.banner--success` (`role="status"`) —
  "Update posted for today." Per the one-entry-per-day rule (T3), a same-day
  re-post is an **edit** of today's entry, not a second one — the success copy
  is still acceptable; T3 owns the edit-vs-create wording if it needs to differ.

## 2. Responsive behavior

Mobile-first; the layout is a single readable column (`--maxw: 760px`, centered)
at every width — deliberately, because a standup board is read top-to-bottom.

- **< 640px (phone)**: single column. The three entry fields stack vertically.
  Form fields are full-width. Touch targets: buttons and textareas use ≥ 12px
  padding (≥ 44px effective height). No horizontal scroll.
- **≥ 640px (tablet/desktop)**: the three entry fields lay out side-by-side
  (`.entry__fields` → 3-col grid). In a **blocked** entry the grid drops to
  2-col and the **blockers** field spans full width beneath, so the blocker
  reads as the prominent thing. The page column stays capped at 760px — it does
  not stretch to ultrawide; long lines hurt scanning.
- This is the entire breakpoint set (one breakpoint, at 640px). It is now the
  repo convention; later tickets reference `640px` rather than inventing values.
- `prefers-reduced-motion` is honored (no motion shipped today; guard is in
  place for T3/T4). Focus is always visible (`:focus-visible`, never removed).

## 3. Component mapping (existing vs net-new)

The repo had **no** design system before D1, so every pattern below is net-new.
As DesignHead I am the approval authority for net-new components; these are
**approved** here as the founding system and recorded in the design-system
memory file. From now on, `design-system-governance` applies: T3/T4 (and every
later ticket) **compose these**; anything genuinely new beyond this set needs a
fresh DesignHead approval, not improvisation.

| Pattern (class) | Status | Notes / constraints |
|-----------------|--------|---------------------|
| Page shell `.page`, `.site-header` | net-new ✅ approved | Centered 760px column. One per page. |
| Board section `.board__section`, `--today` modifier, `.board__section-title` | net-new ✅ approved | Today variant is tinted + first. |
| Entry card `.entry` + `__head`/`__author`/`__meta`/`__fields`/`__field*` | net-new ✅ approved | Canonical entry. Reuse for every standup entry. |
| Blocked modifier `.entry--blocked` + `.badge--blocked` | net-new ✅ approved | Text badge required (not color-only). |
| No-update row `.no-update` | net-new ✅ approved | Row, not a card. Today section only. |
| Empty state `.empty` | net-new ✅ approved | Reuse for any "nothing here yet" surface. |
| Form `.form` + `.form__row`/`__label`/`__hint`, `.field`, `.field--invalid`, `.field-error` | net-new ✅ approved | Plain form controls; one input style. |
| Buttons `.btn` + `--primary`/`--quiet` | net-new ✅ approved | Exactly two button styles. Do not add a third without approval. |
| Banners `.banner` + `--success`/`--error` | net-new ✅ approved | Page-level feedback. `role=status`/`role=alert` per state above. |

**Do not** add new component classes, new button variants, new color tokens, or
per-page stylesheets to satisfy T3/T4 — compose the above. If something truly
doesn't fit, comment on the ticket tagging DesignHead per
`design-system-governance` and block; do not improvise.

## Accessibility baseline (carry into T3/T4)
- Blocked status conveyed by text + color, never color alone.
- Every form field has a real `<label for>`; errors linked via
  `aria-describedby`; invalid fields carry `aria-invalid`.
- Banners use `role="status"` (success) / `role="alert"` (error).
- Visible focus on all interactive elements; never remove the outline.
- Color choices meet WCAG AA for text on their backgrounds.

## Out of scope for D1
Auth screens, manager/admin views (T5), per-team theming, dark mode, any JS
interactivity. Each gets its own spec if/when ticketed.
