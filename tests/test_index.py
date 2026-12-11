"""Tests for the server-side index, outside Forge.

    python tests/test_index.py                  # unit tests
    python tests/test_index.py <lora folder>    # also index real files and print a sample
"""

import importlib.util
import json
import os
import sys
import types
from pathlib import Path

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
failures = 0


def check(name, got, want):
    global failures
    ok = got == want
    failures += not ok
    print(("ok   " if ok else "FAIL ") + f"{name}: {got!r}" + ("" if ok else f" (want {want!r})"))


for raw, want in [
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
]:
    check(f"canon_base({raw!r})", ena.canon_base(raw), want)

entry = ena.build_entry(
    {
        "filename": "/nonexistent/1.safetensors",
        "user_metadata": {"activation text": "a, b", "activation text groups": ["a"], "sd version": "Unknown", "baseModel": "Anima", "modelTags": ["concept"]},
        "metadata": {"ss_output_name": "my_lora", "ss_tag_frequency": {"ds": {"blue hair": 5, "1girl": 9}}},
    },
    True,
)
check("entry names", entry["n"], ["my_lora"])
check("entry tags (deduped, training tags last)", entry["t"], ["a", "b", "concept", "1girl", "blue hair"])
check("entry base from baseModel when sd version is Unknown", entry["b"], "Anima")

if len(sys.argv) > 1:
    folder = sys.argv[1]
    files = [str(p) for p in Path(folder).rglob("*.safetensors")]
    bases = {}
    no_name = 0
    sample = []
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
    print(f"\n{len(files)} files; base models: {dict(sorted(bases.items(), key=lambda x: -x[1]))}")
    print(f"files without an extra name: {no_name}")
    for name, e in sample:
        print(f"  {name} -> names={e['n'][:2]} tags={e['t'][:4]} base={e['b']}")

if failures:
    print(f"\n{failures} failed")
    sys.exit(1)
print("\nall passed")
