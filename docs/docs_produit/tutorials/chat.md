# Chat

La discussion est le même fil dans les deux fenêtres. Dans l’IDE elle est à droite de l’éditeur. Dans Agents elle occupe le centre, avec les sessions à gauche. Le bouton **Open in Agents** / **Open in Editor** du header change de fenêtre sans changer le dossier ouvert. `Ctrl+L` et `Ctrl+Shift+L` pilotent le chat de l’IDE. La largeur du chat IDE a un plancher d’environ 35 % et peut se replier d’un coup. La fenêtre Agents n’a pas ce plancher.

## Envoyer un message

1. Ouvre un dossier.
2. Choisis une connexion et un modèle (Ollama, ou un provider du catalogue, ou un serveur OpenAI-compatible).
3. Écris le message et envoie-le.

Le process `drox --serve` reçoit `agent.run`. La boucle `drive_inner` enchaîne tours de modèle et appels d’outils, puis `agent/done`. Stop envoie `agent.cancel`.

Un seul comportement moteur. Les outils indépendants du même message partent ensemble (jusqu’à 8). `ask_user_question` est disponible : une question à la fois. Un run parent se ferme sur un tour sans outil. Le mode professeur n’existe plus. Pour retirer des outils : surface **Regulation** (`core` / `standard` / `full` / `custom`).

## Modes

Les vignettes du champ de saisie (IDE et composer Agents) règlent `drox.permissionMode`. **Maj+Tab** les fait défiler dans cet ordre. Le modèle ne peut pas passer en Planifier tout seul.

| Vignette | Effet |
|----------|--------|
| **I'm Not Crazy** | Chaque outil qui modifie le workspace demande confirmation. |
| **Trust Edit** | Les écritures et le shell passent sans confirmation une par une. |
| **Planifier** | Lecture seule. Le modèle explore, écrit une courte phrase dans le chat, puis un seul bloc de plan. Pas de question bloquante, pas d’écriture disque. |
| **Debug** | Pas d’onglet en plus. Au début du run, une carte propose **Trust Edit** ou **I'm Not Crazy** pour ce run. La consigne demande des hypothèses, des logs dans `.drox/debug-session.log`, une reproduction, un correctif seulement après les traces, puis le retrait des logs. |

**Planifier.** Le plan s’ouvre dans un onglet **Plan** (Objectif, Approche, les autres titres, Tâches), éditable. Le markdown du plan reste masqué dans le chat. Une carte **Build** / **Cancel** est dans le chat et en haut de l’onglet. **Build** envoie le plan tel qu’il est dans l’onglet et revient au mode d’écriture d’avant (Trust Edit si aucun n’avait été choisi). **Cancel** ferme la proposition. Quand le run se termine, le plan reste ouvert en lecture seule et les boutons ne reviennent pas. Le choix **Plan built** ou **Plan canceled** est relu à la réouverture.

**Rejouer un message.** Si des fichiers ont été modifiés après ce message, une carte demande d’abord d’annuler ces éditions (**Yes** / **Cancel**). Ensuite, si la réponse a déjà du texte ou des outils : **Keep partial** laisse la réponse partielle, **Discard & restart** coupe l’historique à ce message (fil, journal, contexte du modèle). **Cancel** ferme la carte. Échap ou un clic à l’extérieur annule.

Le détail des permissions moteur est dans [tools-and-permissions.md](../engine/tools-and-permissions.md).

## Shell

Chaque `bash` du modèle passe par un terminal **Drox** visible. Une commande, un terminal, fermé quand elle se termine. Un shell **persist** reste ouvert et se réutilise par son identifiant. Le fermer ou **Ctrl+C** rend la main au modèle.

Sans durée précisée, la limite est 30 secondes. `timeout_min` est en minutes, plafond 60. Une commande déjà finie rend la main tout de suite. À la limite, le processus est tué (sauf **persist**) et le retour demande de relancer avec un `timeout_min` plus long.

L’onglet s’ouvre avant la frappe. La ligne commence par un repère (`Write-Output` sous Windows, `printf` ailleurs) : Drox ne renvoie au modèle que la sortie de cette commande. Le titre en fin de carte est une description, pas la commande.

## Contexte affiché

La puce à côté du modèle est `drox.numCtx`, la fenêtre demandée au provider (64k, 128k, 256k, 1M, …). 256k correspond au préréglage 262 144.

Le pied de discussion montre deux lectures :

- **estim.** — compteur interne du moteur (`RoughTokenCounter`) sur le transport envoyé au modèle, après préparation de l’historique.
- **provider** — ce que le provider a réellement compté. Pour Ollama, c’est `prompt_eval_count` du chunk `done`, qui compte le texte et pas les images mises à part.

L’autocompaction part à 85 % de la fenêtre utile (fenêtre annoncée moins 20 000 tokens de réponse). Elle résume alors tout l’historique jusqu’au dernier message utilisateur. Ce message et la suite du tour restent en clair, avec le prompt système et les schémas d’outils. Le résumé tient dans un checkpoint court.

## Images collées dans le chat

Une image jointe au message est envoyée au modèle à chaque tour de la session. Une copie est aussi écrite sous `.drox/attachments/`, et le texte du message liste ce chemin. Le compteur **estim.** traite le base64 comme du texte : une image lourde peut afficher `1M` alors que le provider, qui ne compte que le texte, affiche quelques dizaines de milliers. L’image reste dans le transcript, donc elle revient au tour suivant.

Les images, sons et vidéos **trouvés dans le dossier** ne suivent pas ce chemin. `file_read` et `grep` renvoient une fiche (nom, chemin, taille, type) sans le corps. Une sortie `bash` qui n’est pas du texte devient aussi une fiche. Le SVG et les sources texte restent lisibles. Voir [edition-et-dossier-drox.md](edition-et-dossier-drox.md).

## Puces du composer

- La puce de contexte ouvre le choix de `numCtx`.
- **Codebase** arme un inject plus large pour le prochain envoi. Voir [codebase.md](codebase.md).
- **SDTCM Align** demande un réalignement de la carte à la fin d’un run réussi. Cet appel est hors de la boucle agent et consomme des tokens. Voir [sdtcm.md](sdtcm.md).

## Sessions

Reprendre une discussion relit le transcript et lance un nouvel `agent.run` avec cet historique. Compacter ou tronquer passe par `session.compact` et `session.truncateAfterLastUser`. Les fichiers de session du workspace sont sous `.drox/sessions/`. Le moteur garde aussi des transcripts dans `~/.drox/sessions/`.
