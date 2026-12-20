# Access request: MÁV GTFS portal (nap.mavcsoport.hu)

Why: MÁV's GTFS (MÁV, GYSEV, HÉV) is free but needs an access key; its terms of use and zugx's
reading of them are in docs/hungary-rail-data.md. This file records the application and MÁV's
answer. No licence question was sent: zugx relies on its own reading of the terms.

## Application (2026-12-20)

Submitted on the portal's form (https://nap.mavcsoport.hu) as a private person, for the rail data
(MÁV). The form has no field for a purpose or a website. It confirmed: "Köszönjük az igénylést!"

## Answer (2026-12-20, the same afternoon)

An automatic mail from "GTFS MÁV Feed Gateway" (no-reply@mavcsoport.hu), subject "GTFS feed
hozzáférés - API kulcs". It contains, in Hungarian (key, user name and partner left out here):

- The key is for the **test environment** of the MÁV/VOLÁN GTFS-RT feed ("teszt környezeti
  eléréséhez"). Access: download ("Letöltés"), feed: MÁV. **Valid until 2027-12-20 16:20.**
- Send the key in the `X-API-Key` HTTP header.
- Files for MÁV, GYSEV and HÉV, under `https://nap.mavcsoport.hu/mav/`: `gtfsMavMenetrend.zip`,
  `gtfsMavMenetrend.zip.last-modified`, `Alerts.pb`, `TripUpdates.pb`, `VehiclePositions.pb`. Volán
  (buses) has the same files under `/volan/` (`gtfsVolanMenetrend.zip` …); this key is for MÁV only.
- Rate limit per key: **at least 10 seconds between requests**; more frequent ones are refused.
- "A ZIP állományt csak akkor töltse le kérem, ha az adott zip.last-modified vizsgálata alapján az
  megváltozott!" — download the zip only if its `.last-modified` shows a change. **More than 10 zip
  downloads within an hour**, or unjustified ones, ban the key automatically **for 8 hours**.
- Example: `curl -H "X-API-Key: <key>" https://nap.mavcsoport.hu/mav/download.php?file=gtfsMavMenetrend.zip.last-modified`

The mail says nothing about the terms of use or about publishing derived data.

## In zugx

- The key is kept outside the repository, in `.env.local` as `MAV_API_KEY` (ignored by git, like `TRAFIKLAB_GTFS_KEY`).
- First download 2026-12-20: `gtfsMavMenetrend.zip`, 17 MB, `.last-modified` "Sun, 20 Dec 2026
  13:23:53 GMT", feed_info valid 2026-12-12 – 2027-06-19 (version 20261219_1952). Agencies: MÁV
  Személyszállítási, MÁV-HÉV, GYSEV, MÁV Pályaműködtetési, Gyermekvasút.
