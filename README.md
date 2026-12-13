# JourneyHub

[![Play it on VibeSplash](https://vibesplash.io/badge.svg)](https://vibesplash.io/app/akarufus-labs/JourneyHub)

A personal travel planner: journeys made of locations (stops) with dates, activities,
connections between stops, a map and a timeline. React + Vite on the client,
Express on the server, SQLite for storage.

## A personal project

This is a tool I built for my own trips and run for myself. It is published so
that others can clone it and run their own copy, on their own machine or sprite,
with one user per instance. It is not a hosted service, there is no support and no
roadmap; issues and pull requests are welcome but may sit for a while.

The "Explore" feature can use your claude.ai subscription through the Claude Code
CLI. Anthropic permits subscription use for your own tools, not for offering the
feature to other people — so keep the `claude-code` provider to instances you run
for yourself, and switch to the `api` provider (billed per token) if you expose the
app to anyone else.

## Running it

```sh
npm install
cp .env.example .env   # then edit — see below
npm run dev            # http://localhost:5000 (PORT and HOST to change)
```

- `npm run dev` — dev server with Vite HMR (`tsx server/index.ts`)
- `npm run build` / `npm start` — production bundle in `dist/`
- `npm run check` — TypeScript type check

There is no default account. On first start the database is empty: open the app,
switch to "Register" on the login page and create your user — that is the only
account the instance needs (one person per instance).

Storage: a local SQLite file `data/journeyhub.db` (override with `SQLITE_PATH`; an
existing `data/journeytracker.db` from before the rename is picked up and renamed
on first start).
Login sessions are stored in the same file, so you stay logged in across server
restarts; the cookie secret is `SESSION_SECRET` or, if unset, one generated on first
start and kept in the database. `STORAGE=memory` runs without persistence, e.g. for
a throwaway try-out (sessions included). The Drizzle schema in `shared/schema.ts` is
used for its types and zod validators only.

## Configuration

The server reads `.env` from the project root at startup (real environment variables
win). `.env.example` lists every option with comments. The server binds to `HOST`
(default `0.0.0.0`, so it is reachable inside a container or sprite; use `127.0.0.1`
to keep it local) on `PORT` (default `5000`). `.env` is git-ignored — keep API
keys and `SESSION_SECRET` there or in the real environment, never in the source.

### AI activity exploration

"Explore" on a location runs one web-research agent per activity category (hikes,
beaches, museums, …) and lets you add the recommendations to the location. The
research is done by Claude; pick how it is billed with `EXPLORE_PROVIDER`:

| `EXPLORE_PROVIDER` | What it uses | Billing |
| --- | --- | --- |
| `api` | Anthropic API via `@anthropic-ai/sdk`, needs `ANTHROPIC_API_KEY` | pay per token (Claude Platform / Console) |
| `claude-code` | The Claude Code CLI installed on the machine, run headless (`claude -p`) | your claude.ai subscription (Pro/Max) — same usage limits as Claude Code |

Unset, it picks `api` when `ANTHROPIC_API_KEY` is set and `claude-code` otherwise.

For `claude-code`: install [Claude Code](https://code.claude.com/docs), run `claude`
once and log in with `/login` (or set `CLAUDE_CODE_OAUTH_TOKEN` from `claude setup-token`
for a long-lived token), then start the server. The server checks `claude auth status`
on startup and logs which provider is active.

If Claude Code is installed but not logged in, **Explore activities** opens a
*Connect Claude* dialog instead of an error: the server runs `claude setup-token` under
a pseudo-terminal (needs the `script` utility, present on Linux and macOS), shows its
sign-in link, takes the code you paste back, verifies the token with a tiny test request
and stores it as `CLAUDE_CODE_OAUTH_TOKEN` in `.env` (mode 600) so it survives restarts.
The token is never logged or sent to the browser. A `CLAUDE_CODE_OAUTH_TOKEN` set in the
real environment still wins over `.env`. `ANTHROPIC_API_KEY` is deliberately not
passed to the CLI, so both can be configured at the same time and you switch with the
one variable. Note that Anthropic allows subscription use for your own tools, not for
offering the feature to other people — run it for yourself.

Optional: `EXPLORE_MODEL` (default `claude-opus-5`), `EXPLORE_CONCURRENCY` (categories
researched at once — default 8 for `api`, 4 for `claude-code`; each CLI run is a
~300 MB process), `CLAUDE_CODE_PATH` (if `claude` is not on `PATH`).

## Layout

- `client/` — React app (Wouter, React Query, shadcn/ui + Tailwind, theme in `client/src/theme.css`)
- `server/` — Express API, Passport session auth, storage backends, activity exploration
  (`activity-explorer.ts` orchestrates jobs; `explore-provider-*.ts` do the research)
- `shared/` — Drizzle schema (types + zod validators) shared by client and server

## License

[PolyForm Noncommercial 1.0.0](LICENSE) — free for personal, non-commercial use: clone it, run it, and change it to fit your own needs. Commercial use (including selling it or offering it as a hosted service/SaaS) is not permitted without a separate commercial license — reach out to [@akaRufus](https://github.com/akaRufus) if you are interested.
