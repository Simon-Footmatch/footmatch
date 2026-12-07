# FootMatch : mettre en ligne sur footmatch.fr

FootMatch fonctionne de deux façons :

- **Mode démo** (par défaut) : tout reste dans le navigateur, avec des clubs fictifs. Il suffit d'ouvrir `index.html`.
- **Mode réel** : vrais comptes, données partagées entre les clubs. Il faut un projet Supabase (gratuit) et un hébergement Netlify (gratuit).

Il n'y a aucune étape de compilation. Le site, ce sont ces fichiers, tels quels.

## Structure

```
index.html            la page
styles.css            le design
js/config.js          tes clés Supabase (vides = mode démo)
js/app.js             les écrans et la logique
js/data-local.js      le mode démo
js/data-supabase.js   le mode réel
js/communes.js        recherche de commune (API geo.api.gouv.fr)
supabase/schema.sql   la base de données et ses règles de sécurité
```

## 1. Base de données (Supabase, environ 10 minutes)

1. Va sur supabase.com et crée un projet (région Europe, par exemple Paris). Note le mot de passe de la base.
2. Ouvre **SQL Editor**, puis **New query**. Colle tout le contenu de `supabase/schema.sql` et clique sur **Run**.
3. Va dans **Project Settings > API** et copie le **Project URL** et la clé **anon public**.
4. Colle ces deux valeurs dans `js/config.js`.
5. Va dans **Authentication > URL Configuration** et mets `https://footmatch.fr` dans Site URL. Les liens de confirmation par e-mail renverront vers ton site.

La clé « anon » peut être publique : la sécurité est assurée par les règles du fichier SQL. Ne mets **jamais** la clé « service_role » dans le site.

## 2. Hébergement (Netlify, environ 5 minutes)

1. Va sur app.netlify.com, puis **Add new site > Deploy manually**.
2. Glisse-dépose le dossier `footmatch` entier. Le site est en ligne sur une adresse en `.netlify.app`.
3. Teste : crée un compte, ton équipe, une annonce. Crée ensuite un deuxième compte (autre e-mail) pour jouer l'adversaire.

Pour mettre à jour le site : **Deploys**, puis glisse-dépose à nouveau le dossier.

## 3. Brancher footmatch.fr (OVH)

1. Dans Netlify, va dans **Domain management > Add a domain** et saisis `footmatch.fr`. Netlify t'indique les enregistrements DNS à créer.
2. Dans ton espace OVH, ouvre **Noms de domaine > footmatch.fr > Zone DNS** :
   - enregistrement **A** pour `footmatch.fr` vers l'IP donnée par Netlify ;
   - enregistrement **CNAME** pour `www` vers `ton-site.netlify.app`.
   Supprime les anciens enregistrements A et CNAME qui entrent en conflit.
3. Attends la propagation (de quelques minutes à quelques heures). Netlify active le HTTPS tout seul.

## Comment marche le matching

- Chaque équipe a une commune, donc des coordonnées GPS.
- La distance est calculée « à vol d'oiseau » (formule de Haversine).
- L'écran Trouver montre les dates libres dans le rayon choisi. Par défaut, il garde la même catégorie et le même format, et signale les niveaux proches (un cran d'écart maximum).
- Un club se propose, le club qui a publié valide. Les coordonnées des deux responsables deviennent alors visibles l'un pour l'autre, et seulement à ce moment-là.

## Pistes pour la suite

- Notifications par e-mail lors d'une nouvelle proposition (Supabase Edge Function avec Resend ou Brevo).
- Offre premium : annonces mises en avant, alertes automatiques, plusieurs équipes par club (Stripe).
- Gestion d'équipe : convocations, présences, reports.
- Dépôt de la marque FootMatch à l'INPI.
