# stacksmith-site

The public files the Stacksmith app reads, served by Cloudflare Pages at
https://stacksmith-app.pages.dev/ (the app's address since 2026-10-03,
project stacksmith-app, deployed with the CLOUDFLARE_API_TOKEN and
CLOUDFLARE_ACCOUNT_ID secrets) and by GitHub Pages at
https://colinwithat-boop.github.io/stacksmith-site/ (for older app builds
and the store listings' privacy link; Pages source: GitHub
Actions, deployed by `.github/workflows/prices.yml` on every push and every
morning).

- `privacy.html`, `support.html`, `index.html`: the app's privacy policy and
  support pages (the policy's source copy lives in the app repo under
  `store/`; copy it here after a change).
- `updates.html`: every update's in-app notes, newest first, in English
  or Japanese, with a toggle at the top (the first language follows the
  visitor's browser, or Japan time; `#en` / `#ja` in a link pick one).
  Generated, never edited by hand: the app repo's
  `scripts/site/updates-page.mjs` writes it from that repo's
  `store/release-history.json`. Pushing it publishes it in minutes
  (publish-now.yml).
- `feedback.html` (served at /feedback): the Japanese feedback page, for
  bug reports and feature requests from users in Japan. It posts to
  `functions/api/feedback.js`, a Cloudflare Pages Function (`wrangler pages
  deploy` compiles the `functions/` folder beside `_site`; GitHub Pages has
  no copy of it, so the page posts to the Cloudflare address), which
  translates the message between Japanese and English with Claude
  (`claude-opus-5-5`, the original kept as written) and emails both to the
  owner through Resend, and opens one issue per message in the app's
  private repo (labels feedback and bug or enhancement; Claude writes the
  title; the email links to it). Needs repository secrets, which both
  deploy workflows write to the Pages project with `wrangler pages secret
  put` before each deploy: `FEEDBACK_TO`, `RESEND_API_KEY`,
  `ANTHROPIC_API_KEY` (optional: without it the email carries the original
  only), `FEEDBACK_ISSUES_REPO` ("owner/name") with `FEEDBACK_ISSUES_TOKEN`
  (a fine-grained token for that one repo, Issues: read and write;
  optional: without the pair, no issue). `FEEDBACK_FROM`, optional, can
  be set on the project by hand. Without a verified domain Resend
  delivers mail from onboarding@resend.dev only to the Resend account's own
  address. Up to three photos ride along as email attachments (the page
  shrinks each to a 1600 px JPEG); nothing is stored anywhere and the
  photos never go to Claude. A honeypot field and hard caps on every field
  stand in for a
  CAPTCHA; add Cloudflare Turnstile if spam appears. Try it locally with
  `npx wrangler@4 pages dev _site` after copying the pages into `_site`
  (no secrets: the function answers 503 `not_configured`).
- `packs/`: the card-language packs (names and rules text per language).
- `sets/names.json`: localized set names for the app's Home tab, refreshed
  every Monday by `.github/workflows/set-names.yml` from Wizards' product pages.
- `fx/`: `eurofxref-daily.xml`, the European Central Bank's daily exchange
  rates, unchanged. The app asks for it only when it cannot reach the ECB
  itself (its certificate's root is only on Android 15 and later).
- `home/`: `latest.json`, what the app's Home tab shows under "Coming up":
  the next set releases (with the names above) and the Secret Lair drops
  from a few weeks back to the newest announced, by sale day and drop, each
  with a Scryfall search link. Built on every deploy by
  `scripts/build-home.mjs` from Scryfall (sets, the Secret Lair cards) and
  MTGJSON's SLD.json (the drop names, MIT); never committed. Grouping and
  shape: `scripts/home-data.mjs`, checked by `scripts/home-data-check.mjs`.
  Nothing is read from Wizards' Secret Lair store; the app only links to it.
- `sealed/`: what is inside sealed products, for the app's Sealed tab (formerly Packs):
  `index.json` (every set with a product the app can value, newest first,
  each with its products' short names, kinds, dates and TCGplayer ids, for
  the app's search over every set and its older products, by their place in
  the set file, and the file's content hash `h`, which the set file carries
  too, so the app can tell a copy from another build; ~55 KB gzipped) and `sets/set-<CODE>.json` (a set's products as a tree of parts: cards, packs
  of a booster type, deck lists and other products; every booster type's
  slot layouts with each sheet's cards and weights; the deck lists), all by
  Scryfall id. Built from MTGJSON (MIT: SetList.json, the booster tables,
  the card and token identifiers) by `scripts/build-sealed.mjs`, the pure
  part and format in `scripts/sealed-data.mjs`, checked by
  `scripts/sealed-data-check.mjs`. No prices and no build time, so the
  files change only when MTGJSON's data does: `.github/workflows/sealed.yml`
  rebuilds them daily (07:41 UTC) and commits them only when they changed,
  then publishes the site. A product is listed only when every part of it
  can be valued (its booster types' odds are in MTGJSON, its cards resolve
  to Scryfall ids); online redemptions and Arena's boosters never are.
  `prices.json` beside them (never committed) is the sealed products' own
  prices for every year's products (`since` is the first day of the last
  three years, which the app calls current), in each market the app
  prices in: `usd`, TCGplayer's Market by TCGplayer product id, from
  tcgcsv's group files, and `eur`, Cardmarket's trend by Cardmarket
  product id (the figure Scryfall's card prices in euros are), from
  Cardmarket's public daily price guide. Built in every deploy by
  `scripts/build-sealed-prices.mjs`, which keeps the live file's prices
  for a market that has not published since (tcgcsv's last-updated.txt,
  the guide's ETag). Of tcgcsv's ~300 groups, the current sets' (~50) are
  asked each publish and an older set's one day in seven, or when it was
  not asked for over eight days (`refreshed` in the file); a first run asks
  them all once. `SEALED_MAX_GROUPS=5` caps the groups asked, for a run by
  hand. Products in another language (War of the Spark's
  Japanese boosters, Renaissance's German ones) are left out: their cards
  are the set's own in that language, and the app has only English
  prices; a Secret Lair drop in Japanese stays (its own printings).
- `precons/` (2026-12-18): every paper preconstructed deck, for the app's
  Precons browser in Decks: Commander, theme, intro, duel, Jumpstart,
  Secret Lair and the rest of MTGJSON's deck types, but not MTGO's or
  Arena's decks or the five that hold only tokens. `index.json` (~300 KB,
  ~60 KB gzipped) lists `sets` as `[code, name, released, decks, h]` and
  one `decks` row per deck, `[id, set, name, type, date, commanders,
  identity, count]`: the id is the sealed files' deck key `SET/Deck name`,
  the type MTGJSON's, the commanders Scryfall ids (two for partners), the
  identity WUBRG letters (the commanders', else the main deck's), the
  count the commander and main deck cards. `sets/set-<CODE>.json` (~3 MB
  in all, Secret Lair's the largest at ~290 KB) holds each deck's boards,
  `commander`, `mainBoard`, `sideBoard`, `planes`, `schemes`,
  `displayCommander` and `tokens`, as `[scryfall id, count, finish]`
  (0 nonfoil, 1 foil, 2 etched), and `sealed`, the ids of the sealed
  products that hold it, only those the sealed set files carry (a
  Japanese Duel Deck box the sealed build leaves out is not named). Each
  file's head carries MTGJSON's notice, `credit`, `credit_url` and
  `license` (MIT asks for it with every copy). Built by `scripts/build-sealed.mjs` beside
  sealed/ from the same MTGJSON files (MIT) and csv/cards.csv's color
  identity; the pure part and format are `scripts/precon-data.mjs`, checked by
  `scripts/precon-data-check.mjs` on `scripts/fixtures/precons/`.
  Committed by sealed.yml on sealed/'s rule: each file's `updated` is
  MTGJSON's date of the build that last changed it and `h` its content
  hash, so the files change only when MTGJSON's decks do. A failed precon
  build (csv/cards.csv is read up to three times in all when its
  download breaks off) only warns and keeps the committed files.
- `hareruya/`: what cards and sealed products sell for at Hareruya
  (晴れる屋, hareruyamtg.com, Japan's largest Magic retailer), in yen, for
  the app's users in Japan. `cards.json` holds one row per Scryfall
  printing Hareruya sells, `[scryfall id, ja, ja_foil, ja_etched, en,
  en_foil, en_etched, product]`: the Japanese-language and the
  English-language copies of the same printing, NM, the cheapest in
  stock (else the cheapest listed), and the Hareruya product id, whose
  page is `https://www.hareruyamtg.com/ja/products/detail/<product>`.
  `sealed.json` holds the sealed products' prices by the app's product id
  (the sealed set files' `id`), under `ja` and `en`, each `[price,
  product, in stock]` (1 in stock, 0 sold out; the app leaves a sold-out
  product out of its best-value strip). `report.json` says what did not match and why. Built by
  `scripts/build-hareruya.mjs` from Hareruya's own product search (JSON,
  one document per SKU, read set by set with one request every 0.4 s,
  ~600 a run) and Scryfall's bulk data (the set code and collector number
  in a product's name name the printing; the pure parsing and matching is
  `scripts/hareruya-data.mjs`, checked by `scripts/hareruya-data-check.mjs`).
  Three promo families are filed under no set of their own and match by
  their one foil printing of the name across Scryfall's sets of the
  family (`matchPromoFamily`): the Planeswalker Championship / Players'
  Showcase promos (`pwcs`; Hareruya's "(PWCS)", "(PWFM)" or
  "(プレインズウォーカー・シリーズ)" under [流星マーク]), the judge gifts
  (`jgp`, `g99` to `p23`; the code [ジャッジ褒賞] or a "(ジャッジ褒賞)"
  note, whose "2007年版" picks the year's set) and the Friday Night Magic
  promos (2026-12-07: `fnm`, `f01` to `f18`, and from 2018 to 2019 the
  printings Scryfall labels FNM in `pdom`, `pm19`, `pgrn`, `prna` and
  `pwar`; a "(FNM)" note under [DCIマーク], [流星マーク], [6ED-P],
  [DOM-P] and so on, whose "2016年度版" or "2013年版" picks the year's
  set). A card with two printings in a family and no year (Goblin
  Warchief, FNM 2006 and 2016) matches nothing, and so does a listing
  that is not foil (FNM 2012's Human // Wolf token, the one non-foil FNM
  promo). A double-sided token matches only the card both its sides name.
  Hareruya is read once a day: the prices workflow builds only when the
  live `cards.json` is over 20 hours old (or its `hareruya` input is
  ticked) and republishes the live files otherwise. Never committed. By
  hand, with every answer kept on disk for tuning the parser:
  `HARERUYA_FORCE=true node scripts/build-hareruya.mjs --dir _site/hareruya --raw-dir /tmp/hareruya --no-live`.
- `bigweb/`: the same three files for Bigweb (BIG MAGIC, bigweb.co.jp),
  the second Japanese shop (2026-10-10), shaped exactly as `hareruya/`'s
  with `"source": "bigweb"`; a card's page is
  `https://www.bigweb.co.jp/ja/products/mtg/cardViewer/<product>`. Built by
  `scripts/build-bigweb.mjs` from Bigweb's own product API
  (api.bigweb.co.jp, JSON, 100 listings a page: the set list once, every
  set whose code names a Scryfall set page by page, and the promo sets
  pJGP (judge gifts), Promos (of which only the listings whose comment
  names PWCS, PWFM or PWS, the `pwcs` promos, are matched) and pFNM (the
  `fnm` promos, since 2026-12-07; a year in the comment, "2006年度版" or
  "FNM2007", picks the year's set; about four requests), the sealed
  goods whole; one request every 0.4 s, ~2,800 a run). A variant printing's
  listing carries its collector number ("(363"), a plain one matches by
  name within the set, a double-sided token by both names; the parsing
  and matching is `scripts/bigweb-data.mjs`, checked by
  `scripts/bigweb-data-check.mjs`. Sealed: boosters and bundles by kind,
  decks and kits only when the name has Latin words. Read once a day on
  the same rule as Hareruya (its `bigweb` input forces a read). By hand:
  `BIGWEB_FORCE=true node scripts/build-bigweb.mjs --dir _site/bigweb --raw-dir /tmp/bigweb --no-live [--max-sets 6]`.
- `market/sealed.json`: what the current sealed products (the boosters,
  boxes and bundles of the sets in the Packs tab's window) sell for at
  Rakuten Ichiba and Yahoo! Shopping, in yen, through each one's official
  item-search API (2026-10-10): `sources.rakuten` and `sources.yahoo`,
  each `ja` and `en` maps of the app's product id to `[price, url,
  seller]`, the cheapest offer in stock whose title confirms the set, the
  kind, the unit, the language and the pack count
  (`scripts/marketplace-data.mjs`, checked by
  `scripts/marketplace-data-check.mjs`). Built by
  `scripts/build-marketplaces.mjs`, one search per product and language
  (a few hundred a run; Rakuten at most every 1.5 s, Yahoo every second),
  on the same 20-hour rule (the `market` input forces a run). Needs the
  repository secrets RAKUTEN_APP_ID and RAKUTEN_ACCESS_KEY (a Rakuten
  Developers application's ID and access key: Rakuten's API moved to
  openapi.rakuten.co.jp in February 2026 and the old host stopped on
  2026-05-14; the application is registered as a Web application allowed
  `stacksmith-app.pages.dev`, and the reader names the site as Referer
  and Origin, since the backend type wants fixed addresses the runners do
  not have; Rakuten's applications expire after a year and are extended
  with the dashboard's button), RAKUTEN_AFFILIATE_ID (optional: with it
  Rakuten's links are affiliate links) and YAHOO_CLIENT_ID (a Yahoo! JAPAN
  Developer Network client ID; itemSearch V3 needs no approval); a
  service without its keys is skipped. Refused keys (a 401 or 403, or a
  400 naming them) stop the run with one error line and publish nothing,
  so the live file stays; a 404 is "nothing found". Both services require
  their credit wherever the prices are shown ("Supported by Rakuten
  Developers" with a link; "Web Services by Yahoo! JAPAN" with a link),
  which the app carries. Not yet run with keys: the first keyed run is
  the live test.
- `japan/`: the app's "Japan" price source (2026-10-10, the owner: the
  cheapest in stock across the shops, the Buy link to whichever has it):
  `cards.json` and `sealed.json` merged from `hareruya/` and `bigweb/` by
  `scripts/build-japan.mjs` (no requests: what the run just built or
  republished) through `scripts/japan-data.mjs`, checked by
  `scripts/japan-data-check.mjs`. Per printing each cell is the cheapest
  IN-STOCK price across the shops, else the cheapest listed, and the row
  ends `[..., product, shop, stock]`: the shop ("hareruya" or "bigweb")
  whose product id that is, the shop of the cheapest in-stock cell, and
  the in-stock bitmask (the shops' own files carry the same mask as their
  ninth cell), then `[usd, usd_foil, usd_etched, eur, eur_foil]`, the
  day's TCGplayer Market dollars and Cardmarket trend euros from the daily
  price file (so a phone on the Japan source prices its English and
  European-language copies without that file). Sealed cells are
  `[price, product, in stock, shop]`.
- `prices/`: the day's prices for every paper printing, built from
  Scryfall's bulk data by `scripts/build-prices.mjs` in the daily deploy and
  never committed: TCGplayer Market in dollars and Cardmarket's trend in
  euros from Scryfall, and (since 2026-10-09) Cardmarket's cheapest listing
  and 30-day average from its public price guide, by the card's
  cardmarket_id, for the app's Cardmarket Low and Average levels. `version.json` names the current version's full file and
  the change file from the version before (the rows that differ, about
  half the size), which is what a phone holding yesterday's prices
  downloads; `latest.json` is the full file again for older app builds.
  The layout and its check: `scripts/price-changes.mjs`,
  `scripts/price-changes-check.mjs`. Only the morning run makes a new
  version (10:20 UTC; 14:20 is a catch-up that builds only if the morning
  run failed); a push or the set names' run publishes the live one again,
  so the change file always starts from what phones took the day before.
  `.github/workflows/keepalive.yml` commits a date weekly when nothing was
  committed for 40 days: GitHub turns a public repo's schedules off after
  60 days without a commit.
  The site's address is `SITE_URL` in the workflow (the app's
  `lib/site.ts` holds the same).
- `history/`, `listings/`, `history/jp/` (2026-12-18): the app's card page
  (30-day trend, chart, shop copies), one small file per set, lowercase
  Scryfall code. Built in every prices.yml run, never committed; each
  build reads yesterday back from the live site, and a failed build (or
  publish-now.yml) publishes the live files again; the listings and the
  yen history also from the last good copy prices.yml keeps in the
  Actions cache (`_keep/`), and with neither a folder is left out of that
  deploy with a warning, never stopping it. `history/` files carry
  MTGJSON's notice (`credit`, `credit_url`, `license`). `history/sets/<set>.json`:
  every paper printing's daily retail prices over MTGJSON's last 90 days
  in cents, `tcg`/`tcg_foil`/`tcg_etched` (TCGplayer, USD), `cm`/`cm_foil`
  (Cardmarket, EUR), `ck`/`ck_foil` (Card Kingdom, USD), rows `[scryfall
  id, cell x7]`, a cell `[first date's position, value, change or
  null...]`; ~95 MB in ~690 files (largest ~3.4 MB, ~0.4 MB brotli). From
  MTGJSON's AllPrices.json.gz (MIT), rebuilt when its version moves
  (`scripts/build-history.mjs`). `listings/sets/<set>.json`: every copy
  Hareruya and Bigweb list, `[shop, lang, cond, finish, price, stock,
  product, prev]` in yen (stock in/out at Hareruya, a count at Bigweb;
  `prev` the price at the shop's previous read; Hareruya NM only), from
  the documents the shop builds already read (`scripts/build-listings.mjs`,
  no requests of its own); ~25 MB in ~610 files (estimated). `history/jp/<set>.json`:
  the cheapest in-stock yen per printing and language over 90 days, one
  point a day from japan/cards.json (`scripts/build-jp-history.mjs`);
  ~7 MB at a day, ~47 MB at 90 (estimated); it lives only on the site and
  in the Actions cache (to start it over, delete the `jp-history-` caches
  too). Each folder has an `index.json`;
  pure parts `history-data`, `listings-data`, `jp-history-data`, checked
  by their `*-check.mjs` on `scripts/fixtures/history-listings/`.
- `shops/` (2026-12-18): game stores, for the app's store pages.
  `shops/latest.json` (~1.1 MB, ~4,100 stores): name, kind, place,
  address, nearest station (Japan), links (a curated store's own events
  page in `events_url`; Hareruya's is its calendar, a link only: its
  terms forbid republishing its site's content, so its events are never
  read), hours per weekday in minutes in the store's own time zone, the
  raw `opening_hours`; rows are arrays in `fields` order. Weekly
  (`.github/workflows/shops.yml`, Mondays 06:17 UTC), committed when a
  store changed, as sealed/ is. From one Overpass query of OpenStreetMap
  (overpass.private.coffee, else maps.vk.com; never overpass-api.de, whose
  policy excludes commercial apps; ODbL 1.0, credit in the file) and the
  hand-checked `data/shops-curated.json`, which wins over OSM (its schema:
  `validateCurated` in `scripts/shops-data.mjs`; a store OSM also has is
  named by `osm` and placed by OSM; the others' `lat`/`lon` are OSM data
  found once through Nominatim on 2026-12-18 by
  `scripts/geocode-curated.mjs`, in no workflow, each with its `pos_src`,
  `nominatim:<osm type>/<id>:<house|block|neighbourhood>`, not published;
  never from the Google maps the stores' pages embed); time zones from
  timezone-boundary-builder (ODbL), countries from IANA's zone.tab (public
  domain). Japan lists only curated stores, checked by hand for Magic (the
  owner, 2026-12-24; CHECKED_COUNTRIES); `mtg_stock` says "new" (sealed only)
  or "all" (singles too) when the store does. Pure part `shops-data`, checked by `shops-data-check` on
  `scripts/fixtures/shops/` and on the curated file itself.

### Reviewing suggested game stores

The app sends only the public business fields to `POST /api/store-request`.
This uses the existing feedback inbox secrets. The inbox must be private.
An optional Resend notification links to the new issue. The app receives
a receipt only after GitHub accepts it. Store submissions never go to the
translation service.

Verify the details and correct the JSON in the issue if needed. A new
comment containing exactly `/approve-store` from the repository owner
triggers the private repository's `approve-store.yml`. Close without that
comment to decline. Approval validates the issue snapshot with
`scripts/approve-store.mjs` and updates both the curated source and the
current directory. The push triggers the existing Pages publication and
the normal weekly rebuild keeps the store. Free-form hours stay readable
without contributing to Open now. The app checks weekly or on a manual
refresh. Test locally with `node --test scripts/store-request-check.mjs`
and `node scripts/shops-data-check.mjs`. The tests use an in-memory inbox.

Both submission and approval validate the country and time zone together.
Regenerate `scripts/store-zones.mjs` using the app's `scripts/generate-store-zones.mjs`
with IANA's `zone.tab` as the first argument and the output file as the second.

### Reviewing local store events

Store suggestions can include an optional HTTPS `eventsUrl`. Approval keeps
the link in `events_url` for both the current directory and its weekly rebuild.
The service never reads the linked page.

`POST /api/event-request` uses the same private inbox and notification settings.
The app supplies a public `storeId`, `title`, local `date` (YYYY-MM-DD) and
`time` (HH:mm). The optional fields are `format`, `fee` and an HTTPS `website`.
The service looks up the venue and time zone in the deployed directory. A
receipt means the request reached the inbox. Check the event with the venue,
correct the fenced JSON if needed and comment exactly `/approve-event` as the
private repository owner to publish it. Close without that comment to decline.
The private repository needs `approve-event.yml` on its default branch and
the same `SITE_PUSH_TOKEN` used by the store approval workflow.

The approval job checks the current venue and date again, then writes the
reviewed public fields to `shops/events.json`. Replaying an approval leaves the
existing event intact. Both deployment workflows run `node scripts/event-feed.mjs`
to stage the directory and the calendar, excluding past local days and events
whose venues have left the directory. Remove a canceled event from the source
file to withdraw it at the next publication.
Run `node --test scripts/event-request-check.mjs scripts/store-request-check.mjs`
for local checks using mock inboxes.

### Official store schedules

The calendar workflow reads the public subscriptions linked by BIG MAGIC
Akihabara, Ikebukuro and Nagoya at 06:37 and 14:37 Japan time. It checks the
next 60 days for Magic events. A failed subscription keeps its previous
schedule for up to five days. No submitted website is fetched. Namba has no
public subscription in the directory, so its dated listings are checked
manually against the official Magic store listing in `data/verified-events.json`.
Do not infer a recurring series from individual listings.

Both deploys merge these schedules with approved events. A reviewed record
wins for the same venue, title, local date and start time. The private inbox
and the source file for approvals are unchanged. To check the importer, run
`npm ci --prefix scripts/calendar --ignore-scripts`, then
`node --test scripts/calendar/import-check.mjs`. To update the subscriptions
locally run `node scripts/calendar/import.mjs`, followed by
`node scripts/event-feed.mjs` to preview the published calendar in `_site/shops`.
