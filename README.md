# Lurker userscripts

Tampermonkey scripts for the [Lurker](https://lurker.chat) IRC web client. Each install link ships with `@match *://*/*` so the script can be installed from GitHub; after install, set **@match** in Tampermonkey to your own Lurker URL (for example `https://your-lurker.example/*`).

---

## Network logos

Shows network logos in the sidebar from the SVG/PNG files in this repo. Matches logos by network ID (with optional overrides) and by host or display name, similar to User Display. Includes a settings dialog (logos, colours, matching), right‑click **Edit Network**, IndexedDB logo caching, and **Clear logo cache** in the menu.

**Install:** [Lurker-NetworkLogos.user.js](https://raw.githubusercontent.com/spacko0/lurker/main/network-logos/Lurker-NetworkLogos.user.js)

**Logo files (used by the script):** [network-logos/logos/](https://github.com/spacko0/lurker/tree/main/network-logos/logos)

---

## Traditional avatars

Adds avatars to Lurker’s traditional message layout. Tapping an avatar opens a larger preview beside the nick.

**Install:** [Lurker-TraditionalAvatars.user.js](https://raw.githubusercontent.com/spacko0/lurker/main/traditional-avatars/Lurker-TraditionalAvatars.user.js)

---

## Hide channels

Hides channels when their network or category is minimized, while keeping channels marked **Always show channel** visible. Lets you reorder channels on every network, drag networks while hidden, and optionally duplicate categorized channels under the parent network (chat setting).

**Install:** [Lurker-HideChannels.user.js](https://raw.githubusercontent.com/spacko0/lurker/main/hide-channels/Lurker-HideChannels.user.js)

---

## Media previews

Turns Giphy and Klipy links in chat into inline images. Uses your Lurker server’s inline media when enabled, or an external image proxy you configure in the script settings.

**Install:** [Lurker-MediaPreviews.user.js](https://raw.githubusercontent.com/spacko0/lurker/main/media-previews/Lurker-MediaPreviews.user.js)