# Drox 1.6.19

## <span style="color:#3fb950">Nouveautés</span>

- <span style="color:#3fb950">+</span> La compaction part toujours à 85 % de la fenêtre utile. Elle résume tout l’historique jusqu’au dernier message utilisateur, au lieu de s’arrêter dès que le seuil est repassé. Le prompt système et les schémas d’outils restent. Une compaction suivante réécrit le checkpoint précédent : il n’y en a jamais deux empilés.
- <span style="color:#3fb950">+</span> Quatre modes dans le champ du chat et le composer Agents : **I'm Not Crazy**, **Trust Edit**, **Planifier**, **Debug**. **Maj+Tab** les fait défiler dans cet ordre. Le modèle ne peut pas passer en Planifier tout seul.
- <span style="color:#3fb950">+</span> **Planifier** est en lecture seule. Le modèle explore, écrit une courte phrase dans le chat, puis un seul bloc de plan. Pas de question bloquante dans le fil, pas d’écriture disque.
- <span style="color:#3fb950">+</span> Le plan s’ouvre dans un onglet **Plan** (pas un fichier markdown) : **Objectif**, **Approche**, les autres titres du modèle, **Tâches**. Tout est éditable. Les mêmes boutons **Build** / **Cancel** sont en haut de l’onglet.
- <span style="color:#3fb950">+</span> Dans le chat, le markdown du plan reste masqué, y compris après fermeture et réouverture de Drox. On voit la phrase d’intro, puis une carte **Build** / **Cancel**. Le bouton Build à côté du champ de saisie a disparu.
- <span style="color:#3fb950">+</span> **Build** envoie le plan tel qu’il est dans l’onglet (« Applique ce plan validé ») et revient au mode d’écriture d’avant. Si aucun n’avait été choisi, c’est **Trust Edit**. **I'm Not Crazy** seulement s’il avait été sélectionné. **Debug** si on était en Debug. **Cancel** ferme la proposition, sans nouveau run. Quand ce run se termine, le plan reste ouvert en lecture seule et **Build** / **Cancel** ne reviennent pas, ni dans l’onglet ni dans le chat. **Cancel** affiche **Plan canceled**, **Build** affiche **Plan built**. Ce choix est relu à la réouverture : on ne peut pas relancer un plan déjà tranché.
- <span style="color:#3fb950">+</span> **Debug** n’ajoute pas d’onglet. Au début du run, une carte dans le chat propose **Trust Edit** (écritures et shell autorisés) ou **I'm Not Crazy** (permission à chaque fois). La consigne reste : hypothèses, logs dans `.drox/debug-session.log`, reproduction, correctif seulement après les traces, puis retrait des logs. Pas de serveur HTTP, pas de points d’arrêt.
- <span style="color:#3fb950">+</span> Shell : 30 secondes si le modèle ne précise rien. `timeout_min` est en minutes, plafond 60. La commande finie rend la main tout de suite. À la limite, le processus est tué (sauf un shell **persist**, qui reste ouvert) et le retour demande de relancer avec un `timeout_min` plus long.
- <span style="color:#3fb950">+</span> Chaque bash du modèle passe par un terminal **Drox** visible. Une commande, un terminal, fermé quand elle se termine. Le suivant en ouvre un autre. Un shell **persist** reste, réutilisé par son identifiant. On peut le fermer ou **Ctrl+C** : le modèle reprend, il n’y a plus de processus caché.
- <span style="color:#3fb950">+</span> L’onglet Drox s’ouvre avant la frappe, le temps que l’invite du shell apparaisse. La ligne tapée commence par un repère (`Write-Output` sous Windows, `printf` ailleurs) : Drox s’en sert pour ne renvoyer au modèle que la sortie de cette commande. Le `git push` (ou autre) qui suit est bien la commande du modèle. Le titre en fin de carte (« Push vers origin/main ») n’est qu’une description.

**Ajouts : 10**

## <span style="color:#f85149">Corrections</span>

- <span style="color:#3fb950">+</span> Rejouer un ancien message et choisir **Discard & restart** coupe l’historique à ce message. Les tours d’après disparaissent du fil, du journal relu à l’ouverture, et du contexte du modèle. **Keep partial** laisse la réponse partielle et n’envoie rien. **Cancel** ferme la carte.
- <span style="color:#3fb950">+</span> Ce choix n’utilise plus le dialogue standard de l’éditeur. C’est une carte Drox (fond sombre, **Discard & restart** en bouton principal). Échap ou un clic à l’extérieur annule.
- <span style="color:#3fb950">+</span> La question « Do you want to undo N edits? » (fichiers modifiés après le message rejoué) est la même carte : **Yes** et **Cancel**. Elle arrive avant Keep partial / Discard.

**Ajouts : 3** · **Suppressions : 0**

**Total des ajouts : 13** · **Total des suppressions : 0**
