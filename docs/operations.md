# Operations

Production is set up in Phase 9; commands marked *(production)* need `npx wrangler login` and the real database id in `cloudflare.config.ts`.

## Backups

D1 keeps its own history (**Time Travel**): any minute of the last 7 days on the free plan, always on. It doesn't help if the database or the account is gone, so also keep files:

```sh
npm run db:backup               # local database → backups/naqsh-local-<time>.sql
npm run db:backup -- --remote   # (production) → backups/naqsh-remote-<time>.sql
```

- Take one monthly, and before every migration. Images are in the Git repository, so they are already backed up.
- **Backups contain drafts and this repository is public.** `backups/` is git-ignored; copy the files somewhere private.
- Sign-in sessions and attempts are left out on purpose.
- Don't use `wrangler d1 export` for backups: its file can't be restored here (`src/db/backup.ts` explains why).

## Restore

A mistake in the last 7 days *(production)*. This rewinds the whole database, so take a backup first:

```sh
npx wrangler d1 time-travel restore naqsh --timestamp=2026-12-22T10:00:00Z
```

From a file, into a **new, empty** database with the same migrations as when the backup was made:

```sh
npm run db:migrate:local && npm run db:restore -- backups/<file>.sql
npm run db:restore -- backups/<file>.sql --remote   # (production) after applying the migrations there
```

On a database that already has content the restore fails and changes nothing. Afterwards run `npm run db:backup` again and compare the two files: they should be identical. `tests/integration/backup.test.ts` does exactly this on every push. To try it without touching your own local data, set `NAQSH_D1_STATE` to a temporary folder for all of the commands.

Then press "Rebuild site" so the public pages match the database.

## If something leaks

| What | Do |
|---|---|
| Admin password, or a device you were signed in on | "Sign out everywhere", then `npm run admin:password` and replace `ADMIN_PASSWORD_HASH` and `HASH_SECRET` |
| `GITHUB_MEDIA_TOKEN` | Revoke it on GitHub, create a new one, check the commits on `main` |
| `DEPLOY_HOOK_URL` | Delete the hook in Workers Builds and create a new one (it can only start builds) |
| `TURNSTILE_SECRET_KEY` | Rotate it in the Turnstile dashboard |
| A backup file | Treat its drafts as public |

Replacing `HASH_SECRET` also changes the password hash, so replace both together. Existing likes stay counted.

## Free-tier estimate

Limits checked in the official docs on 2026-12-22. Each article view costs one Worker request (the live like count) and about one row read; everything else is static and free.

| Action | Worker requests | Rows read | Rows written |
|---|---|---|---|
| Article view | 1 | ~1 | 0 |
| Like | 1 | ~10, plus the article's existing likes | ~5 |
| Admin page | 1 plus its images | tens to hundreds | 0 |
| Site build | 0 | a few per article and category | 0 |
| **Daily limit** | **100,000** | **5,000,000** | **100,000** |

- The first limit reached is Worker requests, at roughly **100,000 article views a day**. Past it, the pages still load and only the live count and liking stop.
- A like recounts that article's likes, so an article with 10,000 likes costs 10,000 reads per like: about 500 more likes a day. If an article gets near that, change `addLike` to add one instead.
- Query plans were checked on 2026-12-22: every query readers can trigger uses an index. Full scans remain only in the admin lists and in clearing expired sessions and attempts, all small tables.

## Routine

- **Weekly:** review Dependabot pull requests and the Security tab.
- **Monthly:** take a backup; look at the Workers and D1 usage pages.
- **A red nightly "visual regression"** after an intended design change: run the *Full tests* workflow with `update-snapshots`, look at the images, and commit them.
