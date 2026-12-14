# Licence question: Mobilitätsverbünde Österreich, "Fahrplandaten Eisenbahn" (GTFS)

Why: the ÖBB GTFS 2027 is not published yet (docs/europe-rail-data.md, Austria). The MVO dataset 66
on data.mobilitaetsverbuende.at (ÖBB-PV, Raaberbahn/GYSEV, Montafonerbahn, WESTbahn, ÖGEG; current
file `20261212-0103_gtfs_evu_2027.zip`) would replace it. Its licence, "Datenlizenz
Mobilitätsverbünde Österreich" (Lizenzvereinbarung DBP v1.1, API: license 1, version 2 "Juni 2022
Final", valid since 2022-06-20), is CC BY 4.0 with additions: rights only for the data's validity
(§6(a)), a EUR 20,000 penalty per gross breach such as timetable data in a public information system
after the validity period (§7(d)), an indemnity (§5(c)) and obligations passed on to recipients of
derived data (§3(a)(4)). Two points are ambiguous; under licence-first we ask before building on it.

- **To: office@mobilitaetsverbuende.at**: the general contact on mobilitaetsverbuende.at
  (Impressum: Mobilitätsverbünde Österreich OG, Europaplatz 3/3, 1150 Wien, Tel. +43 1 955 55-7313).
- **Cc: services@mobilitaetsverbuende.at**: the address the Nutzungsbedingungen name for telling
  MVO about apps and services that use the data.
- **From:** fill in the sender address when sending.
- **Subject:** Frage zur Datenlizenz Mobilitätsverbünde Österreich (Fahrplandaten Eisenbahn, GTFS)

---

Sehr geehrte Damen und Herren,

ich entwickle **zugx** (https://zugx.legner.me), eine kostenlose, werbefreie Website zum
Nachschlagen von Zugfahrplänen: Abfahrten je Bahnhof, Zugverzeichnis, Bildfahrpläne, Netzgrafiken
und eine Verbindungssuche. Das Projekt ist nicht kommerziell und quelloffen (AGPL-3.0,
https://github.com/simon04/zugx) und nutzt für jedes Land die offiziellen offenen Fahrplandaten.

Für Österreich haben wir bisher den Soll-Fahrplan GTFS der ÖBB (CC BY 4.0) verwendet. Für den
Fahrplan 2027 möchten wir Ihren Datensatz „Fahrplandaten Eisenbahn“ (GTFS) unter der „Datenlizenz
Mobilitätsverbünde Österreich“ (Lizenzvereinbarung DBP v1.1) nutzen.

Was wir mit den Daten tun würden:

- Aus dem GTFS erzeugen wir Bahnhofs- und Zugverzeichnisse (mit Verkehrstagen), Abfahrtspläne,
  Bildfahrpläne, Netzgrafiken und Daten für die Verbindungssuche.
- Diese zeigen wir auf der Website an, mit der Quellenangabe „Datenquelle: Mobilitätsverbünde
  Österreich OG – data.mobilitaetsverbuende.at“, einem Hinweis auf die Bearbeitung und einem Link
  zur Lizenz.
- Die abgeleiteten Dateien (Text, Format TOML) veröffentlichen wir wie für die anderen Länder im
  öffentlichen Repository des Projekts, mit einem Hinweis, dass dafür Ihre Lizenz gilt.
- Wir aktualisieren die Daten regelmäßig automatisch.

Unsere Fragen:

1. **Gültigkeit (§6(a), §7(d)):** Bezieht sich der „Gültigkeitszeitraum der Daten“ auf den
   Fahrplanzeitraum im Datensatz (also z. B. bis 12.12.2027) oder endet die Gültigkeit einer
   Datei bereits, sobald Sie eine neuere Version desselben Datensatzes hochladen? Im zweiten Fall:
   Innerhalb welcher Frist müssen wir auf die neue Version umstellen?
2. **Abgelaufene Daten:** Wir würden Fahrpläne nach ihrem Gültigkeitsende automatisch nicht mehr
   anzeigen. Ist es zulässig, dass ältere Stände der abgeleiteten Dateien in der Versionsgeschichte
   des öffentlichen Repositorys erhalten bleiben (sie werden dort nicht als Auskunft angeboten)?
3. **Vertragsstrafe (§7(d)):** Gilt die Vertragsstrafe nur bei kommerzieller Nutzung, oder auch bei
   einer nicht kommerziellen Nutzung wie unserer?
4. **Quellenangabe:** Genügt die oben genannte Quellenangabe mit Link zur Lizenz, oder wünschen Sie
   eine andere Form?
5. **Automatischer Download:** Dürfen wir die jeweils aktuelle Datei mit unserem Benutzerkonto
   automatisiert über Ihre API herunterladen (etwa einmal täglich)?

Eine schriftliche Antwort (eine Antwort auf diese E-Mail genügt) wäre ideal, damit wir sie bei der
Datenquelle dokumentieren können. Für Rückfragen stehe ich gerne zur Verfügung.

Mit freundlichen Grüßen
Simon Legner
zugx – https://zugx.legner.me

---

## Reply

### MVO, 2026-12-14

Reply from an MVO staff member, Mon, 14 Dec 2026, 21:27, Cc services@ and office@, subject "AW:
Frage zur Datenlizenz Mobilitätsverbünde Österreich (Fahrplandaten Eisenbahn, GTFS)":

> Vielen Dank für Ihre Anfrage und für die Verwendung unser Daten in Ihrer Anwendung.
>
> Ihre Fragen darf ich wie folgt beantworten:
>
> 1. Der Gültigkeitszeitraum der Datensätze nach Abschnitt 6(a) bzw. 7(d) bezieht sich auf das
>    Fahrplanjahr.
> 2. Es ist zulässig, dass ältere Stände der abgeleiteten Dateien in der Versionsgeschichte des
>    öffentlichen Repositorys erhalten bleiben. Die Daten dürfen allerdings nicht mehr für die
>    Anzeige aktueller Routing- und Auskunftsergebnisse herangezogen werden.
> 3. Die Vertragsstrafe nach Abschnitt 7(d) gilt nicht bei nicht-kommerzieller Nutzung, sondern
>    nur bei kommerzieller Nutzung und gleichzeitigen groben Verstößen wie angeführt.
> 4. Die Quellenangabe ist wie angeführt ausreichend.
> 5. Ein täglicher automatisierter Download ist zulässig, die Datensätze werden auch nicht öfter
>    als täglich aktualisiert.

In short: validity means the timetable year (a superseded upload does not expire); old derived
files may stay in git history but must not feed current routing or information; no penalty for
non-commercial use; the planned attribution ("Datenquelle: Mobilitätsverbünde Österreich OG –
data.mobilitaetsverbuende.at", modification note, licence link) is enough; a daily automated
download is allowed (the data changes at most daily).
