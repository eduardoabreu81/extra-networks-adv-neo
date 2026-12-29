"""Extra Networks Advanced - server side.

The Extra Networks cards only carry the file path, the hash and the description, so a
LoRA saved as `1.safetensors` can never be found by its Civitai name or trigger words.
This script exposes a small JSON index per Extra Networks tab with, for each file:

- n: extra names (Civitai model name, version name, ss_output_name)
- t: tags (activation text, trained words, Civitai model tags, top training tags)
- b: base model, normalized to one label per family ("SDXL", "Flux.1", "Anima"...)

The browser side (javascript/extra_networks_adv.js) joins it to the cards by
`data-sort-path`, which Forge sets to `str(Path(filename)).lower()`.

It also keeps the favorites, by tab and card name, in `data/favorites.json`.
"""

import json
import os
import re
import threading
from collections import Counter
from pathlib import Path

import gradio as gr

from modules import script_callbacks, shared, ui_extra_networks
from modules.shared import OptionInfo

SECTION = ("extra_networks_adv", "Extra Networks Advanced")
ROUTE = "/extra-networks-adv/index"
FAVORITES_ROUTE = "/extra-networks-adv/favorites"
FAVORITES_FILE = Path(__file__).resolve().parent.parent / "data" / "favorites.json"
MAX_TAGS = 80
MAX_TRAINING_TAGS = 30

# Forge Neo UI preset keys (modules_forge/presets.py), as stored in "sd version".
PRESET_LABELS = {
    "sd": "SD 1.x",
    "xl": "SDXL",
    "flux": "Flux.1",
    "klein": "Flux.2",
    "qwen": "Qwen-Image",
    "lumina": "Lumina",
    "zit": "Z-Image",
    "wan": "Wan",
    "anima": "Anima",
    "pid": "PiD",
    "krea": "Krea 2",
    "qwen21": "Qwen-Image 2.1",
    "moss": "MOSS",
}

# Order matters: the first match wins ("stable-diffusion-xl-v1" must hit SDXL, not SD 1.x).
BASE_RULES = [
    (r"pony", "Pony"),
    (r"illustrious", "Illustrious"),
    (r"noob", "NoobAI"),
    (r"flux[ ._-]?3", "Flux.3"),  # before Flux.2: "Flux.3 Klein"
    (r"flux[ ._-]?2|klein", "Flux.2"),
    (r"flux", "Flux.1"),
    (r"qwen.*2[ ._-]?1|qwen21", "Qwen-Image 2.1"),
    (r"qwen", "Qwen-Image"),
    (r"z[ ._-]?image|^zit$", "Z-Image"),
    (r"lumina", "Lumina"),
    (r"^wan\b|\bwan[ ._-]?\d", "Wan"),
    (r"hunyuan", "Hunyuan"),
    (r"hidream", "HiDream"),
    (r"chroma", "Chroma"),
    (r"^anima\b", "Anima"),
    (r"krea[ ._-]?3", "Krea 3"),
    (r"krea", "Krea 2"),
    (r"ideogram", "Ideogram 4"),
    (r"moss", "MOSS"),
    (r"fibo", "FIBO 2"),
    (r"sd[ ._-]?v?3|stable-diffusion-v3", "SD 3.x"),
    (r"sdxl|stable-diffusion-xl|sd[ ._-]xl|\bxl\b", "SDXL"),
    (r"sd[ ._-]?v?2|stable-diffusion-v2", "SD 2.x"),
    (r"sd[ ._-]?v?1|stable-diffusion-v1|^sd$", "SD 1.x"),
]

_cache: dict[str, tuple] = {}
_lock = threading.Lock()
_favorites_lock = threading.Lock()


def canon_base(raw) -> str:
    """One label per model family; unknown strings are kept as they are."""
    if raw is None:
        return ""
    s = str(raw).strip()
    low = s.lower()
    if not low or low in ("unknown", "other", "none", "sdversion.unknown"):
        return ""
    if low.startswith("sdversion."):
        low = low[len("sdversion."):]
    if low in PRESET_LABELS:
        return PRESET_LABELS[low]
    for rx, label in BASE_RULES:
        if re.search(rx, low):
            return label
    return s[:40]


def _mtime(path: str) -> float:
    try:
        return os.path.getmtime(path)
    except OSError:
        return 0.0


def _read_json(path: str) -> dict:
    if not _mtime(path):
        return {}
    try:
        with open(path, "r", encoding="utf-8") as f:
            data = json.load(f)
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def _split_words(value) -> list[str]:
    if not value:
        return []
    if isinstance(value, (list, tuple)):
        out = []
        for v in value:
            out.extend(_split_words(v))
        return out
    return [w.strip() for w in str(value).split(",") if w.strip()]


def _training_tags(metadata: dict) -> list[str]:
    freq = metadata.get("ss_tag_frequency")
    if isinstance(freq, str):
        try:
            freq = json.loads(freq)
        except Exception:
            return []
    if not isinstance(freq, dict):
        return []
    counts = Counter()
    for dataset in freq.values():
        if isinstance(dataset, dict):
            for tag, n in dataset.items():
                tag = str(tag).strip()
                if tag and len(tag) <= 60:
                    try:
                        counts[tag] += int(n)
                    except (TypeError, ValueError):
                        pass
    return [t for t, _ in counts.most_common(MAX_TRAINING_TAGS)]


def _civitai_info(stem: str) -> dict:
    # sd-civitai-browser-neo writes .api_info.json, Civitai Helper writes .civitai.info
    for suffix in (".api_info.json", ".civitai.info"):
        data = _read_json(stem + suffix)
        if data:
            return data
    return {}


def build_entry(item: dict, training_tags: bool) -> dict:
    filename = item.get("filename") or ""
    stem = os.path.splitext(filename)[0]
    user = item.get("user_metadata") or {}
    meta = item.get("metadata") or {}
    if not isinstance(meta, dict):
        meta = {}
    info = _civitai_info(stem)
    model = info.get("model") if isinstance(info.get("model"), dict) else {}

    names = []
    for value in (model.get("name"), info.get("name"), meta.get("ss_output_name")):
        if isinstance(value, str) and value.strip() and not re.fullmatch(r"v?\d+(\.\d+)*", value.strip(), re.I):
            names.append(value.strip())

    tags = []
    tags += _split_words(user.get("activation text"))
    tags += _split_words(user.get("activation text groups"))
    tags += _split_words(info.get("trainedWords"))
    tags += _split_words(user.get("modelTags"))
    tags += _split_words(model.get("tags"))
    if training_tags:
        tags += _training_tags(meta)

    seen = set()
    unique_tags = []
    for t in tags:
        key = t.lower()
        if key not in seen:
            seen.add(key)
            unique_tags.append(t)

    base = ""
    sd_version = user.get("sd version")
    if sd_version and str(sd_version).lower() != "unknown":
        base = canon_base(sd_version)
    for candidate in (
        user.get("baseModel"),
        info.get("baseModel"),
        item.get("sd_version_str"),
        meta.get("modelspec.architecture"),
        meta.get("ss_base_model_version"),
    ):
        if base:
            break
        base = canon_base(candidate)

    return {"n": names, "t": unique_tags[:MAX_TAGS], "b": base}


def _signature(filename: str, training_tags: bool) -> tuple:
    stem = os.path.splitext(filename)[0]
    return (
        _mtime(filename),
        _mtime(stem + ".json"),
        _mtime(stem + ".api_info.json"),
        _mtime(stem + ".civitai.info"),
        training_tags,
    )


def _page_for(tab: str):
    tab = (tab or "").lower()
    for page in ui_extra_networks.extra_pages:
        if getattr(page, "extra_networks_tabname", "").lower() == tab:
            return page
    return None


def _page_items(page) -> list[dict]:
    items = list(getattr(page, "items", {}).values())
    if items:
        return items
    try:
        items = list(page.list_items())
        for item in items:
            if "user_metadata" not in item:
                page.read_user_metadata(item)
        return items
    except Exception as e:
        print(f"[Extra-Networks-Adv] could not list items for {page.extra_networks_tabname}: {e}")
        return []


def build_index(tab: str) -> dict:
    page = _page_for(tab)
    if page is None:
        return {"tab": tab, "items": {}}

    training_tags = bool(getattr(shared.opts, "ena_training_tags", True))
    out = {}
    for item in _page_items(page):
        filename = item.get("filename")
        if not filename:
            continue
        sig = _signature(filename, training_tags)
        with _lock:
            cached = _cache.get(filename)
        if cached and cached[0] == sig:
            entry = cached[1]
        else:
            try:
                entry = build_entry(item, training_tags)
            except Exception as e:
                print(f"[Extra-Networks-Adv] index error for {filename}: {e}")
                continue
            with _lock:
                _cache[filename] = (sig, entry)
        # Same key as the card's data-sort-path (ExtraNetworksPage.get_sort_keys).
        out[str(Path(filename)).lower()] = entry
    return {"tab": tab, "items": out}


def read_favorites() -> dict[str, list[str]]:
    """Favorites by tab. A file that exists but cannot be read raises: taking it for an
    empty list would erase every favorite on the next click."""
    try:
        text = FAVORITES_FILE.read_text(encoding="utf-8")
    except FileNotFoundError:
        return {}
    favorites = json.loads(text)["favorites"]
    return {str(tab): [str(name) for name in names] for tab, names in favorites.items()}


def set_favorite(tab: str, name: str, on: bool) -> list[str]:
    """Adds or removes one card and returns the favorites of its tab. One card at a time, so
    two browser windows never overwrite each other's list."""
    tab = (tab or "").lower()
    if not name or _page_for(tab) is None:
        raise ValueError("unknown card")
    with _favorites_lock:
        favorites = read_favorites()
        names = set(favorites.get(tab, []))
        if on:
            names.add(name)
        else:
            names.discard(name)
        favorites[tab] = sorted(names, key=str.lower)
        FAVORITES_FILE.parent.mkdir(parents=True, exist_ok=True)
        temp = FAVORITES_FILE.with_suffix(".tmp")
        temp.write_text(json.dumps({"version": 1, "favorites": favorites}, ensure_ascii=False, indent=2), encoding="utf-8")
        os.replace(temp, FAVORITES_FILE)
        return favorites[tab]


def on_app_started(_demo, app):
    def index(tab: str = "lora"):
        return build_index(tab)

    def favorites_get():
        try:
            with _favorites_lock:
                return {"favorites": read_favorites()}
        except Exception as e:
            print(f"[Extra-Networks-Adv] could not read {FAVORITES_FILE}: {e}")
            return {"error": str(e)}

    def favorites_set(data: dict):
        try:
            tab, name = str(data.get("tab") or ""), str(data.get("name") or "")
            return {"tab": tab, "names": set_favorite(tab, name, bool(data.get("on")))}
        except Exception as e:
            print(f"[Extra-Networks-Adv] could not save the favorite: {e}")
            return {"error": str(e)}

    app.add_api_route(ROUTE, index, methods=["GET"])
    app.add_api_route(FAVORITES_ROUTE, favorites_get, methods=["GET"])
    app.add_api_route(FAVORITES_ROUTE, favorites_set, methods=["POST"])


def on_ui_settings():
    options = {
        "ena_enabled": OptionInfo(
            True,
            "Enable Extra Networks Advanced (replaces the Extra Networks search and folder filter)",
            section=SECTION,
        ).info("applies right away; add ena_enabled to the Quicksettings list for an on/off switch in the top bar"),
        "ena_match_mode": OptionInfo(
            "Word start",
            "Plain words match",
            gr.Radio,
            {"choices": ["Word start", "Anywhere"]},
            section=SECTION,
        ).info("Word start: 'flux' finds 'flux_dev' but not 'superflux'. Prefix a word with * to match anywhere"),
        "ena_search_description": OptionInfo(
            False,
            "Plain words also search the card description",
            section=SECTION,
        ).info("desc: always searches it"),
        "ena_training_tags": OptionInfo(
            True,
            "Index the top training tags from LoRA metadata for tag: searches",
            section=SECTION,
        ),
        "ena_favorites_first": OptionInfo(
            False,
            "Favorites first in the list",
            section=SECTION,
        ).info("the sort order you picked still applies inside each group. Applies right away"),
        "ena_lazy_cards": OptionInfo(
            True,
            "Keep the cards of closed Extra Networks tabs out of the page",
            section=SECTION,
        ).info("the whole UI gets lighter with big LoRA folders; the cards come back the moment their tab is opened. Applies right away"),
        "ena_show_bar": OptionInfo(
            True,
            "Show the filter bar (result count, folder and base model chips)",
            section=SECTION,
        ).needs_reload_ui(),
    }
    for key, opt in options.items():
        shared.opts.add_option(key, opt)


script_callbacks.on_app_started(on_app_started)
script_callbacks.on_ui_settings(on_ui_settings)
