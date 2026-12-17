# Drox 1.6.20

## <span style="color:#3fb950">Nouveautés</span>

**Ajouts : 0**

## <span style="color:#f85149">Corrections</span>

- <span style="color:#3fb950">+</span> Terminal fantôme, cas restant. Les commandes de l’agent dans le terminal de l’IDE ont couvert une partie des blocages. Sur un projet avec un MCP, un lancement de Godot se termine sans retour : le modèle ne reprend pas la main dans le chat. Ce n’est pas à chaque fois. L’origine précise reste à isoler.
- <span style="color:#3fb950">+</span> `web_search` et `web_fetch` restent disponibles pendant toute la session. La régulation ne les retire plus du registre : un appel ne répond plus `unknown tool: web_search`.

**Ajouts : 2** · **Suppressions : 0**

**Total des ajouts : 2** · **Total des suppressions : 0**
