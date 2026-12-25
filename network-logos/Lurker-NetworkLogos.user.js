// ==UserScript==
// @name            Lurker – Network Logos
// @namespace       https://github.com/spacko0/lurker/network-logos
// @version         1.1.4
// @description     Shows sidebar network logos from the logo files in this repository, with User Display logo colours and network-ID matching.
// @match           *://*/*
// @downloadURL     https://raw.githubusercontent.com/spacko0/lurker/main/network-logos/Lurker-NetworkLogos.user.js
// @updateURL       https://raw.githubusercontent.com/spacko0/lurker/main/network-logos/Lurker-NetworkLogos.user.js
// @grant           GM_xmlhttpRequest
// @grant           GM_getValue
// @grant           GM_setValue
// @grant           GM_registerMenuCommand
// @grant           GM_addStyle
// @connect         raw.githubusercontent.com
// @run-at          document-end
// ==/UserScript==

(function () {
  'use strict';

  const FOLDER_KEY = 'logoFolderUrl';
  const COLOUR_KEY = 'LOGO_COLOURS';
  const MATCH_KEY = 'LOGO_NETWORK_MATCHES';
  const ASSIGN_KEY = 'LOGO_NETWORK_ASSIGNMENTS';
  const NETWORK_LOGOS_KEY = 'NETWORK_LOGOS';
  const DEFAULT_LOGO_FOLDER = 'https://raw.githubusercontent.com/spacko0/lurker/main/network-logos/logos/';
  const AUTO = '\u0000auto';

  /**
   * Logo files live in the logos folder next to this script.
   * host and names are used for automatic matching, the same way User Display matches a network.
   * A saved choice is stored against the Lurker network id.
   * @type {Array<{ file: string, host?: string, names: string[], height?: string, rowHeight?: string }>}
   */
  const LOGOS = [
    { file: 'Aither.svg', host: 'irc.aither.cc', names: ['Aither', 'ATH', 'AITHER'] },
    { file: 'AnimeCove.svg', host: 'irc.animecove.moe', names: ['AnimeCove', 'AC'] },
    { file: 'Anthelion.svg', host: 'irc.anthelion.me', names: ['Anthelion', 'ANT'] },
    { file: 'BeyondHD.svg', host: 'irc.beyond-hd.me', names: ['BeyondHD', 'BHD'] },
    { file: 'Blutopia.svg', host: 'irc.blutopia.cc', names: ['Blutopia'] },
    { file: 'BrokenStones.svg', host: 'irc.brokenstones.is', names: ['BrokenStones', 'BS'] },
    { file: 'DesiTorrents.svg', host: 'irc.desitorrents.tv', names: ['DesiTorrents', 'DT'] },
    { file: 'DigitalCore.svg', host: 'irc.digitalcore.club', names: ['DigitalCore', 'DCC'] },
    { file: 'DKOKTO.svg', host: 'irc.dkok.to', names: ['DKOKTO'] },
    { file: 'DreadVault.svg', host: 'irc.dreadvault.org', names: ['DreadVault', 'DVL'] },
    { file: 'EchelonHD.svg', names: ['EchelonHD'] },
    { file: 'FileList.svg', host: 'irc.filelist.io', names: ['FileList', 'FL', 'FILELIST'] },
    { file: 'FunFile.svg', host: 'irc.funfile.org', names: ['FunFile', 'FF'] },
    { file: 'GazelleGames.svg', host: 'irc.gazellegames.net', names: ['GazelleGames', 'GG', 'GGn'] },
    { file: 'HomieHelpDesk.svg', host: 'irc.homiehelpdesk.net', names: ['HomieHelpDesk', 'HHD'] },
    { file: 'ImmortalSeed.svg', host: 'irc.immortalseed.me', names: ['ImmortalSeed', 'ImmortalSeeds', 'IS'] },
    { file: 'infinityHD.svg', host: 'irc.infinityhd.net', names: ['infinityHD', 'InfinityHD', 'IHD'] },
    { file: 'LiberaChat.svg', host: 'irc.libera.chat', names: ['LiberaChat', 'Libera'] },
    { file: 'LST.svg', host: 'irc.lst.gg', names: ['LST'] },
    { file: 'Luminarr.svg', host: 'irc.luminarr.me', names: ['Luminarr', 'LUME'] },
    { file: 'Lurker.svg', host: 'irc.lurker.chat', names: ['Lurker'] },
    { file: 'MidnightScene.svg', host: 'irc.midnightscene.cc', names: ['MidnightScene', 'MNS'] },
    { file: 'MyAnonaMouse.svg', host: 'irc.myanonamouse.net', names: ['MyAnonaMouse', 'MAM', 'MaM'] },
    { file: 'Nebulance.svg', host: 'irc.nebulance.io', names: ['Nebulance', 'NBL'] },
    { file: 'Nightbloom.svg', host: 'nightbloom.cx', names: ['Nightbloom', 'NB'] },
    { file: 'OnlyEncodes.svg', host: 'irc.onlyencodes.cc', names: ['OnlyEncodes', 'OE', 'ONLYENCODES+'] },
    { file: 'Orpheus.svg', host: 'irc.orpheus.network', names: ['Orpheus', 'OPS'] },
    { file: 'PeerGarden.svg', host: 'irc.peergarden.org', names: ['PeerGarden', 'PG'] },
    { file: 'Periodical.svg', host: 'irc.periodical.me', names: ['Periodical', 'PD'] },
    { file: 'Redacted.svg', names: ['Redacted', 'RED'] },
    { file: 'ReelFliX.svg', host: 'irc.reelflix.cc', names: ['ReelFliX', 'ReelFlix', 'RFX'] },
    { file: 'RetroToonWorld.svg', host: 'irc.retrotoon.world', names: ['RetroToonWorld', 'RTW'] },
    { file: 'RocketHD.svg', host: 'irc.rocket-hd.cc', names: ['RocketHD', 'RHD'] },
    { file: 'SeedPool.svg', host: 'irc.seedpool.org', names: ['SeedPool', 'SP'] },
    { file: 'SkipTheCommercials.svg', host: 'irc.skipthecommercials.xyz', names: ['SkipTheCommercials', 'STC'] },
    { file: 'TorrentLeech.svg', host: 'irc.torrentleech.org', names: ['TorrentLeech', 'TL'] },
    { file: 'TrackerInside.svg', host: 'irc.trackerinside.fyi', names: ['TrackerInside', 'TI'] },
    { file: 'TVVault.svg', host: 'irc.tv-vault.me', names: ['TVVault', 'TVV', 'tv vault'] },
    { file: 'Uploadcx.svg', host: 'irc.upload.cx', names: ['Uploadcx', 'ULCX'] },
    { file: 'YuScene.svg', host: 'irc.yu-scene.net', names: ['YuScene', 'YUS'] },
    { file: 'Zenith.svg', host: 'irc.znth.cx', names: ['Zenith', 'ZNTH'] },
    { file: 'RW.png', names: ['RW'], height: '1.75em' },
    { file: 'nzbFLIX.png', names: ['nzbFLIX', 'NZBFLIX'], height: '1.7em', rowHeight: '1.85em' },
    { file: 'PhoenixProject.png', names: ['PhoenixProject', 'Phoenix Project'], height: '1.7em', rowHeight: '1.85em' },
    { file: 'KG.png', names: ['KG', 'karagarga'], height: '1.7em', rowHeight: '1.85em' },
  ];

  const logoPaint = /((?:^|[\s;{"'])(?:fill|stroke|stop-color)\s*(?::\s*|=["']))(#[\da-f]{6}|#[\da-f]{3})(?![\da-f])/gi;
  const logoSources = new Map();
  const logoUrls = new Map();
  const networkLogoStyles = document.head.appendChild(document.createElement('style'));
  let networkLogos = readObject(NETWORK_LOGOS_KEY);

  const settingsCSS = `
    dialog.lurker-logo-settings { color-scheme:dark; font:15px/1.5 system-ui; color:#eef3fc; background:#1b2230;
      width:min(460px,92vw); max-height:90vh; overflow:auto; padding:22px; box-sizing:border-box; border:1px solid #394459; border-radius:16px }
    dialog.lurker-logo-settings::backdrop { background:#060b15b8 }
    .lurker-logo-settings [hidden] { display:none !important }
    .lurker-logo-settings h2 { font-size:20px; margin:0 0 12px }
    .lurker-logo-settings :is(select, button, input) { font:inherit; color:inherit; background:#293348; border:1px solid #465572; border-radius:7px; padding:7px; min-width:0; box-sizing:border-box }
    .lurker-logo-settings :is(button, select, input[type=color]) { cursor:pointer }
    .lurker-logo-settings label > :is(select, input:not([type=checkbox])) { display:block; width:100%; margin-top:5px }
    .lurker-logo-settings nav { display:flex; gap:6px; margin-bottom:14px }
    .lurker-logo-settings nav button[aria-selected=true] { background:#465572 }
    .lurker-logo-settings img { width:100%; height:58px; object-fit:contain; display:block; background:#101520; margin:14px 0; border-radius:8px }
    .lurker-logo-settings section { max-height:32vh; overflow:auto }
    .lurker-logo-settings .colours label { display:grid; grid-template-columns:1fr 44px 1fr; align-items:center; gap:9px; margin:5px 0; font:14px monospace }
    .lurker-logo-settings .colours input { margin:0 }
    .lurker-logo-settings input[type=color] { width:44px; height:36px; padding:2px }
    .lurker-logo-settings .matches label { display:block; margin:8px 0 }
    .lurker-logo-settings .matches label.focused { outline:1px solid #a7c3ff; border-radius:7px; padding:6px }
    .lurker-logo-settings footer { display:flex; justify-content:flex-end; gap:8px; margin-top:18px }
    .lurker-logo-settings footer button:last-child { background:#a7c3ff; color:#10203a; font-weight:600 }
    .lurker-logo-settings button:disabled { opacity:.55 }
    .lurker-logo-settings p { color:#bfcee5; font-size:13px; margin:8px 0 }
  `;
  if (typeof GM_addStyle === 'function') GM_addStyle(settingsCSS);
  else document.head.appendChild(document.createElement('style')).textContent = settingsCSS;

  function readObject(key) {
    const value = GM_getValue(key, {});
    return value && typeof value === 'object' ? value : {};
  }

  function lurkerState() {
    const appElement = document.querySelector('[data-v-app]');
    const app = (appElement?.wrappedJSObject || appElement)?.__vue_app__;
    return app?.config.globalProperties.$pinia?.state.value ?? null;
  }

  function networks() {
    return lurkerState()?.networks?.networks || null;
  }

  function networkKey(name) {
    return String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  function logoLabel(logo) {
    return logo.file.replace(/\.(svg|png)$/i, '');
  }

  function logoByFile(file) {
    return LOGOS.find(logo => logo.file === file) || null;
  }

  function cssQuoted(value) {
    return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  }

  function logoColours() {
    return readObject(COLOUR_KEY);
  }

  function folderFromScript() {
    const info = typeof GM_info === 'object' ? GM_info.script || {} : {};
    const url = String(info.downloadURL || info.updateURL || '');
    const match = /^(https?:\/\/.+)\/[^/?#]+\.user\.js(?:[?#].*)?$/i.exec(url);
    return match ? `${match[1]}/logos/` : '';
  }

  function logoFolder() {
    const saved = String(GM_getValue(FOLDER_KEY, '') || '').trim();
    const folder = saved || folderFromScript() || DEFAULT_LOGO_FOLDER;
    if (!folder) return '';
    return folder.endsWith('/') ? folder : `${folder}/`;
  }

  function savedChoice(id) {
    if (id == null) return undefined;
    if (Object.prototype.hasOwnProperty.call(networkLogos, id)) return networkLogos[id];
    if (Object.prototype.hasOwnProperty.call(networkLogos, String(id))) return networkLogos[String(id)];
    return undefined;
  }

  function logosForNetwork(id, host, name) {
    const choice = savedChoice(id);
    if (choice !== undefined) return choice ? LOGOS.filter(logo => logo.file === choice) : [];
    const byHost = LOGOS.filter(logo => logo.host && logo.host === String(host || '').toLowerCase());
    if (byHost.length || name == null) return byHost;
    const key = networkKey(name);
    if (!key) return [];
    return LOGOS.filter(logo => logo.names.some(item => networkKey(item) === key));
  }

  function logoForNetwork(network) {
    return logosForNetwork(network?.id, network?.host, network?.name)[0] || null;
  }

  function automaticLogo(network) {
    return logosForNetwork(null, network?.host, network?.name)[0] || null;
  }

  function migrateNameMatches() {
    const list = networks();
    if (!list) return;
    const assignments = readObject(ASSIGN_KEY);
    const matches = readObject(MATCH_KEY);
    let changed = false;
    for (const network of list) {
      if (network.id == null || savedChoice(network.id) !== undefined) continue;
      const assigned = assignments[network.name]
        || Object.entries(assignments).find(([name]) => networkKey(name) === networkKey(network.name))?.[1];
      if (assigned && logoByFile(assigned)) {
        networkLogos[network.id] = assigned;
        changed = true;
        continue;
      }
      const matched = LOGOS.find(logo => {
        const match = matches[logo.file];
        return match?.enabled && networkKey(match.networkName) === networkKey(network.name);
      });
      if (matched) {
        networkLogos[network.id] = matched.file;
        changed = true;
      }
    }
    if (changed) GM_setValue(NETWORK_LOGOS_KEY, networkLogos);
  }

  function networkFromHead(head) {
    const title = head?.getAttribute('title') || '';
    const match = /^Open (.+) server buffer$/.exec(title);
    if (!match) return null;
    return (networks() || []).find(network => network.name === match[1]) || null;
  }

  function scopeAttr(node) {
    return [...(node?.attributes || [])].map(attr => attr.name).find(name => name.startsWith('data-v-')) || '';
  }

  function stamp(node, attr) {
    if (!attr || !node) return;
    if (!node.hasAttribute(attr)) node.setAttribute(attr, '');
    for (const child of node.querySelectorAll('*')) {
      if (!child.hasAttribute(attr)) child.setAttribute(attr, '');
    }
  }

  function menuButton(menu, label) {
    const wanted = label.trim().toLowerCase();
    return [...menu.querySelectorAll('button.item')].find(button => button.textContent.trim().toLowerCase() === wanted) || null;
  }

  function fitMenu(menu) {
    const margin = 4;
    const rect = menu.getBoundingClientRect();
    let top = rect.top;
    const overflow = rect.bottom - (window.innerHeight - margin);
    if (overflow > 0) top -= overflow;
    if (top < margin) top = margin;
    if (Math.abs(top - rect.top) >= 0.5) menu.style.top = `${Math.round(top)}px`;
  }

  const LOGO_DB = 'LurkerNetworkLogoCache';
  const LOGO_STORE = 'logos';
  let logoDb;
  let logoFetchBust = '';

  function openLogoDb() {
    if (logoDb) return Promise.resolve(logoDb);
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(LOGO_DB, 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(LOGO_STORE)) request.result.createObjectStore(LOGO_STORE);
      };
      request.onsuccess = () => {
        logoDb = request.result;
        resolve(logoDb);
      };
      request.onerror = () => reject(request.error);
    });
  }

  function logoCacheKey(file) {
    return `${logoFolder()}|${file}`;
  }

  function assetFromBytes(file, bytes) {
    if (file.toLowerCase().endsWith('.svg')) return { kind: 'svg', text: new TextDecoder().decode(bytes) };
    return { kind: 'image', blob: new Blob([bytes], { type: 'image/png' }) };
  }

  async function cachedLogoBytes(file) {
    try {
      const db = await openLogoDb();
      return await new Promise(resolve => {
        const request = db.transaction(LOGO_STORE, 'readonly').objectStore(LOGO_STORE).get(logoCacheKey(file));
        request.onsuccess = () => resolve(request.result || null);
        request.onerror = () => resolve(null);
      });
    } catch {
      return null;
    }
  }

  function storeLogoBytes(file, bytes) {
    openLogoDb().then(db => {
      const tx = db.transaction(LOGO_STORE, 'readwrite');
      tx.objectStore(LOGO_STORE).put(bytes, logoCacheKey(file));
    }).catch(error => console.warn(`Could not cache logo ${file}:`, error));
  }

  function fetchLogo(file) {
    const folder = logoFolder();
    if (!folder) return Promise.reject(new Error('Set the logo folder URL from the Tampermonkey menu.'));
    return new Promise((resolve, reject) => {
      GM_xmlhttpRequest({
        method: 'GET',
        url: folder + file.split('/').map(encodeURIComponent).join('/') + (logoFetchBust ? `?t=${logoFetchBust}` : ''),
        responseType: 'arraybuffer',
        timeout: 30000,
        onload: response => {
          if (response.status !== 200) {
            reject(new Error(`HTTP ${response.status} for ${file}`));
            return;
          }
          const bytes = response.response;
          storeLogoBytes(file, bytes);
          resolve(assetFromBytes(file, bytes));
        },
        onerror: () => reject(new Error(`Could not load ${file}`)),
        ontimeout: () => reject(new Error(`Timed out loading ${file}`)),
      });
    });
  }

  async function loadLogo(file) {
    const cached = await cachedLogoBytes(file);
    if (cached) {
      fetchLogo(file).catch(() => {});
      return assetFromBytes(file, cached);
    }
    return fetchLogo(file);
  }

  function logoSource(file) {
    if (!logoSources.has(file)) {
      logoSources.set(file, loadLogo(file).catch(error => {
        logoSources.delete(file);
        throw error;
      }));
    }
    return logoSources.get(file);
  }

  function paintLogo(source, overrides = {}) {
    const svg = source.replace(logoPaint, (whole, prefix, hex) => {
      const replacement = overrides[hex.toLowerCase()];
      return /^#[\da-f]{6}$/i.test(replacement) ? prefix + replacement : whole;
    });
    return URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  }

  async function visiblePaints(source) {
    const colours = new Set(Array.from(source.matchAll(logoPaint), match => match[2].toLowerCase()));
    const canvas = document.createElement('canvas');
    canvas.width = 600;
    canvas.height = 80;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    async function pixels(changes) {
      const image = new Image();
      image.src = paintLogo(source, changes);
      try {
        await image.decode();
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
        return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      } finally {
        URL.revokeObjectURL(image.src);
      }
    }
    const original = await pixels({});
    const visible = [];
    for (const colour of colours) {
      const test = await pixels({ [colour]: colour.startsWith('#f') ? '#000000' : '#ffffff' });
      if (test.some((value, index) => value !== original[index])) visible.push(colour);
    }
    return visible;
  }

  function logoUrl(logo) {
    if (!logoUrls.has(logo.file)) {
      logoUrls.set(logo.file, null);
      logoSource(logo.file)
        .then(asset => {
          const colours = logoColours()[logo.file];
          logoUrls.set(logo.file, asset.kind === 'svg' ? paintLogo(asset.text, colours) : URL.createObjectURL(asset.blob));
          updateNetworkLogos();
        })
        .catch(error => console.error(`Failed to load logo ${logo.file}:`, error));
    }
    return logoUrls.get(logo.file);
  }

  function updateNetworkLogos() {
    const list = networks();
    if (!list) return;
    migrateNameMatches();
    const css = list.map(network => {
      const logo = logoForNetwork(network);
      const url = logo && logoUrl(logo);
      if (!url) return '';
      const height = logo.height || '1.2em';
      const rowHeight = logo.rowHeight || height;
      return `.net-head[title="Open ${cssQuoted(network.name)} server buffer"] .name {
        background: url(${JSON.stringify(url)}) left center / auto ${height} no-repeat;
        color: transparent;
        min-height: ${rowHeight};
        line-height: ${rowHeight};
        overflow: visible;
      }`;
    }).join('\n');
    if (networkLogoStyles.textContent !== css) networkLogoStyles.textContent = css;
  }

  function openNetworkSettings(focusNetworkId = null, startTab = 'logos') {
    const dialog = document.body.appendChild(document.createElement('dialog'));
    dialog.className = 'lurker-logo-settings';
    dialog.setAttribute('aria-labelledby', 'lurker-logo-settings-heading');
    dialog.innerHTML = `
      <h2 id="lurker-logo-settings-heading">Network settings</h2>
      <nav role="tablist">
        <button type="button" role="tab" data-tab="logos">Logos</button>
        <button type="button" role="tab" data-tab="matching">Matching</button>
      </nav>
      <div role="tabpanel" data-panel="logos">
        <label>Logo<select class="logo-select"></select></label>
        <img alt="Logo preview"><p role="status" class="logo-status"></p><section class="colours"></section>
        <button type="button" class="logo-reset">Reset colours</button>
      </div>
      <div role="tabpanel" data-panel="matching">
        <p>Pick the logo each of your networks belongs to. Automatic matches on host, else on the network's name.</p>
        <section class="matches"></section>
      </div>
      <footer><button type="button" class="cancel">Cancel</button><button type="button" class="save">Save</button></footer>`;
    const $ = selector => dialog.querySelector(selector);
    const tabs = dialog.querySelectorAll('[role=tab]');
    const select = $('.logo-select');
    const preview = $('img');
    const status = $('.logo-status');
    const rows = $('.colours');
    const reset = $('.logo-reset');
    const drafts = new Map();
    const sources = new Map();
    const matchDrafts = new Map();
    let generation = 0;

    function showTab(name) {
      for (const tab of tabs) tab.setAttribute('aria-selected', tab.dataset.tab === name);
      for (const panel of dialog.querySelectorAll('[role=tabpanel]')) panel.hidden = panel.dataset.panel !== name;
      if (name === 'matching') buildMatching();
    }
    for (const tab of tabs) tab.onclick = () => showTab(tab.dataset.tab);

    for (const logo of [...LOGOS].sort((a, b) => logoLabel(a).localeCompare(logoLabel(b)))) {
      select.add(new Option(logoLabel(logo), logo.file));
    }

    function show(source, changes) {
      URL.revokeObjectURL(preview.src);
      preview.src = paintLogo(source, changes);
    }

    async function load() {
      const current = ++generation;
      const file = select.value;
      rows.replaceChildren();
      URL.revokeObjectURL(preview.src);
      preview.removeAttribute('src');
      reset.disabled = true;
      status.textContent = 'Loading logo…';
      try {
        const asset = await logoSource(file);
        if (generation !== current) return;
        if (asset.kind !== 'svg') {
          preview.src = URL.createObjectURL(asset.blob);
          status.textContent = 'This logo is a picture, so its colours stay as drawn.';
          return;
        }
        sources.set(file, asset.text);
        const changes = drafts.get(file) || { ...logoColours()[file] };
        show(asset.text, changes);
        const colours = await visiblePaints(asset.text);
        if (generation !== current) return;
        status.textContent = colours.length ? 'Original → custom colour' : 'No editable colours found.';
        for (const colour of colours) {
          const label = document.createElement('label');
          const picker = document.createElement('input');
          picker.type = 'color';
          const hex = document.createElement('input');
          hex.setAttribute('aria-label', `Hex value for ${colour}`);
          picker.setAttribute('aria-label', `Choose colour for ${colour}`);
          const original = colour.length === 4 ? colour.replace(/[a-f0-9]/g, '$&$&') : colour;
          hex.value = picker.value = changes[colour] || original;
          hex.pattern = '#[A-Fa-f0-9]{6}';
          hex.required = true;
          hex.oninput = () => {
            if (!hex.validity.valid) return;
            picker.value = hex.value;
            if (picker.value === original) delete changes[colour];
            else changes[colour] = picker.value;
            drafts.set(file, changes);
            show(asset.text, changes);
          };
          picker.oninput = () => { hex.value = picker.value; hex.oninput(); };
          label.append(colour, picker, hex);
          rows.append(label);
        }
        reset.disabled = false;
      } catch {
        if (generation === current) {
          status.textContent = logoFolder()
            ? 'Could not load this logo. Check the logo folder URL.'
            : 'Set the logo folder URL from the Tampermonkey menu first.';
        }
      }
    }
    select.onchange = load;
    reset.onclick = () => { drafts.set(select.value, {}); load(); };

    function buildMatching() {
      const panel = $('.matches');
      const list = networks();
      if (!list) {
        panel.textContent = 'Lurker has not loaded yet. Close this and try again in a moment.';
        return;
      }
      const logoNames = [...LOGOS].sort((a, b) => logoLabel(a).localeCompare(logoLabel(b)));
      panel.replaceChildren(...list.map(network => {
        const label = document.createElement('label');
        const choice = document.createElement('select');
        const automatic = automaticLogo(network);
        choice.add(new Option(`Automatic (${automatic ? logoLabel(automatic) : 'no logo'})`, AUTO));
        choice.add(new Option('None', ''));
        const saved = matchDrafts.has(network.id) ? matchDrafts.get(network.id) : savedChoice(network.id);
        const value = saved === undefined ? AUTO : saved;
        for (const logo of logoNames) choice.add(new Option(logoLabel(logo), logo.file));
        if (![...choice.options].some(option => option.value === value)) choice.add(new Option(`${value} (missing)`, value));
        choice.value = value;
        choice.onchange = () => matchDrafts.set(network.id, choice.value);
        label.append(network.name, choice);
        if (focusNetworkId != null && String(network.id) === String(focusNetworkId)) {
          label.classList.add('focused');
          queueMicrotask(() => label.scrollIntoView({ block: 'nearest' }));
        }
        return label;
      }));
    }

    $('.cancel').onclick = () => dialog.close();
    $('.save').onclick = () => {
      for (const input of rows.querySelectorAll('input')) {
        if (!input.validity.valid) { showTab('logos'); input.reportValidity(); return; }
      }
      const saved = logoColours();
      for (const [file, changes] of drafts) {
        if (Object.keys(changes).length) saved[file] = changes;
        else delete saved[file];
      }
      GM_setValue(COLOUR_KEY, saved);
      for (const file of drafts.keys()) {
        const old = logoUrls.get(file);
        const source = sources.get(file);
        if (old && source) {
          logoUrls.set(file, paintLogo(source, saved[file]));
          URL.revokeObjectURL(old);
        }
      }
      for (const [id, value] of matchDrafts) {
        delete networkLogos[id];
        delete networkLogos[String(id)];
        if (value !== AUTO) networkLogos[id] = value;
      }
      GM_setValue(NETWORK_LOGOS_KEY, networkLogos);
      updateNetworkLogos();
      dialog.close();
    };
    dialog.onclose = () => {
      generation++;
      URL.revokeObjectURL(preview.src);
      dialog.remove();
    };
    showTab(startTab);
    dialog.showModal();
    load();
  }

  function setLogoFolder() {
    const next = prompt(
      'Raw URL of the logos folder, ending in /logos/',
      logoFolder(),
    );
    if (next == null) return;
    GM_setValue(FOLDER_KEY, next.trim());
    logoSources.clear();
    for (const url of logoUrls.values()) if (url) URL.revokeObjectURL(url);
    logoUrls.clear();
    updateNetworkLogos();
  }

  async function clearLogoCache() {
    const db = await openLogoDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(LOGO_STORE, 'readwrite');
      tx.objectStore(LOGO_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    logoSources.clear();
    for (const url of logoUrls.values()) if (url) URL.revokeObjectURL(url);
    logoUrls.clear();
    logoFetchBust = String(Date.now());
    updateNetworkLogos();
  }

  let menuNetwork = null;
  let syncingMenu = false;

  function syncLogoMenu() {
    if (syncingMenu) return;
    const menu = document.querySelector('.context-menu[role="menu"]');
    if (!menu) return;
    syncingMenu = true;
    try {
      const sample = menuButton(menu, 'Edit Network') || menuButton(menu, 'Disconnect') || menuButton(menu, 'Reconnect');
      let button = menu.querySelector('[data-lurker-match-logo]');
      if (!sample || !menuNetwork) {
        button?.remove();
        return;
      }
      if (!button) {
        button = sample.cloneNode(true);
        button.dataset.lurkerMatchLogo = '1';
        button.setAttribute('role', 'menuitem');
        const label = button.querySelector('.label');
        if (label) label.textContent = 'Match network logo';
        else button.textContent = 'Match network logo';
        button.addEventListener('click', event => {
          event.preventDefault();
          event.stopPropagation();
          const network = menuNetwork;
          document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
          if (network?.id != null) openNetworkSettings(network.id, 'matching');
        });
        sample.after(button);
      }
      stamp(button, scopeAttr(sample));
      fitMenu(menu);
    } finally {
      syncingMenu = false;
    }
  }

  GM_registerMenuCommand('Network settings', () => openNetworkSettings());
  GM_registerMenuCommand('Set logo folder URL', setLogoFolder);
  GM_registerMenuCommand('Clear logo cache', () => {
    clearLogoCache().catch(error => console.error('Could not clear the logo cache:', error));
  });

  let started = false;
  function start() {
    if (started || !document.querySelector('.buffer-list')) return;
    started = true;
    updateNetworkLogos();
    new MutationObserver(() => updateNetworkLogos()).observe(document.querySelector('.buffer-list'), {
      childList: true,
      subtree: true,
    });
    document.addEventListener('contextmenu', event => {
      if (!(event.target instanceof Element)) return;
      const head = event.target.closest('.buffer-list .net-head');
      menuNetwork = head && !head.classList.contains('category-head') ? networkFromHead(head) : null;
    }, true);
    new MutationObserver(records => {
      if (syncingMenu) return;
      for (const record of records) {
        const target = record.target instanceof Element ? record.target : record.target.parentElement;
        if (target?.closest?.('.context-menu')) {
          syncLogoMenu();
          return;
        }
        for (const node of record.addedNodes) {
          if (node.nodeType !== Node.ELEMENT_NODE) continue;
          if (node.matches?.('.context-menu') || node.querySelector?.('.context-menu')) {
            syncLogoMenu();
            return;
          }
        }
      }
    }).observe(document.documentElement, { childList: true, subtree: true });
  }

  const waiting = setInterval(() => {
    start();
    if (started) clearInterval(waiting);
  }, 500);
  start();
})();
