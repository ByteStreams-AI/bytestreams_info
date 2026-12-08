# AGENTS.md

## Active Repository Instructions

### DialTone Cold-Call Template

- The canonical editorial source is `../dialtone_sm/DialTone_Cold_Call_Template.md`.
- The application bundles a synchronized copy at `src/lib/server/prompts/DialTone_Cold_Call_Template.md`. Do not maintain this copy independently.
- After changing the canonical template, run `pnpm run sync:call-script` from this repository and verify that the two files are byte-for-byte identical.
- Update `tests/unit/call-script.test.ts` whenever a template change adds, removes, renames, or changes behavior for a ranked value statement, observation opener, follow-up email, placeholder, generation boundary, or canonical section.
- If a new provider-specific follow-up section must be selected automatically, update `followUpEmailHeading()` in `src/lib/server/call-script.ts` and add a matching selection test. A template section is not reachable until the routing function returns its exact heading.
- Run `pnpm exec vitest run tests/unit/call-script.test.ts` after every template or routing change.
- Run `pnpm test:coverage` before completion. CI enforces global thresholds of 85% for lines, statements, branches, and functions.
- For the full synchronization and release-readiness workflow, run `pnpm run update:call-script`. This syncs the template and runs lint, Svelte/TypeScript checks, tests, a production build, and a Wrangler dry run. It does not commit, push, or deploy.

## feat/sveltekit-sso-landing — SvelteKit SSO + Landing Page

**Date:** 2026-05-03
**Agent:** Oz (Warp)

### Summary

Scaffolded the ByteStreams intranet as a SvelteKit + TypeScript application with Cloudflare Access SAML SSO authentication and a branded landing page.

### Changes

- Initialized SvelteKit project with `@sveltejs/adapter-cloudflare` for Cloudflare Pages deployment
- Implemented Cloudflare Access JWT validation (`jose` library) with dev mode mock auth bypass
- Created branded login page (`/login`) with Google SSO button following ByteStreams Brand Kit v1.0
- Created protected dashboard (`/`) with nav, user greeting, and product card grid (DialTone.Menu, DialTone.Med, Documentation)
- Built reusable components: `Nav.svelte`, `ProductCard.svelte`
- Established brand design system in `src/app.css` — CSS custom properties for colors, typography, spacing, radius, motion from Brand Kit
- Set up Vitest with 85% coverage thresholds — 63 tests across 7 files (unit + component)
- Added GitHub Actions CI/CD pipeline (lint → typecheck → test+coverage → build → deploy)
- Added ESLint flat config for SvelteKit + TypeScript

### Architecture

- **Auth:** Cloudflare Access (SP) ↔ Google Workspace SAML (IdP). App validates `Cf-Access-Jwt-Assertion` JWT headers — no in-app SAML.
- **Deploy:** Cloudflare Pages via `wrangler pages deploy`
- **Stack:** SvelteKit 2, Svelte 5, TypeScript, Vite 6, Vitest 3

## 2026-05-03 — Auth Architecture Evaluation

**Date:** 2026-05-03
**Agent:** Oz (Warp)

### Summary

Evaluated switching from Cloudflare Access JWT auth to direct Google Workspace SAML SSO. Decided to stay with Cloudflare Access.

### Decision

- Cloudflare Access remains the auth layer — handles SAML with Google Workspace at the edge, passes JWT to app
- Direct SAML (`@node-saml/node-saml`) would require `adapter-node` and self-hosted infra, incompatible with Cloudflare Pages/Workers
- No code changes made — current auth implementation is the correct approach
- See `developer/developer-journal.md` for full rationale

### Status

Pending: `.env` configuration, Cloudflare Access application setup in Zero Trust dashboard, Cloudflare Pages deployment

## fix/cloudflare-access-auth-alignment — CF Access Auth Alignment

**Date:** 2026-05-05
**Agent:** Oz (Warp)

### Summary

Aligned auth implementation with Cloudflare Access JWT spec per `developer/sveltekit-cloudflare-access-auth.md`. Fixed team domain, switched to platform bindings, and adopted soft-fail auth pattern.

### Changes

- Fixed team domain: `bytestreams.cloudflareaccess.com` → `bytestreamsai.cloudflareaccess.com`
- Switched env config from `.env` to `.dev.vars` (Cloudflare convention); created `.dev.vars.example`
- Rewrote `auth.ts`: platform bindings (`event.platform.env`), JWKS caching with cooldown/TTL, soft-fail (returns null instead of throwing), cookie fallback for `CF_Authorization`
- Updated `User` type: replaced `firstName`/`lastName` (not in CF Access JWT) with `displayName` (derived from email prefix), added `sub`, `iat`, `exp`
- Updated `hooks.server.ts`: soft-fail pattern — sets `locals.user = null`, page-level guards handle redirects
- Fixed dev mode logout: `logged_out` cookie mechanism so Sign Out works locally
- Updated Nav and dashboard UI to use `displayName`
- Added `Platform` interface to `app.d.ts` for CF env bindings
- Gitignored auth reference doc and `.wrangler/`
- Updated all tests (67 passing)

## 2026-05-06 — Cloudflare Pages Deployment

**Date:** 2026-05-06
**Agent:** Oz (Warp)

### Summary

Connected GitHub repo to Cloudflare Pages via the unified Workers & Pages dashboard. Resolved build and deploy configuration issues.

### Changes

- Added `packageManager: "pnpm@10.33.0"` to `package.json` — Cloudflare was auto-detecting pnpm but using wrong version
- Added `wrangler` as devDependency — not pre-installed in Cloudflare build environment
- Added `wrangler.jsonc` — configures asset directory for deploy step
- Build command: `pnpm run build`
- Deploy command: `npx wrangler pages deploy .svelte-kit/cloudflare --project-name=bytestreams-intranet`

### Deployment Configuration

- **Platform:** Cloudflare Workers & Pages (unified), connected via Import Repository
- **Environment variables:** `CF_ACCESS_TEAM_DOMAIN`, `CF_ACCESS_AUD`, `NODE_PACKAGE_MANAGER`, `CLOUDFLARE_API_TOKEN`
- **API Token:** Custom token with Workers Scripts Edit, Cloudflare Pages Edit, Workers Builds Configuration Edit permissions
- **Non-production branches:** Builds enabled for preview deployments

### Status

In progress: Resolving API token permissions for deploy step

## 2026-08-24 — Live Stripe Payments Cutover

**Date:** 2026-08-24
**Agent:** Claude (Claude Code)

### Summary

Switched the DialTone customer billing flow from Stripe test mode to live mode, and
closed four correctness gaps that were harmless in test but not with real money.
Payments are **live and collecting**. Tax assessment is wired but **switched off** at
`app_settings.enable_tax_assessment`, so live charges currently carry $0.00 tax — see
Status.

### Architecture (who does what)

Payment handling spans two repos. Neither is complete on its own:

- **`bytestreams_info` (this repo) — assessment.** Portal Admin creates
  `billing_schedule` rows and calls Stripe Tax `/v1/tax/calculations` via
  `src/lib/server/stripe-tax.ts` to compute what to charge. Deploys as the
  `bytestreams-intranet` Worker.
- **`bytestreams_ai` — collection.** `worker.js` creates PaymentIntents, serves the
  customer portal, and reconciles via the Stripe webhook at `/api/stripe-webhook`.
  Deploys as the `ancient-mountain-5dad` Worker.

Both read the same Supabase project, `mxhyvvgjtqllohpvrwon`. They must stay in
lockstep: if one is repointed, the webhook cannot find the bill and customers are
charged against rows that stay `pending` forever.

### Stripe accounts — the names mislead

- **`acct_1TPSsg2KmwBSXLwC`** — BYTESTREAMS LLC, **live**. All live keys and the live
  webhook destination.
- `acct_1TPSsrRzkaQaekRa` — BYTESTREAMS LLC **sandbox**. A separate account under
  Stripe's Sandboxes model, not a test view of live. Needs its own webhook
  destination; its keys will never validate against the live signing secret.
- `acct_1TUZtORrmddnOdHk` — a third, stale account. Still referenced by `.dev.vars`
  in both repos. Not live, not the sandbox.

### Changes — this repo

- Added `developer/migrations/portal/009_add_payment_lifecycle.sql`: seven lifecycle
  columns on `billing_schedule` (`stripe_tax_transaction_id`, `last_payment_error`,
  `last_payment_failed_at`, `refunded_cents`, `refunded_at`, `disputed_at`,
  `dispute_reason`) plus a partial index on `stripe_payment_intent_id`, which the
  webhook needs to resolve a bill from a charge or dispute. **Applied to
  `mxhyvvgjtqllohpvrwon` on 2026-08-24.**
- Portal Admin billing table: added a **Tax Filed** column. A paid row showing
  "Not filed" means the Stripe Tax transaction was never committed — this is the
  only visible signal for a missing `Tax Transactions: write` scope, which fails
  silently otherwise.
- Added `refunded` and `disputed` status badges; surfaced `last_payment_error`.

### Changes — `bytestreams_ai`

- **Stripe Tax transactions are now recorded.** `recordTaxTransaction()` commits the
  calculation via `/tax/transactions/create_from_calculation` after payment clears.
  Previously tax was collected but never reported to Stripe Tax — a filing gap.
  Refunds reverse it, using the delta so repeated partial refunds do not
  double-reverse.
- **Idempotency keys** on PaymentIntent creation (`bill-{id}-{amount}`), so retries
  cannot double-charge while a genuine re-quote still creates a new intent.
- **Stale intent reuse fixed.** The intent is fetched with GET (it was a POST, which
  silently doubled as an update), reused only in `requires_payment_method` /
  `requires_confirmation`, and its amount re-checked against the bill.
- **Webhook coverage completed**: `payment_intent.payment_failed`, `charge.refunded`,
  `charge.dispute.created` added alongside `payment_intent.succeeded`. Charge and
  dispute objects do not reliably carry our metadata, so `resolveBillId()` falls back
  to matching the stored intent id.
- Payment gated to an allowlist (`pending` / `overdue`) on both server and portal.

### Build bug found and fixed (`bytestreams_ai`)

`build:public` and the CI "Stage deploy artifact" step both run `rm -rf public` then
`cp *.html public/`. `portal.html` and `admin.html` lived **only** inside `public/`
(tracked via gitignore negations), so every CI deploy shipped a site with **no
customer portal**. Confirmed by triggering it. Fixed by moving both files to the repo
root and adding `test -f public/portal.html` / `admin.html` guards to `build:public`
and `deploy.yml`.

Also note `npm run build` is `sass && build:public && blog:build` — eleventy writes
into `public/` too. Running `build:public` alone drops the blog from the artifact.
Always run the full build before deploying.

### Tax is assessed at payment time (`bytestreams_ai`) — written, NOT yet deployed

Portal Admin's assessment at bill-creation is now an **estimate for display only**.
The authoritative figure is recalculated in `handlePortalPay` immediately before the
PaymentIntent is created or updated.

The reason is not expiry. Calculations stay committable for 90 days
([API reference](https://docs.stripe.com/api/tax/transactions/create_from_calculation)),
which comfortably covers a setup fee. The reason is that a calculation's **rates are
frozen at creation** while the transaction posts as effective on the day it is
committed — so a bill quoted weeks earlier would file stale rates against the current
period and miss any registration added in between. Stripe's own
[PaymentIntents guidance](https://docs.stripe.com/tax/payment-intent/custom) is
calculate → create intent → record transaction on success.

New helpers in `worker.js`:

- `getTaxConfig()` — reads the same `app_settings.enable_tax_assessment` flag Portal
  Admin uses, with an `ENABLE_TAX_ASSESSMENT` env override. One flag across both
  services, so they cannot disagree about whether a bill carries tax.
- `getBillingAddress()` — linked `locations` row for restaurants, `businesses.address_*`
  otherwise. Returns null on an incomplete address; Stripe rejects partials.
- `calculateTax()` — same call shape as this repo's `assessStripeTax()`.

A calculation failure returns **502 and charges nothing**. Never bill an amount whose
tax could not be verified.

**Requires `Tax Calculations: write` on the worker's restricted key.** The block is
gated on the enable flag, so while tax is off the code is inert and the scope is not
yet needed — but the flag cannot be flipped until the scope exists, or every payment
attempt 502s.

**Intent reuse now also compares the calculation id**, and updates it alongside the
amount. `recordTaxTransaction()` prefers the bill row over intent metadata, since the
row is always at least as fresh once tax is re-assessed at payment.

### Tax reversals are full-only (`bytestreams_ai`) — written, NOT yet deployed

Bills are single-line-item, and Stripe recommends full reversals for that shape.
Partial reversals make reporting unreliable once reversed tax stops being proportional
to the subtotal, and a later full reversal does **not** supersede earlier partials —
the two double-count.

A partial refund therefore reverses no tax. It logs and writes an explanatory note to
`last_payment_error` for manual handling.

### Status

**Live:** `ancient-mountain-5dad` version `fcf7ece4-5165-46e8-897a-5528924b314a`.
`/api/portal/config` serves `pk_live_…CtOB`; the webhook returns 400 (invalid
signature) rather than 503, confirming `STRIPE_WEBHOOK_SECRET` is set.

`bytestreams-intranet` now carries `STRIPE_SECRET_KEY`, `RESEND_API_KEY`, and
`COBALT_API_KEY` (added 2026-08-24), so tax assessment *can* run.

**But `app_settings.enable_tax_assessment` is `"false"`.** Every live charge books
`tax_cents: 0` with no calculation id, which also means nothing is filed to Stripe
Tax. Flipping it is a tax decision — confirm sales-tax registration and that Stripe
Tax is configured in the live account first.

**See `developer/developer-journal.md`, same date, for the full open list** —
including uncommitted work in both repos, unverified restricted-key scopes, and the
smoke test that has not been run.

## 2026-08-31 — Invoice Pay Links, Tier Pricing, Cross-Platform Dial Bridge

**Date:** 2026-08-31
**Agent:** Claude (Claude Code)

### Summary

Customers can now pay an invoice from the emailed link without signing in. Tier
pricing was realigned with the published price list, a tier that could never be sold
was removed, and the CRM's dial bridge was made to run on Windows and macOS.

Shipped as `bytestreams_info` PRs #9, #10, #11 and `bytestreams_ai` PR #3. All merged
to `main` and deployed by CI.

### Changes

- **Signed one-click pay links.** The invoice email's CTA pointed at bare `/portal`, a
  sign-in wall that cost the customer a second magic-link email before they could reach
  the bill. It now opens the invoice itself, which carries a Stripe card form.
  `sendInvoiceEmail` signs the link with the same HMAC construction the worker already
  verified for receipt emails; `/api/portal/pay` accepts `exp`+`sig` as an alternative
  to a session token, scoped by the signature to one bill.
- **`INVOICE_LINK_SECRET`** must hold the identical value here and in the bytestreams.ai
  worker. Unset, invoice emails fall back to the portal sign-in link rather than mailing
  a link that 401s. Documented in `.env.example`.
- **`developer/remove-portal-customer.mjs`** — removes one portal customer and
  everything created for them, keyed by email. Dry run by default;
  `pnpm portal:remove-customer --email <email> --apply`. Replaces hand-editing
  `developer/cleanup-test-data.sql`, which remains as the SQL-editor fallback.
- **Tier pricing realigned** with `dialtone_menu/public/pricing.html`: Food Truck
  $199 → $249, Single Location $279 → $299. Multi-Location ($399) and the $100 setup
  fee were already correct. Both the server table that prices the bill and the client
  table that renders the preview are updated and cross-referenced.
- **Multi-Configuration tier removed.** It is not a value of the `restaurants.tier`
  enum, so choosing it failed customer creation with `22P02`. It remains a valid *lead*
  `business_type` in the CRM, which is a different field.
- **Recurring monthly email** now carries the same one-click invoice link and reads as
  an invoice rather than a reminder.
- **Portal dashboard**: a signed-in user with no portal account rendered every card
  empty, which read as "you have no invoice"; it now names the address they signed in
  with. A failed payment setup went to the console, leaving a bill on screen with no
  button and no reason. The placeholder logo is now the ByteStreams mark.
- **Dial bridge runs on all three platforms.** `developer/kdeconnect-bridge.mjs`
  resolves `kdeconnect-cli` per platform with a `KDECONNECT_CLI` override, adds
  `/health`, and is documented in `developer/dial-bridge.md`. The CRM's click handler
  called `preventDefault()` after awaiting the bridge — too late to stop the
  navigation, invisible on Linux only because `tel:` has no handler there.

### Open

- **`ensureSupabaseAuthUser()` links the wrong auth user on re-invite.** This project's
  GoTrue ignores the `?email=` filter on `/auth/v1/admin/users` and returns an arbitrary
  user, which that function trusts as its fallback when creation reports "already
  registered". Unfixed. It matters most for importing existing customers, who all
  already have auth users.
- **Existing customers pay outside the portal.** Onboarding them through the New
  Customer form would duplicate their restaurant and invoice them $100 — and the setup
  fee cannot simply be skipped, because paying a `bill_type: 'setup'` bill is the only
  thing that ever sets `businesses.billing_cycle_start`, the anchor recurring billing
  is scheduled from. An import path is deferred.
- Dial bridge is verified on Linux only; Windows and macOS paths are the documented
  install locations, to be confirmed on real hardware.

## 2026-09-16 — DialTone Social approval queue (`/social`)

### Summary

The human gate for the DialTone Instagram pipeline. Claude-drafted Stories and feed posts wait here; nothing Claude writes reaches Instagram without an approval on this page. The pipeline itself lives in the `dialtone_social` repo (Worker, generator, renderer, publish workflow); read its `AGENTS.md` and PRD §4.2 before changing behaviour here.

### Changes

- `src/routes/social/` — queue page (phone-first) with Approve / Edit-then-approve / Reject / Regenerate / Reschedule, a "Draft one" form, in-flight and failed draft requests, and scheduled/recent lists. Form actions; auth via `locals.user`.
- `src/lib/server/social.ts` — Supabase access to `social_posts`, `social_post_events`, `social_generation_requests`, `schedule_slots`, `media_assets` (signed thumbnail URLs, 1h). Every transition writes an audit event with the actor's email and an `approved_unedited` / `approved_edited` outcome.
- `src/lib/social.ts` — pure helpers: Central ⇄ UTC (DST-safe), open-slot computation, hashtag parsing, a cheap pre-check. Tested in `tests/unit/social.test.ts`.
- `developer/migrations/013_create_social_tables.sql`, `014_create_social_generation_requests.sql` — copied from `dialtone_social/migrations/`; already applied to the intranet project.
- Nav gains "Social".

### Rules that matter here

- This page never calls Meta, Claude or Browser Rendering. It writes rows; the `dialtone-social` Worker's 15-minute reconcile cron drafts requests and starts publish workflows. "Draft one" therefore takes up to 15 minutes to show a draft.
- Reels are not drafted or regenerated here (their copy is `reels/<slug>/script.md` in `dialtone_social`). The form only offers story / image / carousel and pillars P0–P3.
- Approving an edited caption keeps the original in `caption_original`. The Worker re-runs the full guardrails at publish time; the page's `quickCheck` is a courtesy, not the gate.
- Rescheduling bumps `schedule_version` and clears `publish_workflow_id`; the Worker creates a fresh workflow instance and the old one exits as stale.

## 2026-09-16 — Telnyx 10DLC brand + campaign from Portal Admin (#13)

### Summary

DialTone.Menu tenants get their own Telnyx 10DLC **brand** and **campaign**, registered from Portal
Admin rather than by hand in Mission Control. One brand and one campaign PER TENANT — the content
rules are `dialtone/developer/10dlc-campaign-registration.md`, written after campaign `CW2K3CT`
(brand ByteStreams) was rejected because the perceived sender is the restaurant.

### Two timings, decided 2026-09-16

- **Brand at onboarding, never at creation.** A brand is a TCR fee. It fires when the business flips
  to `onboarded` (both paths: the signoff endpoint and the edit modal), which already requires a
  verified EIN and address. It never blocks the signoff: a Telnyx refusal lands on
  `businesses.tcr_last_error` and comes back in the response as `tcr.message`. **Register Brand** on
  the customer row retries.
- **Campaign from the customer row, once the tenant is live.** The message flow points a reviewer at
  `https://<slug>.m.dialtone.menu/menu` and at five per-tenant disclosure screenshots in the DialTone
  app project's public `compliance-evidence/<restaurant_id>/` bucket. **Submit Campaign** is enabled
  once the brand is `VERIFIED`, and the portal GETs every one of those links first — a dead link was
  its own rejection bullet — refusing with the list of what does not resolve.

### Where things live

- `src/lib/server/telnyx-10dlc.ts` — pure request builders (brand; campaign by venue type from the
  template: Marketing, description, keywords, opt-in/opt-out/help declarations, three samples where a
  truck's second is a location message, policy links, embedded link = menu host, number pooling off)
  plus a thin client with an injectable `fetcher`. Unit-tested without a network.
- `businesses.tcr_*` (`developer/migrations/portal/011_add_10dlc_registration.sql`) — entity type,
  brand id/status, campaign id/status, last error, last checked. **Apply to `mxhyvvgjtqllohpvrwon`
  before deploying** — the project `PORTAL_SUPABASE_URL` reads; the CRM project has no `businesses`
  and fails with `42P01`, which happened on first apply. The marketing DID itself stays a DialTone provisioning step
  (`restaurants.marketing_sms_from_number`); this repo never touches the DialTone schema.
- API actions: `tcr-register-brand`, `tcr-refresh`, `tcr-submit-campaign`, all by `business_id`.
- **Operator procedure:** `developer/10dlc-tenant-runbook.md` — the click-by-click path from
  verification through signoff, brand, campaign, review and number assignment, with the state
  tables and the SQL to confirm each step.
- `TELNYX_API_KEY` Worker secret — the same Telnyx account DialTone sends from. Unset → brand
  registration is skipped with a warning, like PostGrid and Cobalt.

### The legal address is not the restaurant's (same day)

The first test, Shorty's under ByteStreams LLC, exposed it before the first brand was sent: the form
captured ONE address and used it for the `locations` row (geocoding, delivery, tax) and for the
business. TCR checks a brand against the EIN record, whose address is the LEGAL one — an office, a
home, a holding company — not necessarily where the food is sold. `012_add_business_legal_address.sql`
adds `business_address_same` (default true) and `restaurant_address_verified`; `businesses.address*`
now hold the legal address for DialTone.Menu too (the restaurant's when same). `address_verified` is
the legal address's result, which is what onboarding and the brand require. The invite and re-verify
forms carry a "Business (legal) address is the same as the restaurant address" switch; the customer
table shows two lines with two badges when they differ; the brand is built from
`legalAddressFor()` (`src/lib/server/addresses.ts`). **Apply 012 to `mxhyvvgjtqllohpvrwon`.**

### The live tenant is the prod clone, so the admin confirms the reviewer's links

The portal creates the tenant in `mxhyvvgjtqllohpvrwon` (DialTone staging); the tenant that
actually serves guests is its prod clone in `klzznfagrtormretqsgb`, possibly under a different
restaurant id. So the two links a Telnyx reviewer clicks — the branded menu host and the
`compliance-evidence/<restaurant_id>/` folder — cannot be derived from the row the portal holds.
**Submit Campaign** opens a modal prefilled with the conventional values; the admin pastes the live
ones when they differ. Both are validated as OURS (`isMenuHost`, `isEvidenceBase`), every link is
GET-checked, and what was submitted is recorded on the row (`013_add_10dlc_campaign_links.sql`,
`tcr_menu_host` / `tcr_evidence_base_url`). **Apply 013 to `mxhyvvgjtqllohpvrwon`.**

### Not done, on purpose

- **Number assignment.** The tenant's marketing DID is still written on the DialTone side, and
  assigning it to the campaign (`POST /v2/10dlc/phone_number_campaigns`) waits on that plus
  dialtone #1614 (one messaging profile per tenant, for a brand-named opt-out).
- **Sole proprietors.** The entity-type select offers private, public and non-profit only: the portal
  requires an EIN, and the sole-prop brand path is OTP-vetted rather than EIN-vetted.
- **Webhooks.** Status is refreshed on demand from the row; a Telnyx `webhookURL` can replace that
  once the portal has a public endpoint for it.

## 2026-11-24 — Apollo decision-maker lookup in the CRM

### Summary

Every lead (Menu and Med) has a **Decision Maker** section with a Find Contact / Enrich Contact
button. It asks Apollo for the person to email, stores the result as reviewable findings, and
writes a finding to the lead only when a human approves it.

### How it works

- `src/lib/server/apollo.ts`. A contact name on the lead → `POST /people/match` with name + domain
  (or `organization_name` when the website is not the business's own). No contact → free
  `POST /mixed_people/api_search` on the website's domain, ranked by `DECISION_MAKER_TITLES` for
  the lead's product, then one `/people/match` by Apollo id.
- **Credits:** search is free; enrichment is 1 credit when an email comes back.
  `reveal_phone_number` and `reveal_personal_emails` are always `false`. A mobile number would add 8
  credits per person, and we do not want phones. Do not turn either on.
- Findings reuse `lead_research_runs` / `lead_research_findings` with categories `contact_name`,
  `contact_title`, `contact_email`, `contact_linkedin`; the UI splits them from restaurant research by
  the `contact_` prefix. Approval writes `contact_name` → `contact_name`, `contact_email` → `email`,
  `contact_linkedin` → `linkedin_url` (normalized). Titles are informational only; `leads` has no title column.
- Apollo returns `email_not_unlocked@…` for an email it did not reveal; that placeholder is dropped.

### Configuration

`APOLLO_API_KEY` Worker secret: an Apollo key with **Set as master key** on (People Search 403s
otherwise). Unset → the action returns 503. No migration.

### NPI Registry lead import (same branch)

`pnpm crm:import-npi --type <general_practice|specialty_pharmacy|specialty_practice> --state FL --city <city> [--taxonomy "<registry specialty>"] [--apply]`
is the DialTone.Med counterpart of the Yelp import in `dialtone_outreach`. Source: the free NPPES
NPI Registry API, no key. Every organization carries an **authorized official** (owner/president/
administrator), imported as `contact_name` / `contact_phone`, with their title in `notes`.

- Logic in `developer/npi-leads.mjs` (types in `npi-leads.d.mts`, tests in `tests/unit/npi-leads.test.ts`);
  CLI in `developer/import-npi-leads.mjs`. Dry run by default.
- The registry matches a search against ANY of an organization's taxonomies and its city filter matches
  mailing addresses too. The importer therefore filters on the **primary** taxonomy (`NPI_TYPES`) and
  the **LOCATION** address, and drops hospitalist groups.
- Never modifies existing leads. Skips an NPI already present, a (name, city) match ignoring case,
  punctuation and LLC/PA/INC suffixes, or a phone owned by another lead (`phone` and
  `(business_name, city)` are UNIQUE).
- `scrape_source = 'npi_registry'`; `source_url` is the registry provider page.
- Max 1,200 results per registry query; the CLI warns when a search hits it. Narrow with `--city` or
  `--postal-code`.

## 2026-11-24 — Automated DialTone.Med email outreach (`/outreach`)

### Summary

The three cold emails per Med business type are sent from a connected Gmail account on a schedule,
25 a weekday including follow-ups, and each sequence stops the moment the prospect replies.
Nothing goes through a bulk sending service and no sender is invented.

### How it runs

- `worker/index.js` is now the Worker entry (`wrangler.jsonc` `main`). It wraps the SvelteKit build and
  adds a cron, `*/15 12-17 * * 1-5` UTC, that POSTs `/internal/outreach/tick` from inside the Worker with
  `x-outreach-cron: OUTREACH_CRON_SECRET`. The route 404s without the secret.
- Each tick (`src/lib/server/outreach-run.ts`): checks every active Gmail thread for a reply (sequence
  stops, lead → `followup_required`) or a bounce (sequence stops, address suppressed); plans the day once
  from 07:00 Central (due follow-ups first, then new leads, up to the limit); sends approved messages that
  are due, re-checking the thread right before each follow-up.
- Daily approval is on by default: planned emails wait on `/outreach` until someone clicks Approve, then go
  out spread across 09:00–11:30 Central. `OUTREACH_AUTO_APPROVE=true` skips that.
- Gmail scopes are `gmail.send` and `gmail.metadata` only (headers, never bodies), requested on top of
  Calendar via `/calendar/connect?for=outreach`. Tokens share `google_calendar_tokens`.
- A first send marks the lead Emailed and moves it to Contacted. Copy: `TEMPLATES` in
  `src/lib/server/outreach.ts`, mirroring `docs/call-scripts/dialtone-med/*-email.md`.

### Before it can send

- **Apply `developer/migrations/024_create_outreach.sql`** to `hltmzafywzqajjzjpqva`.
- Worker settings: `OUTREACH_SENDER`, `OUTREACH_FROM_NAME`, `OUTREACH_POSTAL_ADDRESS` (CAN-SPAM; nothing
  sends without it), `OUTREACH_CRON_SECRET`; optional `OUTREACH_FROM`, `OUTREACH_DAILY_LIMIT`,
  `OUTREACH_AUTO_APPROVE`. See `.env.example`.
- The sender signs in and clicks **Connect Gmail** on `/outreach`.
- If `OUTREACH_FROM` is a different address from the sender, replies to it must land in the sender's inbox
  (a user alias, not a Google Group), or reply detection cannot see them.

## 2026-11-28 — Industry news page (`/news`)

**Agent:** Claude (Claude Code)

### Summary

`/news` (nav: **News**) shows the latest headlines from the outside sites ByteStreams follows for its
service lines: healthcare, AI and agents, data and cloud, voice and restaurants. It reads each site's RSS
or Atom feed; nothing is stored.

### How it works

- `src/lib/news.ts` is the source list. `NEWS_SOURCES` are sites with a feed; `NEWS_LINKS` are sites
  without one, shown only as links under **Sources**. To follow another site, add an entry there.
  *(Superseded the same day: see "Edit news sources from the page" below.)*
- `src/lib/server/news.ts` (`loadNews`) fetches every feed in parallel (8 s timeout each), keeps the five
  newest items per source, merges them newest first and drops duplicate links. A source that fails is
  named on the page instead of breaking it.
- Each feed is parsed as it downloads and the download stops after 15 entries, because some feeds are
  over 1 MB (OpenAI, Telnyx).
- The merged result is kept for 30 minutes in the Workers Cache API (`platform.caches.default`). Local
  dev has no cache and refetches on every load (about 2–3 s).
- The page streams the headlines: it renders at once with a loading line, then fills in.
- Item links must be `http(s)`; anything else from a feed is dropped.

### Limits to know

- Keep `NEWS_SOURCES` under about 45 entries: a refresh makes one outbound request per source, and a
  Worker request can only make so many (a test enforces this).
- CMS Newsroom and Fierce Healthcare publish dates without a time zone; they are read as UTC, so those
  items can sort a few hours early.
- Not yet checked from Cloudflare's network: a site that blocks Cloudflare's addresses will show up under
  "Could not load".

### Files

- `src/lib/news.ts`, `src/lib/server/news.ts`, `src/routes/news/+page.server.ts`,
  `src/routes/news/+page.svelte` *(new)*
- `src/lib/components/Nav.svelte` — News link; `src/app.d.ts` — `platform.caches` type
- `tests/unit/news.test.ts`, `tests/unit/news-route.test.ts`, `tests/components/news-page.test.ts` *(new)*
- No migration, no new dependency, no new environment variable.

## 2026-11-28 — Edit news sources from the page

**Agent:** Claude (Claude Code)

### Summary

The `/news` source list moved from code into the `news_sources` table, with Add, Edit and Remove
controls in the page's **Sources** section. Everyone signed in can read the list; only
`admin@bytestreams.ai` and `scotton@bytestreams.ai` can change it (`canEditNewsSources` in
`src/lib/server/authorization.ts`). Anyone else sees no edit controls and gets a 403 from the actions.

### Before it works

- **Apply `developer/migrations/025_create_news_sources.sql`** to `hltmzafywzqajjzjpqva`. It creates the
  table and seeds it with the 48 sites the page already showed. It is safe to re-run: the seed is skipped
  once the table has rows.
- Until then `/news` behaves as before. It shows the built-in list (`DEFAULT_NEWS_SOURCES` in
  `src/lib/news.ts`), hides **Edit sources** and says editing is off.

### How it works

- `feed_url` NULL means "link only": the site is listed under Sources but its headlines are not read.
- **Saving** (`?/save` in `src/routes/news/+page.server.ts`) checks the name, addresses and topic, refuses
  a duplicate name or feed, and refuses a 46th feed (`MAX_NEWS_FEEDS`).
- **A typed feed address** must serve at least one readable entry, or the save is refused.
- **A blank feed address** makes the server look for one (`findFeedUrl` in `src/lib/server/news.ts`): the
  `<link rel="alternate">` on the site's page, then `feed/`, `rss.xml`, `feed.xml`, `atom.xml` and
  `index.xml` under the site address. If none works the site is saved as a link only.
- Addresses must be public `http(s)` hosts (`validateResearchUrl`), including a feed a page advertises.
- The headline cache address now includes a hash of the feed list, so an edit shows up on the next load
  instead of after 30 minutes.
- Database access is `fetchNewsSources` / `insertNewsSource` / `updateNewsSource` / `deleteNewsSource`
  in `src/lib/server/supabase.ts`.

### Keep in sync

`DEFAULT_NEWS_SOURCES` and the migration's seed are the same list, and a test fails if they differ. After
the migration is applied they are only the fallback; the live list is the table.

### Files

- `developer/migrations/025_create_news_sources.sql` *(new)*
- `src/lib/news.ts`, `src/lib/server/news.ts`, `src/lib/server/supabase.ts`,
  `src/lib/server/authorization.ts`, `src/routes/news/+page.server.ts`, `src/routes/news/+page.svelte`
- `tests/unit/news.test.ts`, `tests/unit/news-route.test.ts`, `tests/components/news-page.test.ts`

## 2026-11-28 — Phone layouts across the intranet

**Agent:** Claude (Claude Code)

### Summary

The intranet was unusable on a phone: the top navigation was 774px wide on a 412px screen, so every page
scrolled sideways, and almost no page had responsive rules. Every page now fits from 360px up, with no
sideways scrolling at 360, 412, 768, 834 or 1280px.

### Conventions to keep

- **Breakpoints.** Page layouts switch at `max-width: 767px`. The nav switches to its menu button at
  `max-width: 899px`, because the full row of links needs about 830px.
- **Tap targets.** Buttons, inputs and selects are at least 40px tall on phones, 44px for primary actions.
- **Tables on phones.** CRM and Files turn each row into a stacked card with CSS only (`display: block`
  or `flex` on `tr`/`td` inside the media query). The markup is still one `<table>`; cells that need a
  caption on a card carry `data-label` (CRM "Phoned" / "Emailed"). Add a class to a new `td` so the phone
  rules can place it.
- **Wide tables that stay tables** (CRM Admin, Portal Admin) scroll inside their own wrapper, never the page.

### What changed

- **Nav** (`src/lib/components/Nav.svelte`): a menu button on narrow screens opens the links, the account
  and Sign Out as a full-width list. Wide screens are unchanged (the wrapper is `display: contents`).
- **CRM**: the header row becomes a two-column block of filters; each lead is a card with the phone number
  as a large tap-to-call link; the edit and add panels fill the screen with Save pinned to the bottom.
- **Files**: stacked rows with 44px download and delete buttons.
- **Calendar**: opens on the week list on phones (a month grid has no room for titles); the toolbar wraps;
  the event form fits the screen.
- **Social**: the digest and month sections sit outside `<main>` and had no side gutter on phones.
- **CRM Admin**: its screen-reader-only header cell was absolutely positioned outside the scrolling table
  and widened the whole page; `.table-wrap` is now `position: relative`.
- **Portal Admin**: the tab bar scrolls sideways; panels use phone padding.
- **Dashboard, News**: phone padding and larger tap targets.

### Two fixes that also change the desktop

- **Missing colour names.** Calendar, Files and CRM Admin used `--text-primary`, `--text-secondary`,
  `--bg-surface`, `--bg-elevated`, `--color-byte-blue`, `--color-danger` and `--font-sans`, which nothing
  defined, so those declarations were ignored (the Calendar's "+ New Event" was unstyled and its event
  form had no background). `src/app.css` now defines them as aliases of the real tokens.
- **FullCalendar theme.** `src/app.css` sets FullCalendar's own variables for the dark theme. Before, the
  day-name row was white with white text on Calendar.

### Not done

- CRM Admin and Portal Admin tables are still tables on a phone: they scroll sideways inside their panel.
- Checked in headless Chrome with phone emulation, not on a physical phone.

### Files

- `src/app.css`, `src/lib/components/Nav.svelte`
- `src/routes/+page.svelte` and the `+page.svelte` of `crm`, `files`, `calendar`, `social`, `crm-admin`,
  `portal-admin`, `news`
- `tests/components/components.test.ts`

## 2026-12-08 — Outreach halted for six days by one bounce

**Agent:** Claude (Claude Code)

### Summary

Every outreach cron run failed from 2026-12-02 06:30 Central until this fix. One address bounced, the
run tried to mark its sequence bounced, and that write failed on every run, before planning or sending.
Nothing was planned by the cron for four sending days and 23 approved emails sat unsent.

### Cause

`stopSequence` (and the page's **Stop** and **Opt out** actions) changed a sequence with
`upsert({ lead_id, state, stopped_reason })`. Postgres checks NOT NULL on the row an upsert proposes
before it looks for the conflict, so the missing `to_email` failed with `23502` even though the lead
already had a sequence. The unit test mocked the database call and asserted the partial row, so it passed.

### Changes

- `updateOutreachSequence(leadId, { state, stopped_reason })` in `src/lib/server/supabase.ts` is a plain
  UPDATE. `stopSequence` uses it through the new `updateSequence` dependency; so do `?/stop` and
  `?/optOut`. `upsertOutreachSequence` now requires `to_email` in its type and is only for a send.
- `checkThreads` catches an error per sequence, logs it and goes on. That sequence's follow-up is still
  safe: `sendDue` checks the thread again before sending and fails the message if it cannot.
- `sendDue` runs its pre-send checks inside the per-message `try`. A claimed message is already
  `sending`; an error outside the `try` left it and the rest of the batch in that status for good.

### Rules to keep

- Change an existing sequence with `updateOutreachSequence`. Never upsert a partial row into a table
  with NOT NULL columns.
- `src/lib/server/supabase.ts` and `src/routes/outreach/**` are excluded from coverage and have no
  tests, so a wrong query there is only caught in production.
- To see why a run failed: `npx wrangler tail bytestreams-intranet --format json` across a quarter-hour
  mark between 12:00 and 17:45 UTC on a weekday. Worker logs are not kept, so there is no history.
- A healthy run refreshes the sender's row in `google_calendar_tokens` hourly and writes one
  `outreach_plan_days` row per sending day at about 13:00 UTC. A missing plan day means runs are failing.

### Open

- **Late approvals send at 06:00.** Approving after the last run (17:45 UTC) gives send times that
  afternoon, so everything goes at the first run next morning, 06:00 Central in winter, not 09:00–11:30.
- **An unapproved day is stranded.** `/outreach` lists only rows planned for today, **Approve all** only
  approves those, and `(lead_id, step)` is unique, so a day that is planned but not approved can be
  neither seen nor planned again.
- **Failures are silent.** Nothing on `/outreach` shows that runs are failing or when one last succeeded.
- **Queued bodies are fixed at plan time.** A copy change does not reach emails already planned.

### Files

- `src/lib/server/supabase.ts`, `src/lib/server/outreach-run.ts`, `src/lib/server/outreach-service.ts`,
  `src/routes/outreach/+page.server.ts`
- `tests/unit/outreach-run.test.ts`

## 2026-12-08 — Outreach sequences table: wrapping and phone layout

**Agent:** Claude (Claude Code)

### Summary

On `/outreach` the Sequences table broke "Stop", "Opted out", "In sequence" and the date mid-word
("Sto/p", "12/8/202/6"). Every cell had `overflow-wrap: anywhere`, which lets a cell shrink to one
character, so the browser squeezed the short columns to make room for the name and email.

### Changes (`src/routes/outreach/+page.svelte`)

- Each `td` has a class (`seq-practice`, `seq-email`, `seq-state`, `seq-date`, `seq-actions`). Only the
  practice and email may break mid-word; state, date and actions are `white-space: nowrap`.
- **1000px and wider:** a table, with the email on one line. The practice name wraps at its spaces.
- **Below 1000px:** each sequence is a stacked card (practice, email, then state, date and actions on one
  line), the same CSS-only pattern as Files. The date is hidden at 640px and below, as before.
- The actions `td` was `display: flex`, which took it out of the table row and put its bottom border
  under the buttons instead of on the row line. The flex box is now a `div` inside the cell.

### Convention to keep

Do not put `overflow-wrap: anywhere` on every cell of a table. Put it on the cells whose text may break
mid-word and `white-space: nowrap` on short ones (dates, states, buttons).

Checked in headless Chrome at 1160, 1000, 760, 412 and 360px, not on a physical phone.
