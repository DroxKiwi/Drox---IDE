# 1.6.15 — notes

**Statut** : **stable** (`v1.6.15`). Lot principal : **gestion du contexte** (jauge, compaction, chat long), Keep diffs, prompts plus courts.
**Base** : Drox `1.6.14` (`edbe1a091fc` sur `main`, tag `v1.6.14`).
**Précédent** : [1.6.14](../1.6.14/NOTES.md).

Notes produit : [archives/1.6.15.md](../../releases-notes/archives/1.6.15.md). Archive de la 1.6.14 : [archives/1.6.14.md](../../releases-notes/archives/1.6.14.md).

Analyse / comparaison : [CONTEXTE.md](CONTEXTE.md).

## Avancement

- [x] **1. Jauge** — un `used / max` calibré provider, plus de suffixes `estim.` / `provider`.
- [x] **2. Interaction jauge** — camembert, hover (compaction), clic = `session.compact`.
- [x] **3. Chat long** — recherche historique ancien **à la demande**, pas d’heuristique.
- [x] **4. Compaction proactive** — compact avant l’appel, anti-OOM (Cline / Pi / OpenCode).
- [x] **5. Scroll génération** — plus d’auto-scroll / auto-focus si l’utilisateur a quitté le bas.
- [x] **6. Keep diffs** — Keep all / fichier / hunk (cadrage Cursor).
- [x] **7. Diffs dans le fil** — repliés par défaut (Cursor) : aperçu des premières lignes changées, pas de scroll interne ; déplié = diff entier + scroll.

## Décidé (cadrage utilisateur)

Quatre chantiers, un même but : **ne plus OOM**, jauge **crédible**, même fil **presque indéfini**.

### 1. Jauge et budget — même vérité tous providers

Le calcul de contexte Drox **dérive selon le provider** (Ollama `num_ctx` / usage, OpenAI-compat, cloud…). Conséquence : le modèle peut **dépasser** la fenêtre réellement allouée → OOM / rejet provider.

**Cible** :

- Un **seul budget** pour shrink, compact, blocage et affichage : la fenêtre **effective** du modèle (plafond provider ∩ `numCtx` utilisateur), pas un estimateur d’un côté et `usage.input_tokens` de l’autre.
- L’affichage `ctx used / max` est **le plus proche possible** de ce que le provider va facturer / charger (pas « estim. » vs « provider » qui se battent). **Fait (jauge)** : un event `context_usage { used, max }` ; après un tour `used` = `input_tokens` provider, avant ça estimate × ratio calibré ; plus de suffixes UI.
- Stabiliser **tous providers** : même politique, même unités, même réserve output.

### 2. Interaction jauge — hover + clic = compact forcé

Sur la pastille **ctx** d’une discussion :

- **Survol** : popup qui dit ce que fait le clic (forcer une compaction).
- **Clic** : compaction de contexte **immédiate** (même pipeline que `/compact` / `session.compact`), pas un autre chemin.
- **Camembert** à gauche du chiffre : cercle vide qui se remplit selon `used / max` utilisateur (orange ≥ 85 %, rouge ≥ 97 %).

**Fait (interaction jauge)** : hover + clic → `compactCurrentSession` ; pie CSS `conic-gradient`.

### 3. Chat long — historique ancien **à la demande**, pas d’heuristique

Un fil peut vivre **presque indéfiniment**. Exemple : transcript **1M** de tokens cumulés, modèle plafonné à **256k**. L’utilisateur doit pouvoir demander : « tu te souviens, on avait parlé de ça il y a un moment ? » et obtenir une **recherche dans l’historique ancien** (hors fenêtre courante).

**Interdit** : heuristique du type « on injecte tout seul un vieux morceau parce que le message courant *ressemble* ». Pas de rappel automatique.

**Autorisé** : un **accès explicite** (question utilisateur → outil / retrieval). L’**embed** du JSONL / des checkpoints de compaction est une piste valable ; ce n’est pas une heuristique de compact, c’est une **recherche à la demande**.

Le transcript compacté **reste sur disque** (Pi/OpenClaw : compact change ce que le modèle *voit*, pas ce qui est *sauvé*). La fenêtre 256k n’efface pas le 1M.

**Fait** : `*.history.jsonl` append-only ; `session_search` lexical sur cette archive, **hors** famille mémoire (toujours exposé) ; appel seulement si l’utilisateur demande un rappel.

### 4. Compaction **proactive** — s’interdire l’OOM

La compaction actuelle (seuil autocompact, chars/3, facteur d’underestimate, blocage 97 %) **n’empêche pas** le dépassement réel selon le tokenizer provider.

**Cible** : compact **avant** l’appel, avec **tête** (buffer % de la fenêtre + réserve output), plus **une** reprise si le provider refuse encore (overflow recovery). S’aligner sur ce que font **Cline**, **Pi / OpenClaw**, **OpenCode** — détail dans [CONTEXTE.md](CONTEXTE.md). Pas coller leur TypeScript : contrat, réécrire en Drox.

**Fait** : seuils pre-request sur tokens **calibrés** (ratio provider, ×2 tant qu’aucun `input_tokens`) ; autocompact **85 %** de la fenêtre effective (réserve output déjà ôtée) ; shrink **avant** HTTP ; overflow `context_length` / OOM → **une** recovery basic (flag non reset à chaque itération).

### 5. Scroll du fil pendant la génération (visuel)

Pendant le stream, scroller le chat haut/bas **sacade** : un auto-scroll / auto-focus ramène en bas (ou re-focus la dernière bulle).

**Constat (1.6.14, discussion native)** :

- `autoScroll: mode !== Ask` (Trust Edit / agent) : le widget **recale en bas** tant que la dernière réponse `renderData` est en cours, même si on n’est plus en bas (`chatWidget.ts` `_layoutListForInputHeight` + `scrollToEnd` → `tree.reveal`).
- À l’envoi : `setScrollLock(true)`. **Aucun** `setScrollLock(false)` dans le repo : le verrou n’est pas relâché au wheel utilisateur.
- `reveal` de la dernière ligne peut **prendre le focus** de la liste → sensation d’auto-focus + combat avec le scroll manuel.
- Bloc « thinking » : auto-scroll interne (`chatThinkingContentPart`) en plus du fil.

**Cible** : si l’utilisateur a quitté le bas du fil, ne plus `reveal` / focuser la dernière bulle jusqu’à ce qu’il y revienne (bouton bas ou stick). Même règle webview `#log` (`logStickToBottom`).

**Fait (native)** : `scrollLock` suit le bas (seuil 56 px) ; molette hors du bas → plus de `scrollToEnd` / `reveal` jusqu’au chevron ou au retour en bas. Webview `#log` déjà sur `logStickToBottom`.

Noté produit : [latest.md](../../releases-notes/latest.md).

### 6. Keep des diffs agent — trois niveaux (Cursor)

Le clic sur un diff du fil **ouvre déjà** le fichier dans l’IDE. À garder.

**Cible** (contrôle plus fin, lecture visuelle) :

1. **Run** — en fin de run, un bouton **Keep all** au-dessus du composer (là où on écrit).
2. **Fichier** — clic sur un diff du chat → le fichier s’affiche **avec les diffs** dans l’IDE ; un **Keep** par fichier conserve uniquement ce fichier.
3. **Hunk** — dans l’éditeur, chaque modification (hunk) a son **Keep** pour accepter hunk par hunk.

L’overlay actuel Changes / Commit n’est **pas** ce contrat (git session, pas revue Cursor des edits agent).

**Fait** : les `externalEdit` Drox (déjà sur disque) sont **ingérés** dans la session d’édition chat — Keep All au-dessus du composer, Keep fichier, Keep hunk dans l’éditeur. Clic sur la pilule du fil = ouvrir le fichier (diffs inline), pas un diff snapshot à côté.

Noté produit : [latest.md](../../releases-notes/latest.md).

### 7. Diffs dans le chat — repliés, puis tout le fichier

Référence visuelle : cartes Cursor (en-tête fichier `+N -M`, corps **diff coloré**, replié).

**Replié (défaut)** :

- Hauteur **bornée** : assez pour voir les **premières lignes réellement modifiées** (hunks `+`/`-`, pas le bruit de contexte), **pas** assez pour voler le scroll du fil.
- **Pas de scroll interne** sur le bloc (`overflow: hidden`) : la molette continue de scroller **la discussion**.
- Un clic sur l’en-tête (chevron / nom de fichier) **déplie**.

**Déplié** :

- Tout le diff du fichier.
- **Scroll interne** autorisé sur ce bloc.
- Clic fichier → ouvrir dans l’éditeur (déjà vrai, à garder). Keep §6 est un chantier **séparé** (accepter les edits), pas ce chrome.

S’applique au fil **native** (cartes `fileChange` / codeblock diff) **et** webview `#log` (`.msg-file-change`) pour le même contrat.

**Fait** : replié par défaut (peek `+/-`, `overflow: hidden`) ; chevron / en-tête déplie (scroll interne) ; clic chemin = ouvrir l’éditeur.

## Hors 1.6.15 (sauf si ça bloque le lot)

- Changer le paradigme phases / tools / mémoire workspace.
- RAG vectoriel **automatique** du message courant (interdit ci-dessus).
- Refonte UI hors jauge ctx, scroll §5, Keep §6 et diffs fil §7.
