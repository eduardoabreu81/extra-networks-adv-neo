# 🔎 Extra Networks Advanced

<div align="center">

[![Forge Neo](https://img.shields.io/badge/Forge-Neo-blue)](https://github.com/Haoming02/sd-webui-forge-classic/tree/neo)
[![reForge](https://img.shields.io/badge/reForge-Gradio_6-blue)](https://github.com/Panchovix/stable-diffusion-webui-reForge)
[![Gradio](https://img.shields.io/badge/Gradio-4.40_%7C_6-orange)](https://gradio.app/)
[![Version](https://img.shields.io/badge/Version-0.4.0-brightgreen)](https://github.com/eduardoabreu81/extra-networks-adv-neo)
[![License](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

> **Extension for [Stable Diffusion WebUI Forge - Neo](https://github.com/Haoming02/sd-webui-forge-classic/tree/neo) and [reForge](https://github.com/Panchovix/stable-diffusion-webui-reForge)**

</div>

A precise search and folder filter for the **Extra Networks** tabs (LoRA, Checkpoints, Textual Inversion). Find a LoRA by its **Civitai name or trigger words** even when the file is called `1.safetensors`, pick **folders** without them leaking into the search box, and narrow the list down by **base model** with one click.

> [!Important]
> Extra Networks Advanced replaces the search and the folder filter, and keeps the cards of closed tabs out of the page. The cards themselves, sorting, tree view and Refresh stay Forge Neo's own. Turn either part off in Settings and Forge's behavior is back right away, no reload needed.

---

## 🆕 What's New

### v0.4.0 - Favorites

- **Favorites on every card** - hover a LoRA, checkpoint or embedding and click its heart. A favorite keeps a small red heart in the corner, in txt2img and img2img
- **New `♥` chip in the filter bar** - shows only your favorites, together with the search, the folders and the base model chips
- **`is:fav` in the search** - `is:fav folder:style` finds your favorite styles, and `-is:fav` everything that is not a favorite
- **New setting** - *Favorites first in the list*, off by default. The sort order you picked still applies inside each group
- **Favorites follow your files** - move a model to another folder and it stays a favorite; renaming the file drops it. The list is kept in the extension's own folder and your model files are never changed

Full version history: [Changelog](https://github.com/eduardoabreu81/extra-networks-adv-neo/wiki/Changelog) on the wiki.

---

## ✨ Features

- **A search that knows your models** - besides the file name and folder, plain words search the Civitai model name, the trigger words / activation text, the Civitai tags, the top training tags of the LoRA and the base model
- **Precise matching** - every word must match at the start of a word, accents and case are ignored, and `flux-dev`, `flux_dev` and `flux dev` are the same thing
- **Search syntax** for when plain words are not enough (see [Search Syntax](#-search-syntax))
- **Folder filter** for both the folder buttons and the tree view:
  - **Click** - only this folder; click it again to clear
  - **Ctrl+click** - add another folder
  - **Alt+click** - exclude a folder, e.g. everything in `Anima` except `Anima/old`
  - **subfolders** - decide whether models in subfolders count
- **Base model chips** - one chip per model family with the number of models left by the other filters; click one to keep only that family, Ctrl+click to add more. `SDXL 1.0`, `sdxl_base_v1-0` and `stable-diffusion-xl-v1-base` all become **SDXL**; Pony, Illustrious and NoobAI keep their own chips; **?** is for models without base model information
- **Favorites** - hover a card and click its heart. The **♥** chip in the filter bar shows only your favorites, together with the search, the folders and the base model chips. One list for txt2img and img2img, and a favorite stays one when you move the file to another folder. There is a setting to always list them first
- **Works with what you already have** - reads the files next to your models, written by Forge's *Edit metadata*, [sd-civitai-browser-neo](https://github.com/eduardoabreu81/sd-civitai-browser-neo) or Civitai Helper, plus the metadata inside the safetensors file. Nothing is downloaded and your model files are never changed
- **A lighter UI with big LoRA folders** - Forge puts every card of every Extra Networks tab in the page twice (txt2img and img2img), open or not, and every click pays for it. The cards of a closed tab are now kept aside and come back the moment you open it, with the same previews, order and filters; nothing is reloaded from the server
- **Your place in the list is kept** - open another tab or generate, and the list is where you left it when you come back, one position per tab. The **↑ top** button in the filter bar takes you back to the start without touching the search or the filters
- **On/off right away** - turn it off and Forge's own filter is back on the spot; turn it on again and your folders and chips are still there

## 📦 Installation

1. Open Forge Neo or reForge
2. Go to **Extensions** → **Install from URL**
3. Paste: `https://github.com/eduardoabreu81/extra-networks-adv-neo`
4. Click **Install** and **restart** the WebUI (the index of names and tags is served by the extension's backend, which loads at startup)

## 🛠️ How to Use

Open any Extra Networks tab and type in its **Search** box as usual. The filter bar above the folder buttons shows how many models are left, the folders you picked and the base model chips. Hover the **?** at the end of the bar for a quick reminder of the syntax, and use **clear** to reset the search, the folders and the chips at once (your favorites are kept). Once you scroll down, **↑ top** shows up there too and brings you back to the start of the list.

### 🔤 Search Syntax

| Query | Finds |
|---|---|
| `flux dev` | every word must match, at the start of a word |
| `"blue hair"` | these exact words, in this order |
| `-style` | excludes models matching `style` |
| `anime \| manga` | either one |
| `*flux` | `flux` anywhere inside a word (`superflux`) |
| `name:elsa` | file name and Civitai model name only |
| `folder:chars` | folder names only; `folder:anima/chars` matches the path |
| `tag:"blue hair"` | trigger words, activation text, Civitai tags and top training tags |
| `base:sdxl` | base model; `base:unknown` for models with none |
| `hash:8cff66` | hash prefix |
| `desc:watercolor` | the card description |
| `is:fav` | favorites only; `-is:fav` for everything else |

Plain words search the name, folder, tags and base model. The hash and the description are only searched with `hash:` and `desc:` (or with the description setting below).

### 🧾 What Gets Indexed

The first time you open a tab, the extension asks its backend for an index of that tab, built from data already next to your models:

| Source | Used for |
|---|---|
| `<model>.json` (Forge's *Edit metadata*, also written by sd-civitai-browser-neo) | activation text, `sd version`, `baseModel`, `modelTags` |
| `<model>.api_info.json` (sd-civitai-browser-neo) or `<model>.civitai.info` (Civitai Helper) | Civitai model name, version name, trained words, base model |
| safetensors metadata | output name, top training tags, `modelspec.architecture`, `ss_base_model_version` |

The index is kept in memory and rebuilt for a file when it or its side files change. After a **Refresh** that adds models, it is fetched again. Without any of the side files, the search still covers the file name, the folder and what is inside the safetensors file.

### ♥ Where Favorites Are Kept

In `data/favorites.json`, inside the extension's folder, by tab and card name. Updating the extension keeps the file; copy it before removing the extension if you want your favorites back later. Renaming a model file drops it from the favorites.

## ⚙️ Settings

**Settings → Extra Networks Advanced**

| Setting | Default | |
|---|---|---|
| Enable Extra Networks Advanced | on | off gives back Forge's own filter, right away |
| Plain words match | Word start | *Anywhere* behaves like Forge's substring search |
| Plain words also search the card description | off | `desc:` always does |
| Index the top training tags from LoRA metadata | on | used by `tag:` and plain words |
| Favorites first in the list | off | the sort order you picked still applies inside each group; applies right away |
| Keep the cards of closed Extra Networks tabs out of the page | on | off keeps every card in the page, as Forge does; applies right away |
| Show the filter bar | on | applied on Reload UI |

> [!Tip]
> Add `ena_enabled` to **Settings → User interface → Quicksettings list** for an on/off switch in the top bar.

## 🧪 Development

```bash
pytest tests                      # base model names, index entries, favorites and (with Node) the search engine
node tests/query.test.js          # search syntax and folder matching only
python tests/test_index.py <dir>  # index a real LoRA folder and print a sample
```

## 🙏 Credits

- **[Forge Neo](https://github.com/Haoming02/sd-webui-forge-classic/tree/neo)** by Haoming02

---

## 📜 License

MIT — see [LICENSE](LICENSE)

---

<div align="center">

Made with ❤️ for the Stable Diffusion community

**[Report Bug](https://github.com/eduardoabreu81/extra-networks-adv-neo/issues)** • **[Request Feature](https://github.com/eduardoabreu81/extra-networks-adv-neo/issues)** • **[☕ Ko-fi](https://ko-fi.com/eduardoabreu81)**

<sub>More Forge Neo extensions at <a href="https://eduardoabreu81.github.io/">eduardoabreu81.github.io</a></sub>

</div>
