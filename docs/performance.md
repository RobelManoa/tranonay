# Performances

Mesures Lighthouse 12, profil mobile par défaut, sur `vite preview` en local (sans réseau réel : à comparer entre elles,
pas à des mesures en ligne).

Commande, par page, après `npm run build && npm run preview -- --port 4173` :

```bash
CHROME_PATH=<chromium de Playwright> npx lighthouse@12 http://localhost:4173/<page> --output=json --chrome-flags="--headless=new"
```

## Avant optimisation (1er janvier 2027, commit cb79edb)

| Page | Performance | LCP | CLS | TBT | Images | JavaScript |
|---|---|---|---|---|---|---|
| Accueil | 87 | 3,8 s | 0 | 0 ms | 307 Ko | 153 Ko |
| Tarifs | 94 | 2,9 s | 0 | 0 ms | 57 Ko | 147 Ko |
| Chambres | 92 | 3,2 s | 0 | 10 ms | 349 Ko | 144 Ko |

## Après optimisation (1er janvier 2027)

| Page | Performance | LCP | CLS | TBT | Images | JavaScript |
|---|---|---|---|---|---|---|
| Accueil | 86 (−1) | 3,9 s (+0,1) | 0 | 0 ms | 274 Ko (−33) | 181 Ko (+28) |
| Tarifs | 93 (−1) | 3,0 s (+0,1) | 0 | 0 ms | 58 Ko (+1) | 172 Ko (+25) |
| Chambres | 91 (−1) | 3,3 s (+0,1) | 0 | 0 ms | 307 Ko (−42) | 170 Ko (+26) |

**Ce qui a été gagné :** les images pèsent moins (diapositives de l'accueil chargées une par une, largeur de 640 px pour
les téléphones) ; la première photo du carrousel des chambres n'est plus différée ; une règle CSS cassée est retirée.

**Ce qui a coûté :** le JavaScript a grossi d'environ 27 Ko avec les mises à jour de sécurité (dont `react-router` 7 ; la
part de chaque paquet n'a pas été isolée). Les scores baissent d'un point.

**Cible de 90 :** atteinte pour les tarifs et les chambres, pas pour l'accueil (86). Lighthouse y retient comme plus grand
affichage la pastille « Ouvert maintenant », qui attend le JavaScript. Essais sans effet, annulés : chargement différé des
animations, suppression du fondu sur le texte d'accroche ou sur la pastille. Pistes restantes : alléger le JavaScript
commun (contenu et registre des photos embarqués), précharger la première photo.

**Budget :** `npm run check:bundle` échoue si le JavaScript de l'accueil dépasse 344 060 octets non compressés (+10 %).
