// Run with: node tests/query.test.js
const assert = require("assert");
const { parseQuery, matchQuery, foldersMatch, makeRecord, norm } = require("../javascript/extra_networks_adv.js");

let failures = 0;
function t(name, fn) {
    try {
        fn();
        console.log("ok   " + name);
    } catch (e) {
        failures++;
        console.log("FAIL " + name + "\n     " + e.message);
    }
}

const recs = {
    fluxDev: makeRecord({ name: "flux_dev_style-v2", rel: "Lora\\FLUX\\styles\\flux_dev_style-v2.safetensors", hash: "ABCDEF123", desc: "a watercolor look" }, { n: ["Painterly Dreams"], t: ["painterly", "oil painting"], b: "Flux.1" }),
    superflux: makeRecord({ name: "superflux", rel: "Lora\\Other\\superflux.safetensors", hash: "999" }, null),
    anima1: makeRecord({ name: "1", rel: "Lora\\Anima\\1.safetensors", hash: "8cff66d6" }, { n: ["Licking Another's Face"], t: ["licking another's face", "concept"], b: "Anima" }),
    blueHair: makeRecord({ name: "chars_mix", rel: "Lora\\Anima\\chars\\chars_mix.safetensors" }, { n: [], t: ["blue hair", "red eyes"], b: "Anima" }),
    hairBlue: makeRecord({ name: "other", rel: "Lora\\Anima\\other.safetensors" }, { n: [], t: ["blue eyes", "long hair"], b: "Anima" }),
    character: makeRecord({ name: "x", rel: "Lora\\Character LoRAs\\x.safetensors" }, null),
};
const q = (query, rec, opt) => matchQuery(rec, parseQuery(query), opt || {});

t("normalizes separators", () => assert.strictEqual(norm("Flux_Dev-v2.1"), "flux dev v2 1"));
t("word-start: flux finds flux_dev", () => assert(q("flux", recs.fluxDev)));
t("word-start: flux does not find superflux", () => assert(!q("flux", recs.superflux)));
t("*flux finds superflux", () => assert(q("*flux", recs.superflux)));
t("anywhere mode finds superflux", () => assert(q("flux", recs.superflux, { anywhere: true })));
t("flux-dev matches flux_dev", () => assert(q("flux-dev", recs.fluxDev)));
t("all words must match", () => assert(!q("flux anima", recs.fluxDev)));
t("finds by Civitai name on opaque file", () => assert(q("licking", recs.anima1)));
t("finds by trigger word", () => assert(q('tag:"licking another\'s face"', recs.anima1)));
t("exclude", () => assert(!q("anima -concept", recs.anima1)));
t("exclude keeps others", () => assert(q("anima -concept", recs.blueHair)));
t("OR", () => assert(q("painterly | licking", recs.anima1) && q("painterly|licking", recs.fluxDev)));
t("OR fails when none", () => assert(!q("painterly | zzz", recs.blueHair)));
t("quoted tag is exact and ordered", () => {
    assert(q('tag:"blue hair"', recs.blueHair));
    assert(!q('tag:"blue hair"', recs.hairBlue));
});
t("tags do not glue across entries", () => assert(!q('tag:"hair red"', recs.blueHair)));
t("base:", () => assert(q("base:flux", recs.fluxDev) && !q("base:flux", recs.anima1)));
t("base:unknown", () => assert(q("base:unknown", recs.superflux)));
t("hash: prefix", () => assert(q("hash:abcd", recs.fluxDev) && !q("hash:bcd", recs.fluxDev)));
t("hash not in plain search", () => assert(!q("abcdef", recs.fluxDev)));
t("description off by default", () => assert(!q("watercolor", recs.fluxDev)));
t("description opt-in", () => assert(q("watercolor", recs.fluxDev, { description: true })));
t("desc: field", () => assert(q("desc:watercolor", recs.fluxDev)));
t("folder: by name", () => assert(q("folder:styles", recs.fluxDev) && !q("folder:styles", recs.anima1)));
t("folder: with path", () => assert(q("folder:flux/styles", recs.fluxDev)));
t("folder with spaces stays one folder", () => assert(q('folder:"character loras"', recs.character)));
t("name: ignores tags", () => assert(!q("name:blue", recs.blueHair) && q("name:dreams", recs.fluxDev)));
t("accents are ignored", () => assert(q("licking anothér", recs.anima1)));
t("lone dash and empty field are ignored", () => assert(q("- tag: flux", recs.fluxDev)));

t("is:fav", () => {
    const fav = Object.assign({}, recs.fluxDev, { fav: true });
    assert(q("is:fav", fav) && q("is:favorite flux", fav) && q("is:f", fav));
    assert(!q("is:fav", recs.fluxDev) && q("-is:fav", recs.fluxDev) && !q("-is:fav", fav));
    assert(!q("is:other", fav) && !q("fav", fav));
});

t("folder include, subfolders on", () => assert(foldersMatch(recs.blueHair.dir, [{ path: "lora/anima", mode: "include" }], true)));
t("folder include, subfolders off", () => assert(!foldersMatch(recs.blueHair.dir, [{ path: "lora/anima", mode: "include" }], false)));
t("folder prefix is not a substring", () => assert(!foldersMatch("lora/anima2", [{ path: "lora/anima", mode: "include" }], true)));
t("folder exclude", () => assert(!foldersMatch(recs.blueHair.dir, [{ path: "lora/anima/chars", mode: "exclude" }], true)));
t("folder include + exclude", () => {
    const f = [
        { path: "lora/anima", mode: "include" },
        { path: "lora/anima/chars", mode: "exclude" },
    ];
    assert(foldersMatch(recs.anima1.dir, f, true));
    assert(!foldersMatch(recs.blueHair.dir, f, true));
});
t("multiple includes", () => {
    const f = [
        { path: "lora/flux", mode: "include" },
        { path: "lora/other", mode: "include" },
    ];
    assert(foldersMatch(recs.fluxDev.dir, f, true) && foldersMatch(recs.superflux.dir, f, true) && !foldersMatch(recs.anima1.dir, f, true));
});
t("folder-button path (relative to root)", () => assert(foldersMatch(recs.blueHair.dir, [{ path: "*/anima/chars", mode: "include" }], true)));

if (failures) {
    console.log("\n" + failures + " failed");
    process.exit(1);
}
console.log("\nall passed");
