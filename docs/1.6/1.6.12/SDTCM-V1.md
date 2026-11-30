# SDTCM v1 — contrat figé (1.6.12)

Archive code : [`src/vs/workbench/contrib/drox/archive/sdtcm-v1/`](../../../src/vs/workbench/contrib/drox/archive/sdtcm-v1/).  
Tutoriel vivant au moment du snapshot : [`docs/docs_produit/tutorials/sdtcm.md`](../../docs_produit/tutorials/sdtcm.md).  
Spécification d’origine : [`docs/1.6/1.6.4/SDTCM.md`](../1.6.4/SDTCM.md). Carte sans plafond / Map root : [`1.6.9/MAJ/CARTE-RACINE.md`](../1.6.9/MAJ/CARTE-RACINE.md).

Ce fichier décrit le **comportement livré** de la v1. En 1.6.12 le live a été remis sur cette structure ; la tentative terrain est sous `archive/sdtcm-terrain/`.

## Rôle

Carte 2D du workspace, produite par un **rôle dédié** (complétion HTTP, hors `agent.run`, température 0). Pas un AST, pas l’outline VS Code.

Quatre sortes : `type`, `operation`, `value`, `source`. Deux formes : `declare`, `apply`.

## Persistance `.drox/sdtcm/`

| Fichier | Rôle |
|---------|------|
| `map.json` | Carte `version: 1` (entry, bricks, data, placed) |
| `baseline.json` | Texte des fichiers cités à l’acceptation |
| `tags.json` | Schéma de tags utilisateur |
| `root.txt` | Map root, un chemin par ligne |
| `pause.json` | Reprise après Stop |
| `display.json` | Filtres d’affichage |
| `.drox/.SDTCMignore` | Hors arbre (créé au premier passage) |

## Pipeline

Ordre : **build → data → trace → link → tag**. Relancer une étape relance les dépendantes.

Chaque `quote` doit être la ligne réelle du fichier. Refus → « The last map was refused. » `map.json` n’est écrit qu’après acceptation.

**Realign** : diff vs baseline SDTCM (pas git). Puce **SDTCM Align** : à `agent/done` d’un run réussi. Outil `sdtcm_align` : exécuté par l’IDE (`tool/exec`), stub Rust local.

## UI

Panneau activité : Open the map, Map root, Move, Tags. Carte : onglet éditeur SVG, silhouette au dézoom, budget de dessin 480 nœuds, clic → ligne.

## Hors v1

- Rejeu de tests pour suivre une donnée (principe 1.6.4, non branché).
- Terrain disque sans LLM, suivi live des outils agent, indications pendant un run.
