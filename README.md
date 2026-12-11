# 🔎 Extra Networks Advanced

<div align="center">

[![Forge Neo](https://img.shields.io/badge/Forge-Neo-blue)](https://github.com/Haoming02/sd-webui-forge-classic/tree/neo)
[![Version](https://img.shields.io/badge/Version-0.1.0-brightgreen)](https://github.com/eduardoabreu81/extra-networks-adv-neo)
[![License](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

> **Extension for [Stable Diffusion WebUI Forge - Neo](https://github.com/Haoming02/sd-webui-forge-classic/tree/neo)**

</div>

A precise search and folder filter for the Extra Networks tabs (LoRA, Checkpoints, Textual Inversion).
Find a LoRA by its Civitai name or trigger words even when the file is called `1.safetensors`, pick
folders without them leaking into the search, and narrow down by base model with one click.

---

## 📋 Table of Contents

- [Why](#-why)
- [Search syntax](#-search-syntax)
- [Folders](#-folders)
- [Base model chips](#-base-model-chips)
- [What gets indexed](#-what-gets-indexed)
- [Installation](#-installation)
- [Settings](#-settings)
- [Development](#-development)

---

## ❓ Why

Forge's own filter matches every word as a substring of *relative path + hash + description*, and a
folder click just types the folder path into the search box. So:

- the folder `Flux` also shows `Flux2`, `superflux_style` and anything whose description says "flux";
- a folder named `Character LoRAs` becomes two loose words that can match anywhere;
- short words hit the hash by chance (`a1`, `f8`);
- a LoRA saved as `1.safetensors` or a UUID can only be found by that name.

Extra Networks Advanced replaces that filter. Everything else (sorting, tree view, cards, refresh) stays Forge's.
Turn it off in Settings and Forge's own filter is back on the spot; add `ena_enabled` to
**Settings → User interface → Quicksettings list** for an on/off switch in the top bar.

## 🔤 Search syntax

| Query | Finds |
|---|---|
| `flux dev` | every word must match, at the start of a word; `_` `-` `.` count as spaces (`flux-dev` finds `flux_dev`) |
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

Plain words search the name, folder, tags and base model. Accents and case are ignored.
Hover the **?** in the filter bar for a quick reminder.

## 📁 Folders

Works with both the folder buttons and the tree view.

- **Click**: only this folder (click it again to clear)
- **Ctrl+click**: add another folder
- **Alt+click**: exclude a folder (e.g. everything in `Anima` except `Anima/old`)

The selection shows as chips in the filter bar; click a chip to remove it. **subfolders** decides
whether models in subfolders count. The folder never goes into the search box, so you can search
inside the selected folders.

## 🏷️ Base model chips

The filter bar lists the base models of the models left by the other filters, with counts.
Click one to keep only that base model, Ctrl+click to add more. Labels are normalized per family:
`SDXL 1.0`, `sdxl_base_v1-0` and `stable-diffusion-xl-v1-base` all become **SDXL**; Pony,
Illustrious and NoobAI keep their own chips. **?** is for models without base model information.

## 🧾 What gets indexed

On first use of a tab, the extension asks the server for an index of that tab (`/extra-networks-adv/index`),
built from data already next to your models:

| Source | Used for |
|---|---|
| `<model>.json` (Forge user metadata, written by sd-civitai-browser-neo too) | activation text, `sd version`, `baseModel`, `modelTags` |
| `<model>.api_info.json` (sd-civitai-browser-neo) or `<model>.civitai.info` (Civitai Helper) | Civitai model name, version name, trained words, base model |
| safetensors metadata | `ss_output_name`, top training tags (`ss_tag_frequency`), `modelspec.architecture`, `ss_base_model_version` |

Nothing is downloaded and nothing is written. The index is cached in memory and rebuilt for a file
when it or its sidecar files change. After a **Refresh** that adds models, the index is fetched again.

## 📦 Installation

1. Open Forge Neo WebUI
2. Go to **Extensions** → **Install from URL**
3. Paste: `https://github.com/eduardoabreu81/extra-networks-adv-neo`
4. Click **Install** and restart the WebUI (the index route is registered at startup)

## ⚙️ Settings

**Settings → Extra Networks Advanced**

| Setting | Default | |
|---|---|---|
| Enable Extra Networks Advanced | on | off gives back Forge's own filter, right away (no reload) |
| Plain words match | Word start | *Anywhere* behaves like Forge's substring search |
| Plain words also search the card description | off | `desc:` always does |
| Index the top training tags from LoRA metadata | on | used by `tag:` and plain words |
| Show the filter bar | on | Reload UI |

## 🛠️ Development

```bash
node tests/query.test.js          # search syntax and folder matching
python tests/test_index.py        # base model normalization and index entries
python tests/test_index.py <dir>  # also index a real LoRA folder and print a sample
```

The query engine in `javascript/extra_networks_adv.js` has no DOM dependency and is exported for
Node, so the tests run without a browser.

## 📄 License

MIT — see [LICENSE](LICENSE).
