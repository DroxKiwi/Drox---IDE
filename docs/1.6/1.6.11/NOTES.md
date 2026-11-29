# 1.6.11 — notes

**Statut** : porté sur la branche locale `1.6.11` (clôture Cline, harness CORE court, env + `AGENTS.md` racine, outils alignés IDE / OpenCode). Pas encore shippé.
**Base** : Drox `1.6.10` (`c1bcea02b8d` sur `main`).
**Précédent** : [1.6.10](../1.6.10/NOTES.md).
**But** : raccourcir fortement un run. À ~35 tokens/s, une tâche simple peut prendre ~45 minutes parce que le protocole multiplie les tours, pas parce que l’inférence est lente.

## 1. Un seul profil, celui du LLM

Supprimer SLM / MLM / LLM (`local-9b`, `local-27b`, `cloud-full`) et toute la mécanique de gestion des profils (sélection, prompts CORE distincts, allowlists par profil, nudges selon le profil).

Le comportement qu’on garde comme base est celui du profil LLM (`cloud-full` / `session.core`).

La sélection de disponibilité des outils pour le modèle reste, et s’ancre davantage. La régulation L2 (surface `core` / `standard` / `full` / `custom`, clé à molette, `.drox/tools-surface.json`) reste la seule façon de retirer des outils. Un profil n’est plus un plafond.

## 2. Prompt plus proche de Cline

Rapprocher le prompt système de Cline Act sur trois points : la taille, le découpage, la présentation des outils.

Cline Act tient en une page : un plan bref, plusieurs outils dans le même message, une réponse sans outil qui termine. Le CORE parent est un harness court (clôture, parallélisme, style, sécu). Le mode d’emploi des outils est dans les schémas. Date, `<env>` et `AGENTS.md` racine sont injectés au boot.

## 3. Fin de run

La clôture devait déjà être celle de Cline : une réponse face à l’utilisateur, sans appel d’outil, termine le run.

Retirer les reliquats de l’ancien protocole encore écrits dans le prompt et dans le moteur : `answering`, `done`, micro-cycle avant/après chaque édition, `todo_write` obligatoire à chaque transition, `MEMORY.md` en fin de plan.

## 4. Parallélisme

Plusieurs lectures, recherches ou éditions indépendantes dans le même tour, comme Cline : ne pas attendre le résultat d’une lecture avant de demander les autres lectures déjà connues.

Le moteur LLM groupe déjà jusqu’à 8 lectures consécutives si le modèle les émet ensemble. Les profils locaux les exécutent une par une. Avec un seul profil, ce lot parallèle devient le chemin unique. Le prompt doit demander d’émettre ces appels dans le même message, sinon le moteur n’a rien à grouper.

## 5. Moins à relire entre deux actions

- **Lecture groupée.** Un appel peut porter plusieurs chemins (comme `read_files` chez Cline). Aujourd’hui un `file_read` = un fichier, donc N appels et N résultats au tour suivant.
- **Fenêtre de lignes par défaut, numérotée.** Sans plage, renvoyer un extrait borné avec les numéros de ligne, et dire ce qui reste. Aujourd’hui les deux bornes sont obligatoires ensemble, sinon jusqu’à 512 Ko sans numéros : le modèle relit, rate la ligne de `file_edit`, recommence.
- **Recherche qui suffit.** `grep` / recherche renvoie chemin, ligne et fragment, assez pour éditer sans un `file_read` de suivi.
- **Catalogue court dans la requête.** Cline expose environ huit outils. Le défaut LLM envoie le catalogue entier et de longues descriptions à chaque tour. La régulation L2 reste le levier ; le défaut envoyé au modèle doit être le jeu utile, pas tout.
- **Petit fichier en une écriture.** L’interdiction actuelle d’une page complète en un `file_write` (squelette puis sections) multiplie les tours sur une tâche simple. Découper seulement quand le contenu est trop gros.

## 6. Moins à recalculer à chaque tour

- **Plafonner le résultat renvoyé au modèle.** Une lecture ou un `bash` trop long reste dans le tour suivant et se paie à chaque prefill. Couper le résultat, en disant ce qui a été omis.
- **Préfixe stable.** Prompt système et schémas d’outils en tête, le nouveau résultat à la fin. Un serveur qui met ce préfixe en cache ne le recalcule plus. Sans cache, chaque tour relit tout.
