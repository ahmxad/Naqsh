# Naqsh
History, Geography, Timelines

## Local development

Requirements: Node.js ≥ 22.23.4 and npm. No Cloudflare account is needed for local work.

```sh
npm ci            # install exact locked versions
npm run dev       # dev server on the Cloudflare runtime (workerd) with a local D1 database
npm run check     # type-check (astro check)
npm test          # unit + local D1 integration + privacy tests
npm run build     # production build → .cloudflare/output/ (pages are prerendered from your local D1)
npm run build:seed  # the same, from a fresh seeded copy in .cloudflare/seed-state/ (what tests expect)
npm run preview   # serve the production build locally
npm run test:build  # check the build output (after npm run build:seed)
npm run test:e2e  # accessibility/E2E in Chromium (after build:seed; first run: npx playwright install --no-shell chromium)
npm run test:visual  # screenshot comparison (Linux baselines, generated in CI — see .github/workflows/full-tests.yml)
npm run test:lighthouse  # Lighthouse budgets from CLAUDE.md §7 (after build:seed; set CHROME_PATH if Chrome isn't installed)
npm run verify    # everything CI runs, in order
```

In a non-interactive shell, `astro dev` runs in the background; stop it with `npx astro dev stop`.

- Local D1 data lives in `.cloudflare/state/` (git-ignored).
  - `npm run db:reset:local` — recreate it: apply migrations and load the development seed
  - `npm run db:migrate:local` / `npm run db:seed:local` — run one step
  - After editing `src/db/schema.ts`: `npm run db:generate`, then `npm run db:migrate:local`
- Back up the local content with `npm run db:backup`; restoring and production are covered in [`docs/operations.md`](./docs/operations.md).
- Local secrets go in `.dev.vars` (git-ignored). Never commit secrets.
- Admin dashboard: run `npm run admin:password` once, save the password it prints in a password manager, and put the lines below it in `.dev.vars`. Then `npm run dev` and open `/admin/`. Lost the password? Run it again and replace the lines.
- Media uploads commit images to this repo through the GitHub API. To enable them, create a fine-grained token (GitHub → Settings → Developer settings → Fine-grained tokens) with access to this repository only and **Contents: Read and write**, then add `GITHUB_MEDIA_TOKEN=<token>` to `.dev.vars` and restart `npm run dev`. Each upload is a commit on `main`: run `git pull` to see the image locally.
- Bindings (D1, vars) are declared in `cloudflare.config.ts`.
- Design tokens live in `src/styles/tokens.css`; site copy in `src/config/`. While `npm run dev` runs, `/styleguide` shows every token.

Security overview: [`docs/security.md`](./docs/security.md). Project rules and conventions: [`CLAUDE.md`](./CLAUDE.md). Roadmap and architecture decisions: [`PLAN.md`](./PLAN.md).
