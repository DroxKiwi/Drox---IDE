# Models

L’onglet **Models** (barre d’activité) cherche des dépôts GGUF sur Hugging Face et les enregistre sur la machine. Ce n’est pas un nouveau provider : le modèle de discussion reste celui de la connexion déjà choisie (Ollama, vLLM, LM Studio, …). Le provider cloud Hugging Face, lui, n’est pas ce téléchargement.

La recherche porte un mot (`qwen coder`, `llama`, …). **Search** interroge le Hub. Le tri par défaut est **This PC**. Les autres tris : **Downloads**, **Updated**, **Likes**, **Trending**.

Chaque ligne est colorée selon la machine : VRAM, RAM, disque, CPU. Les mentions **FITS**, **TIGHT**, **CPU** et **NO** disent si le fichier tient ici. **Download** écrit le GGUF sous `~/.drox/models/{repo}/`. **Cancel** interrompt le transfert. Un dépôt **gated** demande un jeton `hf_` (connexion Hugging Face ou `HF_TOKEN`).

Les champs **VRAM GB**, **RAM GB**, **SSD GB**, **CPU cores** et **CPU** partent d’une sonde de la machine. **Save** fige un override. **Reset** revient à la sonde (**This PC**).
