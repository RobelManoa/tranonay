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
