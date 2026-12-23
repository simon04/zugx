# Licence request: SNCF Voyageurs (horaires-sncf)

Why: the data is ODbL, but SNCF's licence FAQ (https://data.sncf.com/pages/licence/, point 7,
rechecked 2026-12-22) requires enriched data to be updated immediately with every update of the
original database, i.e. almost daily. We ask whether a slower rhythm is acceptable (see
docs/europe-rail-data.md, France).

**Status:** sent on 2026-12-23, no answer yet. Until then zugx rebuilds the data by hand every day
or two (`scripts/update-fr.sh`).

- **To:** Data_Office_Secretariat_General_SA_Voyageurs@sncf.fr (SNCF Voyageurs' open data team,
  the contact in the dataset's description)
- **Cc:** open-data@sncf.fr (SNCF open data support, named in the licence FAQ for questions on the
  ODbL)
- **From:** Simon Legner (fill in the sender address when sending)

Send the French text; the English version is the same message, for reference.

---

## Français

**Objet :** Horaires SNCF (ODbL) : fréquence de mise à jour des données dérivées

Bonjour,

Je développe **zugx** (https://zugx.legner.me), un site gratuit, sans publicité et open source
(https://github.com/simon04/zugx) pour consulter les horaires des trains de plusieurs pays
européens. Je souhaite y ajouter la France à partir de votre jeu de données « Horaires SNCF »
(fichier NeTEx ou GTFS).

J'en tirerais des listes de gares et de trains avec leurs jours de circulation, des tableaux de
départs et des graphiques de circulation. Les fichiers dérivés seraient publiés sous licence ODbL
dans le dépôt public du projet, et le site indiquerait la source, la licence et la date des
données. Il s'agit d'horaires théoriques, sans temps réel.

Le point 7 de votre FAQ sur la licence demande que la mise à jour des données enrichies soit
« immédiate » et corresponde « à chaque nouvelle mise à jour de la base de données initiale ». Vos
fichiers étant actualisés presque chaque jour, c'est difficile à assurer pour un projet bénévole.

Pourriez-vous me préciser :

1. si une mise à jour moins fréquente, par exemple mensuelle, est acceptable, la date des données
   étant clairement affichée ;
2. si cette obligation s'applique à des données seulement converties et réorganisées, sans
   correction ni ajout d'horaires ;
3. si la publication des fichiers dérivés dans notre dépôt public suffit, ou s'il faut aussi les
   déposer sur transport.data.gouv.fr ;
4. si cette réutilisation est bien gratuite (le point 11 de la FAQ évoque une possible
   compensation financière).

Une réponse à ce message me suffit ; je la conserverais dans la documentation publique du projet,
sauf avis contraire de votre part.

Je vous remercie par avance.

Cordialement,
Simon Legner
zugx, https://zugx.legner.me

---

## English

**Subject:** Horaires SNCF (ODbL): how often derived data must be updated

Hello,

I develop **zugx** (https://zugx.legner.me), a free, ad-free and open-source
(https://github.com/simon04/zugx) website for browsing train timetables of several European
countries. I would like to add France using your dataset "Horaires SNCF" (NeTEx or GTFS file).

I would derive lists of stations and trains with their running days, departure boards and graphic
timetables. The derived files would be published under the ODbL in the project's public
repository, and the site would show the source, the licence and the date of the data. This is
about planned timetables, without realtime data.

Point 7 of your licence FAQ asks that enriched data be updated "immediately" and "with every new
update of the original database". As your files are updated almost every day, this is hard to
ensure for a volunteer project.

Could you tell me:

1. whether less frequent updates, for example monthly, are acceptable if the date of the data is
   clearly shown;
2. whether this obligation applies to data that is only converted and rearranged, without
   correcting or adding any times;
3. whether publishing the derived files in our public repository is enough, or whether they must
   also be uploaded to transport.data.gouv.fr;
4. whether this reuse is indeed free of charge (point 11 of the FAQ mentions possible financial
   compensation).

A reply to this message is enough; I would keep it in the project's public documentation unless
you object.

Thank you in advance.

Kind regards,
Simon Legner
zugx, https://zugx.legner.me

## Replies

Not sent yet.
