# Sondage — Livre pour étudiants en santé (Togo)

Application web de sondage mobile-first, 100 % en français (tutoiement), sans dépendance : il suffit de Node.js.

## Pages

- `/` : page publique du sondage (6 questions, une par écran, barre de progression, partage WhatsApp).
- `/resultats` : page privée protégée par mot de passe (statistiques, graphiques en barres, classement Q3, témoignages Q6, export CSV).

## Lancer en local

```bash
node server.js
```

Puis ouvrir `http://localhost:3000`.

## Choisir ton mot de passe

Le mot de passe de la page `/resultats` se définit avec la variable d'environnement `RESULTATS_PASSWORD` :

```bash
RESULTATS_PASSWORD="MonMotDePasseSecret" node server.js
```

Si tu ne la définis pas, le mot de passe par défaut est `changemoi` (un avertissement s'affiche dans les logs : pense à le changer avant la mise en ligne).

## Base de données

- Chaque réponse est enregistrée dans `data/reponses.json` (date + Q1 à Q6), sans nom, sans numéro : réponses anonymes.
- Une seule réponse par appareil : un identifiant anonyme est stocké dans le navigateur (localStorage) et le serveur refuse les doublons.
- Pense à sauvegarder régulièrement le fichier `data/reponses.json` (c'est toute ta base de données).

## Export

Depuis la page `/resultats`, bouton « Exporter en CSV » : fichier compatible Excel / Google Sheets (séparateur `;`, encodage UTF-8 avec BOM).

## Mise en ligne (gratuit ou presque)

Le serveur n'a aucune dépendance, donc il fonctionne sur :

- **Render / Railway / Fly.io** : crée un service Node, commande de démarrage `node server.js`, ajoute la variable `RESULTATS_PASSWORD`. Note : sur ces plateformes le système de fichiers peut être éphémère — préfère un disque persistant ou un petit VPS pour ne pas perdre les réponses.
- **VPS (recommandé pour garder les données)** : copie le dossier, lance `node server.js` derrière Nginx avec un certificat HTTPS (par exemple via Caddy : `ton-domaine.com { reverse_proxy localhost:3000 }`).

## Sécurité

- Page `/resultats` protégée par mot de passe, avec limitation à 20 tentatives par IP toutes les 15 minutes.
- Aucune donnée personnelle n'est collectée.
