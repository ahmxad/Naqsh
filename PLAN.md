# PLAN.md — Naqsh Implementation Plan

Status: **Phases 1–8 done. Next: Phase 9 — Deployment to Cloudflare Workers** (start only after the owner says go).

## Progress

- [x] Phase 0 — Planning & documentation
- [x] Phase 1 — Environment setup, testing architecture & CI
- [x] Phase 2 — Design tokens & foundation
- [x] Phase 3 — Data layer, citations & nested taxonomy
- [x] Phase 4 — Historical connections engine
- [x] Phase 5 — Public blog UI & accessibility
- [x] Phase 6 — Admin dashboard
- [x] Phase 7 — Admin authentication & anonymous likes
- [x] Phase 8 — Testing, security & optimization
- [ ] Phase 9 — Deployment to Cloudflare Workers ← **next**

Per-task checklists are under each phase in [Phases](#phases).
Conventions and rules: see [`CLAUDE.md`](./CLAUDE.md).
Free-tier facts below were checked against official docs on **2026-12-21**. Re-check before relying on them.

---

## Architecture at a glance

```
              Readers (anonymous)                         Admin (one person)
                     │                                           │
        static HTML/CSS (CDN, unlimited)                  /admin/* (on-demand)
                     │                                           │
            ┌────────┴────────┐                         auth middleware
            │ CF Workers      │ ◄── build reads published ──┐    │
            │  static assets  │     rows from D1 at build   │    │
            └────────┬────────┘                             │    ▼
                     │ tiny islands                    ┌────┴──────────┐
                     ▼                                 │ Cloudflare D1 │
            /api/likes (Worker route) ───────────────► │   (SQLite)    │
              Turnstile + rate limit                   └───────────────┘
                                                              ▲
            "Publish" in admin ── Workers Builds deploy hook ── rebuild static site
```

Key idea: **public pages are prerendered static HTML** (served free and without request caps from the CDN). Only the like endpoint and the admin dashboard run as Functions, which keeps us far under the Workers free quota (100,000 requests/day) and D1 read quota. Publishing triggers a rebuild via a Workers Builds deploy hook (3,000 build minutes/month on Free; changes are batched if needed).

---

## ADR-001 — Database: Cloudflare D1 vs Supabase

**Status:** Accepted · **Date:** 2026-12-21

### Context
Naqsh needs relational data (posts, nested categories, sources, citations, typed many-to-many connections, likes), one admin login, media storage, and must stay $0 with no credit card, hosted on Cloudflare (Workers, see ADR-005).

### Verified free-tier facts

**Cloudflare D1 (Workers Free)** — docs dateModified 2026-11-30 / 2026-10-30
- 5,000,000 rows read/day; 100,000 rows written/day; reset 00:00 UTC.
- 500 MB max per database; 5 GB total per account; 10 databases.
- 7-day Time Travel (point-in-time restore).
- On exceeding daily limits: queries error until reset (no surprise bill — there's nothing to bill).
- No card needed (part of the Workers Free plan).

**Supabase Free** — pricing page, 2026-12-21 (docs pages could not be fetched; items marked ⚠ unverified)
- 500 MB database per project; 2 active free projects.
- 1 GB file storage, 50 MB max upload; 5 GB egress.
- 50,000 auth MAU; 500,000 Edge Function invocations; unlimited API requests.
- **Projects pause after 1 week of inactivity.** ⚠ Restore process and long-pause data retention not verified.
- **No automatic backups on Free.**
- ⚠ Card requirement not stated on the pricing page.

### Comparison

| Criterion | Cloudflare D1 | Supabase |
|---|---|---|
| Long-term cost | $0; hard daily caps, errors instead of bills | $0; pauses when idle |
| Pause policy | None | Paused after 7 days without activity — fatal for a low-traffic archive unless kept alive artificially |
| DB size | 500 MB per DB (text-heavy blog ≈ tens of thousands of articles) | 500 MB |
| Backups | 7-day Time Travel included | None on Free |
| Auth | None built-in (we build a small admin-only auth) | Full auth (50k MAU) — mostly unused by a single admin |
| Relational modelling | SQLite: FKs, unique constraints, recursive CTEs (category trees), triggers | Postgres: richer types, RLS, `ltree` |
| Media storage | Separate (R2 / other — see ADR-003) | 1 GB included |
| Security | Binding only accessible server-side; no public endpoint, no keys to leak | Public anon key + RLS; service-role key must never leak; RLS mistakes expose drafts |
| Cloudflare integration | Native binding, same vendor, local dev via Wrangler | External HTTP; extra secrets; extra latency |
| Maintainability | One vendor, one dashboard, SQL migrations via drizzle-kit | Two vendors, two sets of credentials |
| Scalability (realistic) | Static pages absorb traffic; D1 only serves likes + admin | Fine, but unneeded |
| Main limitation | 100k writes/day, 500 MB/DB, no built-in auth or storage | 7-day pause, no backups, 2 projects |

### Decision (proposed)
**Use Cloudflare D1.** The inactivity pause and lack of backups make Supabase Free a poor fit for a research archive that may go weeks without edits. Supabase's main advantage (auth + storage) matters little for a single-admin site. D1 has no public attack surface, binds natively to Workers, and its limits are far above what a static-first blog consumes.

### Consequences
- We own a small, well-tested admin auth module (ADR-002).
- Media storage is decided separately (ADR-003).
- If the DB ever approaches 400 MB, revisit (archive likes, split DBs, or discuss a paid plan with the owner).

---

## ADR-002 — Admin authentication

**Status:** Accepted (owner, 2026-12-22): option 1 with a *generated* password

Finding: **Cloudflare Access (Zero Trust Free) requires entering payment details during onboarding**, even though it doesn't charge ("this step is still needed but you will not be charged" — Cloudflare One setup docs, 2026-10-12). That violates the no-card rule, so it's dropped from the plan.

Options:
1. **Recommended — built-in single-admin login**: password hashed with PBKDF2-SHA-256 (Web Crypto, high iteration count) stored as a Cloudflare secret; Turnstile on the login form; per-IP login rate limit and lockout in D1; server-side sessions in D1 (hashed random IDs, `HttpOnly; Secure; SameSite=Strict`, 12 h idle / 7 d absolute expiry, rotation on login). Zero dependencies, no external service.
2. **GitHub OAuth restricted to one GitHub user ID**: free, no card, no password to manage; adds an OAuth app and a dependency on GitHub availability.
3. Passkeys (WebAuthn): strongest, but more code to get right; can be added later on top of option 1.

**Decision (2026-12-22).** Option 1's slow password hash doesn't fit the free plan: Workers Free allows 10 ms of CPU per request (limits page, 2026-12-22), while PBKDF2-SHA-256 with 100,000 iterations took about 70 ms on the development machine, and Workers reportedly refuses more than 100,000 (workerd issue #1346, still open). Slow hashes exist to protect guessable passwords, so the password is instead generated with 256 random bits (`npm run admin:password`) and stored as an HMAC-SHA-256 keyed with `HASH_SECRET`. **Never replace it with a password someone made up**: the fast hash would then be weak.

### Security model (applies to any option)
- Middleware guards `/admin/*` and mutating `/api/*`; handlers re-check (defence in depth).
- CSRF: `SameSite=Strict` + `Origin` header check on all mutations.
- Logout deletes the session row; all sessions can be revoked from the dashboard.
- Secrets only in Cloudflare secrets / `.dev.vars`.
- Sign-in order: Turnstile, then at most 5 attempts per address in 15 minutes, then the password. IPv6 addresses count per /64.
- Sessions: 12 h idle, 7 days absolute; a new sign-in replaces the browser's old session. An expired session answers a form post with 401 and an explanation, not a redirect, so typed text isn't lost.
- CSP: Astro hashes every inline script and `<style>` (`astro.config.mjs`); `style=""` attributes are allowed. Other headers: `public/_headers` for static pages, `src/server/security-headers.ts` for the Worker, kept equal by a test.
- Assumption: `CF-Connecting-IP` is trustworthy because Cloudflare overwrites it. This holds only while the Worker is reached through Cloudflare.
- Likes: `HASH_SECRET` plus the database would allow testing guessed IPs against a like's hash, so the secret must stay out of backups.
- Assumption: a single admin; no role system. Limitation: no 2FA in option 1 until passkeys are added.

---

## ADR-003 — Media storage

**Status:** Accepted (owner, 2026-12-22): repo-based media committed through the GitHub API

- **R2** free tier: 10 GB-month storage, 1M Class A, 10M Class B ops/month, free egress. Enabling R2 goes through a "checkout flow"; Cloudflare's docs read for this ADR don't state whether a card is required, and in practice it commonly asks for a payment method. **Treat as "may require a card" until the owner checks their dashboard.**
- **Fallback (no card): media in the Git repository.** The admin "upload" commits the image to the repo via the GitHub API (fine-grained token scoped to this repo, stored as a secret); Astro optimizes it at build into responsive `srcset` images. Limits: 25 MiB per static asset, 20,000 assets per Worker version on Free (re-verify in Phase 6); GitHub recommends repos stay < 1 GB. Fine for an editorial blog with optimized images.
- YouTube: never stored — only validated video IDs, rendered with `youtube-nocookie.com` behind a click-to-load facade.
- D1 BLOBs rejected: would eat the 500 MB DB limit.

Recommendation: start with **repo-based media** (zero risk to the $0 rule); switch to R2 only if the owner confirms no card is required.

---

## ADR-004 — Rendering strategy & framework

**Status:** Accepted

- **Astro 7** with `@astrojs/cloudflare`: public routes `prerender = true`; `/admin/*` and `/api/*` rendered on demand.
- Build reads published content from D1 (via Wrangler's platform proxy / D1 HTTP API with a read-scoped token). Drafts are filtered in the query layer, so they cannot enter the build.
- Publish/unpublish/edit triggers a **Workers Builds deploy hook**. Budget: 3,000 build minutes/month; dashboard shows "pending changes, rebuild now" so edits can be batched.
- Like counts: baked into HTML at build; the like island fetches the live count lazily (one small request) and updates after a like.
- Why not full SSR: every page view would consume Workers requests (100k/day cap) and D1 reads, and add latency. Static is faster, cheaper, and safer.
- To verify in Phase 5: how the build-time prerender reaches the *remote* D1 (the adapter prerenders inside workerd with the Worker's bindings; it accepts a `remoteBindings` option).

---

## ADR-005 — Hosting: Cloudflare Workers instead of Pages

**Status:** Accepted (owner, 2026-12-21) · supersedes the "Cloudflare Pages" target

- `@astrojs/cloudflare` 15.0.0 (released 2026-12-11) deploys only to **Cloudflare Workers with Static Assets**. The last adapter supporting Pages is 12.6.13, which needs Astro 5.
- Same free plan, no card: "Requests to static assets are free and unlimited"; on-demand routes count toward 100,000 requests/day. Git deploys via Workers Builds (3,000 build minutes/month, 1 concurrent).
- The adapter reads only `cloudflare.config.ts` (new `cf/config` format) and ignores `wrangler.toml`.
- Adapter defaults we turn off: KV-backed Astro sessions (`session: false`; admin sessions live in D1, ADR-002) and the Cloudflare Images binding (images are optimized at build with `imageService: 'compile'`).

---

## Data model sketch (finalized in Phase 3)

- **posts**: id, slug (unique), title, subtitle, excerpt, body (format per editor decision), status (`draft|published`), published_at, updated_at, created_at, cover_media_id, presentation fields (`layout` enum, `accent` token-or-validated-hex, `cover_style` enum, `theme` enum).
- **categories**: id, parent_id → categories.id (nullable, restrict), slug, name, description, sort_order. Unique (parent_id, slug) plus a partial unique index on slug for top-level rows. Cycle prevention in the domain layer (SQLite triggers can't use recursive CTEs) plus a not-own-parent CHECK. Trees/breadcrumbs built in TypeScript from the flat list; subtree post listing via recursive CTE.
- **post_categories**: post_id, category_id (many-to-many; a post may sit in several branches).
- **sources**: id, kind (`primary|secondary`), title, author(s), publisher, date (free-text historical date + optional ISO), url, archive_url, accessed_at, notes. Reusable across posts.
- **notes** (citations + footnotes): id, post_id (cascade), key (used inline as `[^key]`, unique per post), source_id (nullable, restrict), locator, quote, text. CHECK: a source or text is required. Footnote numbers derived from first reference — never stored.
- **relation_types**: id, key, label, inverse_label, symmetric (bool). Seeded: related-event (sym), predecessor ↔ consequence, related-person (sym), related-civilization (sym), contrasting-account (sym). New types = new rows, no schema change.
- **relations**: id, from_post_id, to_post_id, type_id, note, created_at. Stored **once**; unique (from, to, type); symmetric types stored with normalized order (`from < to`); CHECK from ≠ to. Backlinks = reverse query using `inverse_label`.
- **media**: id, path/key, alt (required), caption, credit/licence, width, height.
- **likes**: post_id, voter_hash (HMAC of IP + UA + day), ip_hash (HMAC of IP + day, for the rate limit), created_at. Primary key (post_id, voter_hash). Count cached in `posts.like_count`.
- **sessions**, **login_attempts**: admin auth only.

---

## Free-tier limits we live within

- Workers/Functions: 100,000 requests/day, 10 ms CPU/request, 128 MB memory (2026-12-17).
- Workers Static Assets: "Requests to static assets are free and unlimited" (2026-11-12).
- Workers Builds: 3,000 build minutes/month, 1 concurrent, 20 min timeout; deploy hooks 10/min per Worker (2026-10-28).
- D1: 5M reads/day, 100k writes/day, 500 MB/DB, 5 GB total, 50 queries per invocation.
- Turnstile: free, unlimited challenges, 20 widgets.
- R2 (if approved): 10 GB-month, 1M Class A, 10M Class B/month.
- GitHub REST API (media uploads, ADR-003): 5,000 requests/hour per token; content creation ≤ 80/min and ≤ 500/hour. Files over 100 MiB are blocked; repos ideally < 1 GB (2026-12-22). Uploads are capped at 10 MB each.

---

## Testing strategy

### Layers and where they run

| Layer | Tool (all free, no card) | Location | Runs |
|---|---|---|---|
| Types | `astro check` (TypeScript) | — | every push/PR |
| Unit | Vitest | `tests/unit/` | every push/PR |
| D1 integration | Vitest + Miniflare (local in-memory D1 on real workerd) | `tests/integration/` | every push/PR |
| Privacy / hygiene | Vitest + git | `tests/privacy/` | every push/PR |
| Build output | Vitest over `.cloudflare/output/` | `tests/build/` | every push/PR |
| Dependency audit | `npm audit --omit=dev --audit-level=high` | CI step | every push/PR |
| E2E + accessibility | Playwright (Chromium) + @axe-core/playwright | `tests/e2e/` | every PR + main (from Phase 5) |
| Cross-browser / responsive | Playwright Firefox + WebKit + mobile viewports | `tests/e2e/` | nightly, on demand, PR label `full-tests` |
| Visual regression | Playwright `toHaveScreenshot` (baselines in repo, Linux only) | `tests/visual/` | nightly, on demand, PR label `full-tests`; baselines regenerated once in Phase 8 |
| Performance | Lighthouse CI (`@lhci/cli`, local filesystem reports) + JS-size budget test | `tests/build/`, `lighthouserc` | nightly, on demand, label `full-tests`; JS budget every push |
| Static security analysis | GitHub CodeQL + dependency review (free for public repos) | workflow | PR + weekly |
| External links | link checker over built HTML | workflow | weekly |
| Deployment smoke | Playwright against the live URL, no secrets | workflow | after each production deploy |

Commands (local = CI):

- `npm run check` — type check
- `npm test` — unit + D1 integration + privacy (`test:unit`, `test:db`, `test:privacy` run one layer)
- `npm run build && npm run test:build` — build, then check the artifact
- `npm run verify` — everything above, in CI order

### CI security rules

- CI triggers on `push` (main) and `pull_request`; Full tests on schedule, `workflow_dispatch` and labelled PRs. **Never `pull_request_target`**, so fork PRs run with a read-only token and no secrets.
- Test workflows need **no secrets**: the database is a fresh in-memory Miniflare D1 per test file. Production credentials only ever live in the (Phase 9) deploy workflow, behind a protected GitHub Environment that runs on `main` only.
- `permissions: contents: read` by default; checkout with `persist-credentials: false`.
- Third-party actions are pinned to full commit SHAs (tag in a comment); Dependabot proposes weekly updates as reviewable PRs.
- Failing types, tests, build, build-output checks, budgets or high/critical audit findings fail the job.

### Branch protection (GitHub repo settings → Rules → Rulesets, free for public repos)

Recommended ruleset on `main`, to be applied by the owner (or by Claude with explicit approval):

1. Block force pushes and deletion (matches CLAUDE.md §9). **Applied 2026-12-21** as ruleset `protect-main` (id 30123348) on the default branch.
2. Require status check **`verify`** (job in `CI`) to pass. Note: required checks also block direct pushes, so either move to short PR-based changes, or add the owner as a bypass actor and rely on CI on every push. Decide before enabling.
3. Later (Phase 5+): also require the E2E job.

### Testing roadmap — categories by phase

| Category | Introduced | What it proves |
|---|---|---|
| Unit | **1** (config contract) → 3, 4 | Pure domain logic: slugs, category tree, cycle checks, footnote numbering, relation normalization |
| Integration | **1** (D1 capabilities) → 3, 4, 7 | Real D1 behaviour: FKs, recursive CTEs, unique/check constraints, atomic batches; then query modules |
| Database migration & integrity | **3** (journal ↔ files, FKs, constraints, seed loads, drift check in CI) | Fresh DB = all migrations applied in order; schema has no drift from `schema.ts`; FK/unique/check constraints present; seed loads |
| Content integrity | **3** (refs ↔ notes, bibliography split, restrict/cascade rules) → 5 | Every citation points at a source; footnote refs ↔ notes ↔ back-links match; bibliography split primary/secondary; relations have both ends and valid types |
| Unicode / RTL / Markdown | **1** (D1 round-trip) → 3, 5 | Arabic/diacritics/combining marks survive DB, slugs and Markdown; `dir`/`lang` set correctly; bidi-safe rendering |
| Privacy | **1** (repo hygiene, build leaks), **3** (canary draft vs every public query) → 5, 7 | Secrets never tracked or bundled; a canary draft never appears in any query, HTML, sitemap, RSS or API response |
| Performance & build | **1** (build checks, JS budget) → 2, 5, 8 | Build succeeds; JS/CSS/font budgets; Lighthouse thresholds (CLAUDE.md §7) |
| SEO & metadata | **1** (basics) → 5 | title, description, canonical, OG, `lang`; valid sitemap, robots, RSS; one `h1` |
| Accessibility (WCAG 2.2 AA) | **2** (token contrast, axe light/dark, skip link, focus, reflow, reduced motion) → 5, 6 | axe zero violations per template; keyboard paths; focus visible; reduced-motion honoured |
| Internal link integrity | 5 | Every internal `href`/`src` in the build resolves; footnote anchors exist; no orphaned category pages |
| E2E | 5 → 6, 7 | Reader journeys; admin create → publish → visible |
| Responsive / cross-browser | 5 | Chromium, Firefox, WebKit; phone/tablet/desktop viewports |
| Visual regression | 5 | Screenshot baselines of key templates, incl. RTL and per-post presentation overrides |
| Security | **1** (audit gate) → 7, 8 | Authz matrix (every admin route rejects anonymous), session expiry/forgery, CSRF origin check, CSP/headers, input validation, sanitizer, CodeQL |
| Rate limiting / abuse | 7 | Duplicate likes ignored; per-IP limit; Turnstile failure rejected; login lockout |
| Backup & recovery | 8 | Export local D1 → restore into a fresh DB → row counts and checksums match |
| Deployment smoke | 9 | Live site: home, an article, sitemap, like endpoint reachable; `/admin` requires login; no draft canary |

---

## Phases

Each phase ends with: all checks green, acceptance criteria met, commits pushed, and a stop for owner review.
Tick a task (`- [x]`) in the same commit that completes it; tick the phase when its acceptance criteria pass and CI is green.
Items moved out of a finished phase appear unticked in the phase that now owns them.

### Phase 1 — Environment Setup & Final Architecture
- [x] **Phase 1 complete** (2026-12-21)
- **Objectives:** working skeleton with the decided stack; no features.
- **Tasks:**
  - [x] Confirm ADR decisions (ADR-001…005; defaults adopted for auth, media, body format)
  - [x] Re-verify dependency versions (`npm view`) and pin exact versions
  - [x] Minimal Astro 7 project with `@astrojs/cloudflare`, Wrangler, `cf`, strict TypeScript, Vitest
  - [x] `cloudflare.config.ts` with the D1 binding (adapter v15 ignores `wrangler.toml`)
  - [x] `.gitignore` for secrets and local state (`.dev.vars*`, `.env*`, `.wrangler/`, `.cloudflare/`, `.astro/`)
  - [x] `npm run check` / `npm test` / `npm run verify` scripts
  - [x] Local D1 database working under `astro dev`
  - [x] README local development guide
  - [x] Testing architecture: unit, D1 integration (Miniflare), privacy and build-output suites
  - [x] GitHub Actions CI (SHA-pinned actions, no secrets) + Dependabot
  - [x] Branch ruleset `protect-main` (no force-push, no deletion)
- **Notes:** build output is `.cloudflare/output/` (not `dist/`); `npm audit` shows 5 moderate advisories in Astro's build-time `svgo`/`css-what` chain with no non-breaking fix — recheck in Phase 8.
- **Acceptance:** fresh clone → `npm ci && npm run verify` succeeds; CI green on GitHub; no secrets in repo.

### Phase 2 — Design Tokens & Foundation
- [x] **Phase 2 complete** (2026-12-21)
- **Objectives:** the visual system and config sources of truth.
- **Tasks:**
  - [x] `tokens.css`: color (light + dark), type scale, spacing, shape, motion, layers; reduced-motion overrides
  - [x] `global.css` consuming tokens only
  - [x] Self-hosted OFL fonts: Source Serif 4 (Latin, upright + italic), Noto Naskh Arabic (Arabic only)
  - [x] `site.config.ts`, `routes.ts`, `navigation.ts`
  - [x] Base layout: skip link, header, main, footer landmarks
  - [x] Magic-value check (unit test) for raw colors/lengths/durations/fonts outside `tokens.css`
  - [x] Dev-only style guide at `/styleguide`
  - [x] Tests: token contrast (WCAG AA, both schemes), axe light/dark, keyboard skip link, focus ring, 320px reflow, reduced motion, font stack
- **Notes:** no breakpoint tokens (CSS variables can't be used in `@media`; layouts are intrinsic); `features.ts` is created with the first real flag; Lighthouse moved to Phase 5.
- **Acceptance:** changing one token/config value changes it everywhere; magic-value check passes; axe clean.

### Phase 3 — Data Layer, Citations & Nested Taxonomy
- [x] **Phase 3 complete** (2026-12-21)
- **Objectives:** schema, migrations, and query modules for posts, categories, sources and citations.
- **Tasks:**
  - [x] `schema.ts`: posts, categories, post_categories, sources, notes (citations + footnotes) with constraints
  - [x] First migration via drizzle-kit; applied with `cf d1 migrations apply --local`
  - [x] Development seed with realistic history content and a canary draft
  - [x] Domain: slugify (Unicode/Arabic), category tree, breadcrumbs, subtree, cycle detection
  - [x] Domain: `[^key]` note references, numbering, missing/unused detection, primary/secondary bibliography
  - [x] Queries: published-only `public.ts`, validated `admin.ts` mutations with `DomainError`s
  - [x] Local DB scripts: `db:migrate:local`, `db:seed:local`, `db:reset:local`, `db:generate`, `db:drift`
  - [x] Tests: migrations/constraints, seed integrity, deep nesting, cycles, restrict/cascade rules, draft-isolation canary
  - [x] CI fails on schema drift
- **Notes:** fact-vs-interpretation is marked in Markdown and rendered in Phase 5; bibliography is derived from cited sources; `cf d1 query` has no local mode, so the seed loads through Miniflare; the DB binding has a placeholder local `id` until Phase 9; drizzle-orm 0.45.4's D1 `batch()` mis-maps joined selects, so reads use `Promise.all`.
- **Acceptance:** unit tests for all domain logic; integration tests prove unlimited nesting, rejected cycles, no silent orphans, and no drafts in public queries.

### Phase 4 — Historical Connections Engine
- [x] **Phase 4 complete** (2026-12-21)
- **Objectives:** typed, stored-once, bidirectional relationships.
- **Tasks:**
  - [x] Schema + migration: `relation_types` (key, label, inverse label, symmetric) and `relations` (unique, no self-links, cascade with posts)
  - [x] Seed relation types: related event, predecessor ↔ consequence, related person, related civilization, contrasting account
  - [x] Domain: normalize symmetric pairs so A–B is stored once regardless of direction
  - [x] Admin queries: connect, disconnect, change type
  - [x] Public queries: outgoing + incoming connections with correct labels, published posts only (add draft-isolation probes)
  - [x] Grouped "connections" view model per post
  - [x] Tests for every acceptance criterion below
- **Notes:** a relation (from → to) reads "to is from's <label>"; the `to` post shows `from` with the inverse label. Built-in kinds ship as a data migration (`0002_seed_relation_types.sql`), so they exist in production; new kinds are rows (`createRelationType`). Symmetric kinds must have equal labels (CHECK + domain error). Normalization is enforced in the domain layer, not by a trigger: admin queries are the only writer. An asymmetric pair can still be entered both ways (A predecessor B *and* B predecessor A) — not rejected yet.
- **Deliverables:** `src/domain/connections.ts` + connection queries.
- **Depends on:** Phase 3.
- **Acceptance:** A→B predecessor shows on B as consequence; symmetric A–B stored once regardless of direction; duplicates rejected; self-links rejected; deleting a post removes its relations; adding a relation type needs no migration; connections to drafts never appear publicly.
- **Commits:** `feat(connections): add relation types and normalized storage`, `feat(connections): derive backlinks with inverse labels`, `test(connections): cover symmetry, duplicates and cascades`.

### Phase 5 — Public Blog UI & Accessibility
- [x] **Phase 5 complete** (2026-12-21)
- **Objectives:** the reader experience, fully static.
- **Tasks:**
  - [x] Build-time data access: prerender from D1 (verify how the build reaches remote D1, ADR-004)
  - [x] Home page with latest articles
  - [x] Article page: editorial layout, published/updated dates
  - [x] Markdown rendering with inline citations, footnotes with back-links, bibliography split primary/secondary
  - [x] Fact vs interpretation markup and styling
  - [x] Connections panel with keyboard-accessible hover/focus previews
  - [x] Category index, collapsible tree, breadcrumbs, filtering
  - [x] RTL/Arabic article rendering (`lang`/`dir` per post)
  - [x] YouTube facade (`youtube-nocookie.com`, click to load)
  - [x] RSS, sitemap, Open Graph meta, 404 page
  - [x] Navigation items for the new pages; `features.ts` if a flag is needed
  - [x] Subtle micro-interactions honoring reduced motion
  - [x] Tests: axe on every template, internal link integrity, SEO/metadata, E2E reader journeys, Lighthouse budgets
  - [x] Nightly/label-triggered workflow: Firefox + WebKit + mobile viewports, visual regression
- **Notes:**
  - Build-time data: prerendering runs in workerd with the Worker's bindings, so pages read the *local* D1 (`.cloudflare/state`). `npm run build:seed` (verify, CI) builds from a throwaway seeded copy in `.cloudflare/seed-state` via `NAQSH_D1_STATE`, so tests never touch dev data. Production builds read the remote D1 (`npm run deploy` sets `dev: { remote: true }` on the binding).
  - Markdown: `marked` 18.4.2 (MIT, zero deps, pure JS — Astro 7's bundled Markdown is a native binary that can't run in workerd). Build-time only; 0 KB on public pages. Raw HTML is escaped and unsafe URLs dropped, so bodies need no separate HTML sanitizer.
  - Body syntax: `[^key]` note references; `> [!fact]` / `> [!interpretation]` blocks (labelled, not colour-only); a YouTube URL alone on a line becomes a click-to-load `youtube-nocookie.com` facade (a plain link without JS).
  - `posts.lang` (`en`|`ar`) drives `lang`/`dir` on article content; site chrome stays English. Migration `0003` was hand-rewritten from a table rebuild that would have cascade-deleted notes and relations on D1 (rule added to CLAUDE.md).
  - Connection previews are CSS (hover/focus) with an `aria-describedby` description; a 0.5 KB script adds Escape-to-dismiss (WCAG 1.4.13).
  - Category "filtering" = each category page lists its whole subtree, with chips to narrow to a subcategory. No About page (no content source yet).
  - Unknown paths: static assets use `notFoundHandling: '404-page'`.
  - Lighthouse showed CLS 0.23 from the late font swap on systems without Georgia, so the upright Source Serif faces are now preloaded. Result: perf 97–100, a11y 100, best practices 96, SEO 100, LCP < 1 s, CLS ≤ 0.003.
  - Visual baselines are Linux/CI-generated: run the Full tests workflow with `update-snapshots`, download the artifact, commit it. Per-post presentation overrides get baselines when they exist (Phase 6).
  - E2E moved to port 4322 so it can't silently reuse a running `astro dev` on 4321.
  - No feature flag was needed, so `features.ts` still doesn't exist.
- **Deliverables:** complete public site prerendered from seed data.
- **Depends on:** Phases 2–4.
- **Acceptance:** axe zero violations on every template; full keyboard walkthrough; Lighthouse budgets in CLAUDE.md §7 met; JS ≤ 15 KB gz per article; works with JS disabled (except likes/previews).
- **Commits:** `feat(article): add editorial article layout`, `feat(citations): render footnotes and bibliography`, `feat(connections): add connections panel and previews`, `feat(taxonomy): add category browsing and breadcrumbs`, `feat(seo): add rss, sitemap and meta`, `perf(media): add responsive images and youtube facade`.

### Phase 6 — Admin Dashboard
- [x] **Phase 6 complete** (2026-12-22)
- **Objectives:** effortless content management (behind a temporary dev-only guard until Phase 7).
- **Tasks:**
  - [x] Schema + migration: presentation fields (layout, accent, cover style, theme) and `media` table
  - [x] Zod validation at every admin HTTP boundary
  - [x] Post list with filters
  - [x] Editor (Markdown): slug management, draft/publish, dates, cover
  - [x] Presentation controls with live preview and contrast check
  - [x] Source library, citation picker, footnote management (shows missing/unused notes)
  - [x] Media upload (repo-based per ADR-003) with required alt text; responsive images
  - [x] Connections UI: search post, pick type, connect/disconnect, view backlinks
  - [x] Category tree manager: create, rename, move, reorder, delete with safety prompts
  - [x] "Rebuild site" button + pending-changes indicator (Workers Builds deploy hook)
  - [x] `runWorkerFirst` for `/admin/*` and `/api/*` in `cloudflare.config.ts` (with `notFoundHandling: '404-page'` the assets layer answers unmatched paths)
  - [x] Admin note editor: warn when a body references a missing note (public pages render it as literal `[^key]`)
  - [x] Tests: E2E create → cite → categorize → connect → publish → visible; keyboard access
- **Notes:**
  - Guard: until Phase 7, `src/middleware.ts` answers every `/admin` path with 404 outside `astro dev` (E2E-tested on the build). `runWorkerFirst: ['/admin', '/admin/*']` sends those paths to the Worker.
  - Admin pages are plain HTML forms that post to themselves (no `/api` yet, works without JS). Each form names an `intent`, validated by a Zod schema (`src/server/forms.ts`, `src/server/schemas/`), then redirects (303) with a notice. Astro's default `checkOrigin` rejects cross-site posts. Admin queries live in `src/db/queries/admin/` (one file per domain).
  - Presentation: `layout` (standard | centered), `accent` (lapis | madder | malachite | tyrian), `theme` (auto | light | dark), `cover_style` (banner | inset); migration `0004` adds the columns in place (drizzle-kit's table rebuild was rewritten). Color tokens now use `light-dark()`, so `data-theme` forces a scheme and `data-accent` swaps the accent. "Validated before saving" = only enum values can be stored, and CI checks every accent's contrast in both schemes. The editor has a live sample; the Preview tab renders the saved post (drafts too) through the same `ArticleView` as the public page.
  - Media (owner chose GitHub-API commits, ADR-003): uploads are checked by their leading bytes (JPEG/PNG/WebP/AVIF; no SVG), need alt text, get a content-addressed path `src/assets/media/<year>/<name>-<hash>.<ext>`, and are committed to `main` before the library row is stored. Locally, `git pull` makes the file visible. Covers render as a responsive `<picture>` (AVIF/WebP/JPEG, 480–1600w). Inline body images are still plain `<img>` (`shortcut:` in `markdown.ts`). Upload CPU time on the deployed Worker is checked in Phase 9.
  - Rebuild: successful admin posts mark content changed (middleware); "Rebuild site" POSTs to `DEPLOY_HOOK_URL` (secret, created in Phase 9) and records the request in `site_status`.
  - Admin E2E runs in a Playwright `admin` project against `astro dev` on a throwaway seeded D1 (dev renders public pages on demand). Dev caches `getStaticPaths`, so a slug requested while still a draft keeps 404ing in dev until restart. Production rebuilds aren't affected.
  - Seed post 5 (Samarkand) carries every presentation override and the placeholder cover, so build, axe and visual tests cover them.
- **Deliverables:** `/admin` fully functional against local D1.
- **Depends on:** Phases 3–5.
- **Acceptance:** E2E: create draft → add citations, category, connection → publish → appears on rebuilt public site; drafts never appear; admin UI keyboard accessible; all inputs Zod-validated server-side.
- **Commits:** one per area, e.g. `feat(admin): add post editor`, `feat(admin): add source and citation manager`, `feat(admin): add connections manager`, `feat(admin): add category tree manager`, `feat(admin): add presentation controls`, `feat(admin): add media manager`, `feat(admin): trigger rebuild on publish`.

### Phase 7 — Admin Authentication & Anonymous Likes
- [x] **Phase 7 complete** (2026-12-22)
- **Objectives:** lock down admin; ship likes.
- **Tasks:**
  - [x] Confirm ADR-002 choice with the owner (generated password + Turnstile + D1 sessions)
  - [x] Schema + migration: `sessions`, `login_attempts`, `likes`
  - [x] Login, sessions (rotation, idle + absolute expiry), logout, revoke-all
  - [x] Login rate limit and lockout
  - [x] Replace the dev-only 404 guard in `src/middleware.ts` with the session guard; re-check the session in every admin page's POST handling and in `src/pages/admin/rebuild.ts`; CSRF origin checks
  - [x] Security headers and CSP (`frame-src https://www.youtube-nocookie.com` for video facades)
  - [x] Likes endpoint: Turnstile, salted voter hash, unique constraint, per-IP rate limit
  - [x] Like button island (progressive enhancement, `aria-pressed`, live region)
  - [x] Tests: authz matrix, expired/forged sessions, lockout, duplicate likes, rate limits, no raw IPs, no secrets in bundles
- **Notes:**
  - Guard: `requireAdmin` (`src/server/session.ts`) runs in the middleware and again at the top of every admin page and endpoint; a test fails if a new admin file lacks it.
  - The middleware requires a matching `Origin` on every request that changes something. Astro's `checkOrigin` lets JSON and requests without an `Origin` through.
  - Likes: 30 per hour per address. Because the hash changes daily, the same reader can like an article again the next day. Turnstile loads on the first click only; the live count costs one Worker request and one D1 row per article view.
  - Admin pages aren't prerendered, so their images go through `/_image`, which is in `runWorkerFirst`; at runtime it serves the original file unresized.
  - Tests use fixed public secrets (`tests/helpers/auth.ts`) and Cloudflare's Turnstile test keys, so E2E needs network access to `challenges.cloudflare.com`.
- **Deliverables:** secured admin; working likes.
- **Depends on:** Phase 6.
- **Acceptance:** every admin route/endpoint returns 401/redirect without session; expired/forged sessions rejected; brute-force lockout works; duplicate like ignored; rate limit enforced; no raw IPs stored; secrets absent from the build output.
- **Commits:** `feat(auth): add admin login and sessions`, `feat(auth): guard admin routes in middleware`, `feat(security): add csp and security headers`, `feat(likes): add anonymous like endpoint with turnstile`, `feat(likes): add accessible like button`.

### Phase 8 — Testing, Security & Optimization
- [x] **Phase 8 complete** (2026-12-22)
- **Objectives:** harden before launch.
- **Tasks:**
  - [x] Full E2E suite + axe across reader and admin journeys
  - [x] Security review: authz matrix, input validation, CSP, sanitizer, dependency audit (recheck the 5 moderate `svgo` advisories)
  - [x] CodeQL + dependency review workflows
  - [x] Performance pass: fonts, images, critical CSS, JS budget, Lighthouse
  - [x] D1 query and index review; free-tier usage estimate
  - [x] Backup/export script and a tested restore into a fresh DB
  - [x] `docs/security.md` and `docs/operations.md`
  - [x] Regenerate visual baselines once for all UI changes since Phase 6 (Full tests workflow, `update-snapshots`), review and commit them; fix the double period after authors ending in "." in `SourceCitation` first
- **Notes:**
  - Security review, accepted risks and the control → test table: `docs/security.md`. The `svgo` advisories are now three in `css-what`, without a fix svgo accepts, and unreachable here (no SVG is ever optimized).
  - Backups: `npm run db:backup` / `db:restore` write our own SQL (`src/db/backup.ts`), because a `wrangler d1 export` file can't be restored here: it fills `notes` before `sources` exists, and an article over 100 KB exceeds D1's statement limit. The round trip runs in `tests/integration/backup.test.ts`. The `--remote` path can only be tried in Phase 9.
  - Performance needed no changes: Lighthouse 100 for performance and accessibility on all six pages, worst LCP 1.1 s, worst CLS 0.002. The missing favicon was the only deduction and now exists (`public/favicon.svg`).
  - New admin E2E tests found two bugs, both fixed: images failed in `astro dev` because the middleware changed read-only headers, and actions in admin tables were under 24 px.
  - Dependency review runs on pull requests and needs the repository's dependency graph, which the owner has to turn on (Settings → Advanced Security).
- **Deliverables:** `npm run verify` and all CI workflows green; security and operations docs.
- **Depends on:** Phases 1–7.
- **Acceptance:** all budgets met; zero axe violations; `npm audit` no high/critical; restore-from-export tested.
- **Commits:** `test(e2e): add reader and admin journeys`, `fix(security): …` (as needed), `perf(...)`, `docs(security): document security model`, `chore(ops): add d1 export script`.

### Redesign — "a house you walk through" (owner request, 2026-12-23)
- [ ] **Redesign complete** (visual baselines regenerated in CI, owner has seen it live)
- **Idea:** the site is a building. The home page is a gate you walk through; each section is a room with its own solid colour and a photograph of a real place.
- **Notes:**
  - Photographs: 12 from Wikimedia Commons (CC BY / CC BY-SA), in `src/assets/places/`, credited on `/credits/`. $0, no external requests.
  - Gate: the Fez courtyard photograph has its doorway cut out (WebP with alpha) and is scaled around it by a CSS scroll timeline; no JavaScript. Without scroll timelines or with reduced motion the two photographs are stacked.
  - Connection graph (`ConnectionGraph.astro`, `src/domain/graph.ts`): own force layout, no library. Drawn as static SVG at build, then animated, draggable and highlighted by a small script. It is `aria-hidden`; each page that uses it also lists the connections as text. Used on the home page, `/connections/`, articles and the dashboard. O(n²), fine to about 300 articles.
  - Dashboard: sidebar with counts, Overview at `/admin/` (posts moved to `/admin/posts/`), two-column editor, `/admin/connections/`.
  - Third font family (Marcellus, OFL, 15 KB) for headings.
  - **Open: home page LCP is over budget.** 2.4 s on simulated slow 4G against 2.0 s (performance score 98); 2.1–2.2 s without the 92 KB Arabic font, which loads only when an Arabic title is listed. The two gate photographs are the cost. Every other measured page is under 2.0 s. The nightly Lighthouse job stays red on `/` until the owner accepts a higher limit there or the gate gets lighter.
  - Image variants are encoded at build. A cold build is slower than before; turn on Workers Builds' build cache if minutes ever matter.

### Phase 9 — Deployment to Cloudflare Workers
- [ ] **Phase 9 complete**
- **Objectives:** live site at `*.workers.dev` (custom domain optional, only if free/owned).
- **Tasks:**
  - [x] Owner: Cloudflare login (`cf`/`wrangler`), no card added
  - [x] Create the remote D1 database; replace the placeholder `id` in `cloudflare.config.ts` (resets local data once)
  - [x] Production build reads the remote D1 (`dev: { remote: true }` on the binding, set by `npm run deploy`; read-only use at build time)
  - [x] Set `site.url` in `src/config/site.config.ts` (placeholder `https://naqsh.example` feeds canonical, RSS and sitemap URLs)
  - [x] Apply remote migrations; set `ADMIN_PASSWORD_HASH`, `HASH_SECRET` and `TURNSTILE_SECRET_KEY`
  - [x] Set `DEPLOY_HOOK_URL` and `GITHUB_MEDIA_TOKEN` (fine-grained, this repo only, Contents write; **expires 2027-12-23**)
  - [x] Create the Turnstile widget; the site key is a binding in `cloudflare.config.ts`, and only production deploys use the real one
  - [x] Connect the GitHub repo via Workers Builds (`main` → `npm run deploy`; branch previews off); create the deploy hook
  - [x] Production and preview environments (preview uses a separate D1 database)
  - [ ] Measure a media upload's CPU time on the deployed Worker (free plan: 10 ms CPU/request; hashing and base64 of a large image may exceed it). If it does, lower `MAX_UPLOAD_BYTES` or upload from local dev
  - [x] Post-deploy smoke test workflow (no secrets)
  - [x] Try `npm run db:backup -- --remote` and a restore into a second remote database; complete the runbook in `docs/operations.md`
  - [ ] Check usage dashboards after 48 h (from 2026-12-24)
  - [ ] Remove the `svgo` override in `package.json` once svgo itself depends on css-select 7
- **Deliverables:** production deployment; runbook.
- **Depends on:** Phase 8.
- **Acceptance:** production passes smoke E2E; admin login works only for owner; no card added anywhere; usage within free tier after 48 h.
- **Commits:** `ci(deploy): configure workers builds`, `chore(db): apply production migrations`, `docs(ops): add deployment runbook`.

---

## Defaults adopted (owner may override)

The owner approved starting Phase 1 without choosing, so the recommended options are in effect:

1. **Admin login** — built-in password + Turnstile + D1 sessions (alternative: GitHub OAuth locked to the owner's account). Cloudflare Access was dropped: it requires payment details at signup. Needed by Phase 7.
2. **Media storage** — images committed to the repo via the dashboard (alternative: R2, only if it can be enabled without a card). Needed by Phase 6.
3. **Article body format** — Markdown with citation shortcodes (alternative: WYSIWYG rich text). Needed by Phase 3.
