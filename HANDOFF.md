# belmazad.com — Request a property

Arabic-first, English-toggle site. React 19 + TypeScript + Tailwind v4 on Next.js 16 (portable Node hosting), with HubSpot as the CRM and a Postgres database for buyer/seller accounts (see "Accounts"). No payments or real AI.
Deployment: see "Deploying (Vercel / Railway)" below.

## Source map
- `app/page.tsx`: preview redirect to `/request-property`.
- `src/Marketplace.tsx`: demand feed, detail/response dialogs, 7-step buyer wizard (internal step numbers run 1–7, matching `validateStep` in `src/data.ts` and the server re-check), seller matching, confirmation.
- `src/content.ts`: Arabic/English interface dictionary and translated option labels.
- `src/styles.css`: semantic palette, responsive rules, motion, font stacks, and the Swiss layers at the end (see "Swiss design"). Replace `--font-brand`, `--font-latin`, and Arabic font with the licensed production assets as appropriate.
- `src/data.ts`: typed `PropertyRequest`, validation, options, sample demand, deterministic matching function.
- `src/api.ts`: `submitRequest()` posts the buyer request (signed-in account required; throws `SignInRequired` on 401). Without HubSpot it returns a demo reference.
- `src/auth/`, `src/account/`, `db/`: accounts (see "Accounts").

## Agency integration
1. Replace the text wordmark with the approved brand logo and licensed brand fonts.
2. Replace sample demand with API data, preserving private contact fields separately from the public projection.
3. Implement `submitRequest()` with the agreed API and server validation. Apply moderation to public free text to avoid personal contact information appearing there.
4. Connect seller response submission through Belmazad; the current dialog acknowledges the demo locally only.
5. Replace `matchRequests()` with the matching service. Current score: type 25, location 25, area 15, budget 20, features 10, bedrooms/bathrooms 5. Results require matching type and >=65 points. Notes are collected for buyer review; semantic interpretation requires the future AI service.
6. Confirm production privacy terms, consent, transaction fees and moderation before launch. Publishing a buyer request is described as free; no claim of a free transaction is made.

## Demo behaviors
- Language switches document `lang` and `dir` without clearing form state.
- Buy-only flow; land and other non-residential types remove bedrooms/bathrooms/floor.
- Multi-area filtering, typed budgets and upper-budget slider, required field validation.
- Public review excludes name/phone; editable steps and full-screen success with copyable summary.
- Seller inputs influence calculated results; no-match and loading states provided.
- Reduced motion honored; keyboard focus styles and Radix focus-trapped dialogs.
- Submitted requests join the feed and matching pool in session memory. All state resets on reload.

## HubSpot wishlist feed
The "طلبات المشترين" feed and the seller matching read real buyer requests from HubSpot.

- **Source:** HubSpot contacts whose `hs_object_source_detail_1` is `Buyer Wishlist Form`. Excluded: `user_type` Seller or Broker, budget `Rental`, and notes that mention brokers, rent or lease.
- **Flow:** the browser calls `GET /api/wishlist` (`app/api/wishlist/route.ts`) on load, every 60 s, and when the tab regains focus. The route queries the HubSpot CRM search API with the server-side token, caches for 60 s, shares one fetch between concurrent requests, and serves the last good copy if HubSpot is unreachable. New or edited requests appear within about 2 minutes, without a page reload.
- **Mapping** (`src/hubspot/wishlist.ts`): `property_subtype`/`property_type` → type; `preferred_locations` + `secondary_preferred_locations` → governorates; `budget__maximum_` → budget range. The free-text `additional_requirments` note is parsed on the server for area (feddan → m²), EGP budget figures, known districts and requirement keywords. A note budget is used only when it agrees with the HubSpot range. **The note text itself never reaches the browser**, because it contains internal staff remarks, third-party names and sometimes phone numbers.
- **Buyer description** (December 2026): the buyer's own "Additional requirements" text from the wizard is stored in the contact property `website_public_note` ("Website public description", created by `scripts/hubspot-setup.mjs`). It is the only free text shown publicly: two lines on feed cards, the full text in "View request". `cleanPublicNote()` removes phone numbers (7+ digits, Arabic digits too), e-mails and links on submit, on admin save and again before display. The team can edit or clear it in Admin → Buyers ("Description"); "Reset to automatic values" leaves it alone. Older HubSpot wishlists have no description unless the team writes one. Seller descriptions (offers, keep looking) stay team-only.
- **Privacy:** only type, locations, size, budget, feature chips, dates and an anonymised `BM-xxxx` reference (a hash of the contact ID) are sent. Names, phone numbers, e-mails, owners, lead status and HubSpot record IDs are never requested for, or sent to, the website.
- **Fallback:** without `HUBSPOT_ACCESS_TOKEN` the route returns 503 `unconfigured` and the page shows the sample requests with the demo label. Once the token is set, sample data is not used; errors show a retry message instead.
- **Setup:** create a HubSpot private app with the scopes listed in `.env.example`. Copy that file to `.env.local` and paste the token (local dev); in production, set `HUBSPOT_ACCESS_TOKEN` as a secret.
- **Known limits:** area, district and budget figures come from automatic parsing of informal notes, so some posts show "غير محدد" or miss a detail. Districts outside the dictionary fall back to the governorate. Staff can improve a post by writing clear figures in the note, e.g. "2000 meter", "budget 30 million", "in gamalon".

## Themes and design system
- **Language is remembered (December 2026):** the AR/EN choice is saved in `localStorage` under `bm-lang` (`src/useLang.ts`, used by the main page and My account). Arabic stays the default; the head boot script (`src/theme.ts`) sets `lang`/`dir` before paint for a saved English choice, and the page re-applies its English tab title after Next.js streams the Arabic one in.
- **Light by default:** the site always opens in light. The sun/moon button (`src/ThemeToggle.tsx`, in the public header and the admin header) switches `<html data-theme>` between `light` and `dark` and saves the choice in `localStorage` under `bm-theme`.
- **No flash:** `themeBootScript` (`src/theme.ts`), inlined in `<head>` by `app/layout.tsx`, re-applies a saved dark choice before first paint. `<html>` uses `suppressHydrationWarning` for that attribute only.
- **Colour tokens** (`src/styles.css`): components use only the existing tokens (`--white` = card surface, `--surface`, `--ink`, `--muted`, `--line`, `--blue`, `--pale-blue`, …). The "Design system layer" at the end of the file redefines them under `:root[data-theme=dark]`, so new components get dark mode automatically if they use tokens.
  - Never hardcode colours in components.
- **Fixed roles that stay the same in both themes:**
  - `--blue-fill` and `--green-fill`: button and badge fills
  - `--on-fill`: white text on those fills
  - `--on-orange`: dark ink text on orange fields, kept for contrast (white on orange is too low-contrast)
  - `--page`: page background
- **Shared component rules:** button states (hover lift, press, focus ring `--ring`), field focus, glass blur on `.nav`, `.glass` and `.mobile-action`, card radius and shadow scale (`--radius-sm/md/lg`, `--shadow-sm/md`), the `.theme-toggle` styles, and reduced-motion overrides.
- **Fonts:** body text uses IBM Plex Sans Arabic (`--font-arabic`) and Inter (`--font-latin`); headings and big numbers use Alexandria (`--font-display-ar`) and Archivo (`--font-display`). Both are loaded from Google Fonts at the top of `src/styles.css`. Replace them with the licensed brand font (Neue Haas Grotesk) at production.
- **Admin:** `src/admin/admin.css` uses the same tokens, so it follows the theme too.
- The full redesign plan and its phases are in `PROJECT_STATUS.md`.

## Team admin (`/admin`)
The admin is a private team page; the HubSpot data it shows is never sent to the public site.

- **Login (December 2026): personal admin accounts** (`src/admin/auth.ts`, Postgres `admins` + `admin_sessions`, migration `drizzle/0003_admin_team.sql`). Each admin signs in with their own e-mail and password; their name is recorded on every decision.
  - **First supervisor:** while no admin exists, /admin shows "Create the supervisor account". It asks for `ADMIN_PASSWORD` as a one-time setup key, then the supervisor's own name, e-mail and password. Once any admin exists, `ADMIN_PASSWORD` no longer opens anything (it can stay set; `ADMIN_SESSION_SECRET` is no longer used).
  - Roles: **admin** (Matches, Buyers, Sellers, Accounts, AI chat) and **supervisor** (all of those plus **Team**).
  - New admins and password resets get a 12-character temporary password, shown once to the supervisor; the admin must choose their own (10+ characters) before anything else works (`mustChangePassword`, enforced on the server). Everyone can change their own password from "Password" in the header (signs out their other devices).
  - Sessions: random token in an HttpOnly, SameSite=Strict cookie (12 hours), stored hashed, so signing out, a reset or switching an admin off ends their session at once.
  - Lockout: 5 failed sign-ins per e-mail or 20 per IP lock for 15 minutes (shared `login_attempts` table).
  - **Request team access (self sign-up):** the sign-in page shows "Request team access" while a **team code** is set (Team → Team code; only its hash is stored in `admin_settings`, migration `drizzle/0004_admin_signup.sql`, so it can't be shown again — set a new one if forgotten; "Turn sign-up off" removes it). The form asks for the code, name, e-mail, Egyptian mobile and a password (`/api/admin/register`). The account is created **pending** and always a normal admin: it can't sign in ("waiting for supervisor approval") until a supervisor clicks **Approve** in Team; **Reject** deletes it. Pending requests are listed first in Team with a count on the tab. Brakes: 5 wrong codes or 5 sign-ups per IP in 15 minutes. Nothing is e-mailed; the supervisor should check the person (e.g. call the mobile) before approving.
- **Team** (supervisors only; `src/admin/team.ts`, `src/admin/activity.ts`, `/api/admin/team`, `/api/admin/activity`): every admin with role, last sign-in and this week's work by area; "Everyone" or one admin's activity timeline for today / 7 days / 30 days / all time (sign-ins hidden unless ticked); Add admin, Reset password, Make supervisor / regular admin, Switch off / on. Nobody can change their own access there, and the last active supervisor can't be switched off or demoted.
  - **Activity log** (`admin_activity`): actions only, never page views — buyer approve / reject / changes / public-post edit (with the comment), match status and notes, "Find matches now", seller stage, notes and follow-up tasks, website-account resets and disable/enable, team changes, sign-in/out and password changes. Logging never blocks the action. Decisions made before December 2026 only have the typed names already stored in HubSpot and the matches table.
  - Production: also put an access layer with 2FA (SSO or Vercel Deployment Protection) in front of `/admin`.
- **Buyers** (`src/admin/buyers.ts`, `/api/admin/buyers`): every Buyer Wishlist request with status filters, search, private details (name, phone, staff note, "Open in HubSpot"), an editable public post with a live Arabic/English preview, and actions.
  - Approve and publish.
  - Request changes: hides the post and creates a "[Website] Call buyer to update request" task.
  - Reject: hides the post; a comment is required.
  - Saving writes `website_listing_*` and `website_public_*` on the contact.
  - **Only Approved requests are public.** Until any contact has a listing status (setup not yet run), the feed falls back to the automatic rules.
- **Sellers** (`src/admin/sellers.ts`, `/api/admin/sellers`): deals in the "Website seller offers" pipeline, one per offer or "keep looking" request.
  - Shows date, buyer request, seller and property, price and stage.
  - Actions: change stage, team notes, create a follow-up call task, open the deal or contacts in HubSpot.
- **HubSpot setup:** `node scripts/hubspot-setup.mjs` creates the properties and pipeline and is safe to re-run. `node scripts/hubspot-seed-statuses.mjs [--dry-run]` gives existing requests a first status: 5 newest Pending, the others Approved, auto-excluded ones Rejected.
  - Required extra key scopes: `crm.schemas.contacts.write`, `crm.schemas.deals.write`, `crm.objects.deals.write`.

## Buyer requests from the website wizard
"انشر طلبي" posts to `POST /api/buyer-request` (`src/hubspot/buyerRequest.ts`).
- **Validation:** the server re-validates every wizard step and requires consent.
- **Contact:** found by mobile or created with User Type = Buyer. The existing wishlist fields are filled in:
  - property type / subtype
  - governorates from the chosen districts
  - budget range
  - an English summary in `additional_requirments`

  Also set: `wishlist_submitted` = Yes and `website_request_source` = website.
- **Public post:** the buyer's exact choices are saved as `website_public_*`, and the status is set to **Pending**. An existing contact's current wishlist is replaced by the new request and goes back to Pending.
- **Review:** a "[Website] Review new buyer request BM-xxxx" task is created for each owner. The request appears in Admin → Buyers → Pending and is public only after approval.
- **Duplicates:** the same buyer and the same request within 10 minutes counts once.
- **Buyer's confirmation:** shows the real BM- reference and "reviewed by the team" steps. Nothing is added to the public feed before approval.

## Buyer chat assistant (October 2026)
The blue "إيه العقار اللي في بالك؟" panel next to the wizard holds a chat. The buyer writes freely (Egyptian Arabic or English); OpenAI (default `gpt-5-mini`, override with `OPENAI_MODEL`; low reasoning effort, strict structured JSON output) replies in one to three sentences, asks for the most important missing detail, and returns the form fields it understood. The page fills the 7-step wizard and moves to the first missing step (type → areas → budget → size), or to step 6 (notes + consent) once ready. Publishing still needs consent and sign-in.
- **Files:** `src/assistant/buyerAssistant.ts` (system prompt built from `src/data.ts` values, JSON schema, output cleaning, per-IP limit), `app/api/buyer-assistant/route.ts` (GET `{enabled}`, POST `{messages,lang}`), `src/assistant/BuyerChat.tsx` (`useBuyerChat` holds the one conversation; `BuyerChat` shows it; `ChatWidget` is the floating button), `applyAssistant` in `src/Marketplace.tsx`.
- **Seller mode (November 2026):** on the selling view (`?for=sellers`) the widget is the **selling assistant** («مساعد البيع»). The browser sends `mode:"seller"`; the server uses a seller system prompt and schema (type, one area, size, asking price, rooms, features, notes; `SELLER_SYSTEM` / `SELLER_SCHEMA` in `src/assistant/buyerAssistant.ts`). The page fills the "find your buyer" form (`applySellerAssistant` in `src/Marketplace.tsx`) and, once type, area, size and price are known, runs the matching so the closest buyer requests appear. Switching between buying and selling starts a fresh conversation. Same per-IP limit and daily spend cap as the buyer chat.
- **Floating widget (November 2026):** a round chat button fixed to the bottom-right corner on both views (buyer: request assistant; seller: selling assistant; hidden after a buyer publishes), above the phone action bar on small screens. It opens the same conversation as the blue panel in a small window (Escape or × closes it and returns focus to the button; "See your request in the steps" scrolls to the form). Messages and form filling are shared, so there is only ever one chat.
- **Setting:** `OPENAI_API_KEY` (platform.openai.com → API keys) in `.env.local` and as a Vercel/Railway environment variable. Without it the chat is hidden and the panel shows only the title.
- **Limits:** 600 characters per message, 20 messages per chat, 60 requests per IP per hour (Postgres `login_attempts`, key `chat:<ip>`). Message text is not logged. It never asks for names or phone numbers; the account provides them.
- **Cost:** about $0.002 per typical chat reply on gpt-5-mini (worst case about $0.018 with the 8,000-token reply limit), at $0.25 / $0.025 cached / $2.00 per million input / cached input / output tokens (list prices checked against price trackers in November 2026).
- **Spend tracking and daily cap (November 2026):** after every OpenAI reply the server adds its token counts (input, cached, output, reasoning) and an estimated cost to one Postgres row per UTC day (`assistant_usage`; migration `drizzle/0001_assistant_usage.sql`). No message text, IP or account is stored there. Before calling OpenAI, the route checks today's estimated spend against `OPENAI_DAILY_BUDGET_USD` (default $5; 0 turns the chat off). Once reached, the chat answers `paused` (the buyer is told to continue with the steps) until 00:00 UTC. It fails closed: if the database can't be read, OpenAI is not called. Several replies running at the same moment can overshoot the cap by a few cents. Prices live in `src/assistant/usage.ts`; an unknown `OPENAI_MODEL` is charged at gpt-5 rates. The team sees today's spend, the cap and the last 30 days in **/admin → AI chat**. These figures are estimates; OpenAI's Usage page is the bill.

## Buyer ↔ seller matches (November 2026)
The matcher looks for close pairs between open buyer requests (HubSpot wishlist, Pending + Approved) and open seller offers / "keep looking" deals (pipeline "Website seller offers", stages not Won/Rejected), and turns each new pair into a high-priority call task.
- **Rules** (`src/matching/rules.ts`, pure and easy to tune): same property type (40) or same category (22); same area (35), inside a governorate the buyer chose (32), a nearby area (26, list `NEARBY`) or the same governorate (18); size inside the buyer's range (25) or within ±30% (up to 18). **Budget is ignored.** A pair needs 60/100, a matching type and a matching place; an offer already made to that same buyer is skipped. **Test submissions are skipped** (December 2026): a buyer or seller whose name contains the word "test", "تجربة"/"تجربه" or "اختبار" on its own, any case (`isTestName`), is never matched, so testers type e.g. "TEST Ahmed". "Find matches now" says how many were skipped.
- **Seller data:** the website submission's exact keys when there is one (`submissions.summary_json`), else the request the offer answers, else the deal's property text ("Land · Giza · Sheikh Zayed").
- **AI check** (`src/matching/aiCheck.ts`): the model sees only type, places and sizes (no names, phones or notes) and returns fit / confidence / one-line reason. Pairs it rejects with medium or high confidence are stored as `ai_rejected` (hidden, never re-checked). Same OpenAI key, token log and daily spend cap as the chat; without a key or over the cap the rule match stands alone.
- **Runner** (`src/matching/run.ts`): Postgres advisory lock (one run at a time), at most 25 new matches per run, each pair suggested once (`matches` table, unique buyer + deal; migration `drizzle/0002_matches.sql`). Each new match also creates a HubSpot CALL task (priority High, Khadija) linked to both contacts and the seller's deal.
- **Admin → Matches** (first tab, red count of New): buyer and seller side by side with phones and HubSpot links, score, reasons, AI reason; status New → Called buyer → Called seller → Done / Not a fit, team notes, who updated it last. "Find matches now" runs the matcher on demand (`POST /api/admin/matches`).
- **Schedule:** Vercel Cron once a day at 07:00 UTC (`vercel.json` → `GET /api/cron/matches`, the most the Hobby plan allows). On Azure, the Container Apps job `job-belmazad-matcher` calls the same address every hour (`infra/main.bicep`, created when Key Vault has `cron-secret`). Both send `Authorization: Bearer <CRON_SECRET>`; without `CRON_SECRET` the address refuses every call. **Setup:** add `CRON_SECRET` (any long random string) to Vercel's environment variables, and on Azure `.\infra\set-secret.ps1 cron-secret` with the same value, then re-run `deploy.ps1`.
- **Seller page:** the matching panel (left of "find your buyer") now holds the selling assistant's chat while it waits for details; once type, area, size and price are known the matching buyers replace it, with "Back to the assistant" to return.

## Accounts (October 2026)
Buyers and sellers need a website account (e-mail + password) to publish a request, send an offer or ask us to keep looking. Browsing stays open.
- **Storage:** Postgres (`DATABASE_URL`). Schema in `db/schema.ts` (Drizzle): `users`, `sessions`, `submissions`, `login_attempts`; timestamps are milliseconds since epoch (bigint).
  - New migration: change `db/schema.ts`, run `pnpm db:generate`, then `pnpm db:migrate` (needs `DATABASE_URL`) before deploying.
- **Server** (`src/auth/`): `password.ts` (PBKDF2-SHA256, 100,000 iterations), `accounts.ts` (sign-up, sign-in, sessions, `userRoute` wrapper, `recordSubmission`), `tracking.ts` (statuses from HubSpot).
  - Sessions: random token in an HttpOnly `bm_user` cookie (30 days, SameSite=Lax); only its SHA-256 is stored, so sign-out, password change and disabling take effect at once.
  - Brute-force brake in Postgres: 5 failed sign-ins per e-mail or 30 per IP in 15 minutes (mobile networks share IPs).
  - Routes: `/api/auth/signup|login|logout|me`, `/api/account` (GET profile + submissions, PATCH profile), `/api/account/password`.
- **Submissions:** `/api/buyer-request`, `/api/seller-response` and `/api/seller-search` return 401 without a session. Name, mobile and broker details come from the account, never from the form. The account's e-mail is set on new HubSpot contacts and added to existing ones that have none (never overwritten). Each live submission is stored in `submissions` with its BM reference, HubSpot contact and deal IDs and a snapshot of what was sent. Sample (demo) posts stay local and are not stored.
- **Public UI:** `src/account/AuthDialog.tsx` (Sign in / Create account tabs, "أنت وسيط عقاري (بروكر)؟" checkbox with brokerage name), `useAccount.ts`, and `/account` (`src/account/AccountApp.tsx`): profile, password change, "My requests" and "My offers" with statuses. Header: name or "Sign in" (phone menu below 800 px). Forms show "Sending as … · edit my details". The wizard's answers are kept while the buyer signs in, then it publishes.
- **Statuses:** a buyer request's status is its HubSpot contact's `website_listing_status`; older requests of the same contact show "Replaced by a newer request" (HubSpot keeps one wishlist per contact). Offers show their deal stage, simplified for the user. HubSpot IDs are not sent to the browser.
- **Admin → Accounts** (`src/admin/accounts.ts`, `/api/admin/accounts`): every account with counts, search and filters; detail shows everything the account sent with live status and HubSpot links; "Reset password" (temporary password shown once; signs the user out) and "Disable / Enable". Buyers and Sellers detail panels link to the account ("Website account").
- **School and Hotel types (December 2026):** in "Commercial" with their own icons. HubSpot: property_type Commercial, subtype "Hotel" for hotels and "Special Purpose" for schools (HubSpot has no School subtype; the website shows "School" from website_public_type). Old HubSpot contacts with subtype Hotel now show as Hotel, and a Special Purpose / generic one whose note mentions a school or hotel shows that type.
- **Admin keeps its place (December 2026):** the open tab is in the address (`/admin#buyers`, `#team`…; Matches has none), and Buyers, Sellers and Accounts remember their filters, search and open item for this browser tab (sessionStorage), so a refresh returns to the same view. "Open account" from a request or offer still jumps to that account (filters cleared).
- **Whole governorates (December 2026):** buyers can pick a whole governorate (`governorateKeys` in `src/data.ts`, all 27, shown first in the location step and the hero finder under "Whole governorate"; `buyerAreas` = governorates + cities). The request reads "Office in Cairo or Giza" / "Anywhere in Cairo · Anywhere in Giza"; HubSpot gets the governorate in preferred_locations; matching already treats a gov_ choice as "inside the governorate". The buyer chat uses the governorate value when the buyer names only a governorate. Sellers still choose a city or area.
- **Any size (December 2026):** step 4 has an "Any size" checkbox (`noSize`; sizes 0, public size fields empty, card shows "Area: Not specified"). The buyer chat sets it when the buyer has no size preference, so it stops asking. A budget or size given with "no range" is one number (shown as "200 M EGP", not "200–200"). A governorate-only answer ("Cairo or Giza") fills every listed area in that governorate and keeps that set.
- **No fixed budget (December 2026):** step 3 has a "No fixed budget" checkbox (`noBudget` on the request; budgets 0). The server sends HubSpot band "Open", leaves the public budget fields empty, and the card shows "Budget: Open". The buyer chat sets `noBudget` when the buyer says there's no budget.
- **Chat → review (December 2026):** when the buyer chat has everything (`ready`), its reply shows "Review and post my request". It closes the corner widget, scrolls to the wizard and opens step 6 (contact details + consent, with a short hint) or, if that is already complete, step 7 (public review); posting still happens only with the wizard's Publish button.
- **Mobile-first accounts (December 2026):** sign-up needs name, Egyptian mobile and password; the e-mail is optional (migration `drizzle/0005_account_mobile.sql`: `users.email` nullable, index on `users.phone`). One account per mobile (new sign-ups and profile changes are checked; `exists-phone`) and per e-mail when given. Sign-in takes "Mobile number or e-mail" (`login`; Arabic digits and +20 accepted; older accounts that share a mobile are tried oldest first). My account lets people add, change or clear their e-mail. HubSpot tasks show "Website account: yes (mobile sign-in, no e-mail)" for accounts without one; the admin shows the mobile where there is no e-mail.
- **Guests (December 2026):** an account is optional. Without one, the wizard's step 6, the offer form and the "keep looking" form ask for name, Egyptian mobile and the broker checkbox (+ company); "Already have an account? Sign in" stays available and, after sending, guests see "Want to follow your requests and offers in one place? Create an account". The three routes use `submitterRoute`: the account's details when signed in, otherwise the form's, validated the same way. Brakes: a hidden `website` field (bots fill it → 400) and at most 5 guest submissions per IP per hour (`login_attempts` key `guest:<ip>` → 429 `limited`). HubSpot tasks say "Sent as a guest (no website account)"; the admin shows "Guest (no account)" on Buyers and Sellers details and "website guest" in the buyer list. Guest submissions are not recorded on any account, so a guest who signs up later won't see them in My account. The mobile number isn't verified (no SMS/WhatsApp code); the team's call is the check.
- **Limits:** no e-mail verification or self-service password reset yet (needs an e-mail sending service); the team resets passwords in admin. Requests sent before accounts existed have no account.

## Brokers
The broker choice now lives on the account: "أنت وسيط عقاري (بروكر)؟" when creating an account (or later in "My account"), with a required brokerage name. Every request and offer from that account is sent as a broker.
- **New contacts:** User Type = Broker, and Company = the brokerage.
- **Existing contacts:** keep their user type; the task notes say it was submitted by a broker.
- **Tasks:** titled "[Website] [Broker] …", with a "Submitted by a broker — brokerage: …" line. They still go to the Khadija owners.
- **Offer deals:** store `website_broker_company`.
- **Admin:** shows a "Broker · company" badge on requests and offers. Broker requests submitted through the website aren't flagged as auto-excluded.
- **Later:** broker accounts and dashboards belong to the account phase, so they're not built yet.

## Header menu and hero (redesign Phase 2)
- **Phone menu:** below 800 px the header links are replaced by a menu button that opens a panel with the requests link and the main action. Below 600 px the theme and language buttons move into the panel too. The buyer/seller switch always stays in the header bar. The panel closes on Escape (focus returns to the button), on a tap outside the header, and when a link is chosen; menu links scroll to their section themselves.
- **Hero:** replaced by the photo hero and finder (see "Photo hero, finder and tiles"). No freshness claims such as "right now"; request ages are real.
- The old made-up scene ("12 matches", "92%", "4,000 m²", "50–70"), the separate demo bar and the hero photo were removed.

## Photo hero, finder and tiles (October 2026, modelled on homes.com)
- **Header** floats transparent over the hero photo (white logo and links, glass buttons) and turns solid once the page scrolls (`solid` class, set by a scroll listener in `Marketplace.tsx`).
- **Hero:** full-width photo of Talaat Harb Square, Cairo, at dusk, with a dark gradient, centred headline and intro, and a glass **finder** with a thin cyan-blue-orange gradient edge. Its tabs are the buyer/seller switch. Type and area pre-fill the next step: buyers go to the request wizard at the first step still missing (budget when both are chosen), sellers go to the matching tool. Under it: the live count of active requests (or the demo label) and the trust line.
- **Photo tiles** overlap the bottom of the hero: Residential, Commercial, and Land and industrial with live request counts (a tap filters the feed by that category and shows a removable chip), plus a main-action tile.
- **Newest buyer requests** (buyer view only): the four newest real requests that state a size or budget, as cards with a category colour on top. Sellers get the full feed right after the tiles instead.
- Colours for the photo overlays and glass (`--photo-shade`, `--glass-fill`, `--fx-cyan`, …) are tokens in the "Futuristic layer" at the end of `src/styles.css`.

## Deploying (Vercel / Railway)
The site is a standard Next.js app (`next build` / `next start`), so it runs on Vercel, Railway or any Node/Docker host. Nothing is tied to one provider except the settings below.
- **Database:** any Postgres. Create one (Neon, Supabase, Railway Postgres or Vercel's Marketplace), copy its connection string into `DATABASE_URL` (use the pooled URL on Vercel), then run `DATABASE_URL=... pnpm db:migrate` once, and again whenever `drizzle/` gets a new migration.
- **Environment variables** (Vercel → Project → Settings → Environment Variables, or Railway → Variables): `DATABASE_URL`, `HUBSPOT_ACCESS_TOKEN`, `ADMIN_PASSWORD`, `OPENAI_API_KEY`; optional `ADMIN_SESSION_SECRET`, `OPENAI_MODEL`, `OPENAI_DAILY_BUDGET_USD`, `WISHLIST_ID_SALT`, `HUBSPOT_TASK_OWNER_IDS`. Template: `.env.example`.
- **Vercel:** import the GitHub repo; the Next.js preset works unchanged (install `pnpm install --frozen-lockfile`, build `pnpm build`). Set the Node version to 22 or newer.
- **Railway:** a Dockerless Nixpacks/Railpack deploy works with build `pnpm build` and start `pnpm start`; Railway sets `PORT` automatically.
- **Moving the old Cloudflare D1 accounts:** export D1 with its schema (`npx wrangler d1 export belmazad --remote --output d1.sql`), run `pnpm db:migrate` on the new Postgres, then `DATABASE_URL=... node scripts/import-d1.mjs d1.sql`. The script copies `users`, `sessions`, `submissions` and `login_attempts` in one transaction, converts the 0/1 flags to booleans, continues the ID counters, and refuses to run if Postgres already has accounts. Delete `d1.sql` afterwards (it holds password hashes). Existing prototype accounts can also simply be re-created.
- Cached HubSpot data (`src/hubspot/feed.ts`) lives per server instance, so on Vercel each function instance fetches HubSpot at most once a minute.

## Deploying to Azure Container Apps (November 2026, in progress)
Target: resource group `Matchmaking_belmazad` (UAE North) on subscription "NTG Microsoft Azure Sponsorship". App Service is blocked on that subscription (quota 0 for every size), so the site runs on **Container Apps**. Vercel keeps serving the live site until Azure has been tested; then the domain moves.
- **Files:** `Dockerfile` + `.dockerignore` (Next.js standalone image, non-root, port 3000), `infra/vault.bicep` (Key Vault, step 1), `infra/main.bicep` (everything else, with comments), `infra/set-secret.ps1` (adds one key to Key Vault with hidden typing), `infra/deploy.ps1` (`-Stage vault` for step 1; without it checks the keys and deploys the rest; `-WhatIf` previews), `.github/workflows/azure-deploy.yml` (on every push to `main`: build image → push to the registry → update the app → check it answers).
- **Created by `main.bicep`:** Log Analytics (logs), Container Registry Basic, managed identities `id-belmazad-app` (pulls the image, reads Key Vault) and `id-belmazad-deploy` (GitHub Actions, federated sign-in for pushes to `main` only, may push images and update the app), Key Vault (RBAC, purge protection; created first by `vault.bicep`) holding `hubspot-access-token`, `openai-api-key`, `admin-password` and the optional `admin-session-secret` / `wishlist-id-salt` (added by hand with `set-secret.ps1`), plus `database-url` and `postgres-admin-password` (written by `main.bicep`; the password is generated once), PostgreSQL Flexible Server 16 (B1ms, 32 GB, TLS, firewall "Azure services only"), Container Apps environment + app `ca-belmazad` (0.5 CPU, 1 GB, 1–2 copies, always on). Roles are built-in only (AcrPull, AcrPush, Key Vault Secrets User/Officer, Contributor on the app).
- **Settings on Azure:** the app gets the same environment variables as Vercel, read from Key Vault, plus `RUN_MIGRATIONS=1` and `OPENAI_DAILY_BUDGET_USD`. Change a secret in Key Vault (or re-run `deploy.ps1`), then restart the app's revision.
- **Database migrations run automatically** at start-up on Azure (`instrumentation.ts` → `db/migrate.ts`, with a Postgres lock so two copies never migrate at once). If a migration fails, the new version doesn't start and the old one keeps serving. Neon/Vercel still need `pnpm db:migrate` by hand.
- **Visitor IP:** `src/clientIp.ts` reads `cf-connecting-ip` or the first `x-forwarded-for` entry and drops a port (Azure adds one), for the sign-in lockout, admin login brake and chat limit.
- **Order of the first deploy:** (1) `.\infra\deploy.ps1 -Stage vault` (signed in with MFA). (1b) `.\infra\set-secret.ps1 <name>` once per key; Vercel's values are write-only, so new ones are used (a new OpenAI key, the HubSpot token from HubSpot, a new admin password). (1c) `.\infra\deploy.ps1 -WhatIf`, then `.\infra\deploy.ps1` (first run starts Microsoft's sample page). Run the scripts with `powershell -ExecutionPolicy Bypass -File …`. (2) Add the four GitHub repository variables it prints (`AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`, `AZURE_REGISTRY`). (3) Run the "Deploy to Azure" workflow; the real site replaces the sample. (4) Copy the accounts from Neon. (5) Test on the `*.azurecontainerapps.io` address. (6) Custom domain + certificate, then turn Vercel off.
- **Cost (UAE North list prices, Nov 2026):** about $36–65 a month: Container Apps ≈ $12–40 (mostly idle → low end), registry ≈ $5, Postgres + storage ≈ $19–20, Key Vault and logs a few cents to dollars. Paid from the sponsorship credit while it lasts.
- **First deploy notes (8 Dec 2026):** Postgres is `psql-belmazad-c5et7f` in zone 2 (`deploy.ps1` defaults to zone 2; B1ms was refused in zone 1, and a failed attempt left the name `pg-belmazad-c5et7f` reserved). The GitHub trust subject uses the repository's ID form `repo:Belmazad-Admin@337645941/Otlob-3qarak@1404196518:ref:refs/heads/main`, because that is what GitHub's token carries. Add `cron-secret` only at the switch-over, when Vercel's cron stops: two matchers on two databases would each create the same HubSpot call tasks.
- **Local build:** the standalone output is only switched on inside Docker (`NEXT_OUTPUT=standalone`), because Windows without symlink rights can't produce it.

## Brand logo (October 2026)
- Official logo files supplied by the owner in `public/logos/`: `logo-ar-blue`, `logo-ar-white`, `logo-en-blue`, `logo-en-white` (PNG, transparent).
- `src/BrandLogo.tsx` picks the Arabic or English file from the page language; CSS ("Brand logo" in `src/styles.css`) shows the blue version in light mode and the white version in dark mode, and always white on dark backgrounds (the header while it floats over the hero photo, and the navy footer).
- Used in the site header and footer and the admin header and login screen. Size is set with `--logo-h`.

## Property icons (October 2026)
- `src/PropertyIcon.tsx`: one frosted-glass icon per property type, approved by the owner. Each icon is a solid back shape, a frosted front shape (the back shape shows through blurred) and white details, drawn as inline SVG.
- Colours come from the category tokens (`--cat-home`, `--cat-business`, `--cat-land` and their `-tint` versions) via `--pi-main` and `--pi-tint` in `src/styles.css`; the category itself comes from `catOf()` and `TYPE_GROUPS` in `src/data.ts`.
- Shown on the wizard's type chips, the feed filter chips, request cards, newest-request cards, seller match results and the admin public-post preview. Always next to the text label; the icons are decorative (`aria-hidden`).

## Swiss design (October 2026)
- **One primary button:** solid brand blue (`--blue-fill`), white text, no shadow; hover darkens to `--blue-fill-hover`. Used for every main action (`.button.primary`).
- **No decoration without information:** no pulsing dots, eyebrow labels above headings, glass blur, glows, timeline line or divider lines between sections; headings are left-aligned. The "How it works" section and its menu link were removed (the wizard already shows "Step 1 of 7").
- **Colour fields:** orange hero count block, blue wizard intro panel, sand feed band (`--sand`), blue matching section, navy footer with an oversized wordmark, a thin orange line on top of the header. Full-width bands use a box-shadow and clip-path trick so the content stays on the grid.
- **Category colour:** request cards (and hero requests) get `data-cat` from `catOf()` in `src/Marketplace.tsx`, giving a colour edge: blue residential, orange commercial, green land and industrial.
- **Wizard:** property types are text chips in three groups (Residential; Commercial; Land and industrial), defined by `TYPE_GROUPS`. Retail and "commercial property" stay separate because they map to different HubSpot values. On phones the Back/Next bar sticks above the bottom action bar.
- **Feed:** areas are joined with a comma (an area label itself reads "governorate · district"); missing size or budget shows small and grey; type chips wrap instead of scrolling.
- **Copy:** fragment-style lines were replaced with plain sentences ("What buyers are looking for right now", "FAQ", "Your request was sent."). The brand tagline "السوق في إيدك." stays in the footer, as the brand rules require.

## Request cards and feed (redesign Phase 2)
- **Cards** show "Wanted to buy", the type and areas, the request's age and its BM reference, size, budget and feature chips. The "Anonymous buyer" line, the per-card "Active request" badge, the bookmark icon and the decorative response counts were removed (live requests never had response counts). The admin's public-post preview uses the same layout.
- **Type chips** are built from the requests that match the search, most common first, each with its count, so every type in the feed can be filtered (shops, buildings and warehouses had no chip before).
- **Search** looks at both languages' labels (type, areas, features) and the BM reference; every word must match; Arabic spelling variants (أ/إ/آ/ا, ة/ه, ى/ي, diacritics) are ignored. A clear button empties it.
- **Order** is always newest first ("Sorted by newest" is plain text, not a menu). "Show more" adds 6 cards at a time and shows how many remain. The counter uses correct Arabic and English plurals.

## Buyer and seller views
`/request-property` has two views, switched by "بتشتري | بتبيع" in the header. `?for=sellers` opens the seller view directly, for ads and WhatsApp links.

- **Seller view:** wording from `sellerCopy` in `src/content.ts`, which overrides the buyer text; "serious buyers / مشترين جادين" is the term for the buyer pool.
  - Section order: hero with finder, photo tiles, live requests, matching tool ("لاقي مشتري عقارك"), seller banner, seller FAQ.
- **Buyer view:** hero with finder, photo tiles, newest requests, request wizard, live requests (its side panel switches to the seller view), buyer FAQ.
- **No unconfirmed claims** in seller copy: no "free", "qualified" or response-time promises.

## "Let us keep looking" (seller, no match)
In the matching results, "خلّينا ندوّرلك" asks for name, mobile and optional details, and posts the property from the matching form to `POST /api/seller-search`.
- The seller contact is found or created.
- A "[Website] Call seller – let us keep looking" call task is created for each owner, linked to the seller.
- Duplicates are checked per mobile + type + location.

## Seller responses → HubSpot tasks
All website tasks are titled "[Website] …", have type **Call**, and their notes start with "Created automatically from belmazad.com".
On a live post, "عندي عقار مناسب" submits the seller's details, area, asking price and notes to `POST /api/seller-response` (`app/api/seller-response/route.ts` → `src/hubspot/sellerResponse.ts`).

- **Validation:** the server re-validates everything and resolves the public `BM-` reference to the buyer contact through the cached wishlist.
- **Seller contact:** found by Egyptian mobile number (several stored formats are checked). If there is none, a contact is created with `user_type` = Seller.
- **Tasks:** one task per owner in `HUBSPOT_TASK_OWNER_IDS` (default Khadeja Hesham 33163566 and Khadija Hesham 1824975088). Each is To-do, High priority, Not started, due now, and linked to the buyer contact, the seller contact and the buyer's deals.
  - The subject holds a duplicate-check key, `[SR…]`, plus the request type, location and reference.
  - The notes hold the request as shown on the website, the original HubSpot wishlist fields including the staff note, links to both contacts, and the seller's submission.
- **Duplicates:** the key is derived from the buyer contact + the seller's mobile. Before creating, the server searches HubSpot tasks for that key per owner, and it also remembers recent keys in memory to cover HubSpot's search-index delay. A repeat from the same seller for the same request creates nothing, and the seller sees "already received". A different seller on the same request gets a new task.
- **Rejected owners:** if HubSpot rejects an owner (for example a deactivated user; Khadija Hesham 1824975088 is currently inactive and not offered in HubSpot's task "Assigned to" list), that owner is skipped for an hour and the other owners still get their task. The rejection is logged.
- **Sample posts:** posts from the sample data (no token configured) keep the local demo acknowledgement and send nothing.

## Photos
Chosen by the owner on 4 October 2026 from Unsplash. The Unsplash License allows free commercial use without attribution; credit is kept here anyway. Files are WebP copies resized by Unsplash's image service.

| File | Use | Photo | Photographer |
|---|---|---|---|
| `public/photos/seller-villa.webp` | Seller banner (seller view) | https://unsplash.com/photos/hHz4yrvxwlA | Avi Werde |
| `public/photos/hero-el-gouna.webp` | Main-action photo tile ("اطلب عقارك" / "لاقي مشتري عقارك") | https://unsplash.com/photos/3VsSOtf26j0 · El Gouna, Egypt | Levi Morsy |
| `public/photos/apartments.webp` | Residential photo tile | https://unsplash.com/photos/AHzHbWmNaU4 | CodeShady |

| `public/photos/hero-cairo-downtown.webp` | Hero background (Talaat Harb Square, downtown Cairo, at dusk) | Supplied by the owner on 5 October 2026; source and licence still to confirm before launch | — |
| `public/photos/tile-commercial-cairo.webp` | Commercial photo tile | https://unsplash.com/photos/7z-qKf7lzxQ · Cairo, Egypt | Ali Othman |
| `public/photos/tile-land-desert.webp` | Land and industrial photo tile | https://unsplash.com/photos/8Znj1KW93f4 · Egypt | Veronika Biró |

The earlier `public/property.webp` (a Mallorca villa with no established reuse rights) was removed.
