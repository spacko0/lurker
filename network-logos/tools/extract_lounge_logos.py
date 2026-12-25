"""Extract inline logos from The Lounge Obsidian CSS into files."""
import base64
import hashlib
import os
import re
import urllib.parse

CSS = r"C:\Users\tim_q\Documents\irc_bot\docs\thelounge-obsidian-custom-theme.css"
LOGO_DIR = r"C:\Users\tim_q\Documents\lurker\network-logos\logos"

TITLE_TO_BASE = [
    ("BEYONDHD", "BeyondHD"),
    ("SEEDPOOL", "SeedPool"),
    ("MIDNIGHTSCENE", "MidnightScene"),
    ("GAZELLEGAMES", "GazelleGames"),
    ("PHOENIX PROJECT", "PhoenixProject"),
    ("AITHER", "Aither"),
    ("REDACTED", "Redacted"),
    ("BLUTOPIA", "Blutopia"),
    ("omgwtfnzbs", "omgwtfnzbs"),
    ("PrivateHD", "PrivateHD"),
    ("brokenstones", "BrokenStones"),
    ("onlyencodes", "OnlyEncodes"),
    ("TV-Vault", "TVVault"),
    ("MaM", "MyAnonaMouse"),
    ("Karagarga", "KG"),
    ("Anthelion", "Anthelion"),
    ("Nebulance", "Nebulance"),
    ("FileList", "FileList"),
    ("Huno", "Huno"),
    ("ImmortalSeed", "ImmortalSeed"),
    ("Cathode-Ray", "DejaToons"),
    ("TorrentLeech", "TorrentLeech"),
    ("LST", "LST"),
]


def base_for_title(title: str) -> str:
    upper = title.upper()
    for needle, base in TITLE_TO_BASE:
        if needle.upper() in upper:
            return base
    part = title.split(".", 1)[-1].split("(", 1)[0].strip()
    return re.sub(r"[^A-Za-z0-9]+", "", part)[:24] or "Logo"


def decode_data_url(url: str) -> tuple[bytes, str]:
    if url.startswith("data:image/png;base64,"):
        return base64.b64decode(url.split(",", 1)[1]), "png"
    if url.startswith("data:image/svg+xml"):
        if "base64," in url:
            return base64.b64decode(url.split("base64,", 1)[1]), "svg"
        part = url.split("charset=utf-8,", 1)[-1]
        return urllib.parse.unquote(part).encode("utf-8"), "svg"
    raise ValueError(f"unsupported url: {url[:80]}")


def existing_for_base(base: str) -> list[str]:
    out = []
    for name in os.listdir(LOGO_DIR):
        if name.startswith("."):
            continue
        stem = re.sub(r"\.(svg|png)$", "", name, flags=re.I)
        m = re.match(rf"^{re.escape(base)}(?:-v(\d+))?$", stem, re.I)
        if m:
            out.append(name)
    return out


def file_hash(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        h.update(f.read())
    return h.hexdigest()


def main() -> None:
    with open(CSS, encoding="utf-8") as f:
        css = f.read()
    sections = re.split(r"/\* --- (\d+\.[^*]+?) --- \*/", css)
    written = []
    for i in range(1, len(sections), 2):
        title = sections[i]
        chunk = sections[i + 1]
        urls = re.findall(
            r'background-image:\s*url\("((?:data:[^"]+))"\)',
            chunk,
        )
        seen: set[str] = set()
        uniq: list[str] = []
        for u in urls:
            if u in seen:
                continue
            seen.add(u)
            uniq.append(u)
        if not uniq:
            continue
        base = base_for_title(title)
        data, ext = decode_data_url(uniq[0])
        digest = hashlib.sha256(data).hexdigest()
        existing = existing_for_base(base)
        duplicate = False
        for name in existing:
            path = os.path.join(LOGO_DIR, name)
            if file_hash(path) == digest:
                duplicate = True
                print(f"skip {base}: same as {name}")
                break
        if duplicate:
            continue
        if existing:
            variant = 2
            for name in existing:
                stem = re.sub(r"\.(svg|png)$", "", name, flags=re.I)
                m = re.match(r"-v(\d+)$", stem)
                if m:
                    variant = max(variant, int(m.group(1)) + 1)
                else:
                    variant = max(variant, 2)
            plain = [n for n in existing if re.match(rf"^{re.escape(base)}\.(svg|png)$", n, re.I)]
            if plain and variant == 2:
                old = plain[0]
                old_ext = old.rsplit(".", 1)[-1]
                new_name = f"{base}-v1.{old_ext}"
                os.rename(os.path.join(LOGO_DIR, old), os.path.join(LOGO_DIR, new_name))
                print(f"rename {old} -> {new_name}")
            filename = f"{base}-v{variant}.{ext}"
        else:
            filename = f"{base}.{ext}"
        path = os.path.join(LOGO_DIR, filename)
        with open(path, "wb") as f:
            f.write(data)
        written.append((base, filename, len(data)))
        print(f"wrote {filename} ({len(data)} bytes)")
    print("total new", len(written))


if __name__ == "__main__":
    main()