# 1.6.13 — notes

**Statut** : **stable** (`v1.6.13`). Catalogue Hugging Face (recherche / fit machine / download Hub).
**Base** : Drox `1.6.12` (`325312a8322` sur `main`, tag `v1.6.12`).
**Précédent** : [1.6.12](../1.6.12/NOTES.md).

Notes produit : [archives/1.6.13.md](../../releases-notes/archives/1.6.13.md). Archive de la 1.6.12 : [archives/1.6.12.md](../../releases-notes/archives/1.6.12.md).

## Catalogue Hugging Face (décidé)

Référence UX : LlamaForge Discover. Hub = index + blobs ; **fit local** (VRAM + RAM + SSD libre + CPU), pas d’API Hub. Lignes colorées (plus de pastilles). Probe PC par défaut ; override VRAM/RAM/SSD/CPU avec Save / Reset. Tri par défaut « This PC ».

**Où ça vit** (on part là-dessus) :

- **Entrée** : action secondaire à côté du sélecteur de modèle et de Change connection, plus l’état vide de la liste (« aucun modèle local »). Commande palette en plus. Pas d’icône titlebar à côté du tutoriel, pas de pastille `(HF)` dans le chrome.
- **Surface** : un panneau (vue latérale ou grande feuille), une instance pour la fenêtre, téléchargement en fond (pause / reprise). Pas un popover header.
- **Rôle** : acquisition de poids pour le backend déjà connecté (Ollama / vLLM / LM Studio…), pas un nouveau provider. Le provider `huggingface` existant reste le cloud HF.
- **Après download** : GGUF sur disque (`~/.drox/models/{repo}/…`). Pas un `ollama pull`.

**Destination v1** : `GET huggingface.co/{repo}/resolve/main/{file}` (LFS / CDN), écriture locale. Token `hf_` si le repo est gated (connexion Hugging Face ou `HF_TOKEN`).

Découverte first-run : empty state ou pas de tutoriel, pas un bouton chrome permanent.
