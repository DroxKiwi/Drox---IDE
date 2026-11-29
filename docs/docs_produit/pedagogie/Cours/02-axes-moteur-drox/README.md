# Les grands axes du moteur Drox

Sommaire en une requête — parcours linéaire typique (IDE).

```text
TOI  « corrige ce bug »
  │
  ▼
1. CLIENT          (IDE / TUI · agent.run)
  │
  ▼
2. RÉGULATION      (notes L1–L5 · Auto)
  │
  ▼
3. CONTEXTE        (Codebase / RAG · .drox · session)
  │
  ▼
4. BOUCLE AGENT    (tours jusqu’à un message sans outil)
  │
  ├─► 5. BACKEND LLM     (Ollama / OpenAI-compat)
  ├─► 6. HARNESS         (CORE court · schémas d’outils)
  ├─► 7. GATES / NUDGES  (freins · relances · SyntheticDone)
  └─► 8. OUTILS          (bash · edit · permissions · parallèle)
  │
  ▼
9. RÉPONSE         (agent/done · visible)
```

**Dans l’ordre :**

1. **Client** (IDE / TUI · `agent.run`) — envoie ta question au moteur.
2. **Régulation** (notes L1–L5 · Auto) — surface d’outils et densité des consignes.
3. **Contexte** (Codebase / RAG · `.drox` · session) — historique, mémoire, éventuellement extraits de code.
4. **Boucle agent** — `drive_inner` : on répète 5→8 jusqu’à un tour **sans outil**.
5. **Backend LLM** (Ollama / OpenAI-compat) — le modèle *génère* du texte, il n’orchestre pas.
6. **Harness** — CORE court ; le détail des outils est dans les schémas.
7. **Gates / nudges** — le moteur bloque ou relance si ça dérive ; anti-boucle → **SyntheticDone**.
8. **Outils** (bash · edit · permissions · jusqu’à 8 en parallèle) — le moteur agit selon les droits.
9. **Réponse** (`agent/done` · visible) — résultat final, parcours rejouable.

Le modèle **génère**. Le moteur **orchestre**. Chaque axe a sa place dans ce parcours.

Détail pédagogique : [02-boucle-agent.md](../../02-boucle-agent.md) · [07-phases-et-gates.md](../../07-phases-et-gates.md).
