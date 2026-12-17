# Ligne de version 1.6

**Prérequis** : [1.5.23](../1.5/1.5.23/README.md) tag `v1.5.23` (hotfix inclus) · ligne 1.5 **clôturée**

---

## Statut actuel

| Dossier | Périmètre | Statut |
|---------|-----------|--------|
| [**1.6.0/**](1.6.0/README.md) | Boucles · compaction · Vague 4 · prompts / Explore · contrats · bash capture | **Freeze** ([CLOSURE](1.6.0/CLOSURE-1.6.0.md)) · pas ship |
| [**1.6.1/**](1.6.1/README.md) | Sous-run par défaut · presets véhicule · charte / polish IDE | **Stable** (`v1.6.1`) |
| [**1.6.2/**](1.6.2/README.md) | Onglets IDE, sync modèle, clôture locale, prompts, connexions, thème Agents et runs parallèles | **Stable** (`v1.6.2`) |
| [**1.6.3/**](1.6.3/README.md) | Clôture full protocol, contexte allégé, probe d’historique (dev) | **Stable** (`v1.6.3`) |
| [**1.6.4/**](1.6.4/README.md) | Régulation, Explain, SDTCM dessiné, clôture sans testing, install en ligne de commande, tutoriels IDE et Agents | **Stable** (release GitHub retirée) |
| [**1.6.5/**](1.6.5/README.md) | Plus-value du full protocol, stabilité des runs, un seul sous-agent à la fois, outils de dev cachés en live | **Stable** (release GitHub retirée) |
| 1.6.7 | Carte SDTCM lisible quel que soit le provider | **Stable** (release GitHub retirée) |
| [**1.6.8/**](1.6.8/README.md) | Médias du répertoire : fiche, pas le corps. Images du chat inchangées | **Stable** (release GitHub retirée) |
| [**1.6.9/**](1.6.9/README.md) | Carte SDTCM sans plafond, plusieurs racines, silhouette lisible | **Stable** (`v1.6.9`) |
| [**1.6.10/**](1.6.10/README.md) | Reprise Cline, règles projet, surface d’outils custom, puis inventaires | **Stable** (`v1.6.10`) |
| [**1.6.11/**](1.6.11/README.md) | Un seul comportement moteur, harness court, cartes `file_edit` par extraits | **Stable** (`v1.6.11`) |
| [**1.6.12/**](1.6.12/README.md) | Fil chat, mermaid, Open VSX, À propos Drox | **Stable** ([`v1.6.12`](https://github.com/DroxKiwi/Drox---IDE/releases/tag/v1.6.12)) |
| [**1.6.13/**](1.6.13/README.md) | Catalogue Hugging Face (picker / panneau, pas le header) | **Stable** ([`v1.6.13`](https://github.com/DroxKiwi/Drox---IDE/releases/tag/v1.6.13)) |
| [**1.6.14/**](1.6.14/README.md) | Wrap du fil / composer = largeur visible, pas la fenêtre | **Stable** ([`v1.6.14`](https://github.com/DroxKiwi/Drox---IDE/releases/tag/v1.6.14)) |
| [**1.6.15/**](1.6.15/README.md) | Contexte, scroll génération, Keep diffs | **Stable** ([`v1.6.15`](https://github.com/DroxKiwi/Drox---IDE/releases/tag/v1.6.15)) |
| [**1.6.16/**](1.6.16/README.md) | Changes overlay, clic diffs, compact du fil, jauge ctx | **Stable** ([`v1.6.16`](https://github.com/DroxKiwi/Drox---IDE/releases/tag/v1.6.16)) |
| [**1.6.17/**](1.6.17/README.md) | Bash du chat, notes 1.6.16 | **Stable** ([`v1.6.17`](https://github.com/DroxKiwi/Drox---IDE/releases/tag/v1.6.17)) |
| [**1.6.18/**](1.6.18/README.md) | Plan, Debug, shell visible, cartes Drox | **Stable** ([`v1.6.18`](https://github.com/DroxKiwi/Drox---IDE/releases/tag/v1.6.18)) |
| [**1.6.19/**](1.6.19/README.md) | Compaction jusqu’au dernier message | **Stable** ([`v1.6.19`](https://github.com/DroxKiwi/Drox---IDE/releases/tag/v1.6.19)) |
| [**1.6.20/**](1.6.20/README.md) | Terminal fantôme restant, outils web toujours là | **Ouverte** |

---

## Git — ne pas polluer `main`

`main` = dernier **produit stable shippé** (aujourd’hui [`v1.6.19`](https://github.com/DroxKiwi/Drox---IDE/releases/latest)). Travail en cours : branche `1.6.20`.

| Branche | Rôle |
|---------|------|
| `main` | Ship. **Pas** de merge `1.6.0`. |
| `1.6.0` | Freeze historique. On **quitte** ; on **ne merge pas** vers `main`. |
| `1.6.1` | Sous-run défaut + presets. Si l’historique est **propre** → PR/merge `main` + tag. |
| `1.6.2` | **Filet git** : si `1.6.1` est trop bruitée, ouvrir depuis `1.6.1` et merger **ça** vers `main` (squash / read-tree [01-BRANCHE](../release/01-BRANCHE.md) §4 B) pour une prod lisible. |

Ouvrir `1.6.1` depuis `main` **perdrait** le freeze. Toujours **depuis** `1.6.0` (snapshot commité), puis bump `droxVersion`.

Process générique : [01-BRANCHE](../release/01-BRANCHE.md) — **sauf** le `checkout -b` depuis `main` tant que 1.6 n’est pas sur `main`.

## Cap de la ligne

Fiabiliser le **drive agent** (fin de run, anti-boucle, compaction durable, jauge tokens, curation du prompt) sans changer le paradigme produit (phases, tools, mémoire).  
Les modèles locaux / flash restent supportés : c’est l’**orchestration** qui doit borner les attracteurs de boucle et alléger la fenêtre (situation card, snip chaud — **pas** de RAG vectoriel du transcript).

---

## Liens

- [Hub 1.5](../1.5/README.md)
- [Opérations release](../release/README.md)
- [Engine (réf. runtime)](../docs_produit/engine/README.md)
- [1.6.0 PLAN contexte sérieux](1.6.0/PLAN-CONTEXT-SITUATION.md)
- [1.6.1 cadrage](1.6.1/CADRAGE.md) — sous-run par défaut, presets véhicule
