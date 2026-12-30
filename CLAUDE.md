# Whatcom Jail Roster — Project Context

## Standing rules for every Claude Code session
1. Always paste the full, real diff. Never a summary.
2. Never commit until the user replies "commit", with one exception (added 2026-12-30 by the user): look and feel / theme changes to just the page, with no data change. For those, commit and push on your own, paste the full diff and a brief summary in the reply, and open a draft PR. Anything that touches data, scrapers, parsers or stored files still waits for "commit".
3. Any field claiming a county value (release time, release reason, status) must be backed by a value that actually parses. Otherwise label it `detected` or `unverified`.
4. Test edge cases and list them: blank, unparseable, small populations, reappearance, rebuild/error pages.
5. Flag anything uncertain instead of deciding silently.
6. After pushing any data backfill, wait for the next scrape run and confirm the backfill counts survived.
7. Check "Pending verification" (below) first, every session.

Hard constraints for build prompts: no DELETE / DROP / TRUNCATE / UPDATE on stored data and no schema changes unless explicitly approved; don't touch scrapers or parsers unless that's the task; row counts identical before and after; before/after numbers for anything that changes a published stat. Before auditing code, `git pull` so the working tree matches deployed `main`.

## Pending verification
_Things that can only be checked later (a future data republish, a canary, a retry that hasn't fired yet). Remove an item once it is verified, noting the date and result._

1. **Renew the cron-job.org token before Jan 7, 2027** (added 2026-12-27). The
   job uses its own fine-grained token, **"whatcom-jail--monitor"**, which
   expires **Jan 7, 2027** (matched by name in GitHub's token list on
   2026-12-27; not yet confirmed from a run). This workflow has no GitHub
   `schedule:`, so when the token expires the scraper stops entirely. Make a
   new token (Actions: read & write on this repo), put it in the job's
   `Authorization` header, then remove this item, noting the new expiry date.

## What it is
A public jail roster monitor for Whatcom County, WA (Bellingham). Polls the Sheriff's Office roster JSON API every 30 minutes, tracks bookings and releases, and displays them on a public website.

## URLs
- **Live site:** https://whatcom.wajaildata.org (custom domain added 2026-11-28; the old github.io URL redirects here)
- **GitHub repo:** https://github.com/recordwatch/whatcom-jail-monitor
- **Source data:** Whatcom County Sheriff — https://apps1.whatcomcounty.us/jaildata/api/roster.jsp (the JSON feed behind https://www.whatcomcounty.us/250/Jail-Roster-Search → apps1.whatcomcounty.us/jaildata/roster.html)

## Architecture
- **Scraper:** `scrape.js` — standalone Node.js script, run by GitHub Actions through `workflow_dispatch`, triggered by cron-job.org every 30 minutes (:07 and :37); the workflow has no GitHub `schedule:`
- **Frontend:** React + Vite, served as static files on GitHub Pages (`gh-pages` branch)
- **Data storage:** JSON files committed to git in `data/` — no server, no database
- **Hosting cost:** $0

## Key technical notes
- No scraping needed at all — this is a real JSON API (not an HTML page or PDF like the other counties), so `scrapers/whatcom.js` is just an axios GET, no cheerio
- One call returns full detail for every current inmate, including nested `offenses[]` (charges) — unlike Thurston/Pierce, there's no separate detail-page fetch or backfill batching logic needed
- `booking_num` is the stable identifier (used as `idnum` in the shared data shape, matching the other counties' convention)
- Whatcom exposes more per-charge detail than any sibling county: court, cause number, bail amount (+ optional cash alternative), bond type, arresting agency, arrest type, and **disposition** (case outcome) with a disposition date — `BookingCard.jsx` and `index.css` (`.charge-disposition`) were extended to show this
- Also exposes `facility` / `facility_floor` / `facility_cell` (where in the jail someone is housed) — shown in the in-custody card meta line, dropped once released since it's no longer meaningful
- Release detection is diff-based: if a `booking_num` drops off the roster, it's marked released (same approach as Thurston/Kitsap) with `releaseSource: 'detected'` (the time we noticed)
- Real release times come from a second county feed, `api/releases.jsp?releasesDate=YYYY-MM-DD` (behind `releases.html`). Each run looks up every detected release around its date and, when the county lists it with a `release_date` that parses, replaces `releasedAt` with the county time (`releaseSource: 'county'`, plus `releaseReason` and the old time in `releaseDetectedAt`). A release the county doesn't list is rechecked for 3 days, then left `detected` (`releaseChecked: true`). Failed lookups only warn and are retried next run
- The same feed adds people booked *and* released between two runs (never on any roster we fetched): `seenInCustody: false`, and their `firstSeen` is the county's booking time
- County release-time backfill verified 2026-10-28: run 1087 fetched 51/51 days, verified 596 releases, added 16 never-seen bookings; run 1088 fetched 2/2 days. Live data: 612/612 releases `county`, 910 rows, roster and log consistent.
- Bond-number backfill verified 2026-11-03: run 1367 filled released charges from the releases feed; run 1368 had nothing left. Live data: 0 of 2,734 charges missing `bondNumber`, 2,429 non-null, 985 rows, released records otherwise unchanged; bail stats 723 bonds, median $3,000, mean $54,860.
- Mutable fields (cell/floor moves, charge disposition updates as cases resolve) are refreshed every run for anyone still in custody, since the API always returns full current state

## Key files
- `scrape.js` — main scraper script, writes all `data/*.json` files
- `scrapers/whatcom.js` — roster fetch and the county releases feed (axios only)
- `utils.js` — `nowPST()` helper with `hourCycle: 'h23'` (prevents midnight 24:xx bug)
- `data/change_log.json` — full history of all bookings/releases
- `data/roster.json` — current roster state, keyed by `booking_num`
- `data/status.json` — `{inCustody, lastUpdated}`
- `.github/workflows/scrape.yml` — GitHub Actions workflow (scrape + build + deploy)
- `frontend/src/App.jsx` — React app, HashRouter, fetches from `./data/*.json` (unchanged from Thurston — data shape is compatible)
- `frontend/vite.config.js` — `base: './'` for GitHub Pages compatibility

## Data format
- `change_log.json` is an array of booking entries, newest first
- Each entry: `idnum`/`bookingNumber` (booking_num), `name`, `status` (in_custody/released), `firstSeen`, `releasedAt`, `bookingDate`, `bookingAgency`, `bookingType`, `facility`, `facilityFloor`, `facilityCell`, `nameId`, `charges[]`, `hasDetail` (always true); released entries also have `releaseSource` ('detected' or 'county'), `lastSeenInCustodyAt`, and once looked up `releaseChecked`, `releaseReason`, `releaseDetectedAt`; `seenInCustody: false` marks a booking we never saw in custody; `releaseReversals[]` records releases undone because the person reappeared
- Each charge: `{ charge, court, causeNumber, bail, bondType, arrestAgency, arrestType, eventNumber, disposition, dispositionDate, bondNumber }`. Charges sharing a `bondNumber` are covered by one bail: the card shows the amount on the first and "INCLUDED" on the rest, and bail on a charge with a disposition is marked not valid, both as on the county's roster page (`chargeBailInfo` in `statsUtils.js`). Bail stats count each bond once, only while one of its charges has no disposition. `bondNumber: null` means no bond or no unique match; those charges show their own bail
- `name` format: `LAST, FIRST MIDDLE`
- `firstSeen` format: "MM/DD/YYYY, HH:MM:SS" (PST)
- All stored times (ours and the county's) are Pacific wall-clock time with no UTC offset, so they're ambiguous for the repeated hour when clocks fall back each November (1:00-1:59 AM happens twice). Known effect, left as is: on 11/01/2026 one booking first seen at 1:07 AM PST is listed after one seen at 1:37 AM PDT, and a stay that crosses the change can be off by an hour. Fixing it means storing an offset on every time, a format change across all records

## Color scheme
- Gray look since 2026-12-29, shared with wajaildata.org: palette in `frontend/src/theme.css` (copied from `mason-jail-roster` `GRAY_COLORS`), Barlow Condensed headings, Lato body, Cardo italic names, charcoal top bar with the double line kept under the header
- Light only: dark mode and its toggle were removed 2026-12-29 (user's call). The page is a cream `#F2EFE6`, name cards a lighter `#FBF9F4`; the handoff's "no cream" line was dropped by the user
- Red, yellow and green are only for data, never decoration; no blue

## Related projects
- **Kitsap Jail Roster** — https://theonlytacocat.github.io/ksco-scraper/
- **Pierce County Jail Roster** — https://theonlytacocat.github.io/pierce-jail-roster/
- **Thurston County Jail Roster** — https://theonlytacocat.github.io/thurston-jail-roster/
- **Mason County Jail Roster** — https://alexasroster.com (also serves the wajaildata.org hub page)
- **Washington Jail Data hub** — https://wajaildata.org — landing page linking all county monitors; links to this site from `mason-jail-roster/hub-map.js`.

## Setup steps
All done. The repo is pushed, the site is live at whatcom.wajaildata.org,
the scraper runs every 30 minutes from cron-job.org (measured 2026-12-21: the
last 100 runs were all `workflow_dispatch`, 30 minutes apart), and the
wajaildata.org hub links to it from `mason-jail-roster/hub-map.js`.

The cron-job.org job authenticates with its own fine-grained GitHub token
(see Pending verification for its expiry). Each county's job has its own
token, not one shared token. To see which token a job sends, open its latest attempt's DETAILS in cron-job.org: GitHub's reply header `github-authentication-token-expiration` is that token's expiry date.
