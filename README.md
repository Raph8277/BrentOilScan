# BrentOilScan

Dashboard Next.js pour suivre le Brent en temps reel, comparer un echantillon de prix carburant UE et estimer la part fiscale a partir d'un modele simple d'agregation.

## Architecture cible

```text
[API Brent temps reel]  --->
						   \
							---> [Backend aggregation] ---> [Front dashboard]
						   /
[API prix carburant EU] ---
						   \
							---> [Module taxes / calcul]
						   /
[Datasets taxes UE]
```

Dans cette implementation, le backend d'agregation est porte par une route API Next.js qui :

- interroge OilPriceAPI et API Ninjas pour le Brent ;
- consolide les reponses disponibles ;
- convertit le Brent en cout estime par litre ;
- compare ce cout a un dataset UE embarque pour produire une estimation de taxe.

## Sources de donnees branchees

- p1: GET https://api.oilpriceapi.com/v1/prices/latest?by_code=BRENT_CRUDE_USD
- p2: GET https://api.api-ninjas.com/v1/commodityprice?name=brent_crude_oil

## Modele de calcul

```text
Taxes ~= Prix pompe - cout petrole raffine - distribution
Taxes = (prix carburant final) - (prix petrole brut + raffinage estime)
taxRate = (fuelPrice - estimatedOilCost) / fuelPrice
```

Le dashboard applique aussi :

- une conversion baril -> litre ;
- une conversion USD -> EUR configurable ;
- un cout de raffinage configurable ;
- un cout de distribution configurable.

## Variables d'environnement

Copier .env.example vers .env.local puis renseigner :

- OIL_PRICE_API_TOKEN
- API_NINJAS_KEY
- USD_TO_EUR
- REFINING_COST_EUR_PER_LITER
- DISTRIBUTION_COST_EUR_PER_LITER

Sans cles API, l'application reste fonctionnelle avec une valeur Brent fallback explicite dans l'UI.

## Lancement

```bash
npm install
npm run dev
```

Puis ouvrir http://localhost:3000.

## Points clefs du dashboard

- interface stylisee avec Next.js App Router ;
- rafraichissement automatique configurable depuis l'UI ;
- bouton de refresh manuel ;
- visualisation des sources live, unconfigured ou fallback ;
- tableau comparatif des pays et cartes de fiscalite estimee.

## Fichiers principaux

- app/api/dashboard/route.ts : backend d'agregation.
- lib/services/brent.ts : appels aux APIs Brent et normalisation.
- lib/dashboard.ts : calcul des couts et des taux de taxe.
- components/dashboard-client.tsx : experience front et auto-refresh.
- lib/data/fuel-prices.ts : dataset UE de demonstration.