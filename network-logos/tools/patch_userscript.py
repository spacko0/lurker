"""Inject LOGO_FILES and NETWORK_LOGO_META into Lurker-NetworkLogos.user.js."""
import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MANIFEST = os.path.join(os.path.dirname(__file__), "logo_manifest.json")
SCRIPT = os.path.join(ROOT, "Lurker-NetworkLogos.user.js")


def js_string(s: str) -> str:
    return json.dumps(s)


def js_object(obj: dict) -> str:
    parts = []
    for key in sorted(obj.keys()):
        val = obj[key]
        if isinstance(val, list):
            inner = ", ".join(js_string(x) for x in val)
            parts.append(f"{js_string(key)}: [{inner}]")
        elif isinstance(val, str):
            parts.append(f"{js_string(key)}: {js_string(val)}")
        else:
            parts.append(f"{js_string(key)}: {json.dumps(val)}")
    return "{\n    " + ",\n    ".join(parts) + "\n  }"


def main() -> None:
    manifest = json.load(open(MANIFEST, encoding="utf-8"))
    renames = manifest["renames"]
    logos = manifest["logos"]
    files = [e["file"] for e in logos]
    meta = {}
    for e in logos:
        group = re.sub(r"-v\d+\.(svg|png)$", "", e["file"], flags=re.I)
        group = re.sub(r"\.(svg|png)$", "", group, flags=re.I)
        if group in meta:
            continue
        entry = {k: v for k, v in e.items() if k != "file"}
        meta[group] = entry

    files_js = ",\n    ".join(js_string(f) for f in files)
    renames_js = ",\n    ".join(f"{js_string(k)}: {js_string(v)}" for k, v in sorted(renames.items()))
    meta_js = ",\n  ".join(
        f"{js_string(group)}: {js_object({k: v for k, v in entry.items()})}"
        for group, entry in sorted(meta.items())
    )

    block = (
        "  const LOGO_FILE_RENAMES = {\n    "
        + renames_js
        + "\n  };\n\n  const NETWORK_LOGO_META = {\n  "
        + meta_js
        + "\n  };\n\n  const LOGO_FILES = [\n    "
        + files_js
        + "\n  ];\n\n  const LOGOS = LOGO_FILES.map(file => {\n"
        "    const stem = file.replace(/\\.(svg|png)$/i, '');\n"
        "  const groupMatch = /^(.+?)-v\\d+$/i.exec(stem);\n"
        "    const group = groupMatch ? groupMatch[1] : stem;\n"
        "    return { file, ...(NETWORK_LOGO_META[group] || { names: [group] }) };\n"
        "  });\n"
    )

    src = open(SCRIPT, encoding="utf-8").read()
    pattern = re.compile(
        r"  /\*\*[\s\S]*?@type \{Array<\{ file: string[\s\S]*?const LOGOS = \[[\s\S]*?\n  \];\n",
        re.M,
    )
    if not pattern.search(src):
        raise SystemExit("Could not find LOGOS block to replace")
    src = pattern.sub(lambda _m: block, src, count=1)

    helpers = """
  function logoGroupName(file) {
    const stem = String(file).replace(/\\.(svg|png)$/i, '');
    const match = /^(.+?)-v(\\d+)$/i.exec(stem);
    return match ? match[1] : stem;
  }

  function logoVariantIndex(file) {
    const stem = String(file).replace(/\\.(svg|png)$/i, '');
    const match = /-v(\\d+)$/i.exec(stem);
    return match ? parseInt(match[1], 10) : 1;
  }

  function variantCountForGroup(group) {
    return LOGOS.filter(logo => logoGroupName(logo.file) === group).length;
  }

  function logoVariantLabel(logo) {
    const group = logoGroupName(logo.file);
    if (variantCountForGroup(group) <= 1) return group;
    const variant = logoVariantIndex(logo.file);
    const tag = variant === 2 ? 'The Lounge' : variant === 1 ? 'Default' : `v${variant}`;
    return `${group} (${tag})`;
  }

  function migrateLogoFilenames() {
    let changed = false;
    for (const [id, file] of Object.entries(networkLogos)) {
      const next = LOGO_FILE_RENAMES[file];
      if (next) {
        networkLogos[id] = next;
        changed = true;
      }
    }
    if (changed) GM_setValue(NETWORK_LOGOS_KEY, networkLogos);
  }

  function logoMatchesNetwork(logo, host, name) {
    if (logo.host && logo.host === String(host || '').toLowerCase()) return true;
    if (name == null) return false;
    const key = networkKey(name);
    return key && logo.names.some(item => networkKey(item) === key);
  }

"""

    if "function logoGroupName(file)" not in src:
        src = src.replace(
            "  function logoLabel(logo) {\n    return logo.file.replace(/\\.(svg|png)$/i, '');\n  }\n",
            "  function logoLabel(logo) {\n    return logoVariantLabel(logo);\n  }\n" + helpers,
            1,
        )

    src = re.sub(
        r"// @version\s+[\d.]+",
        "// @version         1.2.0",
        src,
        count=1,
    )

    # logosForNetwork sort by variant
    src = src.replace(
        """  function logosForNetwork(id, host, name) {
    const choice = savedChoice(id);
    if (choice !== undefined) return choice ? LOGOS.filter(logo => logo.file === choice) : [];
    const byHost = LOGOS.filter(logo => logo.host && logo.host === String(host || '').toLowerCase());
    if (byHost.length || name == null) return byHost;
    const key = networkKey(name);
    if (!key) return [];
    return LOGOS.filter(logo => logo.names.some(item => networkKey(item) === key));
  }""",
        """  function logosForNetwork(id, host, name) {
    const choice = savedChoice(id);
    if (choice !== undefined) return choice ? LOGOS.filter(logo => logo.file === choice) : [];
    const matches = LOGOS.filter(logo => logoMatchesNetwork(logo, host, name));
    return matches.sort((a, b) => logoVariantIndex(a.file) - logoVariantIndex(b.file));
  }""",
    )

    src = src.replace(
        "    migrateNameMatches();\n",
        "    migrateLogoFilenames();\n    migrateNameMatches();\n",
    )

    open(SCRIPT, "w", encoding="utf-8", newline="\n").write(src)
    print("patched", SCRIPT)


if __name__ == "__main__":
    main()