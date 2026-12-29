"""Tests for the server-side index and the search engine, outside Forge.

    pytest tests                                # everything (the search tests need Node)
    python tests/test_index.py <lora folder>    # index real files and print a sample
"""

import importlib.util
import json
import os
import shutil
import subprocess
import sys
import types
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent


def load_module():
    # Minimal stand-ins for the Forge modules the script imports.
    modules = types.ModuleType("modules")
    for name in ("script_callbacks", "shared", "ui_extra_networks"):
        sub = types.ModuleType(name)
        setattr(modules, name, sub)
        sys.modules["modules." + name] = sub
    modules.script_callbacks.on_app_started = lambda f: None
    modules.script_callbacks.on_ui_settings = lambda f: None
    modules.shared.OptionInfo = object
    modules.shared.opts = types.SimpleNamespace(ena_training_tags=True)
    modules.ui_extra_networks.extra_pages = []
    sys.modules["modules"] = modules
    sys.modules.setdefault("gradio", types.ModuleType("gradio"))

    spec = importlib.util.spec_from_file_location("ena", ROOT / "scripts" / "extra_networks_adv.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


ena = load_module()


@pytest.mark.parametrize(
    "raw, want",
    [
        ("xl", "SDXL"),
        ("anima", "Anima"),
        ("qwen21", "Qwen-Image 2.1"),
        ("SDXL 1.0", "SDXL"),
        ("SD 1.5", "SD 1.x"),
        ("sd_v1", "SD 1.x"),
        ("sdxl_base_v1-0", "SDXL"),
        ("stable-diffusion-xl-v1-base/lora", "SDXL"),
        ("stable-diffusion-v1/lora", "SD 1.x"),
        ("flux-1-dev/lora", "Flux.1"),
        ("Flux.1 D", "Flux.1"),
        ("Flux.2 Klein 9B", "Flux.2"),
        ("Flux.3 Klein", "Flux.3"),
        ("flux3", "Flux.3"),
        ("klein", "Flux.2"),
        ("Flux.1 Krea", "Flux.1"),
        ("krea", "Krea 2"),
        ("Krea 2 Turbo", "Krea 2"),
        ("krea-2", "Krea 2"),
        ("Krea 3", "Krea 3"),
        ("Ideogram 4.6", "Ideogram 4"),
        ("Fibo 2.0 Turbo", "FIBO 2"),
        ("Pony", "Pony"),
        ("Illustrious", "Illustrious"),
        ("NoobAI", "NoobAI"),
        ("Qwen", "Qwen-Image"),
        ("ZImageTurbo", "Z-Image"),
        ("Z-Image Turbo", "Z-Image"),
        ("Wan Video 2.2 T2V-A14B", "Wan"),
        ("Animagine XL", "SDXL"),
        ("SdVersion.SDXL", "SDXL"),
        ("Unknown", ""),
        ("", ""),
        (None, ""),
        ("Some New Model", "Some New Model"),
    ],
)
def test_canon_base(raw, want):
    assert ena.canon_base(raw) == want


def test_build_entry():
    entry = ena.build_entry(
        {
            "filename": "/nonexistent/1.safetensors",
            "user_metadata": {
                "activation text": "a, b",
                "activation text groups": ["a"],
                "sd version": "Unknown",
                "baseModel": "Anima",
                "modelTags": ["concept"],
            },
            "metadata": {"ss_output_name": "my_lora", "ss_tag_frequency": {"ds": {"blue hair": 5, "1girl": 9}}},
        },
        True,
    )
    assert entry["n"] == ["my_lora"]
    assert entry["t"] == ["a", "b", "concept", "1girl", "blue hair"]  # deduped, training tags last
    assert entry["b"] == "Anima"  # from baseModel when "sd version" is Unknown


def test_build_entry_reads_civitai_info(tmp_path):
    model = tmp_path / "1.safetensors"
    model.write_bytes(b"")
    (tmp_path / "1.api_info.json").write_text(
        json.dumps({"name": "v2.0", "trainedWords": ["licking"], "baseModel": "Flux.1 D", "model": {"name": "Licking Pose"}}),
        encoding="utf-8",
    )
    entry = ena.build_entry({"filename": str(model), "user_metadata": {}, "metadata": {}}, True)
    assert entry["n"] == ["Licking Pose"]  # a bare version number is not a name
    assert entry["t"] == ["licking"]
    assert entry["b"] == "Flux.1"


@pytest.fixture
def favorites(tmp_path, monkeypatch):
    monkeypatch.setattr(ena, "FAVORITES_FILE", tmp_path / "data" / "favorites.json")
    pages = [types.SimpleNamespace(extra_networks_tabname=n) for n in ("lora", "checkpoints")]
    monkeypatch.setattr(ena.ui_extra_networks, "extra_pages", pages)
    return ena.FAVORITES_FILE


def test_favorites_are_kept_by_tab(favorites):
    assert ena.read_favorites() == {}
    ena.set_favorite("lora", "same name", True)
    ena.set_favorite("Lora", "ação", True)
    ena.set_favorite("lora", "ação", True)
    ena.set_favorite("checkpoints", "same name", True)
    assert ena.set_favorite("lora", "same name", False) == ["ação"]
    assert ena.set_favorite("lora", "never added", False) == ["ação"]
    assert ena.read_favorites() == {"lora": ["ação"], "checkpoints": ["same name"]}


def test_favorites_reject_unknown_cards(favorites):
    for tab, name in (("nope", "a"), ("lora", "")):
        with pytest.raises(ValueError):
            ena.set_favorite(tab, name, True)
    assert not favorites.exists()


def test_unreadable_favorites_are_never_overwritten(favorites):
    favorites.parent.mkdir()
    favorites.write_text('{"favorites": {"lora": ["a"', encoding="utf-8")
    with pytest.raises(Exception):
        ena.set_favorite("lora", "b", True)
    assert favorites.read_text(encoding="utf-8") == '{"favorites": {"lora": ["a"'


@pytest.mark.skipif(shutil.which("node") is None, reason="Node.js not installed")
def test_search_engine():
    result = subprocess.run(["node", str(ROOT / "tests" / "query.test.js")], capture_output=True, text=True)
    assert result.returncode == 0, result.stdout + result.stderr


if __name__ == "__main__" and len(sys.argv) > 1:
    files = [str(p) for p in Path(sys.argv[1]).rglob("*.safetensors")]
    bases, no_name, sample = {}, 0, []
    for f in files:
        stem = os.path.splitext(f)[0]
        user = {}
        if os.path.exists(stem + ".json"):
            try:
                user = json.load(open(stem + ".json", encoding="utf-8"))
            except Exception:
                pass
        e = ena.build_entry({"filename": f, "user_metadata": user, "metadata": {}}, False)
        bases[e["b"] or "?"] = bases.get(e["b"] or "?", 0) + 1
        no_name += not e["n"]
        if len(sample) < 4 and e["n"]:
            sample.append((Path(f).name, e))
    print(f"{len(files)} files; base models: {dict(sorted(bases.items(), key=lambda x: -x[1]))}")
    print(f"files without an extra name: {no_name}")
    for name, e in sample:
        print(f"  {name} -> names={e['n'][:2]} tags={e['t'][:4]} base={e['b']}")
