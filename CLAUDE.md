# Claude Code project guide — belmazad.com Request a Property

**Start here:** read `PROJECT_STATUS.md` first. It has the current status, decisions, open questions and the owner's working preferences.

You are continuing an existing working front-end prototype. Preserve its core model and visual direction unless Mahmoud asks for a change. The product is a reverse property marketplace: buyers publish demand; owners and brokers discover requests; an AI-style demo ranks matches. This is the page itself, not a concept presentation.

## Run and verify
- Node.js >=22.13. Use `npx pnpm@11.19.0 install --frozen-lockfile`, then `npx pnpm@11.19.0 dev` (copy `.env.example` to `.env.local` first; a local Postgres is needed for accounts, then `pnpm db:migrate`).
- Run `npx pnpm@11.19.0 build` before handoff. The prototype uses React 19, TypeScript, Tailwind v4 and Next.js 16 (App Router).
- The root `/` redirects to `/request-property`.
- Hosting is portable: plain Next.js on Node (Vercel today, moving to Azure Container Apps via `Dockerfile` + `infra/`, any Docker/Node host). Settings are ordinary environment variables read through `src/env.ts`; the database is Postgres via `DATABASE_URL`. Deploy steps are in `HANDOFF.md`, "Deploying (Vercel / Railway)". Run `pnpm db:migrate` before deploying when there are new migrations.

## Required experience
- Arabic-first RTL and English LTR; language toggle updates document direction. All bilingual strings and option labels live in `src/content.ts`.
- Brand name is lowercase `belmazad.com`. Preserve its primary blue #0077B5, orange #F56E3D, supporting neutral palette, and Arabic tagline `السوق في إيدك.`. CSS tokens live in `src/styles.css`; do not hardcode new colours in components. Licensed Neue Haas Grotesk is for future production; free stand-ins are in CSS.
- Feed posts mean *buyer requests*, never properties for sale. Keep requests anonymised; never expose contact details on public cards or matching results.
- Buy only. Buyer flow has seven stages (the one-option "goal" stage was removed in October 2026): type, multi-area location, budget, requirements, must-haves, notes/contact, public review. Land and other non-residential types hide bedrooms, bathrooms and floor.
- Mobile layout has a sticky action bar and a full-height wizard. Keyboard focus and reduced-motion rules matter.
- The buyer request feed is live from HubSpot (see "HubSpot wishlist feed" in `HANDOFF.md`) when `HUBSPOT_ACCESS_TOKEN` is set; the sample requests in `src/data.ts` appear only when it is not. Never send HubSpot names, phones, e-mails, owners, record IDs or the raw `additional_requirments` note to the browser — only the fields produced by `src/hubspot/wishlist.ts`.
- Seller matching ranks those buyer requests with a deterministic front-end score, not a real AI service.
- The buyer chat assistant (blue wizard panel) is real AI: OpenAI (Chat Completions, structured output) via `app/api/buyer-assistant/route.ts` and `src/assistant/*`, enabled only when `OPENAI_API_KEY` is set, with token counts logged per day and a hard daily spend cap (`OPENAI_DAILY_BUDGET_USD`, `src/assistant/usage.ts`, /admin → AI chat). It only fills forms (buyer view: the wizard; seller view, via the floating widget: the "find your buyer" form, then runs the matching); it never publishes, and never collects contact details.
- Buyer wizard submission (`/api/buyer-request`, `src/hubspot/buyerRequest.ts`) creates/updates a HubSpot contact as Pending plus a "[Website] Review new buyer request" task; it is public only after approval in /admin. Without a HubSpot token it stays a local demo. Seller responses on live HubSpot posts are real (they create HubSpot tasks); on sample posts they remain a local demo. Payments, notifications/e-mail, rental, seller dashboard and real listings are outside this reference.
- Buyer/seller accounts (mobile + password, e-mail optional; sign in with mobile or e-mail; one account per mobile; Postgres) are optional (December 2026): publishing a request, sending an offer and "keep looking" work as a guest with name + Egyptian mobile (+ broker details) typed in the form, behind a hidden bot-trap field and 5 guest submissions per IP per hour (`submitterRoute` in `src/auth/accounts.ts`). When signed in, name, mobile and broker details always come from the account on the server, never from the form. Never send password hashes, session tokens or HubSpot IDs to the browser.

## Source map
- `src/Marketplace.tsx` — page UI, wizard, demand feed, seller demo and dialogs.
- `src/content.ts` — all Arabic/English copy and option labels.
- `src/data.ts` — typed PropertyRequest, sample requests, options, validation and match scoring.
- `src/api.ts` — `submitRequest()` is the single future buyer API integration point.
- `app/api/wishlist/route.ts` — server route that reads Buyer Wishlist contacts from HubSpot (60 s cache).
- `src/hubspot/wishlist.ts` — server-only mapping and note parsing into anonymised `Demand` posts; `src/hubspot/feed.ts` — shared cache; `src/hubspot/client.ts` — HubSpot REST helper.
- `app/api/seller-response/route.ts` + `src/hubspot/sellerResponse.ts` — seller offers on live posts become HubSpot tasks (seller contact found/created, duplicate-checked).
- `app/admin/page.tsx`, `src/admin/*`, `app/api/admin/*` — team admin (Matches to call, Buyers approvals, Sellers offers, Accounts, AI chat, and Team for supervisors), personal admin accounts with roles admin / supervisor and Postgres sessions (`src/admin/auth.ts`), activity log (`src/admin/activity.ts`). Every admin API goes through `adminRoute` (`{supervisor:true}` for Team) and every admin action calls `logActivity`.
- `src/matching/*` (rules, AI check, runner), `app/api/cron/matches/route.ts` (daily Vercel Cron / hourly Azure job, `CRON_SECRET`) — buyer ↔ seller close matches (budget ignored) become admin "Matches" + HubSpot call tasks.
- `db/schema.ts` + `drizzle/` (Postgres schema and migrations; `pnpm db:generate`, `pnpm db:migrate`), `src/env.ts` (server settings), `src/auth/*` (accounts, sessions, statuses), `app/api/auth/*`, `app/api/account/*` (every signed-in API goes through `userRoute`), `src/account/*` + `app/account/page.tsx` (sign-in window, My account).
- `scripts/hubspot-setup.mjs`, `scripts/hubspot-seed-statuses.mjs` — HubSpot properties/pipeline setup and first statuses.
- `src/styles.css` — semantic tokens, typography, responsive layout and motion.
- `app/request-property/page.tsx`, `app/page.tsx`, `app/layout.tsx` — route and metadata.
- `HANDOFF.md` — integration notes and demo limits.

## Practical cautions
- Photos in `public/photos/` are free Unsplash stock chosen by the owner (credits in `HANDOFF.md`, section "Photos"). The old Mallorca photo was removed because its reuse rights were never established.
- The official logo files are in `public/logos/` (Arabic/English, blue/white), shown by `src/BrandLogo.tsx`. Replace the free stand-in fonts with the licensed brand font before production.
- Apply server-side validation and moderation before publishing free-text buyer notes. Keep private contact fields separate from the public request model.
- The site's existing private URL may require the original ChatGPT account. This archive is the transferable source.

When asked to change a feature, edit the source directly, run the build, and explain the result and any remaining demo limitation succinctly.
