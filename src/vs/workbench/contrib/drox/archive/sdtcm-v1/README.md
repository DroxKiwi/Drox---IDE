# Archive SDTCM v1

Snapshot du SDTCM **avant** la carte-terrain (suivi d’agent, silhouette disque sans LLM).

**Non importé.** Ce dossier n’est pas compilé (`src/tsconfig.json` l’exclut). Ne pas l’enregistrer dans `droxSdtcm.contribution.ts`.

**Figé avec** la branche `1.6.12`, contrat : [`docs/1.6/1.6.12/SDTCM-V1.md`](../../../../../../../docs/1.6/1.6.12/SDTCM-V1.md).

## Contenu

| Copie | Original vivant |
|-------|-----------------|
| `browser/sdtcm/` | `src/vs/workbench/contrib/drox/browser/sdtcm/` |
| `common/sdtcm/` | `src/vs/workbench/contrib/drox/common/sdtcm/` |
| `test/common/sdtcm/` | `src/vs/workbench/contrib/drox/test/common/sdtcm/` |
| `electron-browser/tools/droxSdtcmAlignTool.ts` | `src/vs/workbench/contrib/drox/electron-browser/tools/droxSdtcmAlignTool.ts` |

Les imports relatifs visent l’arbre **original** (`../../common/sdtcm`, etc.). Ils sont volontairement cassés ici.

## Restaurer

Remplacer les originaux par ces copies, **puis** ne plus s’appuyer sur l’archive. Recoller aussi le tutoriel produit si besoin : `docs/docs_produit/tutorials/sdtcm.md`.
