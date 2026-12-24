# shops-curated.json: where every value came from

`data/shops-curated.json` is the hand-checked starter list of Magic: The
Gathering stores in Japan for the app's Game stores screens: 78 stores,
all read on 2026-12-18 from each store's own website. Its rows follow
`validateCurated` in `scripts/shops-data.mjs` (as that file stood in the
working tree on 2026-12-18, not yet committed): only that function's keys,
and a key is left out when the store's page does not say. Nothing came from
memory, a third-party list or aggregator, OpenStreetMap or geocoding, except
the nine `osm` links and the positions (`lat`, `lon`, `pos_src`), both
from OpenStreetMap on 2026-12-18 (see `lat`, `lon`, `pos_src` and `osm`
below, and "Positions" after them).

Stores by chain: Hareruya 32, Yellow Submarine 19, Amenity Dream 14,
BIG MAGIC 4, Card Labo 4, Cardshop Nukenin 1, TokyoMTG 1, Cardshop
Serra 1, MTG SALON TOKYO 1, Hasuya 1.

## How the pages were read

- One request at a time, about 3 seconds apart, on 2026-12-18: 123 pages
  saved, one request each (curl following redirects); a few early tries
  that were saved over may add a handful more. Only store pages and store lists were
  read: no crawl of Hareruya's or BIGWEB's card pages. The requests carried
  a generic User-Agent, not the repo's `Stacksmith prices (...)` one.
- The pages were saved and read offline by small scripts, and a table of
  every store's name, address, phone, hours, seats, links and stations was
  printed and compared with the pages' text. Coordinates were only read off
  the page's map (and taken out of the file again on 2026-12-18: see `lat`,
  `lon`, `pos_src` below), then tested for distance between stores at the same or a
  neighbouring address, not checked against the
  store's real position.
- A web search was used only to find stores' official sites, never to fill
  a field.

## How each field was filled

- `id`: `<chain>-<store>`. Hareruya's use Hareruya's own page slug
  (`shop_<slug>`), so `hareruya-tctokyo` and `hareruya-tcosaka` for the
  Tournament Centers; the store's number on Hareruya's site (`shop=N`) is in
  its `website` and `events_url`. All 32 equal the slugs and store numbers
  of HARERUYA_SHOPS in scripts/shops-data.mjs, to which validateCurated
  holds each row (its `events_url` must be its own store's calendar).
  Hareruya's calendar also offers store numbers 2 (成田店) and 12 (TCG BAR
  飲める屋), both closed: HARERUYA_CLOSED, never a row here (see below).
- `name`: as the store's page writes it. Yellow Submarine's pages head a
  store by its branch name only ("なんば店") under the イエローサブマリン
  brand, so the name is the brand, a space and the branch. Card Labo's
  Okayama page heads the store "岡山西口店" under the カードラボ brand; the
  other Card Labo names are as their pages write them.
- `name_en`: Hareruya: "Hareruya " and the store's name on the English
  store list (the English store page heads Akihabara "Hareruya
  Akihabara"). TokyoMTG, Cardshop Serra and MTG SALON TOKYO: the Latin name
  the site itself uses. Left out elsewhere.
- `address`: the postcode with 〒 when the page gives one, then the address
  as written, building and floor included, spaces collapsed (the form
  `addressOf` uses for Japan). Amenity Dream and Hasuya give no postcode.
- `region`, `city`: read off the start of that address. `region` is left
  out where the address does not start with the prefecture (Hareruya
  Aomori, Yellow Submarine Magickers Fukuoka, Amenity Dream Kyoto); Hareruya
  Okayama's comes from its page's own lead line, which says 岡山県.
- `lat`, `lon`, `pos_src`: OpenStreetMap's positions only (ODbL 1.0, the
  licence of shops/latest.json), found through Nominatim on 2026-12-18
  (see "Positions" below); `pos_src` names the OSM object and how precisely
  it stands for the address. The lane had first read 66 stores'
  coordinates off the maps their pages embed (62 from the Google map's
  !3d/!2d, Card Labo's 4 from the map links on its store list, very likely
  Google's too); Google's terms do not let coordinates taken from its maps
  be republished in an ODbL file, and this file's own `note` rules Google
  Maps out, so the review of 2026-12-18 took all 66 out. The lane's values
  stay in its working detail file, outside the repo, and must not come
  back into this file. A store OpenStreetMap also has takes OSM's own
  position and nearest station through `osm` (below) and has no `lat`,
  `lon` here.
- `osm` (9 stores, 2026-12-18): the OpenStreetMap object that is the
  same store, so the build merges the two into one row (the curated values
  win; OSM gives the coordinates and the nearest station) instead of
  listing the store twice. Found in the build's Overpass answer of
  2026-12-18 (OSM data of 01:54 UTC) as the only object of that chain's
  name in that town, read on the object's own tags (OSM's `level` counts
  from 0 at street level in most Japanese mapping, but not always):
  `hareruya-kyoto` node/13770119481 "Hareruya" (level 5, the store's 6F);
  `hareruya-nipponbashi` node/13784643088 "Hareruya" (level 1, its 2F);
  `hareruya-hiroshima` node/13086996390 "晴れる屋" (floor 4, its 4F);
  `hareruya-takamatsu` way/913220628 "晴れる屋" branch 高松店 (the same
  postcode, and the store's own page as its website); `hareruya-fukuoka`
  node/13018959173 "晴れる屋" branch 福岡店 (level 6 for its 6F, so not
  the convention of the Kyoto and Nipponbashi nodes); `yellowsubmarine-namba`
  way/246413943 "Yellow Submarine Namba"; `yellowsubmarine-himeji`
  node/14475718263 "Yellow Submarine"; `bigmagic-namba` node/4328304117
  "BIGMAGIC" (level 0, its 1F). The weakest: `hareruya-utsunomiya`
  node/13715964538 "HARERUYA" has no address tags and level 3 for a store
  on 2階; it rests on the name and on being the only Hareruya in
  Utsunomiya, about 270 m from where the store's page put it. Worth a look
  on OSM. The six Hareruya rows were matched by the build before (by name
  near the Google coordinates); the last three were listed twice. No other
  OSM object of these chains sits in a curated store's town (OSM's Card
  Labo objects are other branches). A store OSM adds later is listed twice
  until its row gets `osm`.
- `tz`: Asia/Tokyo for every row.
- `station`: the first station the store names, as written ("JR 高田馬場駅",
  "秋葉原駅"; the build's own example writes a bare "秋葉原"). The other
  stations and the walking directions are in `note`. Left out where the
  page names none (most Yellow Submarine, Amenity Dream and BIG MAGIC pages
  give no station); such a row with a position gets the nearest OSM station
  within 1 km in the build, measured from that position, so its metres are
  only as good as the position (mostly a chome's centre).
- `opening_hours`: written in the build's opening_hours forms from the
  store's own hours text; `parseOpeningHours` gives back exactly the week
  read from the text for all 77 stores with hours. Weekday lines
  (平日, 土日祝, 月～木, 全日 and so on) became day rules; `PH` only where the
  text names holidays (祝, 祝日) or every day (全日); closed days (定休日)
  became `off`. The store's exact words are in `note`. Where the text
  says more than the forms can hold:
  - Hareruya stores with a closed weekday say "※祝祭日は変更あり" (holidays
    may differ); holidays carry the 土日祝 hours.
  - BIG MAGIC 名古屋店: closed Tuesdays, and "2025年5月9日より当面の間、毎週
    木曜日を臨時休業" (closed Thursdays for now); both are `off`.
  - BIG MAGIC なんば店: a holiday that falls on a Friday opens 13:00 to
    21:00; the file has the usual holiday hours.
  - Cardshop Serra closes at 21:00 on Fridays only when a tournament is
    held; the file has 20:00.
  - TokyoMTG: further closures happen ("別途臨時休業有り"), and the play
    space opens later (weekdays 15:00) than the store; both in `note`.
  - Yellow Submarine's buying-counter hours (買取受付) are left out; the
    store hours are used. Some of its stores close with their building
    (宇都宮店, 札幌GAME SHOP, 千葉ゲームショップ), マジッカーズ福岡店 has
    irregular closures (不定休) and 三宮店 closes on 1 January only.
  - MTG SALON TOKYO gives no hours, so it has none.
- `phone`: as written. Hareruya トーナメントセンター東京: the main line
  (代表), not the mail-order one. Yellow Submarine 秋葉原本店★ミント,
  立川店 and 大宮本店・プレイソフト宮原店 list a number per floor; the file
  has the card game floor's. Cardshop Serra's comes from its web shop's
  footer, beside the same 大手町5-7-5 address (labelled as the address for
  posted buy-ins).
- `seats`: when the page gives one number of play seats. Hareruya's store
  page wins over its store list where they differ (横浜店: 58 on the store
  page, 60 on the list). Yellow Submarine なんば店 16 ("4卓/16席（最大6卓/
  24席）"), 広島店 24 ("最大36席（常設24席）"), 札幌GAME SHOP 26 (the card
  game room; the board game room's 16 seats are separate); Card Labo 小倉店
  56 ("最大56席"); Amenity Dream 蒲田店 72 (20 of them VIP); BIG MAGIC なんば店
  60. Left out, with the words in `note` where there are words: Card Labo
  名古屋駅前店 ("100席以上"), Amenity Dream 秋葉原店 ("5階：24席、7階：128席"),
  Cardshop Serra ("無料デュエルスペース"), and the stores that give no count.
- `website`: the store's own page; `source_url`: the page read for the row
  (the same page, except for Cardshop Serra, whose store details are on its
  operator's site).
- `x`, `instagram`: the links on the store's page. Cardshop Serra's
  Instagram is the account its web shop links (eiho_kato).
- `events_url`: Hareruya's event calendar for the store
  (`/ja/events/?shop=N`), Amenity Dream's tournament list for the store
  (`/matches/?shop=N`), the schedule section of each BIG MAGIC store page,
  TokyoMTG's event calendar and MTG SALON's events site. Each is a link
  only: nothing on those pages is read or copied (Hareruya's site terms
  forbid republishing its content without permission; owner, 2026-12-18).
- `formats`: only MTG SALON TOKYO names formats (統率者戦, スタンダード,
  レガシー).
- `entrance`: only where the page says how to find the store: MTG SALON
  TOKYO (third floor, by the stairs) and Amenity Dream 秋葉原店 (MTG is on
  the 6th floor).
- `note`: the store's own words that have no column (hours and closed
  days as written, seats in words, all the stations named, directions,
  "ＭＴＧ（パックのみ）" for Yellow Submarine 横浜西口店). Not published.
- `osm`: see `lat`, `lon`, `pos_src` and `osm` above. A row with a position
  is also matched by the build to an OSM object of its name within 300 m
  (NEAR_M); on 2026-12-18 that matched nothing beyond the nine `osm` rows.

## Positions: the Nominatim lookup of 2026-12-18

- Done once by `scripts/geocode-curated.mjs`, by hand, not in any
  workflow: the positions are committed here. Rows with `osm` (9) were not
  looked up; the other 69 were.
- Nominatim's usage policy (https://operations.osmfoundation.org/policies/nominatim/,
  read 2026-12-18) was followed: one request at a time from one machine,
  at least 1.1 s from an answer to the next request (the shortest gap was
  1.3 s), a User-Agent naming the application
  (`stacksmith-site-shops/1.0 (+https://stacksmith-app.pages.dev)`), no
  e-mail address or personal data in any request, every answer kept and
  reused, so no query went twice: 122 requests, 122 different queries,
  03:07 to 03:13 UTC. A small one-time job; the data is OSM's, credited in
  the published file.
- The answers are kept in `data/shops-curated.nominatim/`, next to this
  file and the script's default `--cache`: one `<id>.json` a looked-up
  row, holding every answer its lookup read (an answer first asked for
  another row at the same address is copied in, with the time it was
  asked), so each row's file is the record of where its position came
  from. They are Nominatim's answers as received, OpenStreetMap data under
  the ODbL 1.0 (each result carries its licence line). No workflow copies
  `data/` to the site. The run first kept them in a temporary folder
  outside the repo; the review of 2026-12-18 moved them here so the record
  and the "never ask twice" rule outlive it. `scripts/shops-data-check.mjs`
  checks every `pos_src` against its row's own file: the object is there,
  the row's `lat`/`lon` are its position, and today's rules still accept it
  at that precision.
- The query (`/search`, format=jsonv2, countrycodes=jp, addressdetails=1,
  limit=3, accept-language=ja): the row's address without the postcode,
  the building and the floor (`北海道札幌市中央区南二条西2-11`); only when
  that gave nothing acceptable, or only the town, the prefecture, city,
  town and chome alone (`北海道札幌市中央区南2条西2丁目`).
- A result was taken only when its address has the row's prefecture (by
  name, or its code JP-01 to JP-47: Tokyo's results name none) and the
  row's city and ward, and confirms part of the row's address below them:
  `house` (the building the address names, or its block and house number),
  `block` (in the row's chome: the chome itself or something mapped inside
  it) or `neighbourhood` (in the row's town). A ward, city or prefecture
  centre, something in another town or in another chome of the row's town,
  and a road drawn as a line were refused; a feature's own name never
  counted as its town. A feature (not a chome, town or boundary) whose
  address names a road is refused too, unless its own building name or
  house number makes it `house`: Nominatim gives a building or point of
  interest its parent street's places, and a street can cross several
  chomes, so the chome in its address does not say where it lies (added in
  the review of 2026-12-18, see 新潟 and 町田 below). Of three results, the
  most precise was kept, at equal precision the chome or town itself before
  something inside it. A row naming a station is refused when more than
  2 km from the nearest OSM station of that name in the build's Overpass
  answer (which has only the stations within 1 km of an OSM store; a
  namesake more than 20 km off does not count): 9 positions were measured
  this way (112 to 435 m, the farthest 晴れる屋 吉祥寺店), none refused; 14
  named a station the answer does not have.
- Placed: 56 of 69. 2 `house`, each on the store's own building
  (晴れる屋 札幌店 on 札幌NSビル, イエローサブマリン 広島店 on 吉岡ビル), 49
  `block`, 5 `neighbourhood` (晴れる屋 名古屋店 and カードラボ 名古屋駅前店 at
  椿町, カードラボ岡山西口店 at 駅元町, 東京MTG at 神田岩本町, イエローサブマリン
  宇都宮店 at 曲師町). Most positions are a chome's centre, so stores in one
  chome share a point (the four Akihabara stores at 外神田一丁目, the three
  Ikebukuro stores at 東池袋一丁目, and eight pairs). Five `block` rows
  stand on something mapped in their chome whose address names no road,
  OSM having no point for the chome itself: 晴れる屋 千葉店 and イエローサブマリン
  千葉ゲームショップ (a traffic signal named after the 富士見二丁目 crossing),
  the two Yokohama stores (a police box with its own number in 南幸一丁目)
  and アメニティードリーム 札幌店 (a restaurant in 南3条西3).
- Stores in one building do not always share a point. ハスヤ (Hasuya) is
  on 難波中二丁目's centre, 186 m from the OSM point of 晴れる屋 日本橋店 in
  the same 高砂ビル (難波中2-2-15), and イエローサブマリン 宇都宮店 is on
  曲師町's point, 66 m from 晴れる屋 宇都宮店's in the same 宇都宮フェスタ.
  Nominatim offered nothing finer for either address (Hasuya's second
  query found the chome and a traffic signal on 蔵前通, a street's places),
  and a row cannot take another store's OSM object (`osm` names the store
  itself, and the build gives an object to one row only), so both stay as
  found. Sharing a building's point between rows would need a new kind of
  `pos_src`: the owner's call.
- No position (OSM did not know the address or confirmed nothing below
  the city): `hareruya-sendai`, `hareruya-machida`, `hareruya-kawasaki`,
  `hareruya-niigata`, `hareruya-nagano`, `hareruya-shizuoka`,
  `hareruya-sannomiya`, `cardlabo-hakata-marui` (OSM has its building as
  "Kitte Hakata", which the address's "KITTE博多" does not match as text),
  `yellowsubmarine-fukuoka` (its results lay in other chomes of 天神),
  `yellowsubmarine-sannomiya`, `yellowsubmarine-kyoto`,
  `yellowsubmarine-omiya`, `amenitydream-kyoto`. They stay as before: no
  distance, no map pin. 晴れる屋 新潟店 and 町田店 had positions until the
  review of 2026-12-18 took them out under the street rule above: each was
  a building or office whose `笹口一丁目` or `中町一丁目` came with its street
  (都市計画道路新潟駅東線, 町田街道). 新潟's lay 1.3 km from 新潟駅, the
  station the store names, and about 1.4 km from that street's ways by the
  station. 町田's may well be in 中町一丁目, but nothing in the answer showed
  it.
- For a new store: name its OSM object in `osm`, or run
  `node scripts/geocode-curated.mjs --osm-json <the build's saved Overpass answer>`
  (it fills only rows without `lat`/`lon`, keeps every answer in
  `data/shops-curated.nominatim/`, and `--dry-run` shows the queries
  first). Never type a position in from a map: `validateCurated` refuses
  `lat`/`lon` without `pos_src`.

## Which stores, and how open stores were checked

- **Hareruya** (晴れる屋): the store list https://www.hareruyamtg.com/ja/user_data/store_menu (and /en/user_data/store_menu for name_en). Every store the list
  shows that sells MTG, 32 in all, each with its store page (and, for 19 of them, its access
  page). Left out: 成田店, whose
  block in the list's HTML is commented out with the note "閉店につき非表示化"
  (hidden because closed); TCG BAR 飲める屋, whose page says it closed on
  2024/2/18; ハレツー (Pokémon) and ハレスリー (Duel Masters).
- **BIG MAGIC**: the store list https://mtg.bigweb.co.jp/shop/ and its four
  store pages. bigmagic.net sends visitors to event.bigweb.co.jp, which
  answered with a maintenance page (403) on 2026-12-18. **BIGWEB** has no
  stores of its own: its list is titled "BIG MAGIC 店舗一覧＆オンラインショップ
  BIGWEB", and BIG MAGIC's stores are its stores.
- **Cardshop Nukenin** (カードショップ抜忍, "Batsunin" in the brief; the
  store's own domain and X handle read it "nukenin"):
  https://nukeninmtg.com/help/about, one store (MTG only). Its page gives no closed days.
- **TokyoMTG** (東京MTG): https://tokyomtg.com/content.html?p=storeintro, one
  store (Iwamotocho, near Akihabara). Its English page served the Japanese
  text.
- **Cardshop Serra** (カードショップセラ): one store, in Numazu (Shizuoka). The
  store's address, hours and duel space are on its operator's page
  https://www.eiho-co-ltd.com/, which the web shop links as ショップ紹介.
- **Yellow Submarine** (イエローサブマリン): the store list on
  https://yellowsubmarine.co.jp/ and each store's page. Kept: the 19 stores
  whose page lists MTG. Left out because their page does not list MTG:
  川崎店, 溝口店, なんば本店, 秋葉原RPGショップ, 新宿店; 千葉店 is in the
  list's hobby section (models, toys, figures).
- **Card Labo** (カードラボ): the store list https://www.c-labo.jp/shop/ and
  its own MTG filter (https://www.c-labo.jp/wordpress/wp-content/themes/c-labo/api/shopSearch.php
  with MTG chosen), which returned four stores and the online shop; the
  four stores' pages were read.
- **Amenity Dream** (アメニティードリーム): the store list
  https://amenitydream.co.jp/shop/ and all 14 store pages; every one lists MTG.
- **MTG SALON TOKYO**: https://mtgsalon.com/pages/mtg-salon-tokyo-shinjuku;
  the site says the Shinjuku store is open while it is renovated.
- **Hasuya** (蓮屋, MTG and Flesh and Blood): https://hasuya.jp/user_data/shop.

A store is in the file only when its chain's current list or its own page
shows it as an open store on 2026-12-18.

## Not included

- ENNDAL GAMES and ゲームショップとど (Tokyo): no website of their own was
  found, so nothing could be read from a source the rules allow.
- No MTG store with its own site was found in Jimbocho.
- Other independent stores are left for a later pass; the brief's other
  cities are covered by the chains above (Osaka, Nagoya, Yokohama, Kyoto,
  Fukuoka, Sapporo, Sendai).

## Every store's pages

| id | name | page read (source_url) | also read | checked |
|---|---|---|---|---|
| `hareruya-sapporo` | 晴れる屋 札幌店 | https://www.hareruyamtg.com/ja/user_data/shop_sapporo?shop=4 | store list; access page https://www.hareruyamtg.com/ja/user_data/sapporo_access | 2026-12-18 |
| `hareruya-aomori` | 晴れる屋 青森店 | https://www.hareruyamtg.com/ja/user_data/shop_aomori?shop=34 | store list; access page https://www.hareruyamtg.com/ja/user_data/aomori_access | 2026-12-18 |
| `hareruya-sendai` | 晴れる屋 仙台店 | https://www.hareruyamtg.com/ja/user_data/shop_sendai?shop=9 | store list; access page https://www.hareruyamtg.com/ja/user_data/sendai_access | 2026-12-18 |
| `hareruya-koriyama` | 晴れる屋 郡山店 | https://www.hareruyamtg.com/ja/user_data/shop_koriyama?shop=16 | store list; access page https://www.hareruyamtg.com/ja/user_data/koriyama_access | 2026-12-18 |
| `hareruya-tctokyo` | 晴れる屋 トーナメントセンター東京 | https://www.hareruyamtg.com/ja/user_data/shop_tctokyo?shop=1 | store list; access page https://www.hareruyamtg.com/ja/user_data/tc_access | 2026-12-18 |
| `hareruya-mito` | 晴れる屋 水戸店 | https://www.hareruyamtg.com/ja/user_data/shop_mito?shop=22 | store list | 2026-12-18 |
| `hareruya-utsunomiya` | 晴れる屋 宇都宮店 | https://www.hareruyamtg.com/ja/user_data/shop_utsunomiya?shop=14 | store list; access page https://www.hareruyamtg.com/ja/user_data/utsunomiya_access | 2026-12-18 |
| `hareruya-takasaki` | 晴れる屋 高崎店 | https://www.hareruyamtg.com/ja/user_data/shop_takasaki?shop=28 | store list; access page https://www.hareruyamtg.com/ja/user_data/takasaki_access | 2026-12-18 |
| `hareruya-chiba` | 晴れる屋 千葉店 | https://www.hareruyamtg.com/ja/user_data/shop_chiba?shop=26 | store list | 2026-12-18 |
| `hareruya-omiya` | 晴れる屋 大宮店 | https://www.hareruyamtg.com/ja/user_data/shop_omiya?shop=13 | store list | 2026-12-18 |
| `hareruya-shibuya` | 晴れる屋 渋谷店 | https://www.hareruyamtg.com/ja/user_data/shop_shibuya?shop=27 | store list | 2026-12-18 |
| `hareruya-akihabara` | 晴れる屋 秋葉原店 | https://www.hareruyamtg.com/ja/user_data/shop_akihabara?shop=8 | store list | 2026-12-18 |
| `hareruya-kichijoji` | 晴れる屋 吉祥寺店 | https://www.hareruyamtg.com/ja/user_data/shop_kichijoji?shop=17 | store list; access page https://www.hareruyamtg.com/ja/user_data/kichijoji_access | 2026-12-18 |
| `hareruya-machida` | 晴れる屋 町田店 | https://www.hareruyamtg.com/ja/user_data/shop_machida?shop=30 | store list | 2026-12-18 |
| `hareruya-kawasaki` | 晴れる屋 川崎店 | https://www.hareruyamtg.com/ja/user_data/shop_kawasaki?shop=21 | store list | 2026-12-18 |
| `hareruya-yokohama` | 晴れる屋 横浜店 | https://www.hareruyamtg.com/ja/user_data/shop_yokohama?shop=10 | store list; access page https://www.hareruyamtg.com/ja/user_data/yokohama_access | 2026-12-18 |
| `hareruya-niigata` | 晴れる屋 新潟店 | https://www.hareruyamtg.com/ja/user_data/shop_niigata?shop=24 | store list; access page https://www.hareruyamtg.com/ja/user_data/niigata_access | 2026-12-18 |
| `hareruya-kanazawa` | 晴れる屋 金沢店 | https://www.hareruyamtg.com/ja/user_data/shop_kanazawa?shop=25 | store list; access page https://www.hareruyamtg.com/ja/user_data/kanazawa_access | 2026-12-18 |
| `hareruya-nagano` | 晴れる屋 長野店 | https://www.hareruyamtg.com/ja/user_data/shop_nagano?shop=31 | store list; access page https://www.hareruyamtg.com/ja/user_data/nagano_access | 2026-12-18 |
| `hareruya-kofu` | 晴れる屋 甲府店 | https://www.hareruyamtg.com/ja/user_data/shop_kofu?shop=20 | store list | 2026-12-18 |
| `hareruya-shizuoka` | 晴れる屋 静岡店 | https://www.hareruyamtg.com/ja/user_data/shop_shizuoka?shop=7 | store list; access page https://www.hareruyamtg.com/ja/user_data/shizuoka_access | 2026-12-18 |
| `hareruya-nagoya` | 晴れる屋 名古屋店 | https://www.hareruyamtg.com/ja/user_data/shop_nagoya?shop=6 | store list | 2026-12-18 |
| `hareruya-osu` | 晴れる屋 大須店 | https://www.hareruyamtg.com/ja/user_data/shop_osu?shop=18 | store list | 2026-12-18 |
| `hareruya-yokkaichi` | 晴れる屋 四日市店 | https://www.hareruyamtg.com/ja/user_data/shop_yokkaichi?shop=33 | store list; access page https://www.hareruyamtg.com/ja/user_data/yokkaichi_access | 2026-12-18 |
| `hareruya-tcosaka` | 晴れる屋 トーナメントセンター大阪 | https://www.hareruyamtg.com/ja/user_data/shop_tcosaka?shop=5 | store list; access page https://www.hareruyamtg.com/ja/user_data/osaka_access | 2026-12-18 |
| `hareruya-kyoto` | 晴れる屋 京都店 | https://www.hareruyamtg.com/ja/user_data/shop_kyoto?shop=29 | store list | 2026-12-18 |
| `hareruya-nipponbashi` | 晴れる屋 日本橋店 | https://www.hareruyamtg.com/ja/user_data/shop_nipponbashi?shop=23 | store list | 2026-12-18 |
| `hareruya-sannomiya` | 晴れる屋 三宮店 | https://www.hareruyamtg.com/ja/user_data/shop_sannomiya?shop=19 | store list | 2026-12-18 |
| `hareruya-okayama` | 晴れる屋 岡山店 | https://www.hareruyamtg.com/ja/user_data/shop_okayama?shop=32 | store list; access page https://www.hareruyamtg.com/ja/user_data/okayama_access | 2026-12-18 |
| `hareruya-hiroshima` | 晴れる屋 広島店 | https://www.hareruyamtg.com/ja/user_data/shop_hiroshima?shop=15 | store list; access page https://www.hareruyamtg.com/ja/user_data/hiroshima_access | 2026-12-18 |
| `hareruya-takamatsu` | 晴れる屋 高松店 | https://www.hareruyamtg.com/ja/user_data/shop_takamatsu?shop=11 | store list; access page https://www.hareruyamtg.com/ja/user_data/takamatsu_access | 2026-12-18 |
| `hareruya-fukuoka` | 晴れる屋 福岡店 | https://www.hareruyamtg.com/ja/user_data/shop_fukuoka?shop=3 | store list; access page https://www.hareruyamtg.com/ja/user_data/fukuoka_access | 2026-12-18 |
| `bigmagic-akihabara` | BIG MAGIC 秋葉原店 | https://mtg.bigweb.co.jp/shop/akihabara | store list https://mtg.bigweb.co.jp/shop/ | 2026-12-18 |
| `bigmagic-ikebukuro` | BIG MAGIC 池袋店 | https://mtg.bigweb.co.jp/shop/ikebukuro | store list https://mtg.bigweb.co.jp/shop/ | 2026-12-18 |
| `bigmagic-nagoya` | BIG MAGIC 名古屋店 | https://mtg.bigweb.co.jp/shop/nagoya | store list https://mtg.bigweb.co.jp/shop/ | 2026-12-18 |
| `bigmagic-namba` | BIG MAGIC なんば店 | https://mtg.bigweb.co.jp/shop/namba | store list https://mtg.bigweb.co.jp/shop/ | 2026-12-18 |
| `nukenin-takadanobaba` | カードショップ抜忍 | https://nukeninmtg.com/help/about |  | 2026-12-18 |
| `tokyomtg-akihabara` | 東京MTG秋葉原店 | https://tokyomtg.com/content.html?p=storeintro |  | 2026-12-18 |
| `serra-numazu` | カードショップセラ | https://www.eiho-co-ltd.com/ | web shop footer https://cardshop-serra.com/ (phone, X, Instagram) | 2026-12-18 |
| `mtgsalon-shinjuku` | MTG SALON TOKYO 新宿店 | https://mtgsalon.com/pages/mtg-salon-tokyo-shinjuku |  | 2026-12-18 |
| `hasuya-namba` | 蓮屋 | https://hasuya.jp/user_data/shop |  | 2026-12-18 |
| `cardlabo-nagoya-ekimae` | カードラボ 名古屋駅前店 | https://www.c-labo.jp/shop/nagoyaekimae/ | store list https://www.c-labo.jp/shop/ (coordinates, removed 2026-12-18); the list's MTG filter | 2026-12-18 |
| `cardlabo-okayama-nishiguchi` | カードラボ岡山西口店 | https://www.c-labo.jp/shop/okayamanishi/ | store list https://www.c-labo.jp/shop/ (coordinates, removed 2026-12-18); the list's MTG filter | 2026-12-18 |
| `cardlabo-kokura` | カードラボ小倉店 | https://www.c-labo.jp/shop/kokura/ | store list https://www.c-labo.jp/shop/ (coordinates, removed 2026-12-18); the list's MTG filter | 2026-12-18 |
| `cardlabo-hakata-marui` | カードラボ博多マルイ店 | https://www.c-labo.jp/shop/hakatamarui/ | store list https://www.c-labo.jp/shop/ (coordinates, removed 2026-12-18); the list's MTG filter | 2026-12-18 |
| `yellowsubmarine-ikebukuro` | イエローサブマリン 池袋GAME SHOP | https://yellowsubmarine.co.jp/shop/%E6%B1%A0%E8%A2%8B%E3%82%B2%E3%83%BC%E3%83%A0%E3%82%B7%E3%83%A7%E3%83%83%E3%83%97/ | store list https://yellowsubmarine.co.jp/ (which stores exist) | 2026-12-18 |
| `yellowsubmarine-namba` | イエローサブマリン なんば店 | https://yellowsubmarine.co.jp/shop/%E3%81%AA%E3%82%93%E3%81%B0%E5%BA%97/ | store list https://yellowsubmarine.co.jp/ (which stores exist) | 2026-12-18 |
| `yellowsubmarine-utsunomiya` | イエローサブマリン 宇都宮店 | https://yellowsubmarine.co.jp/shop/%E5%AE%87%E9%83%BD%E5%AE%AE%E5%BA%97/ | store list https://yellowsubmarine.co.jp/ (which stores exist) | 2026-12-18 |
| `yellowsubmarine-kawagoe` | イエローサブマリン 川越カードショップ | https://yellowsubmarine.co.jp/shop/%E5%B7%9D%E8%B6%8A%E3%82%AB%E3%83%BC%E3%83%89%E3%82%B7%E3%83%A7%E3%83%83%E3%83%97/ | store list https://yellowsubmarine.co.jp/ (which stores exist) | 2026-12-18 |
| `yellowsubmarine-hiroshima` | イエローサブマリン 広島店 | https://yellowsubmarine.co.jp/shop/%E5%BA%83%E5%B3%B6%E5%BA%97/ | store list https://yellowsubmarine.co.jp/ (which stores exist) | 2026-12-18 |
| `yellowsubmarine-sapporo` | イエローサブマリン 札幌GAME SHOP | https://yellowsubmarine.co.jp/shop/%E6%9C%AD%E5%B9%8Cgame-shop/ | store list https://yellowsubmarine.co.jp/ (which stores exist) | 2026-12-18 |
| `yellowsubmarine-kashiwa` | イエローサブマリン 柏店 | https://yellowsubmarine.co.jp/shop/%E6%9F%8F%E5%BA%97/ | store list https://yellowsubmarine.co.jp/ (which stores exist) | 2026-12-18 |
| `yellowsubmarine-yokohama` | イエローサブマリン 横浜店 | https://yellowsubmarine.co.jp/shop/%E6%A8%AA%E6%B5%9C%E5%BA%97/ | store list https://yellowsubmarine.co.jp/ (which stores exist) | 2026-12-18 |
| `yellowsubmarine-machida` | イエローサブマリン 町田GAME SHOP | https://yellowsubmarine.co.jp/shop/%E7%94%BA%E7%94%B0game-shop/ | store list https://yellowsubmarine.co.jp/ (which stores exist) | 2026-12-18 |
| `yellowsubmarine-akihabara-mint` | イエローサブマリン 秋葉原本店★ミント | https://yellowsubmarine.co.jp/shop/%E7%A7%8B%E8%91%89%E5%8E%9F%E6%9C%AC%E5%BA%97%E2%98%85%E3%83%9F%E3%83%B3%E3%83%88/ | store list https://yellowsubmarine.co.jp/ (which stores exist) | 2026-12-18 |
| `yellowsubmarine-tachikawa` | イエローサブマリン 立川店 | https://yellowsubmarine.co.jp/shop/%E7%AB%8B%E5%B7%9D%E5%BA%97/ | store list https://yellowsubmarine.co.jp/ (which stores exist) | 2026-12-18 |
| `yellowsubmarine-yokohama-nishiguchi` | イエローサブマリン 横浜西口店 | https://yellowsubmarine.co.jp/shop/yokohama-nishi/ | store list https://yellowsubmarine.co.jp/ (which stores exist) | 2026-12-18 |
| `yellowsubmarine-fukuoka` | イエローサブマリン マジッカーズ福岡店 | https://yellowsubmarine.co.jp/shop/%E3%83%9E%E3%82%B8%E3%83%83%E3%82%AB%E3%83%BC%E3%82%BA%E7%A6%8F%E5%B2%A1%E5%BA%97/ | store list https://yellowsubmarine.co.jp/ (which stores exist) | 2026-12-18 |
| `yellowsubmarine-sannomiya` | イエローサブマリン 三宮店 | https://yellowsubmarine.co.jp/shop/%E4%B8%89%E5%AE%AE%E5%BA%97/ | store list https://yellowsubmarine.co.jp/ (which stores exist) | 2026-12-18 |
| `yellowsubmarine-kyoto` | イエローサブマリン 京都店 | https://yellowsubmarine.co.jp/shop/%E4%BA%AC%E9%83%BD%E5%BA%97/ | store list https://yellowsubmarine.co.jp/ (which stores exist) | 2026-12-18 |
| `yellowsubmarine-chiba` | イエローサブマリン 千葉ゲームショップ | https://yellowsubmarine.co.jp/shop/%E5%8D%83%E8%91%89%E3%82%B2%E3%83%BC%E3%83%A0%E3%82%B7%E3%83%A7%E3%83%83%E3%83%97/ | store list https://yellowsubmarine.co.jp/ (which stores exist) | 2026-12-18 |
| `yellowsubmarine-nagoya` | イエローサブマリン 名古屋GAME SHOP | https://yellowsubmarine.co.jp/shop/%E5%90%8D%E5%8F%A4%E5%B1%8Bgame-shop/ | store list https://yellowsubmarine.co.jp/ (which stores exist) | 2026-12-18 |
| `yellowsubmarine-omiya` | イエローサブマリン 大宮本店・プレイソフト宮原店 | https://yellowsubmarine.co.jp/shop/%E5%A4%A7%E5%AE%AE%E6%9C%AC%E5%BA%97%EF%BC%86%E3%83%97%E3%83%AC%E3%82%A4%E3%82%BD%E3%83%95%E3%83%88%E5%AE%AE%E5%8E%9F%E5%BA%97/ | store list https://yellowsubmarine.co.jp/ (which stores exist) | 2026-12-18 |
| `yellowsubmarine-himeji` | イエローサブマリン 姫路店 | https://yellowsubmarine.co.jp/shop/%E5%A7%AB%E8%B7%AF%E5%BA%97/ | store list https://yellowsubmarine.co.jp/ (which stores exist) | 2026-12-18 |
| `amenitydream-sapporo` | アメニティードリーム札幌店 | https://amenitydream.co.jp/shop/hokkaido-sapporo/ | store list https://amenitydream.co.jp/shop/ | 2026-12-18 |
| `amenitydream-kichijoji` | アメニティードリーム吉祥寺店 | https://amenitydream.co.jp/shop/tokyo-kichijoji/ | store list https://amenitydream.co.jp/shop/ | 2026-12-18 |
| `amenitydream-omiya` | アメニティードリーム大宮店 | https://amenitydream.co.jp/shop/saitama-omiya/ | store list https://amenitydream.co.jp/shop/ | 2026-12-18 |
| `amenitydream-kamata` | アメニティードリーム蒲田店 | https://amenitydream.co.jp/shop/tokyo-kamata/ | store list https://amenitydream.co.jp/shop/ | 2026-12-18 |
| `amenitydream-akihabara` | アメニティードリーム秋葉原店 | https://amenitydream.co.jp/shop/tokyo-akihabara/ | store list https://amenitydream.co.jp/shop/ | 2026-12-18 |
| `amenitydream-ikebukuro` | アメニティードリーム池袋パワー9店 | https://amenitydream.co.jp/shop/tokyo-ikebukuro/ | store list https://amenitydream.co.jp/shop/ | 2026-12-18 |
| `amenitydream-yokohama` | アメニティードリーム横浜店 | https://amenitydream.co.jp/shop/kanagawa-yokohama/ | store list https://amenitydream.co.jp/shop/ | 2026-12-18 |
| `amenitydream-shinjuku` | アメニティードリーム新宿店 | https://amenitydream.co.jp/shop/tokyo-shinjuku/ | store list https://amenitydream.co.jp/shop/ | 2026-12-18 |
| `amenitydream-nakano` | アメニティードリーム中野店 | https://amenitydream.co.jp/shop/tokyo-nakano/ | store list https://amenitydream.co.jp/shop/ | 2026-12-18 |
| `amenitydream-machida` | アメニティードリーム町田店 | https://amenitydream.co.jp/shop/tokyo-machida/ | store list https://amenitydream.co.jp/shop/ | 2026-12-18 |
| `amenitydream-osu` | アメニティードリーム大須店 | https://amenitydream.co.jp/shop/aichi-osu/ | store list https://amenitydream.co.jp/shop/ | 2026-12-18 |
| `amenitydream-kyoto` | アメニティードリーム京都店 | https://amenitydream.co.jp/shop/kyoto-kyoto/ | store list https://amenitydream.co.jp/shop/ | 2026-12-18 |
| `amenitydream-tachikawa` | アメニティードリーム立川店 | https://amenitydream.co.jp/shop/tokyo-tachikawa/ | store list https://amenitydream.co.jp/shop/ | 2026-12-18 |
| `amenitydream-namba2` | アメニティードリームなんば2号店 | https://amenitydream.co.jp/shop/osaka-nanba2/ | store list https://amenitydream.co.jp/shop/ | 2026-12-18 |

## Added 2026-12-24

The owner asked for every store in Japan that carries Magic, and for shops
without it to go. 105 rows were added, each read on 2026-12-24 from the store's or its
chain's own site under the rules above (no Google Maps, no Wizards page, no
third party's list; a web search only found official sites). Each has proof of
Magic for that branch, listed below. Positions came from Nominatim the same day.

- `mtg_stock`: "new" when the store's own page says its Magic is new sealed
  product only, "all" when it sells singles too. Left out when the page does
  not settle it: a chain selling singles is not proof for a branch.
- `seats`: the usual number usable now. Not taken: "or more", an event
  maximum above the usual number, a plan from before the store opened.
- Japan now lists curated stores only (CHECKED_COUNTRIES in shops-data.mjs):
  OpenStreetMap does not say which card shops carry Magic. 69 of its places
  are not listed. Not proven, so worth a person's look: アブソリュートゼロ and
  カッパのお城 (Okinawa), CardFox (Kyoto), 宝島 高蔵寺店, One Pack (Kiryu),
  カードン (Akihabara), DRAGON STAR, バトロコ.
- Left out: あなーば (Fuji), Magic events but no sign of product; stores whose
  page gives no street address.

| id | proof | page |
|---|---|---|
| yellowsubmarine-shinjuku | 開催するゲーム種別: マジック：ザ・ギャザリング | https://yellowsubmarine.co.jp/tournament/ |
| yellowsubmarine-namba-honten | 開催するゲーム種別: マジック：ザ・ギャザリング | https://yellowsubmarine.co.jp/tournament/ |
| hobbystation-nipponbashi | 取り扱いタイトル: マジック：ザ・ギャザリング (logo; also in the chain's MTG shop filter) | https://www.hbst.net/shop/14/ |
| hobbystation-nagoya-osu | 取り扱いタイトル: マジック：ザ・ギャザリング (logo; also in the chain's MTG shop filter) | https://www.hbst.net/shop/16/ |
| hobbystation-akihabara | マジック・ザ・ギャザリング | https://www.hbst.net/shop/19/ |
| hobbystation-tokorozawa | 取り扱いタイトル: マジック：ザ・ギャザリング (logo; also in the chain's MTG shop filter) | https://www.hbst.net/shop/22/ |
| hobbystation-shonan-fujisawa | 取り扱いタイトル: マジック：ザ・ギャザリング (logo; also in the chain's MTG shop filter) | https://www.hbst.net/shop/25/ |
| hobbystation-omiya | 「MTG」 | https://www.hbst.net/shop/33/ |
| hobbystation-honatsugi | MTG | https://www.hbst.net/shop/38/ |
| hobbystation-minamikoshigaya | 取り扱いタイトル: マジック：ザ・ギャザリング (logo; also in the chain's MTG shop filter) | https://www.hbst.net/shop/41/ |
| hobbystation-hiroshima | 取り扱いタイトル: マジック：ザ・ギャザリング (logo; also in the chain's MTG shop filter) | https://www.hbst.net/shop/42/ |
| hobbystation-mizonokuchi | 取り扱いタイトル: マジック：ザ・ギャザリング (logo; also in the chain's MTG shop filter) | https://www.hbst.net/shop/50/ |
| hobbystation-kokura | 取り扱いタイトル: マジック：ザ・ギャザリング (logo; also in the chain's MTG shop filter) | https://www.hbst.net/shop/53/ |
| mint-games-mtg | December 2026 schedule: MTG events (2026-12) | https://mint-web.jp/?pid=182160426 |
| mint-games-ikebukuro | FNMスタンダード (2026-12) | https://mint-web.jp/?pid=175241713 |
| mint-games-shinsaibashi | コマンダー交流会 / カジュアルPWS (2026-12) | https://mint-web.jp/?pid=175252306 |
| mint-games-hiroshima | FNMスタンダード / マジックリーグ (2026-12) | https://mint-web.jp/?pid=175243079 |
| mint-sapporo | FNM 統率者 (2026-12) | https://mint-web.jp/?pid=175242330 |
| mint-sendai | MTG FNM スタンダード (2026-12) | https://mint-web.jp/?pid=175242559 |
| mint-shibuya | Friday Night Magic (2026-12) | https://mint-web.jp/?pid=175242361 |
| mint-kichijoji | FNMスタンダード (2026-12) | https://mint-web.jp/?pid=175242304 |
| mint-yokohama | 金曜スタンダード / カオスドラフト (2026-12) | https://mint-web.jp/?pid=175242269 |
| mint-nagoya | Friday Night Magic コマンダー (2026-12) | https://mint-web.jp/?pid=181191086 |
| mint-umeda | FNM モダン (2026-12) | https://mint-web.jp/?pid=175242589 |
| mint-sannomiya | FNMスタンダード (2026-12) | https://mint-web.jp/?pid=175242343 |
| mint-fukuoka | FNM (2026-12) | https://mint-web.jp/?pid=175242612 |
| mint-okinawa | カジュアルPWS / コマンダー (2026-12) | https://mint-web.jp/?pid=186721906 |
| mint-shinjuku | 販売ジャンル: マジック | https://mint-web.jp/?pid=32810736 |
| mint-yokohama-vivre | マジック：ザ・ギャザリング | https://mint-web.jp/?pid=192155001 |
| mint-urawa | マジック：ザ・ギャザリング | https://mint-web.jp/?pid=4244730 |
| mint-jac-hiratsuka | 販売取扱品一覧: マジック：ザ・ギャザリング | https://mint-web.jp/?pid=4245107 |
| mint-jac-odawara | 販売取扱品一覧: マジック：ザ・ギャザリング | https://mint-web.jp/?pid=4245121 |
| mint-hinasho-gamagori | 販売取扱品一覧: マジック：ザ・ギャザリング | https://mint-web.jp/?pid=4245828 |
| furuhonichiba-soka | MTG スタンダード・ショーダウン 公認 (2026-12-25) | https://www.furu1.net/torecapark.html?userStartDate=&userPrefecture=&userShopCode=&userCardType=MTG&userFlagOfficial= |
| pao-ome | 遊戯王、デュエマ、ヴァンガード、ＭＴＧ | https://pao-toreka.com/shop/oume.html |
| cardrush-akihabara-0 | 販売取り扱いタイトル: 遊戯王・MTG | https://www.cardrush.jp/page/57 |
| cardrush-akihabara-2 | 販売取り扱いタイトル: 遊戯王・MTG | https://www.cardrush.jp/page/57 |
| cardrush-ikebukuro | 販売取り扱いタイトル: 遊戯王・MTG | https://www.cardrush.jp/page/57 |
| hachimonjiya-tendo | マジック・リーグ 18：00 FNM (2026-12-25) | https://cardbox.online/event/list/?tx=1 |
| hokkokushorin-tatsunokuchi | フライデー・ナイト・マジック（スタン） (2026-12-25) | https://cardbox.online/event/list/?tx=1 |
| cardbox-tsu | 【MTG】土曜モダン (2026-12-26) | https://cardbox.online/event/list/?tx=1 |
| cardbox-takatsuki | フライデーナイトマジック (2026-12-25) | https://cardbox.online/event/list/?tx=1 |
| cardbox-osaka | 【MTG】Friday Night Magic (2026-12-25) | https://cardbox.online/event/list/?tx=1 |
| cardbox-fukuyama | MTG FNM スタンダード (2026-12-25) | https://cardbox.online/event/list/?tx=1 |
| heiando-kawanakajima | スタンダードショーダウン (2026-12-25) | https://cardbox.online/event/list/?tx=1 |
| cardbox-nabari | MTGイベント プレモダン (2026-12-27) | https://cardbox.online/event/list/?tx=1 |
| cardbox-nipponbashi | コマンダー交流会：甘口 (2026-12-27) | https://cardbox.online/event/list/?tx=1 |
| cardbox-yokohama | マジック・リーグ (2026-12-29) | https://cardbox.online/event/list/?tx=1 |
| bambi-hongo | フライデー・ナイトマジック パイオニア (2027-01-08) | https://cardbox.online/event/list/?tx=1 |
| cardbox-ikebukuro | カジュアルPWS (2027-01-09) | https://cardbox.online/event/list/?tx=1 |
| heiando-wakatsuki | マジック：ザ・ギャザリング 新品 / 中古シングル | https://cardbox.online/shop/detail/4234/ |
| cardbox-chatan | 現在買取中タイトル：マジック・ザ・ギャザリング（英語版） | https://cardbox.online/shop/detail/4226/ |
| cardbox-kyoto | マジック：ザ・ギャザリング 新品 / 中古シングル | https://cardbox.online/shop/detail/5030/ |
| cardbox-tamashima | マジック：ザ・ギャザリング 新品 / 中古シングル | https://cardbox.online/shop/detail/3530/ |
| seibado-yako | マジック：ザ・ギャザリング 新品 / 中古シングル | https://cardbox.online/shop/detail/4225/ |
| hokkokushorin-matto | マジック：ザ・ギャザリング 新品 / 中古シングル | https://cardbox.online/shop/detail/5005/ |
| edoya-yachiyo | マジック：ザ・ギャザリング 新品 / 中古シングル | https://cardbox.online/shop/detail/2299/ |
| bookmarket-tonami | マジック：ザ・ギャザリング 新品 / 中古シングル | https://cardbox.online/shop/detail/4271/ |
| cardbox-nonoichi | マジック：ザ・ギャザリング 新品 / 中古シングル | https://cardbox.online/shop/detail/5069/ |
| azumaya-akihabara | スター・トレック入荷しました MTG最新セット | https://azumayamtg.com/ |
| todo-takadanobaba | MTGシングルカード・通信販売【ゲームショップ とど】 (2026-06-19) | https://todo.ocnk.net/ |
| enndal-games-chofu | MTG専門ショップ ENNDAL GAMES (2026-12 (event calendar)) | https://www.enndalgames.com/contents/help.php |
| satopin-tachikawa | MTG専門通販ショップ カードショップサトPin (stocks スター・トレック) | https://www.cardshopsatopin.net/ |
| famicom-kun-tachikawa | マジック・ザ・ギャザリング「『Star Trek』」 (2026-11-13) | https://www.arrive.co.jp/ |
| f-no-shukaijo-fussa | MTGとボードゲームで遊べるお店 (stocks スター・トレック) | https://www.f-conclave.net/ |
| masters-square-hachioji | 【MTG・ロルカナ店】…八王子最安級のカードショップ (stocks スター・トレック) | https://www.square-3rd.jp/ |
| card-wings-akihabara | マジック：ザ・ギャザリング 秋葉原駅前店／買取実施中 | https://card-wings.com/handling_titles/handling_titles-156/ |
| cardmax-akihabara | MTG ノークティス：深淵の水府 prerelease (2027-01-31 (upcoming)) | https://www.cardmax.jp/html/page11.html |
| wishboard-nishiwaseda | 取扱商品：マジック・ザ・ギャザリング (2026-05-12 (owner's opening note)) | https://wishboard.jp/help/about |
| pitin-nishikasai | ◆FNM◆ 12月4日（金）スタンダード (2026-11-27) | https://note.com/toypitin/n/n1bde173853dd |
| dayya-kamata | マジック：ザ・ギャザリング(MTG) メインページ | https://www.tcg-dayya.com/mtg?category_name=mtg |
| single-star-sendai | シングルスターは楽しいMTGショップ日本一を目指します | https://www.singlestar.jp/ |
| sinjintei-yokohama | 取り扱い製品 マジック：ザ・ギャザリング | https://www.sinjintei.com/ |
| masters-guild-hamamatsu | ＭTG ＦNM（フライデーナイトマジック） パイオニア (2026-12-25) | https://tocage.jp/shop/1/event.html |
| masters-guild-nayuta-hamamatsu | MTG FNM - パイオニア (2026-12-25) | https://tocage.jp/shop/75 |
| library-fukushima | MTGモダン部を開催します (2026-12-20) | https://note.com/tcg_library/n/n203c156ea4f8 |
| saikido-suzaka | MTG 公認大会 毎週金曜日21:00～ EDH開催してます | https://saikidobooks.jimdofree.com/ |
| chikutaku-house-muroran | 『スター・トレック』プレリリース (2026-11) | https://ameblo.jp/tickinghouse/ |
| diekarten-oami | ■取扱ゲーム マジック：ザ・ギャザリング | https://diekarten.hitomoshi.net/shop/ |
| hamaya-satoyoshi-kofu | MTGの通販ショップ「はま屋.net」 リアリティ・フラクチャーのシングルカード販売 (sold from this store, pickup at 里吉店) (2026-09-25) | https://www.cardshophamaya.com/ |
| hamaya-matsumoto | MTG web shop はま屋.net: カードショップはま屋 松本店の店頭にて、直接お渡しいたします | https://www.cardshophamaya.com/help |
| hamaya-maruko-ueda | MTG web shop はま屋.net: はま屋デリシア丸子店にて受け取ることができます | https://www.cardshophamaya.com/help |
| advantage-osu | 【スター・トレック】統率者 | https://www.advantagemtg.jp/ |
| hobibi-toyota | 取扱商品 … マジックザギャザリング | https://www.hobibi.net/%E5%BA%97%E8%88%97%E7%B4%B9%E4%BB%8B |
| tom-nagoya-shinsakae | MTG（マジック：ザ・ギャザリング）や統率者戦・EDH … 販売・買取 | https://hobbyshoptom.com/pages/nagoya-shinsakae |
| chikatetsu-sabae | マジックザギャザリングのシングルカード (2025-01-01) | https://chikatetsu.base.shop/ |
| genki302-otsu | MTG「タルキール:龍嵐録」FOILカード販売 (2025-04-18) | https://www.genki302.com/news-detail/527 |
| tom-kyoto-kawaramachi | MTG（マジック：ザ・ギャザリング）や統率者戦・EDH … 販売・買取 | https://hobbyshoptom.com/pages/kyoto-kawaramachi |
| blackfrog-nipponbashi | 12/23【MTG】…シングル一部補充 (2026-12-23) | https://blackfrog.jp/ |
| flat-nakatsu | MTG専門店 … スタンダード、モダン、EDH、ドラフト、FNM | https://www.cs-flat.com/service |
| rimikenn-namba | 主にMTGの販売買取専門店 | https://rimikenn.sakura.ne.jp/ |
| sakaiya-namba | MTGシングルカード … MTG年末くじ | https://sakaiya-online.shop-pro.jp/ |
| tom-sakai | MTG（マジック：ザ・ギャザリング）や統率者戦・EDH … 販売・買取 | https://hobbyshoptom.com/pages/osaka-sakai |
| kidoriya-sakaihigashi | Magic: The Gathering・ポケモンカードゲームを取り扱っております | https://cardshop-kidoriya.amebaownd.com/ |
| anoadesign-izumi | フライデー・ナイト・マジック 毎週金曜日 20:00～開催 (2026-12) | https://mtg.anoad.com/ |
| dominariya-himeji | ポケカ・デュエマ・MTG・ワンピカードをお探しなら | http://www.rubiconian.co.jp/ |
| shikanotsuno-nara | MTG専門店しかのつの … スター・トレック 神話レア&レア | https://www.shikanotsunomtg.com/info |
| avalon-yazu | MTG マジックザギャザリング 新作 | https://dp00013984.shop-pro.jp/ |
| wakain-okayama | MTG スタートレック (TRK) | https://www.wakain.com/ |
| johnny-hiroshima | MTG専門店 … 2026年12月イベントカレンダー更新 (2026-11-24) | https://www.johnnymagic.jp/ |
| spookydragon-oita | MTG 専門店・販売・買取 | https://www.spookydragonmtg.com/store-information/ |
| bigred-miyazaki | チャンピオンズカップ 店舗予選 | https://www.bigredmtg.com/ |
| boardwalk-okayama | MtG コマンダー交流会：甘口(統率者) (2026-12-04) | https://boardwalk.co.jp/okj/event/BWEVENTC12.html |
| justice-higashimikuni | 9月4日 [公認]MTGフライデーナイトマジック | http://justice.follage.co.jp/event/index.html |
| cardplace-tsurusaki | MTGフライデー20:00 (2026-11-30) | https://tocage.jp/shop/105/blog/1796034999.html |
