# Security

How Naqsh is protected, where each rule lives, and which test fails if it breaks. The design decisions and assumptions are in [`PLAN.md`](../PLAN.md) → ADR-002, "Security model". Incident steps are in [`operations.md`](./operations.md).

## What there is to protect

- **Drafts and private source notes**: only the admin may read them.
- **The admin session**: whoever has it controls the content, and can commit images to this repository.
- **Secrets**: `ADMIN_PASSWORD_HASH`, `HASH_SECRET`, `TURNSTILE_SECRET_KEY`, `GITHUB_MEDIA_TOKEN`, `DEPLOY_HOOK_URL`.
- **Readers' privacy**: no IP address is stored, and no third party is contacted until a reader clicks "like" or a video.

## Who may do what

| Route | Anonymous | Admin |
|---|---|---|
| Public pages, feeds | read (static files, published rows only) | read |
| `GET /api/likes/<slug>/` | published posts; drafts answer 404 like unknown posts | same |
| `POST /api/likes/<slug>/` | with a Turnstile token, 30 per hour per address | same |
| `/admin/login/` | Turnstile, 5 attempts per 15 minutes per address | same |
| every other `/admin/*` | GET redirects to sign-in, POST answers 401 | full access |

## Controls

| Control | Code | Test |
|---|---|---|
| Session check in the middleware and again in every page and endpoint | `src/middleware.ts`, `requireAdmin` in `src/server/session.ts` | `tests/e2e/auth.spec.ts`, `tests/unit/server/security.test.ts` |
| Same-origin check on every change | `src/middleware.ts` | `tests/e2e/auth.spec.ts` |
| Hashed session tokens, idle and absolute expiry, rotation, sign out everywhere | `src/server/session.ts`, `src/db/queries/auth.ts` | `tests/integration/auth.test.ts` |
| Drafts filtered in the query layer | `src/db/queries/public.ts` | `tests/privacy/draft-isolation.test.ts`, `tests/build/pages.test.ts` |
| Every form field validated on the server | `src/server/schemas/` | `tests/unit/server/`, `tests/e2e-admin/manage.spec.ts` |
| Article Markdown can't inject HTML; only safe link protocols | `src/domain/markdown.ts` | `tests/unit/markdown.test.ts` |
| Uploads checked by content, no SVG | `src/server/github-media.ts` | `tests/unit/server/github-media.test.ts` |
| CSP with hashes, HSTS, no framing | `astro.config.mjs`, `public/_headers`, `src/server/security-headers.ts` | `tests/e2e/auth.spec.ts`, `tests/e2e/likes.spec.ts` |
| Secrets and backups never committed | `.gitignore` | `tests/privacy/repo-hygiene.test.ts` |
| Vulnerable dependencies and code patterns | `ci.yml` (`npm audit`), `security.yml` (CodeQL, dependency review) | — |

## Review of 2026-12-22 (Phase 8)

Fixed:

- The sign-in page showed any text passed in `?notice=`, so a link could put a made-up message on it. It now ignores the parameter. Other admin pages need a session, which `SameSite=Strict` withholds from links on other sites.

Accepted:

- **Three moderate `css-what` advisories** (through `astro` → `svgo` 4.1.0, the latest, which pins `css-what` 7; the fix is in 8.1.0). Not reachable: svgo only optimizes SVG files imported at build time, there are none, and uploads refuse SVG. Dependabot will offer the update.
- **One moderate `esbuild` advisory** (through `drizzle-kit`): affects esbuild's development server, which drizzle-kit doesn't start. Development only.
- **CodeQL's "insufficient password hash"** alert on `tests/helpers/auth.ts`: a public test password, hashed the way ADR-002 chose for a generated one.
- **No second factor** for the admin. The password is 256 random bits, so guessing isn't realistic; losing it is. Passkeys can be added later (ADR-002).
- **Someone can use up the free daily quota** by sending many requests to `/api/likes/` or `/admin/login/`. Those two stop until 00:00 UTC; the static site keeps working and nothing is billed.
- `HASH_SECRET` plus a database copy would let someone test guessed IP addresses against likes. Backups contain those hashes but never the secret; keep the two apart.
