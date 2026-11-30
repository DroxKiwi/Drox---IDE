# Archive SDTCM terrain (tentative 1.6.12)

Snapshot de la carte **disque + suivi d’agent + caméra + épingles**, avant retour à la v1 fonctionnelle (rôle LLM, Launch / Realign / tags).

**Non importé.** Exclu de la compilation comme le reste de `archive/`.

## Contenu

| Copie | Ce que c’était |
|-------|----------------|
| `browser/sdtcm/` | Éditeur SVG, silhouette, overlay `track-*`, follow caméra |
| `common/sdtcm/` | dont `track/droxSdtcmTrack.ts` et `droxSdtcmPins.ts` |
| `test/common/sdtcm/` | Tests terrain |

Les imports relatifs visent l’arbre original et sont cassés ici.

La **v1** est de nouveau le code vivant (`browser/sdtcm`, `common/sdtcm`). Copie figée aussi sous `archive/sdtcm-v1/`.
