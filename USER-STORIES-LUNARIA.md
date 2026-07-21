# USER STORIES — LUNARIA DÉCORATION

> **Stack réelle** : React (Vite) · NestJS · MongoDB (Atlas) · Socket.IO
> **Hébergement** : Front → Vercel · Backend → Railway · Images → Cloudinary · Domaine → lunariadeco.com
> **Paiement** : KKiaPay (agrégateur MTN MoMo + Moov Money + carte) · Paiement en **espèces** (encaissement confirmé par l'admin)
> **Sécurité 2FA** : Google Authenticator (TOTP)
> **Acteurs** : Visiteur · Client · Administrateur
>
> **Dernière mise à jour** : 21/07/2026
>
> **Légende statut** :
> ✅ Fait · 🟡 Fait partiellement / variante · 🔵 En sommeil (codé mais désactivé) · ❌ Non retenu / remplacé

---

## 1. CATALOGUE & NAVIGATION

### US-001 — Découverte de la boutique ✅
**En tant que** visiteur,
**Je veux** arriver sur une page d'accueil soignée (hero, mises en avant, sections animées),
**Afin de** ressentir l'ambiance de LUNARIA dès la première seconde.

### US-002 — Navigation par catégorie ✅
**En tant que** visiteur,
**Je veux** filtrer les produits et services par catégorie,
**Afin de** trouver rapidement ce qui correspond à mon occasion.
> Catégories administrables (max **20**), gestion admin dédiée.

### US-003 — Fiche produit ✅
**En tant que** visiteur,
**Je veux** voir une fiche produit détaillée (photos, description, prix, disponibilité, note issue des avis),
**Afin de** prendre une décision d'achat éclairée.
> Carrousel d'images, note moyenne affichée (avis modérés).

### US-004 — Fiche service / Décoration sur mesure ✅
**En tant que** visiteur,
**Je veux** voir les offres de décoration clé-en-main avec photos, tarifs, et la note moyenne (sans les commentaires),
**Afin de** comprendre ce que LUNARIA peut créer pour mon événement.
> CTA « Réserver cette prestation » → ouvre le formulaire de planification **pré-rempli**.

### US-005 — Recherche ✅
**En tant que** visiteur,
**Je veux** rechercher un produit ou service par mot-clé,
**Afin de** gagner du temps sans parcourir tout le catalogue.

### US-006 — Galerie de réalisations ✅
**En tant que** visiteur,
**Je veux** voir une galerie de photos de décorations déjà réalisées,
**Afin de** m'inspirer et avoir confiance dans la qualité du travail.

### US-056 — Produit « Détaillé » (ballons par douzaine) ✅ *(nouveau)*
**En tant que** client,
**Je veux** commander un produit de type ballons **à la douzaine**, en choisissant les couleurs (avec stock par couleur et par taille) et via un bouton « +12 »,
**Afin de** composer facilement ma commande de ballons.
> Prix affiché « À partir de X F » (pas de fourchette). Stock par couleur × taille, source de vérité serveur.

### US-057 — Blog ✅ *(nouveau)*
**En tant que** visiteur,
**Je veux** lire des articles de blog (conseils déco, inspirations),
**Afin de** m'informer et découvrir l'univers LUNARIA.
> CRUD complet côté admin.

---

## 2. INSCRIPTION & AUTHENTIFICATION

### US-007 — Création de compte ✅
**En tant que** visiteur,
**Je veux** créer un compte (nom, email, téléphone format Bénin),
**Afin de** passer des commandes et suivre mes achats.
> **Compte obligatoire** pour commander/payer/favoris/chat/planifier ; navigation libre sinon.

### US-008 — Connexion ✅
**En tant que** client,
**Je veux** me connecter avec email et mot de passe,
**Afin d'** accéder à mon espace personnel.
> Token de connexion **expire au bout de 24 h**.

### US-009 — 2FA Google Authenticator ✅ *(remplace l'OTP SMS)*
**En tant que** client,
**Je veux** protéger mon compte avec Google Authenticator (TOTP, gratuit),
**Afin de** sécuriser l'accès sans dépendre de SMS payants.
> ❌ L'OTP par SMS initialement prévu a été abandonné au profit du TOTP.

### US-010 — Réinitialisation de mot de passe via 2FA ✅ *(variante)*
**En tant que** client,
**Je veux** réinitialiser mon mot de passe grâce à Google Authenticator,
**Afin de** récupérer l'accès à mon compte sans email/SMS.
> Les comptes **sans 2FA** ne sont pas récupérables seuls ; badge de rappel 2FA persistant.

---

## 3. PANIER & COMMANDE

### US-011 — Ajout au panier ✅
**En tant que** client connecté,
**Je veux** ajouter un produit à mon panier depuis la fiche produit,
**Afin de** préparer ma commande.
> Panier **persisté par compte** (serveur = source de vérité).

### US-012 — Consultation du panier ✅
**En tant que** client,
**Je veux** voir le contenu de mon panier (produits, quantités, sous-total),
**Afin de** vérifier ma sélection avant de commander.
> Tiroir latéral (drawer), verrouillage du scroll de fond quand ouvert.

### US-013 — Modification du panier ✅
**En tant que** client,
**Je veux** modifier les quantités ou supprimer des articles,
**Afin d'** ajuster ma commande.

### US-014 — Passage de commande ✅
**En tant que** client,
**Je veux** valider ma commande (adresse/zone de livraison, mode de paiement),
**Afin de** finaliser mon achat en quelques étapes.
> Frais de livraison **calculés serveur** selon la zone (anti-fraude). Prix recalculés serveur.

### US-015 — Récapitulatif de commande 🟡
**En tant que** client,
**Je veux** un récapitulatif de commande,
**Afin de** garder une trace de mon achat.
> Récapitulatif **in-app** + notification cloche. Email de reçu **codé mais désactivé** (`MAIL_ENABLED`, cf. US-055).

---

## 4. PLANIFICATION DE DÉCORATION

### US-016 — Demande de planification ✅
**En tant que** client,
**Je veux** soumettre une demande de décoration (type d'événement, date, lieu, budget, inspirations),
**Afin que** l'équipe prépare une offre personnalisée.
> Formulaire **pré-rempli** depuis les CTA des fiches services/produits.

### US-017 — Sélection de créneau ✅
**En tant que** client,
**Je veux** indiquer la date de mon événement / installation,
**Afin de** planifier selon mon emploi du temps.

### US-018 — Suivi de la planification en temps réel ✅
**En tant que** client,
**Je veux** suivre l'état de ma demande (En attente · Devis envoyé · Confirmé · En cours · Terminé) en **temps réel**,
**Afin de** savoir où en est mon projet sans rafraîchir.
> Socket `planning_status` (calqué sur le suivi commande).

### US-019 — Validation du devis ✅
**En tant que** client,
**Je veux** accepter ou refuser le devis envoyé par LUNARIA,
**Afin de** confirmer le projet à distance.

### US-058 — Discussion depuis un événement ✅ *(nouveau)*
**En tant que** client,
**Je veux** un bouton « Discussion » sur le suivi d'un événement, ouvrant la messagerie avec un message pré-rempli,
**Afin de** échanger facilement sur les détails (fil unique).

---

## 5. PAIEMENT

### US-020 — Paiement en ligne (KKiaPay) ✅ *(remplace l'intégration directe MTN/Moov)*
**En tant que** client,
**Je veux** payer en ligne via KKiaPay (MTN MoMo, Moov Money ou carte),
**Afin de** régler rapidement et en sécurité.
> Widget front + **vérification serveur anti-fraude**. Testé OK en sandbox.

### US-021 — Choix de l'opérateur mobile ✅ *(couvert par KKiaPay)*
**En tant que** client,
**Je veux** choisir MTN ou Moov au moment du paiement,
**Afin d'** utiliser mon portefeuille mobile.
> ❌ Les intégrations directes MTN/Moov séparées ont été remplacées par l'agrégateur unique KKiaPay.

### US-022 — Paiement en espèces (encaissement confirmé admin) ✅ *(nouveau)*
**En tant que** client,
**Je veux** choisir « Payer en espèces »,
**Afin de** régler à la livraison / en boutique.
> Trace `CASH` en attente ; **c'est l'admin qui confirme l'encaissement** (« Marquer encaissé »). 🔵 Un système de **QR d'encaissement** a été codé puis **désactivé** (à réactiver plus tard).

### US-023 — Acompte sur décoration ✅
**En tant que** client,
**Je veux** payer un **acompte de 30 %** après acceptation du devis pour réserver la date, puis le solde,
**Afin de** sécuriser ma réservation.
> Montants **dérivés serveur** ; passage auto à CONFIRMÉ + temps réel. En ligne **ou** espèces.

### US-024 — Historique des paiements ✅
**En tant que** client,
**Je veux** voir l'historique de mes paiements avec statuts,
**Afin de** suivre mes transactions.

### US-025 — Reçu de paiement 🟡
**En tant que** client,
**Je veux** une preuve de paiement,
**Afin d'** avoir une trace.
> Confirmation in-app + cloche. Reçu email **désactivé** (cf. US-055).

### US-059 — Blocage livraison/clôture sans paiement ✅ *(nouveau)*
**En tant qu'** administrateur,
**Je veux** qu'aucune commande ne passe **LIVRÉ** ni aucun événement **TERMINÉ** tant que le paiement (en ligne **ou** espèces encaissé) n'est pas **CONFIRMÉ**,
**Afin de** ne jamais livrer/clôturer un impayé.

---

## 6. LIVRAISON

### US-026 — Zones de livraison & frais ✅ *(nouveau, remplace le simple choix de mode)*
**En tant que** client,
**Je veux** saisir mon quartier avec autocomplétion et voir les frais calculés (base zone + essence, plafonnés),
**Afin de** connaître le coût de livraison exact.
> Zones administrables ; frais **recalculés serveur** (anti-fraude).

### US-027 — Suivi de livraison ✅
**En tant que** client,
**Je veux** suivre le statut de ma commande (Préparé · En route · Livré),
**Afin de** savoir quand l'attendre.

### US-028 — Notification de livraison ✅
**En tant que** client,
**Je veux** une notification in-app à chaque changement de statut,
**Afin de** ne pas rater l'arrivée.

### US-029 — Reprise de paiement / états honnêtes ✅ *(nouveau)*
**En tant que** client,
**Je veux** qu'une commande **non payée** ne semble pas validée (bandeau « À payer » + reprise du paiement),
**Afin de** ne pas être induit en erreur sur l'état réel.

---

## 7. MESSAGERIE

### US-030 — Chat client ↔ LUNARIA en temps réel ✅
**En tant que** client,
**Je veux** échanger avec l'équipe LUNARIA en temps réel,
**Afin de** discuter des détails de ma décoration ou livraison.
> Socket.IO (transport **polling** privilégié derrière proxy Railway), token frais, resync à la reprise de visibilité.

### US-031 — Indicateur de saisie & accusés de lecture ✅ *(nouveau)*
**En tant que** client et admin,
**Je veux** voir « en train d'écrire… » et les accusés de lecture (coche « lu »),
**Afin d'** avoir une conversation fluide et claire.

### US-032 — Notifications de nouveaux messages ✅
**En tant que** client,
**Je veux** une notification (son / système / pastille) à chaque message reçu,
**Afin de** ne pas rater une réponse.
> Notifications **dédupliquées** (dedupeKey).

### US-033 — Bandeau WhatsApp d'accueil ✅ *(nouveau)*
**En tant que** client ouvrant une discussion,
**Je veux** un bandeau d'accueil rassurant,
**Afin de** savoir que je serai recontacté.

---

## 8. ESPACE CLIENT (MON COMPTE)

### US-034 — Tableau de bord client ✅
**En tant que** client,
**Je veux** voir un récapitulatif (4 dernières commandes, planifications, messages) et un bouton « Aller en boutique »,
**Afin d'** avoir une vue d'ensemble.
> Menu latéral fixe.

### US-035 — Historique des commandes ✅
**En tant que** client,
**Je veux** voir toutes mes commandes avec détails et statuts,
**Afin de** retrouver une commande.

### US-036 — Avis sur produit livré ✅
**En tant que** client,
**Je veux** noter/commenter un produit après une **commande livrée** (achat vérifié),
**Afin de** partager mon expérience.
> Modéré par l'admin ; note affichée sur la fiche produit.

### US-037 — Avis sur événement terminé ✅ *(nouveau)*
**En tant que** client,
**Je veux** donner mon avis sur un **événement TERMINÉ** depuis « Mes événements » (**pas automatique**),
**Afin d'** évaluer la prestation.
> Modéré par l'admin ; note affichée sur la fiche service.

### US-038 — Produits favoris ✅
**En tant que** client,
**Je veux** sauvegarder des produits en favoris,
**Afin de** les retrouver facilement.
> Persistés par compte.

---

## 9. INTERFACE ADMINISTRATION

### US-039 — Tableau de bord admin ✅
**En tant qu'** administrateur,
**Je veux** voir les KPIs clés,
**Afin de** piloter l'activité quotidienne.

### US-040 — Gestion des produits ✅
**En tant qu'** administrateur,
**Je veux** créer/modifier/archiver des produits (dialogue de **choix du type** : Standard / Détaillé), avec photos, prix, stock, catégorie,
**Afin de** maintenir le catalogue à jour.
> Type « Détaillé » = ballons (stock par couleur × taille, sélecteur de couleur type Windows).

### US-041 — Gestion des catégories ✅ *(nouveau)*
**En tant qu'** administrateur,
**Je veux** gérer les catégories (limite **20**),
**Afin d'** organiser le catalogue.

### US-042 — Gestion du stock & alertes ✅
**En tant qu'** administrateur,
**Je veux** voir le stock, recevoir un **modal d'alerte** (rupture + bientôt épuisé) à la connexion et sur la page produits, et cliquer un produit pour surligner sa ligne,
**Afin de** réapprovisionner à temps.
> Stock **décrémenté à la commande** (réservation) ; **restauré à l'annulation** ; pas décrémenté à l'ajout panier.

### US-043 — Gestion des fournisseurs ✅ *(nouveau)*
**En tant qu'** administrateur,
**Je veux** gérer les fournisseurs,
**Afin de** suivre mes approvisionnements.

### US-044 — Gestion des services / décorations ✅
**En tant qu'** administrateur,
**Je veux** créer et gérer les offres de décoration,
**Afin de** présenter les prestations correctement.

### US-045 — Gestion des commandes ✅
**En tant qu'** administrateur,
**Je veux** voir toutes les commandes, les filtrer, voir la **date + heure**, et mettre à jour le statut,
**Afin de** traiter les commandes efficacement.

### US-046 — Gestion des planifications ✅
**En tant qu'** administrateur,
**Je veux** voir les demandes (avec **date + heure du dépôt**), envoyer des devis, confirmer/refuser, avec **recherche côté serveur** (toute la base),
**Afin de** gérer le calendrier des prestations.

### US-047 — Gestion des livraisons & zones ✅
**En tant qu'** administrateur,
**Je veux** gérer les livraisons et administrer les **zones de livraison** (frais base + essence),
**Afin d'** assurer et tarifer les livraisons.

### US-048 — Gestion des paiements ✅
**En tant qu'** administrateur,
**Je veux** voir les transactions, filtrer (En ligne / Espèces), et **confirmer les encaissements espèces** (« Marquer encaissé »),
**Afin de** contrôler la trésorerie.

### US-049 — Messagerie admin ✅
**En tant qu'** administrateur,
**Je veux** répondre aux messages depuis l'interface admin,
**Afin de** centraliser les conversations.

### US-050 — Gestion des utilisateurs ✅
**En tant qu'** administrateur,
**Je veux** voir les clients, leurs commandes et leur historique,
**Afin de** les accompagner.

### US-051 — Gestion des promotions ✅
**En tant qu'** administrateur,
**Je veux** créer des codes promo / offres,
**Afin d'** animer commercialement le site.

### US-052 — Modération des avis ✅
**En tant qu'** administrateur,
**Je veux** modérer les avis clients (produits **et** événements),
**Afin de** maintenir la fiabilité des témoignages.

### US-053 — Gestion du blog ✅ *(nouveau)*
**En tant qu'** administrateur,
**Je veux** créer/modifier des articles de blog,
**Afin d'** alimenter le contenu éditorial.

### US-060 — Recherche globale admin ✅ *(nouveau)*
**En tant qu'** administrateur,
**Je veux** chercher produits/clients/commandes/services/blog en une seule requête depuis le header,
**Afin de** naviguer vite dans le back-office.

---

## 10. EXPÉRIENCE VISITEUR & CONVERSION

### US-061 — SEO ✅ *(nouveau)*
**En tant que** propriétaire du site,
**Je veux** des meta par page, robots/sitemap et JSON-LD,
**Afin d'** être bien référencé.

### US-054 — Site responsive mobile-first ✅
**En tant que** visiteur sur mobile,
**Je veux** naviguer confortablement depuis mon téléphone,
**Afin de** commander à tout moment.
> Parcours client bien adapté ; carrousels, boutons d'achat et favoris optimisés mobile ; scroll haut à la navigation ; pull-to-refresh préservé.

### US-055 — Emails transactionnels 🔵
**En tant que** client,
**Je veux** recevoir des emails (bienvenue, reçu, panier abandonné),
**Afin d'** être informé hors application.
> **Codé (Brevo REST) mais désactivé** via `MAIL_ENABLED` — à réactiver sur demande.

### US-062 — FAQ ✅
**En tant que** visiteur,
**Je veux** trouver des réponses aux questions fréquentes,
**Afin de** ne pas contacter le service client pour des questions simples.

### US-063 — Pop-up d'offre de bienvenue ❌ *(non retenu à ce jour)*
### US-064 — Mode sombre ❌ *(non retenu à ce jour)*

---

## 11. NOTIFICATIONS

### US-065 — Centre de notifications in-app ✅
**En tant que** client et administrateur,
**Je veux** une **cloche** listant les événements (commande, paiement, planification, avis, client, message), persistés et en temps réel,
**Afin d'** être informé sans quitter l'application.

### US-055-bis — Notifications SMS ❌ *(non retenu)*
> Remplacées par les notifications in-app + WhatsApp/téléphone. Pas de SMS payant.

---

## RÉCAPITULATIF (état réel)

| Module | Faits ✅/🟡 | En sommeil 🔵 | Non retenu ❌ |
|--------|:---:|:---:|:---:|
| Catalogue & Navigation | 8 | — | — |
| Inscription & Auth | 4 | — | — |
| Panier & Commande | 5 | — | — |
| Planification | 5 | — | — |
| Paiement | 7 | (QR encaissement) | intégration MTN/Moov directe |
| Livraison | 4 | — | — |
| Messagerie | 4 | — | — |
| Espace Client | 5 | — | — |
| Administration | 15 | — | — |
| Expérience & Conversion | 4 | Emails Brevo | Pop-up bienvenue · Dark mode |
| Notifications | 1 (in-app) | — | SMS |

**Total réalisé : ~62 user stories** (dont plusieurs non prévues au cahier initial : ballons détaillés, blog, zones de livraison, avis événements, 2FA TOTP, cash + blocage paiement, recherche globale admin, SEO, temps réel généralisé).

---

## ÉCARTS PAR RAPPORT AU CAHIER INITIAL

| Prévu initialement | Réalité |
|--------------------|---------|
| MTN MoMo + Moov Money (intégrations directes) | **KKiaPay** (agrégateur unique : MoMo + Moov + carte) + **espèces** |
| OTP par SMS | **Google Authenticator (TOTP)**, gratuit |
| Réinit. mot de passe par SMS/email | Réinit. via **2FA (TOTP)** |
| Notifications SMS | Notifications **in-app** (cloche) + WhatsApp |
| Emails transactionnels actifs | **Codés mais désactivés** (`MAIL_ENABLED`) |
| Achat possible en visiteur | **Compte obligatoire** pour commander |
| Rôle « Livreur » distinct | Géré côté **admin** (pas d'espace livreur séparé) |
| Mode sombre / Pop-up bienvenue | **Non retenus** à ce jour |
| Confirmation réception par le client | Statut géré côté **admin** ; blocage paiement avant LIVRÉ/TERMINÉ |

---

## FONCTIONNALITÉS EN SOMMEIL (codées, désactivées, réactivables)

- **QR d'encaissement espèces** : génération d'un QR à la commande/l'acompte cash, scanné en boutique par l'admin (`/admin/encaisser/:token`) pour confirmer l'encaissement. Composants et endpoints conservés intacts, simplement non référencés — réactivables en décommentant. Aujourd'hui : encaissement manuel via « Marquer encaissé ».
- **Emails transactionnels (Brevo)** : bienvenue, reçu, panier abandonné — désactivés via `MAIL_ENABLED`.
