# Mettre SamaSanté en ligne sur Render

Le projet est prêt à être déployé : un seul service Node, aucun Docker, aucune
base à provisionner. Ce qui suit demande deux connexions à des comptes — GitHub
et Render — que vous devez faire vous-même.

Comptez une vingtaine de minutes la première fois.

## Ce qui a été préparé

| Fichier | Rôle |
| --- | --- |
| `render.yaml` | Décrit le service : build, démarrage, région, variables |
| `.env.example` | Les clés attendues, sans aucun secret |
| `.gitignore` | Exclut `.env`, `node_modules/`, `dist/`, `api/.pgdata/` |
| `npm start` | Lance le serveur seul, interface comprise |

Express sert `dist/` en plus de l'API. C'est ce qui permet de tenir dans un
service unique — sans cela il faudrait un hébergement statique **et** un
serveur, donc deux abonnements et une configuration CORS.

## 1. Publier le code sur GitHub

Le dossier n'est pas encore un dépôt Git.

```bash
git init && git add -A && git commit -m "SamaSante — prototype complet"
```

Connectez-vous ensuite à GitHub. Cette commande ouvre votre navigateur :

```bash
gh auth login
```

Puis créez le dépôt et poussez-le. **Gardez-le privé** : le jeu de données est
fictif, mais un dépôt public de dossier de santé se prête aux malentendus.

```bash
gh repo create samasante --private --source=. --push
```

## 2. Créer le service sur Render

1. Ouvrez [dashboard.render.com](https://dashboard.render.com) et connectez-vous.
2. **New** → **Blueprint**.
3. Autorisez Render à lire votre dépôt GitHub, puis choisissez `samasante`.
4. Render lit `render.yaml` et propose le service déjà configuré. Validez.

Le premier build prend cinq à dix minutes — l'essentiel est la compilation du
frontend et le téléchargement de PGlite.

L'adresse ressemblera à `https://samasante.onrender.com`.

## 3. Vérifier

```bash
curl https://VOTRE-ADRESSE.onrender.com/api/health
```

Réponse attendue : `{"ok":true,"driver":"pglite"}`.

Ouvrez ensuite l'adresse dans un navigateur. Les deux dossiers de démonstration
doivent apparaître. Pour ouvrir directement une structure donnée :

```
https://VOTRE-ADRESSE.onrender.com/?structure=CS-NDIA
https://VOTRE-ADRESSE.onrender.com/?structure=CS-MBOUR
```

## Ce qu'il faut savoir avant de montrer l'adresse à un jury

**Le service s'endort.** L'offre gratuite de Render coupe un service après
quinze minutes sans visite. Le réveil prend trente à soixante secondes, pendant
lesquelles la page reste blanche. **Ouvrez l'adresse cinq minutes avant de
passer**, et laissez l'onglet ouvert.

**Les données se réinstallent toutes seules.** Le disque est éphémère : à chaque
redémarrage, la base repart du jeu de démonstration propre. C'est le
comportement voulu ici — mais cela veut dire qu'une consultation saisie devant
le jury disparaîtra après une mise en veille. Pour la démonstration elle-même,
cela n'a aucune importance : tout se joue en quelques minutes.

**Ne dépendez pas du wifi de la salle.** Le §12 de votre cahier des charges
prévoit déjà ce repli, et il a raison. L'adresse en ligne sert à deux choses :
laisser le jury explorer après votre passage, et prouver que le produit tourne
ailleurs que sur votre portable. La démonstration elle-même reste plus sûre en
local, avec `npm run dev`.

## Passer à un vrai PostgreSQL

Le jour où les données doivent survivre aux redémarrages — un pilote en
structure, pas une démonstration — il n'y a aucune ligne de code à changer.

1. Créez une base sur [Neon](https://neon.tech) ou Supabase, offre gratuite.
2. Copiez l'URL de connexion.
3. Dans Render : **Environment** → **Add Environment Variable** →
   `DATABASE_URL` = l'URL copiée.
4. Redéployez.

Au démarrage, le serveur détecte que la base est vierge, installe le schéma et
le jeu de données, puis s'arrête là — il ne réécrit jamais une base déjà
installée. Les journaux affichent alors `"driver":"postgres"`.

C'est exactement le basculement décrit à la section 12 : le SQL n'utilise
aucune fonction propriétaire, il tourne à l'identique des deux côtés.

## Avant une vraie mise en service

Ces points ne bloquent pas une démonstration, mais ils bloquent un usage réel.
Ils sont signalés dans le code, à l'endroit concerné.

- **Le mot de passe minimal est à quatre caractères** — valeur de démonstration.
  Remonter à douze au minimum, et ajouter une limitation du nombre de tentatives
  de connexion, que le prototype n'implémente pas.
- **`MODE_DEMO=true`** laisse le sélecteur de structure fonctionner sans
  connexion. Le passer à `false` rend le jeton obligatoire sur chaque route.
- **Hébergement** : Render héberge en Europe. Des données de santé sénégalaises
  réelles relèvent de la CDP et devront être hébergées en conséquence.
- **Le calendrier vaccinal et la traduction wolof** restent marqués provisoires,
  en attente de validation externe.
