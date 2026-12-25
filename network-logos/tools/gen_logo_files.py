import json
import os
import re

LOGO_DIR = r"C:\Users\tim_q\Documents\lurker\network-logos\logos"

RENAMES = {
    "BeyondHD.svg": "BeyondHD-v1.svg",
    "SeedPool.svg": "SeedPool-v1.svg",
    "MidnightScene.svg": "MidnightScene-v1.svg",
    "GazelleGames.svg": "GazelleGames-v1.svg",
    "PhoenixProject.png": "PhoenixProject-v1.png",
    "Aither.svg": "Aither-v1.svg",
    "Redacted.svg": "Redacted-v1.svg",
    "Blutopia.svg": "Blutopia-v1.svg",
    "BrokenStones.svg": "BrokenStones-v1.svg",
    "OnlyEncodes.svg": "OnlyEncodes-v1.svg",
    "TVVault.svg": "TVVault-v1.svg",
    "MyAnonaMouse.svg": "MyAnonaMouse-v1.svg",
    "KG.png": "KG-v1.png",
    "Anthelion.svg": "Anthelion-v1.svg",
    "Nebulance.svg": "Nebulance-v1.svg",
    "FileList.svg": "FileList-v1.svg",
    "ImmortalSeed.svg": "ImmortalSeed-v1.svg",
    "TorrentLeech.svg": "TorrentLeech-v1.svg",
    "LST.svg": "LST-v1.svg",
}

GROUP_META = {
    "Aither": {"host": "irc.aither.cc", "names": ["Aither", "ATH", "AITHER"]},
    "AnimeCove": {"host": "irc.animecove.moe", "names": ["AnimeCove", "AC"]},
    "Anthelion": {"host": "irc.anthelion.me", "names": ["Anthelion", "ANT", "ANTBOT"]},
    "BeyondHD": {"host": "irc.beyond-hd.me", "names": ["BeyondHD", "BHD"]},
    "Blutopia": {"host": "irc.blutopia.cc", "names": ["Blutopia"]},
    "BrokenStones": {"host": "irc.brokenstones.is", "names": ["BrokenStones", "BS"]},
    "DejaToons": {"names": ["DejaToons", "Dejatoons", "CRT", "Cathode-Ray.Tube"]},
    "DesiTorrents": {"host": "irc.desitorrents.tv", "names": ["DesiTorrents", "DT"]},
    "DigitalCore": {"host": "irc.digitalcore.club", "names": ["DigitalCore", "DCC"]},
    "DKOKTO": {"host": "irc.dkok.to", "names": ["DKOKTO"]},
    "DreadVault": {"host": "irc.dreadvault.org", "names": ["DreadVault", "DVL"]},
    "EchelonHD": {"names": ["EchelonHD"]},
    "FileList": {"host": "irc.filelist.io", "names": ["FileList", "FL", "FILELIST"]},
    "FunFile": {"host": "irc.funfile.org", "names": ["FunFile", "FF"]},
    "GazelleGames": {"host": "irc.gazellegames.net", "names": ["GazelleGames", "GG", "GGn"]},
    "HomieHelpDesk": {"host": "irc.homiehelpdesk.net", "names": ["HomieHelpDesk", "HHD"]},
    "Huno": {"names": ["Huno", "HUNO", "hawke.uno"]},
    "ImmortalSeed": {"host": "irc.immortalseed.me", "names": ["ImmortalSeed", "ImmortalSeeds", "IS"]},
    "infinityHD": {"host": "irc.infinityhd.net", "names": ["infinityHD", "InfinityHD", "IHD"]},
    "LiberaChat": {"host": "irc.libera.chat", "names": ["LiberaChat", "Libera"]},
    "LST": {"host": "irc.lst.gg", "names": ["LST"]},
    "Luminarr": {"host": "irc.luminarr.me", "names": ["Luminarr", "LUME"]},
    "Lurker": {"host": "irc.lurker.chat", "names": ["Lurker"]},
    "MidnightScene": {
        "host": "irc.midnightscene.cc",
        "names": ["MidnightScene", "MNS", "mod-bot", "Racer", "MidnightsSceneRacer", "MidnightScene-IrcBot"],
    },
    "MyAnonaMouse": {"host": "irc.myanonamouse.net", "names": ["MyAnonaMouse", "MAM", "MaM"]},
    "Nebulance": {"host": "irc.nebulance.io", "names": ["Nebulance", "NBL", "ANTBOT"]},
    "Nightbloom": {"host": "nightbloom.cx", "names": ["Nightbloom", "NB"]},
    "omgwtfnzbs": {"names": ["omgwtfnzbs", "OMGWTFNZBS"]},
    "OnlyEncodes": {"host": "irc.onlyencodes.cc", "names": ["OnlyEncodes", "OE", "ONLYENCODES+"]},
    "Orpheus": {"host": "irc.orpheus.network", "names": ["Orpheus", "OPS"]},
    "PeerGarden": {"host": "irc.peergarden.org", "names": ["PeerGarden", "PG"]},
    "Periodical": {"host": "irc.periodical.me", "names": ["Periodical", "PD"]},
    "PrivateHD": {"names": ["PrivateHD", "PHD", "privatehd"]},
    "Redacted": {"names": ["Redacted", "RED"]},
    "ReelFliX": {"host": "irc.reelflix.cc", "names": ["ReelFliX", "ReelFlix", "RFX"]},
    "RetroToonWorld": {"host": "irc.retrotoon.world", "names": ["RetroToonWorld", "RTW"]},
    "RocketHD": {"host": "irc.rocket-hd.cc", "names": ["RocketHD", "RHD"]},
    "SeedPool": {"host": "irc.seedpool.org", "names": ["SeedPool", "SP"]},
    "SkipTheCommercials": {"host": "irc.skipthecommercials.xyz", "names": ["SkipTheCommercials", "STC"]},
    "TorrentLeech": {"host": "irc.torrentleech.org", "names": ["TorrentLeech", "TL"]},
    "TrackerInside": {"host": "irc.trackerinside.fyi", "names": ["TrackerInside", "TI"]},
    "TVVault": {"host": "irc.tv-vault.me", "names": ["TVVault", "TVV", "tv vault"]},
    "Uploadcx": {"host": "irc.upload.cx", "names": ["Uploadcx", "ULCX"]},
    "YuScene": {"host": "irc.yu-scene.net", "names": ["YuScene", "YUS"]},
    "Zenith": {"host": "irc.znth.cx", "names": ["Zenith", "ZNTH"]},
    "KG": {"names": ["KG", "karagarga", "Karagarga"]},
    "RW": {"names": ["RW"], "height": "1.75em"},
    "nzbFLIX": {"names": ["nzbFLIX", "NZBFLIX"], "height": "1.7em", "rowHeight": "1.85em"},
    "PhoenixProject": {"names": ["PhoenixProject", "Phoenix Project", "PP"], "height": "1.7em", "rowHeight": "1.85em"},
}

PNG_ROW = {"height": "1.35em", "rowHeight": "1.55em"}
LOUNGE_PNG_GROUPS = {
    "BeyondHD",
    "BrokenStones",
    "TVVault",
    "MyAnonaMouse",
    "KG",
    "Anthelion",
    "Nebulance",
    "FileList",
    "ImmortalSeed",
    "TorrentLeech",
    "omgwtfnzbs",
    "PrivateHD",
    "Huno",
    "DejaToons",
    "PhoenixProject",
}


def group_name(file: str) -> str:
    stem = re.sub(r"\.(svg|png)$", "", file, flags=re.I)
    m = re.match(r"^(.+?)-v\d+$", stem)
    return m.group(1) if m else stem


def main() -> None:
    files = sorted(
        f for f in os.listdir(LOGO_DIR)
        if not f.startswith(".") and re.search(r"\.(svg|png)$", f, re.I)
    )
    missing = []
    entries = []
    for file in files:
        group = group_name(file)
        meta = dict(GROUP_META.get(group, {"names": [group]}))
        if file.lower().endswith(".png") and group in LOUNGE_PNG_GROUPS and "height" not in meta:
            meta.update(PNG_ROW)
        if re.search(r"-v2\.png$", file, re.I) and group in LOUNGE_PNG_GROUPS:
            meta.setdefault("height", PNG_ROW["height"])
            meta.setdefault("rowHeight", PNG_ROW["rowHeight"])
        if group not in GROUP_META:
            missing.append(group)
        e = {"file": file, **meta}
        entries.append(e)
    print("missing meta", sorted(set(missing)))
    print("FILES", len(files))
    with open(os.path.join(os.path.dirname(__file__), "logo_manifest.json"), "w", encoding="utf-8") as f:
        json.dump({"renames": RENAMES, "logos": entries}, f, indent=2)


if __name__ == "__main__":
    main()