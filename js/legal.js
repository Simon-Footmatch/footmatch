// FootMatch — pages légales (mentions légales, confidentialité, CGU)
window.FM = window.FM || {};
(function () {
  const MAJ = "8 décembre 2026";
  const CONTACT = "contact@footmatch.fr";

  const mentions = `
<h1>Mentions légales</h1>
<p class="muted">Dernière mise à jour : ${MAJ}</p>
<h2>Éditeur du site</h2>
<p>Le site footmatch.fr et l'application FootMatch sont édités à titre non professionnel par Simon Fisseau, personne physique.</p>
<p>Conformément à l'article 6, III, 2 de la loi n° 2004-575 du 21 juin 2004 pour la confiance dans l'économie numérique, l'éditeur, agissant à titre non professionnel, a communiqué les éléments permettant son identification à l'hébergeur du site.</p>
<p>Contact : <b>${CONTACT}</b></p>
<p>Directeur de la publication : Simon Fisseau.</p>
<h2>Hébergement</h2>
<p><b>Site et application :</b> GitHub, Inc. (service GitHub Pages), 88 Colin P. Kelly Jr. Street, San Francisco, CA 94107, États-Unis (pages.github.com).</p>
<p><b>Base de données et comptes :</b> Supabase, Inc. (www.supabase.com), données hébergées dans une région Europe.</p>
<h2>Propriété intellectuelle</h2>
<p>Le nom FootMatch, le logo, le design et le code de l'application sont la propriété de l'éditeur. Toute reproduction sans autorisation est interdite. Les informations publiées par les clubs (nom, annonces, logo) restent sous leur responsabilité.</p>
<h2>Signalement</h2>
<p>Pour signaler un contenu illicite ou inapproprié : ${CONTACT}.</p>`;

  const confidentialite = `
<h1>Politique de confidentialité</h1>
<p class="muted">Dernière mise à jour : ${MAJ}</p>
<p>FootMatch met en relation des clubs de football amateurs pour organiser des matchs amicaux et des tournois. Cette page explique quelles données sont collectées, pourquoi, et quels sont tes droits, conformément au Règlement général sur la protection des données (RGPD) et à la loi Informatique et Libertés.</p>
<h2>Responsable du traitement</h2>
<p>Simon Fisseau, éditeur de FootMatch. Contact : <b>${CONTACT}</b>.</p>
<h2>Données collectées</h2>
<ul>
<li><b>Compte :</b> adresse e-mail et mot de passe (le mot de passe est chiffré, personne ne peut le lire).</li>
<li><b>Fiche équipe</b> (une par équipe, un compte pouvant en gérer plusieurs) : nom du club, catégorie, format, niveau, commune et position approximative (centre de la commune), stade ou gymnase, logo si tu en ajoutes un, réglages des alertes (activées ou non, rayon).</li>
<li><b>Contact du responsable :</b> nom, téléphone et e-mail que tu renseignes.</li>
<li><b>Activité :</b> annonces publiées, propositions envoyées ou reçues, matchs validés, date d'acceptation des conditions d'utilisation, dates d'inscription et de dernière connexion.</li>
<li><b>Notifications :</b> si tu les actives, un identifiant technique d'abonnement propre à ton navigateur ou ton téléphone (il ne permet pas de t'identifier en dehors de FootMatch).</li>
</ul>
<p>Aucune donnée bancaire n'est collectée. Aucune donnée n'est vendue.</p>
<h2>Pourquoi ces données</h2>
<ul>
<li>Faire fonctionner le service : créer ton compte, afficher ton équipe et tes annonces, calculer les distances, mettre les clubs en relation.</li>
<li>T'envoyer les e-mails liés au service : confirmation d'inscription, mot de passe oublié, nouvelle proposition, match validé, modification d'une annonce sur laquelle tu t'es proposé.</li>
<li>T'envoyer, si tu ne les désactives pas, un e-mail récapitulatif (1 par jour maximum) des nouvelles dates publiées près de chez toi. Tu peux le couper à tout moment dans l'onglet Équipe.</li>
<li>T'envoyer des notifications sur ton téléphone (nouvelle date près de chez toi, proposition, match validé, annonce modifiée), uniquement si tu les actives. Tu peux les désactiver dans l'onglet Équipe ou dans les réglages de ton appareil.</li>
<li>Si tu crées un compte sans présenter ton équipe, t'envoyer un seul e-mail de rappel le lendemain.</li>
<li>Suivre l'utilisation du service (nombre d'inscrits, d'annonces, de matchs, dates de visite) pour l'améliorer.</li>
<li>Assurer la sécurité du service et répondre à tes demandes.</li>
</ul>
<p>Base légale : l'exécution des conditions d'utilisation que tu acceptes à l'inscription (article 6.1.b du RGPD), et l'intérêt légitime de l'éditeur pour la sécurité du service (article 6.1.f).</p>
<h2>Qui voit quoi</h2>
<ul>
<li><b>Les clubs inscrits</b> voient ta fiche équipe (nom, catégorie, format, niveau, commune, logo) et tes annonces.</li>
<li><b>Ton contact (nom, téléphone, e-mail)</b> n'est visible que par le club avec qui tu valides un match ou que tu inscris à ton tournoi.</li>
<li><b>L'éditeur</b> accède, pour gérer le service, à la liste des comptes (e-mail, équipes, dates d'inscription et de dernière connexion) et à des statistiques d'utilisation.</li>
<li><b>Les prestataires techniques</b> qui font fonctionner le service, uniquement pour ce besoin : Supabase (base de données et comptes, région Europe), GitHub (hébergement du site), Resend (envoi des e-mails), OVH (nom de domaine et messagerie). Si tu actives les notifications, elles transitent par le service de notification de ton navigateur ou de ton téléphone (Google, Apple ou Mozilla). La saisie d'une commune interroge l'API publique geo.api.gouv.fr de l'État.</li>
</ul>
<p>Certains de ces prestataires sont établis aux États-Unis. Les transferts de données correspondants sont encadrés par les garanties prévues par le RGPD (notamment les clauses contractuelles types de la Commission européenne).</p>
<h2>Durée de conservation</h2>
<p>Tes données sont conservées tant que ton compte existe. Quand tu supprimes ton compte, toutes tes données (compte, équipes, contacts, logos, annonces, propositions, abonnements aux notifications) sont effacées immédiatement. Tu peux aussi supprimer une seule équipe sans supprimer ton compte. Un compte inactif pendant 3 ans peut être supprimé, après un e-mail de prévenance.</p>
<h2>Cookies et stockage</h2>
<p>FootMatch n'utilise aucun cookie publicitaire ni outil de mesure d'audience. Seuls des éléments techniques indispensables sont enregistrés sur ton appareil : ta session de connexion, tes filtres de recherche et le choix d'installer ou non l'appli. Ils ne nécessitent pas de consentement.</p>
<h2>Tes droits</h2>
<p>Tu disposes d'un droit d'accès, de rectification, d'effacement, de limitation, d'opposition et de portabilité de tes données.</p>
<ul>
<li><b>Modifier :</b> onglet Équipe.</li>
<li><b>Télécharger tes données :</b> onglet Équipe, « Télécharger mes données ».</li>
<li><b>Tout supprimer :</b> onglet Équipe, « Supprimer mon compte ».</li>
<li><b>Toute autre demande :</b> ${CONTACT}. Réponse sous un mois maximum.</li>
</ul>
<p>Si tu estimes que tes droits ne sont pas respectés, tu peux saisir la CNIL (www.cnil.fr).</p>
<h2>Âge</h2>
<p>Le compte d'une équipe doit être créé et géré par un adulte responsable (coach, dirigeant, éducateur). FootMatch ne s'adresse pas directement aux mineurs.</p>`;

  const cgu = `
<h1>Conditions générales d'utilisation</h1>
<p class="muted">Dernière mise à jour : ${MAJ}</p>
<h2>1. Objet</h2>
<p>FootMatch est un service gratuit qui permet aux clubs et équipes de football amateurs de publier leurs dates libres et de trouver des adversaires pour des matchs amicaux ou des tournois. En créant un compte, tu acceptes les présentes conditions.</p>
<h2>2. Compte</h2>
<ul>
<li>Le compte est créé par un adulte responsable de l'équipe (coach, dirigeant, éducateur). Un même compte peut gérer plusieurs équipes, dans la limite de 12.</li>
<li>Tu t'engages à fournir des informations exactes et à les tenir à jour.</li>
<li>Tu es responsable de la confidentialité de ton mot de passe et des actions faites depuis ton compte.</li>
</ul>
<h2>3. Utilisation du service</h2>
<ul>
<li>FootMatch met les clubs en relation. L'organisation du match (terrain, horaires, arbitrage, assurance, licences) reste sous la seule responsabilité des clubs concernés.</li>
<li>Les clubs s'engagent à honorer les matchs validés ou à prévenir l'autre club le plus tôt possible en cas d'empêchement.</li>
<li>Il est interdit de publier des contenus faux, injurieux, discriminatoires, publicitaires ou contraires à la loi, et d'utiliser les coordonnées obtenues à d'autres fins que l'organisation du match.</li>
</ul>
<h2>4. Responsabilité</h2>
<p>FootMatch est fourni « en l'état », sans garantie de disponibilité permanente. L'éditeur ne peut être tenu responsable des matchs organisés via le service, des informations publiées par les clubs, ni des dommages survenant lors de ces rencontres.</p>
<h2>5. Suspension et suppression</h2>
<p>L'éditeur peut suspendre ou supprimer un compte qui ne respecte pas ces conditions. Tu peux supprimer ton compte à tout moment depuis l'onglet Équipe.</p>
<h2>6. Données personnelles</h2>
<p>Le traitement de tes données est décrit dans la politique de confidentialité.</p>
<h2>7. Évolution</h2>
<p>Ces conditions peuvent évoluer. En cas de changement important, tu en seras informé dans l'application.</p>
<h2>8. Droit applicable</h2>
<p>Les présentes conditions sont soumises au droit français. Contact : ${CONTACT}.</p>`;

  FM.legal = { mentions, confidentialite, cgu };
})();
