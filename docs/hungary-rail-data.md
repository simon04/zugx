# Hungary: rail timetable data

Status 2026-12-20: **in zugx since 2026-12-20, from MÁV's own GTFS, on zugx's reading of the terms as own passenger information and analysis.** The data is free and covers MÁV, GYSEV, HÉV and the Gyermekvasút. MÁV's terms of use allow one's own passenger information, analysis and development, and forbid republishing "the data" publicly without permission. No written confirmation has been requested. Access key received 2026-12-20, valid to 2027-12-20 ([licence-requests/hu-mav.md](licence-requests/hu-mav.md)).

## The official source: MÁV's GTFS portal

MÁV Személyszállítási Zrt. runs a GTFS and GTFS-RT portal at [nap.mavcsoport.hu](https://nap.mavcsoport.hu). Despite the name, it is MÁV's own system, not the national access point. The national access point only holds metadata pointing to it (terms, "NAP portál").

- **Coverage:** in the terms' own words, "a MÁV, a GYSEV magyarországi szakaszok közlekedő, és a HÉV vonatainak adatait" (trains of MÁV, of GYSEV on its Hungarian sections, and the HÉV), plus Volánbusz buses. There is static GTFS and GTFS-RT (trip updates, vehicle positions, alerts).
- **Access:**
  - Register on the form. Required fields: name of the applicant (company), address, and the contact person's name, phone and e-mail. The company register number is asked only "cég esetén" (for companies).
  - An admin checks the application "hihetőség szempontjából" (for plausibility) by the end of the next working day, then mails an access key. The key is valid for one year and is renewed 30 days before it expires.
  - "Felhasználó: Azok a magán és jogi személyek, akik a Rendszert … igénybe veszik": **private persons may apply**, not only companies.
- **Download:** send `X-API-Key` to `https://nap.mavcsoport.hu/mav/download.php?file=gtfsMavMenetrend.zip`. A `.last-modified` file tells you whether the zip changed.
  - The zip is usually regenerated nightly, sometimes only every 2–3 days.
  - Limits: at most 10 zip downloads per hour (more blocks the key for 8 h), and 55 GTFS-RT requests per minute. MÁV's key mail adds: at least 10 s between requests, and download the zip only when `.last-modified` changed.
- **Free of charge:** "a szolgáltatás igénybevétele díjmentes". The application does not create a contract: "A feliratkozás Szolgáltató általi elfogadásával nem jön létre szerződés."
- **The portal is marked "! Teszt rendszer !"** (test system) on 2026-12-20.

### Terms of use (Felhasználási feltételek, ver. 1.2, valid from 2026-12-09)

[PDF](https://www.mavcsoport.hu/sites/default/files/gtfs_zip_gtfs-rt_felhasznalasi_feltetelek_v1_0.pdf). The file name says v1_0; the content says ver:1.2.

Allowed ("Letöltött adatok további kezelése"):

> A Rendszer által letöltött GTFS és GTFS-RT adatok publikusan elérhetőek. A Felhasználó jogosult: az adatok lekérdezésére, saját informatikai rendszereiben történő feldolgozására, saját utastájékoztatási, elemzési és fejlesztési célú felhasználására.

In English: "The GTFS and GTFS-RT data downloaded from the system are publicly available. The user may query the data, process it in their own IT systems, and use it for their own passenger information, analysis and development."

Forbidden ("Jogosulatlan tevékenységek"), among others:

> - a Rendszerből letöltött az adatokat változatlan vagy módosított formában tovább értékesíteni,
> - az adatokat nyilvánosan újra közölni a Szolgáltató engedélye nélkül,
> - az adatokat harmadik fél részére továbbadni,
> - Az információk lekérdezésére szolgáló szerver oldali szolgáltatás kereskedelmi célú használata,

In English: no reselling the data, changed or unchanged; **no public republication without the provider's permission**; no passing it on to third parties; no commercial use of the server-side query service.

What this means for zugx:

- **Covered, fairly clearly:** zugx's passenger information (departure boards, train pages). "Saját utastájékoztatási … célú felhasználás" implies showing times to the public.
- **Arguably covered as analysis:** the Bildfahrplan, Netzgrafik and train index. They are evaluations of the timetable ("elemzési … célú felhasználás"). Against that, a Bildfahrplan shows every time of every train, so in content it is the timetable in another form. The ban targets "az adatokat nyilvánosan újra közölni" (republishing the data), not the purpose.
- **The weakest point:** zugx serves the derived data as static files that anyone can download. That can be read as "harmadik fél részére továbbadni" (passing to third parties), whatever the purpose. Rendered pages are safer than downloadable data files.
- **Never:** publishing or passing on the GTFS zip itself, reselling, commercial use of MÁV's server.
- MÁV may suspend or exclude a user "értesítés nélkül" (without notice), and the interpretation is ultimately theirs.
- The terms name no licence (no CC, no ODbL) and no attribution rule.
- They have no clause allowing a service built on the data to be shown publicly. The sentence "publikusan elérhetőek" (publicly available) contradicts the ban on republication; MÁV has to resolve that, not us.
- Contacts: `gtfs@mavcsoport.hu` (system, keys, data changes) and `eszrevetel@mavcsoport.hu` (comments, account deletion).

### Privacy notice

[PDF](https://www.mavcsoport.hu/sites/default/files/upload/page/adatkezelesi_tajekoztato_gtfs_felulet_hozzaferes.pdf), dated 2026-10-02.

- Accounts inactive for more than 60 days are blocked, and deleted 90 days after the last activity.
- Logs (IP, time, downloads) are kept for 12 months, backups for 2 years.
- No personal data is passed to third parties.

## Other sources, and why they don't help

- **Community mirror** [jbb.ghsq.de/gtfs](https://jbb.ghsq.de/gtfs/): Transitous uses it as `mav` and `gysev`.
  - `hu-máv_személyszállítási_zrt..gtfs.zip` (1.05 MB), `…_(hév).gtfs.zip`, `hu-gysev_zrt..gtfs.zip` (72 KB), all dated 2026-12-19.
  - There is no licence and no origin statement on the index or in [Transitous' hu.json](https://raw.githubusercontent.com/public-transport/transitous/main/feeds/hu.json), where the `mav` and `gysev` entries carry no `license` object.
  - The data presumably comes from MÁV's portal, whose terms forbid passing it to third parties. So it is not a source we may use.
- **Transitous `mav-gyermekvasut`** (`https://www.mavcsoport.hu/gtfs/gtfsMavMenetrend.zip`, CC0-1.0 per Transitous, needs an Authorization header): an older MÁV download path. The CC0 label comes from Transitous, not from MÁV, and the current terms supersede it.
- **Hungarian NAP** ([napportal.kozut.hu](https://napportal.kozut.hu)): titled "Közúti közlekedés nemzeti adathozzáférési pontja" (road transport). Its catalogue is a JavaScript app; per MÁV's terms it lists only metadata for the rail data.
- **VPE (capacity allocation body):** publishes the network statement and capacity documents. I found no machine-readable graphical timetable for 2027.
- **build-mav-gtfs** (npm, last release 0.0.2 from 2017): outdated; it says nothing about today's portal.

## EU rules the request can refer to

Delegated Regulation (EU) 2017/1926 (MMTIS), as amended by (EU) 2024/490:

- **Art. 4(3):** static travel data of level of service 1 (timetables among it) had to be accessible via the national access point for the comprehensive TEN-T network by 1 December 2021, and for "the other parts of the Union transport network" by 1 December 2023. That is the 2017 wording; 2024/490 re-dates some data categories, which I did not go through one by one.
- **Art. 4(4):** "APIs providing access to static … travel and traffic data … via the national access point … shall be publicly accessible to data users, where relevant subject to registration."
- **Art. 8(4):** "The terms and conditions for the use of the traffic and travel data provided via the national access point … may be determined through a licence agreement. Those conditions shall not unnecessarily restrict possibilities for reuse or be used to restrict competition. Licence agreements, whenever used, shall in any event impose as few restrictions on reuse as possible."
- **Art. 8(3):** when data is reused, its source and update interval are indicated if the data holder requires it.

A general ban on public republication is hard to square with "as few restrictions on reuse as possible". That supports a reading of the terms that allows zugx's use, but it does not replace one.

Not checked: the Hungarian transposition of the Open Data Directive (EU) 2019/1024 (2012. évi LXIII. törvény as amended). njt.hu could not be reached.

## In zugx

Built 2026-12-20 from `gtfsMavMenetrend.zip` of 2026-12-19 (valid 2026-12-12 – 2027-06-19); how to rebuild: [data-flow.md](data-flow.md).

- **Timetable:** stations, train index, departure plans, journey search, 84 Bildfahrplan sheets by MÁV's timetable table numbers, and a Netzgrafik.
- **VzG lines** from OpenStreetMap (ODbL), independent of MÁV: 240 lines in `packages/vzg/data/hu`. No gradients yet (elevation only for Austria). Known OSM gaps are flagged in `packages/vzg/data/hu/problems.toml`.
- **Not yet:** HÉV stops have no station pages (not in ÖBB HAFAS); no realtime (GTFS-RT would need the same key).
- **What is public:** the derived data files (`packages/*/data/hu`) are in the public repository, as for every country. The GTFS zip itself and the key are not.

A written confirmation from MÁV (`gtfs@mavcsoport.hu`) that this counts as own passenger information and analysis would remove the doubt; it has not been requested.
