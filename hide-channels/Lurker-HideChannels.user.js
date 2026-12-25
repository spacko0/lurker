// ==UserScript==
// @name            Lurker – Hide Channels
// @namespace       https://github.com/spacko0/lurker/hide-channels
// @version         1.1.12
// @description     Hides channels under a minimized network or category, keeps channels marked Always Show Channel visible, lets every network channel be reordered, and can show categorized channels under their network as well.
// @match           *://*/*
// @downloadURL     https://raw.githubusercontent.com/spacko0/lurker/main/hide-channels/Lurker-HideChannels.user.js
// @updateURL       https://raw.githubusercontent.com/spacko0/lurker/main/hide-channels/Lurker-HideChannels.user.js
// @grant           GM_addStyle
// @grant           GM_getValue
// @grant           GM_setValue
// @run-at          document-end
// ==/UserScript==

(function () {
  'use strict';

  const GLOBAL_KEY = 'hideAllWhenMinimized';
  const OVERRIDE_KEY = 'networkOverrides';
  const CATEGORY_OVERRIDE_KEY = 'categoryOverrides';
  const ALWAYS_KEY = 'alwaysShowChannels';
  const ORDER_KEY = 'networkChannelOrder';
  const DUPLICATE_KEY = 'duplicateCategoryChannels';
  const SETTING_KEY = 'lurker.hide_channels.when_minimized';
  const DUPLICATE_SETTING_KEY = 'lurker.chat.duplicate_category_channels';
  const MENU_LABEL = 'Hide Channels When Minimized';
  const ALWAYS_LABEL = 'Always Show Channel';
  const EMPTY_KEYS = new Set();

  const STYLE = `
    .buffer-list .net.lurker-hide-channels-active > ul.channels > li:not(.lurker-always-show) {
      display: none !important;
    }
    .buffer-list .net.lurker-hide-channels-active > ul.channels:not(:has(> li.lurker-always-show)) {
      display: none !important;
    }
    .buffer-list ul.channels[data-lurker-channels-hidden] {
      display: none !important;
    }
    .buffer-list li[data-lurker-channel-hidden] {
      display: none !important;
    }
    .net-head[data-lurker-hide-total] > .badge:not(.lurker-hide-badge) {
      display: none !important;
    }
    .buffer-list .net:not(.category) > ul.channels > li.lurker-channel-dragging {
      opacity: 0.45;
    }
    .buffer-list .net:not(.category) > ul.channels > li.lurker-channel-drop {
      box-shadow: inset 0 2px 0 var(--accent, #8ab4f8);
    }
  `;

  let menuNetworkId = null;
  let menuCategoryId = null;
  let menuChannel = null;
  let applying = false;
  let started = false;
  let memberKeysPatched = false;
  let nativeMemberKeys = null;
  let lastDuplicateState = null;
  let cachedMemberKeys = null;
  let cachedMemberSignature = '';
  let bufferIndex = null;
  let ignoreMutationsUntil = 0;
  let drag = null;
  let nativeDrag = false;
  let suppressClick = false;

  function listDragActive() {
    return nativeDrag || !!drag?.moved;
  }

  function readValue(key, fallback) {
    try {
      if (typeof GM_getValue === 'function') return GM_getValue(key, fallback);
    } catch { /* Tampermonkey storage is unavailable in a plain page. */ }
    try {
      const raw = localStorage.getItem('lurker-hide-channels:' + key);
      return raw == null ? fallback : JSON.parse(raw);
    } catch {
      return fallback;
    }
  }

  function writeValue(key, value) {
    try {
      if (typeof GM_setValue === 'function') {
        GM_setValue(key, value);
        return;
      }
    } catch { /* Tampermonkey storage is unavailable in a plain page. */ }
    try {
      localStorage.setItem('lurker-hide-channels:' + key, JSON.stringify(value));
    } catch { /* Private mode can block storage. */ }
  }

  function globalHide() {
    return readValue(GLOBAL_KEY, false) === true;
  }

  function overrides() {
    const value = readValue(OVERRIDE_KEY, {});
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  }

  function hideEnabled(networkId) {
    const map = overrides();
    const key = String(networkId);
    if (Object.prototype.hasOwnProperty.call(map, key)) return map[key] === true;
    return globalHide();
  }

  function setNetworkHide(networkId, enabled) {
    const map = { ...overrides() };
    const key = String(networkId);
    if (enabled === globalHide()) delete map[key];
    else map[key] = enabled === true;
    writeValue(OVERRIDE_KEY, map);
    apply();
  }

  function categoryOverrides() {
    const value = readValue(CATEGORY_OVERRIDE_KEY, {});
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  }

  function categoryHideEnabled(categoryId) {
    const map = categoryOverrides();
    const key = String(categoryId);
    if (Object.prototype.hasOwnProperty.call(map, key)) return map[key] === true;
    return globalHide();
  }

  function setCategoryHide(categoryId, enabled) {
    const map = { ...categoryOverrides() };
    const key = String(categoryId);
    if (enabled === globalHide()) delete map[key];
    else map[key] = enabled === true;
    writeValue(CATEGORY_OVERRIDE_KEY, map);
    apply();
  }

  function setGlobalHide(enabled) {
    writeValue(GLOBAL_KEY, enabled === true);
    writeValue(OVERRIDE_KEY, {});
    writeValue(CATEGORY_OVERRIDE_KEY, {});
    apply();
    syncSettingsRows();
  }

  function alwaysShowKeys() {
    const value = readValue(ALWAYS_KEY, []);
    return new Set(Array.isArray(value) ? value.map(String) : []);
  }

  function channelKey(networkId, target) {
    return `${networkId}::${target}`;
  }

  function isAlwaysShown(networkId, target) {
    return alwaysShowKeys().has(channelKey(networkId, target));
  }

  function setAlwaysShown(networkId, target, enabled) {
    const keys = alwaysShowKeys();
    const key = channelKey(networkId, target);
    if (enabled) keys.add(key);
    else keys.delete(key);
    writeValue(ALWAYS_KEY, [...keys]);
    apply();
  }

  function duplicateChannels() {
    return readValue(DUPLICATE_KEY, false) === true;
  }

  function channelOrder() {
    const value = readValue(ORDER_KEY, {});
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  }

  function setChannelOrder(networkId, targets) {
    const order = { ...channelOrder() };
    order[String(networkId)] = targets;
    writeValue(ORDER_KEY, order);
  }

  function pinia() {
    return document.querySelector('[data-v-app]')?.__vue_app__?.config?.globalProperties?.$pinia || null;
  }

  function store(name) {
    return pinia()?._s?.get(name) || null;
  }

  function networkByName(name) {
    const networks = store('networks')?.networks;
    if (!Array.isArray(networks)) return null;
    return networks.find(network => network.name === name) || null;
  }

  function networkFromHead(head) {
    const title = head?.getAttribute('title') || '';
    const match = /^Open (.+) server buffer$/.exec(title);
    return match ? networkByName(match[1]) : null;
  }

  function categoryFromHead(head) {
    if (!head?.classList.contains('category-head')) return null;
    const name = head.querySelector('.name')?.textContent.trim();
    const categories = store('categories')?.categories;
    if (!name || !Array.isArray(categories)) return null;
    return categories.find(category => category.name === name) || null;
  }

  function unreadDisplay() {
    const settings = store('settings');
    return String(settings?.effective?.('look.buffer_list.unread_display') || 'full');
  }

  function compactCount(value) {
    if (value < 1000) return String(value);
    const scaled = value < 1e6 ? value / 1e3 : value / 1e6;
    const text = String(scaled >= 10 ? Math.floor(scaled) : Math.floor(scaled * 10) / 10);
    return text + (value < 1e6 ? 'k' : 'm');
  }

  function invalidateBufferIndex() {
    bufferIndex = null;
    cachedMemberKeys = null;
    cachedMemberSignature = '';
  }

  function buffersByNetwork() {
    if (bufferIndex) return bufferIndex;
    const list = store('buffers')?.buffers;
    const values = Array.isArray(list) ? list : Object.values(list || {});
    const map = new Map();
    for (const buf of values) {
      if (!buf || buf.networkId == null) continue;
      const id = Number(buf.networkId);
      const group = map.get(id);
      if (group) group.push(buf);
      else map.set(id, [buf]);
    }
    bufferIndex = map;
    return map;
  }

  function categoryMemberKeys() {
    if (cachedMemberKeys) return cachedMemberKeys;
    const categories = store('categories');
    const keys = [];
    for (const category of categories?.categories || []) {
      for (const item of category.buffers || []) {
        const buf = findBuffer(item.networkId, item.target);
        keys.push(channelKey(item.networkId, buf?.target || item.target));
      }
    }
    cachedMemberSignature = keys.sort().join('|');
    cachedMemberKeys = new Set(keys);
    return cachedMemberKeys;
  }

  function listedUnderNetwork(networkId, buf) {
    if (!buf || String(buf.target || '').startsWith(':server:')) return false;
    const key = channelKey(networkId, buf.target);
    const favorites = store('favorites');
    const categories = store('categories');
    if (favorites?.favoriteKeys?.has?.(key)) return false;
    if (!duplicateChannels()) {
      if (categories?.memberKeys?.has?.(key) || categoryMemberKeys().has(key)) return false;
    }
    return true;
  }

  function networkBuffers(networkId) {
    return buffersByNetwork().get(Number(networkId)) || [];
  }

  function findBuffer(networkId, target) {
    const wanted = String(target || '').toLowerCase();
    return networkBuffers(networkId).find(buf => String(buf.target || '').toLowerCase() === wanted) || null;
  }

  function serverBuffer(networkId) {
    const buffers = store('buffers');
    const key = `${networkId}:::server:${networkId}`;
    if (typeof buffers?.byKey === 'function') return buffers.byKey(key) || null;
    return networkBuffers(networkId).find(buf => String(buf.target || '').startsWith(':server:')) || null;
  }

  function bufferDisplayCount(buf) {
    if (!buf) return 0;
    const mode = unreadDisplay();
    const ignores = store('ignores');
    const muted = buf.networkId != null && ignores?.bufferMutesUnread?.(buf.networkId, buf.target);
    const effective = muted && mode === 'full' ? 'highlights' : mode;
    if (effective === 'full') return Number(buf.unread) || 0;
    if (effective === 'highlights') return Number(buf.highlighted) || 0;
    return 0;
  }

  function serverDisplayCount(networkId) {
    const buf = serverBuffer(networkId);
    const mode = unreadDisplay();
    if (mode === 'full') return Number(buf?.unread) || 0;
    if (mode === 'highlights') return Number(buf?.highlighted) || 0;
    return 0;
  }

  function hiddenTotals(networkId) {
    let count = serverDisplayCount(networkId);
    let highlights = unreadDisplay() === 'off' ? 0 : Number(serverBuffer(networkId)?.highlighted) || 0;
    for (const buf of networkBuffers(networkId)) {
      if (!listedUnderNetwork(networkId, buf)) continue;
      if (isAlwaysShown(networkId, buf.target)) continue;
      count += bufferDisplayCount(buf);
      if (unreadDisplay() !== 'off') highlights += Number(buf.highlighted) || 0;
    }
    return { count, highlights };
  }

  function categoryHiddenTotals(category) {
    let count = 0;
    let highlights = 0;
    for (const item of category?.buffers || []) {
      const buf = findBuffer(item.networkId, item.target);
      if (!buf || isAlwaysShown(item.networkId, buf.target)) continue;
      count += bufferDisplayCount(buf);
      if (unreadDisplay() !== 'off') highlights += Number(buf.highlighted) || 0;
    }
    return { count, highlights };
  }

  function scopeAttr(sample) {
    return [...(sample?.attributes || [])].map(attr => attr.name).find(name => name.startsWith('data-v-')) || '';
  }

  function stamp(node, attr) {
    if (!attr) return;
    if (!node.hasAttribute(attr)) node.setAttribute(attr, '');
    for (const child of node.querySelectorAll('*')) {
      if (!child.hasAttribute(attr)) child.setAttribute(attr, '');
    }
  }

  function checkboxIcon(checked) {
    if (checked) {
      return '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-square-check" aria-hidden="true"><rect width="18" height="18" x="3" y="3" rx="2"></rect><path d="m16 9-5.5 5.5L8 12"></path></svg>';
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-square" aria-hidden="true"><rect width="18" height="18" x="3" y="3" rx="2"></rect></svg>';
  }

  function paintMenuItem(button, checked) {
    const value = checked ? 'true' : 'false';
    if (button.getAttribute('aria-checked') !== value) button.setAttribute('aria-checked', value);
    const icon = button.querySelector('.icon');
    if (!icon) return;
    const want = checked ? 'lucide-square-check' : 'lucide-square';
    if (icon.querySelector('svg')?.classList.contains(want)) return;
    icon.innerHTML = checkboxIcon(checked);
  }

  function menuButton(menu, label) {
    return [...menu.querySelectorAll('button.item')].find(button => button.textContent.trim() === label) || null;
  }

  let syncingMenu = false;

  function syncMenu() {
    if (syncingMenu) return;
    const menu = document.querySelector('.context-menu[role="menu"]');
    if (!menu) return;
    syncingMenu = true;
    try {
      syncMenuItems(menu);
    } finally {
      syncingMenu = false;
    }
  }

  function syncMenuItems(menu) {
    const muted = menuButton(menu, 'Hide Muted Channels');
    const categorySample = menuButton(menu, 'Rename Category…') || menu.querySelector('button.item');
    const hideKind = menuCategoryId != null ? 'category' : (menuNetworkId != null && muted ? 'network' : null);
    let hideButton = menu.querySelector('[data-lurker-hide-channels]');
    if (hideButton && hideButton.dataset.lurkerHideKind !== hideKind) {
      hideButton.remove();
      hideButton = null;
    }
    if (hideKind === 'network') {
      if (!hideButton) {
        hideButton = muted.cloneNode(true);
        hideButton.dataset.lurkerHideChannels = '1';
        hideButton.dataset.lurkerHideKind = 'network';
        hideButton.querySelector('.label').textContent = MENU_LABEL;
        hideButton.addEventListener('click', event => {
          event.preventDefault();
          event.stopPropagation();
          if (menuNetworkId == null) return;
          setNetworkHide(menuNetworkId, !hideEnabled(menuNetworkId));
          paintMenuItem(hideButton, hideEnabled(menuNetworkId));
        });
        muted.after(hideButton);
      }
      stamp(hideButton, scopeAttr(muted));
      paintMenuItem(hideButton, hideEnabled(menuNetworkId));
    } else if (hideKind === 'category' && categorySample) {
      if (!hideButton) {
        hideButton = categorySample.cloneNode(true);
        hideButton.dataset.lurkerHideChannels = '1';
        hideButton.dataset.lurkerHideKind = 'category';
        hideButton.setAttribute('role', 'menuitemcheckbox');
        const label = hideButton.querySelector('.label');
        if (label) label.textContent = MENU_LABEL;
        hideButton.addEventListener('click', event => {
          event.preventDefault();
          event.stopPropagation();
          if (menuCategoryId == null) return;
          setCategoryHide(menuCategoryId, !categoryHideEnabled(menuCategoryId));
          paintMenuItem(hideButton, categoryHideEnabled(menuCategoryId));
        });
        categorySample.before(hideButton);
      }
      stamp(hideButton, scopeAttr(categorySample));
      paintMenuItem(hideButton, categoryHideEnabled(menuCategoryId));
    } else {
      hideButton?.remove();
    }

    const pin = [...menu.querySelectorAll('button.item')].find(button => /^(Pin|Unpin) /.test(button.textContent.trim()));
    if (pin && menuChannel) {
      let button = menu.querySelector('[data-lurker-always-show]');
      if (!button) {
        button = pin.cloneNode(true);
        button.dataset.lurkerAlwaysShow = '1';
        button.setAttribute('role', 'menuitemcheckbox');
        const label = button.querySelector('.label');
        if (label) label.textContent = ALWAYS_LABEL;
        else button.textContent = ALWAYS_LABEL;
        button.addEventListener('click', event => {
          event.preventDefault();
          event.stopPropagation();
          if (!menuChannel) return;
          setAlwaysShown(menuChannel.networkId, menuChannel.target, !isAlwaysShown(menuChannel.networkId, menuChannel.target));
          paintMenuItem(button, isAlwaysShown(menuChannel.networkId, menuChannel.target));
        });
        pin.after(button);
      }
      stamp(button, scopeAttr(pin));
      paintMenuItem(button, isAlwaysShown(menuChannel.networkId, menuChannel.target));
    } else {
      menu.querySelector('[data-lurker-always-show]')?.remove();
    }
    fitMenu(menu);
  }

  function fitMenu(menu) {
    const margin = 4;
    const rect = menu.getBoundingClientRect();
    let top = rect.top;
    const overflow = rect.bottom - (window.innerHeight - margin);
    if (overflow > 0) top -= overflow;
    if (top < margin) top = margin;
    if (Math.abs(top - rect.top) >= 0.5) menu.style.top = `${Math.round(top)}px`;
    const fitted = menu.getBoundingClientRect();
    if (fitted.bottom > window.innerHeight - margin || fitted.height > window.innerHeight - margin * 2) {
      const maxHeight = `${Math.max(120, window.innerHeight - margin * 2)}px`;
      if (menu.style.maxHeight !== maxHeight) menu.style.maxHeight = maxHeight;
    }
  }

  function clearHead(head) {
    if (head.dataset.lurkerHideTotal) delete head.dataset.lurkerHideTotal;
    head.querySelectorAll('.lurker-hide-badge').forEach(badge => badge.remove());
  }

  function paintHead(head, totals) {
    const actions = head.querySelector('.net-actions');
    const attr = scopeAttr(head);
    if (head.dataset.lurkerHideTotal !== '1') head.dataset.lurkerHideTotal = '1';
    let highlight = head.querySelector('.lurker-hide-badge.highlight');
    let count = head.querySelector('.lurker-hide-badge:not(.highlight)');
    if (totals.highlights > 0) {
      if (!highlight) {
        highlight = document.createElement('span');
        highlight.className = 'badge highlight lurker-hide-badge';
        stamp(highlight, attr);
        head.insertBefore(highlight, actions);
      }
      const highlightTitle = `${totals.highlights} highlight${totals.highlights === 1 ? '' : 's'}`;
      if (highlight.title !== highlightTitle) highlight.title = highlightTitle;
    } else if (highlight) {
      highlight.remove();
    }
    if (totals.count > 0) {
      if (!count) {
        count = document.createElement('span');
        count.className = 'badge lurker-hide-badge';
        stamp(count, attr);
        head.insertBefore(count, actions);
      }
      const label = compactCount(totals.count);
      if (count.textContent !== label) count.textContent = label;
      const countTitle = `${totals.count} unread`;
      if (count.title !== countTitle) count.title = countTitle;
    } else if (count) {
      count.remove();
    }
  }

  function rowLabel(row) {
    return row?.querySelector('.label')?.textContent.trim() || '';
  }

  function channelFromRow(row) {
    if (!(row instanceof Element)) return null;
    const net = row.closest('.net');
    if (!net || net.classList.contains('system-net')) return null;
    const label = rowLabel(row);
    if (!label) return null;
    if (net.classList.contains('category')) {
      const title = row.getAttribute('title') || '';
      const split = title.lastIndexOf(' — ');
      const networkName = split >= 0 ? title.slice(split + 3) : '';
      const network = networkByName(networkName);
      if (!network) return null;
      const target = split >= 0 ? title.slice(0, split).replace(/ is away$| is offline$/, '') : label;
      const buf = findBuffer(network.id, target) || findBuffer(network.id, label);
      return buf ? { networkId: network.id, target: buf.target, buf } : null;
    }
    const head = net.querySelector(':scope > .net-head');
    const network = networkFromHead(head);
    if (!network) return null;
    const buf = findBuffer(network.id, label);
    return buf ? { networkId: network.id, target: buf.target, buf } : null;
  }

  function folded(head) {
    return head?.querySelector('.net-fold')?.getAttribute('aria-expanded') === 'false';
  }

  function sampleRow() {
    return document.querySelector('.buffer-list ul.channels > li');
  }

  function paintInjectedRow(row, channel) {
    const buf = channel.buf || findBuffer(channel.networkId, channel.target);
    const label = row.querySelector('.label');
    if (label && label.textContent !== channel.target) label.textContent = channel.target;
    const unread = bufferDisplayCount(buf);
    const highlights = Number(buf?.highlighted) || 0;
    row.classList.toggle('unread', unread > 0);
    row.classList.toggle('highlight', highlights > 0);
    row.classList.add('lurker-always-show', 'lurker-always-row');
    let highlight = row.querySelector('.badge.highlight');
    let badge = row.querySelector('.badge:not(.highlight)');
    if (highlights > 0) {
      if (!highlight) {
        highlight = document.createElement('span');
        highlight.className = 'badge highlight';
        row.insertBefore(highlight, row.querySelector('.row-actions'));
      }
    } else if (highlight) {
      highlight.remove();
    }
    if (unread > 0) {
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'badge';
        row.insertBefore(badge, row.querySelector('.row-actions'));
      }
      const text = compactCount(unread);
      if (badge.textContent !== text) badge.textContent = text;
    } else if (badge) {
      badge.remove();
    }
  }

  function makeAlwaysRow(channel, sample) {
    const row = document.createElement('li');
    row.dataset.lurkerAlwaysRow = channelKey(channel.networkId, channel.target);
    const label = document.createElement('span');
    label.className = 'label';
    label.textContent = channel.target;
    row.append(label);
    if (sample) stamp(row, scopeAttr(sample));
    row.addEventListener('click', event => {
      if (event.target.closest('.row-actions')) return;
      store('buffers')?.activate?.(channel.networkId, channel.target);
    });
    row.addEventListener('contextmenu', event => {
      event.preventDefault();
      const live = findLiveRow(channel.networkId, channel.target, row);
      menuChannel = channel;
      if (live) {
        live.dispatchEvent(new MouseEvent('contextmenu', {
          bubbles: true,
          cancelable: true,
          clientX: event.clientX,
          clientY: event.clientY,
          button: 2,
        }));
      }
    });
    paintInjectedRow(row, channel);
    return row;
  }

  function findLiveRow(networkId, target, except) {
    const wanted = String(target).toLowerCase();
    for (const row of document.querySelectorAll('.buffer-list ul.channels > li')) {
      if (row === except || row.classList.contains('lurker-always-row')) continue;
      const channel = channelFromRow(row);
      if (channel && channel.networkId === networkId && channel.target.toLowerCase() === wanted) return row;
    }
    return null;
  }

  function ensureList(net, sample) {
    let list = net.querySelector(':scope > ul.channels:not(.pinned)');
    if (list) return list;
    list = document.createElement('ul');
    list.className = 'channels';
    list.dataset.lurkerAlwaysList = '1';
    if (sample) stamp(list, scopeAttr(sample));
    net.append(list);
    return list;
  }

  function syncAlwaysRows() {
    const sample = sampleRow();
    const keys = alwaysShowKeys();
    document.querySelectorAll('.buffer-list li.lurker-always-row').forEach(row => {
      const key = row.dataset.lurkerAlwaysRow;
      const net = row.closest('.net');
      const head = net?.querySelector(':scope > .net-head');
      if (!keys.has(key) || !folded(head)) row.remove();
    });
    document.querySelectorAll('.buffer-list ul.channels[data-lurker-always-list]').forEach(list => {
      if (!list.querySelector('li')) list.remove();
    });

    for (const key of keys) {
      const split = key.indexOf('::');
      if (split < 0) continue;
      const networkId = Number(key.slice(0, split));
      const target = key.slice(split + 2);
      const buf = findBuffer(networkId, target);
      if (!buf) continue;
      const channel = { networkId, target: buf.target, buf };
      const network = (store('networks')?.networks || []).find(item => item.id === networkId);
      if (!network) continue;
      const head = [...document.querySelectorAll('.buffer-list .net-head')].find(item => item.getAttribute('title') === `Open ${network.name} server buffer`);
      const net = head?.closest('.net');
      if (!net || !folded(head)) continue;
      const hide = hideEnabled(networkId);
      const unreadVisible = bufferDisplayCount(buf) > 0 || Number(buf.highlighted) > 0;
      const active = store('buffers')?.activeKey === `${networkId}::${buf.target}`;
      if (!hide && (unreadVisible || active)) continue;
      const list = ensureList(net, sample);
      const existing = [...list.querySelectorAll(':scope > li')].find(row => {
        const found = channelFromRow(row);
        return found && found.target.toLowerCase() === buf.target.toLowerCase();
      });
      if (existing) {
        existing.classList.add('lurker-always-show');
      } else {
        list.append(makeAlwaysRow(channel, sample || list.querySelector('li')));
      }
    }

    for (const key of keys) {
      const split = key.indexOf('::');
      if (split < 0) continue;
      const networkId = Number(key.slice(0, split));
      const target = key.slice(split + 2);
      const buf = findBuffer(networkId, target);
      if (!buf || !categoryMemberKeys().has(channelKey(networkId, buf.target))) continue;
      for (const net of document.querySelectorAll('.buffer-list .net.category')) {
        const head = net.querySelector(':scope > .net-head');
        if (!folded(head)) continue;
        const owns = [...(store('categories')?.categories || [])].some(category => {
          const name = net.querySelector('.name')?.textContent.trim();
          return category.name === name && (category.buffers || []).some(item => item.networkId === networkId && String(item.target).toLowerCase() === buf.target.toLowerCase());
        });
        if (!owns) continue;
        const unreadVisible = bufferDisplayCount(buf) > 0 || Number(buf.highlighted) > 0;
        const active = store('buffers')?.activeKey === `${networkId}::${buf.target}`;
        if (unreadVisible || active) continue;
        const list = ensureList(net, sample);
        const existing = [...list.querySelectorAll(':scope > li')].find(row => {
          const found = channelFromRow(row);
          return found && found.networkId === networkId && found.target.toLowerCase() === buf.target.toLowerCase();
        });
        if (existing) existing.classList.add('lurker-always-show');
        else list.append(makeAlwaysRow({ networkId, target: buf.target, buf }, sample || list.querySelector('li')));
      }
    }

    if (!keys.size) {
      document.querySelectorAll('.buffer-list li.lurker-always-show').forEach(row => row.classList.remove('lurker-always-show'));
      return;
    }
    document.querySelectorAll('.buffer-list .net:not(.category):not(.system-net)').forEach(net => {
      const head = net.querySelector(':scope > .net-head');
      const network = networkFromHead(head);
      if (!network) return;
      net.querySelectorAll(':scope > ul.channels > li').forEach(row => {
        const channel = channelFromRow(row);
        const on = !!channel && isAlwaysShown(channel.networkId, channel.target);
        row.classList.toggle('lurker-always-show', on);
        if (row.classList.contains('lurker-always-row') && channel) paintInjectedRow(row, channel);
      });
    });
  }

  function applySavedOrder(networkId, list) {
    if (!list || drag) return;
    const saved = channelOrder()[String(networkId)];
    if (!Array.isArray(saved) || !saved.length) return;
    const rank = new Map(saved.map((target, index) => [String(target).toLowerCase(), index]));
    const rows = [...list.children];
    const sorted = rows.slice().sort((a, b) => {
      const aChannel = channelFromRow(a);
      const bChannel = channelFromRow(b);
      const ai = aChannel && rank.has(aChannel.target.toLowerCase()) ? rank.get(aChannel.target.toLowerCase()) : 10000 + rows.indexOf(a);
      const bi = bChannel && rank.has(bChannel.target.toLowerCase()) ? rank.get(bChannel.target.toLowerCase()) : 10000 + rows.indexOf(b);
      return ai - bi;
    });
    if (sorted.every((row, index) => row === rows[index])) return;
    for (const row of sorted) list.append(row);
  }

  function applyOrders() {
    document.querySelectorAll('.buffer-list .net:not(.category):not(.system-net)').forEach(net => {
      const network = networkFromHead(net.querySelector(':scope > .net-head'));
      if (!network) return;
      net.querySelectorAll(':scope > ul.channels').forEach(list => applySavedOrder(network.id, list));
    });
  }

  function refreshCategories() {
    const categories = store('categories');
    if (!categories || !Array.isArray(categories.categories)) return;
    categories.categories = categories.categories.map(category => ({
      ...category,
      buffers: [...(category.buffers || [])],
    }));
  }

  function syncDuplicateMembership() {
    const categories = store('categories');
    if (!categories) return;
    if (!nativeMemberKeys) {
      nativeMemberKeys = Object.getOwnPropertyDescriptor(categories, 'memberKeys')
        || Object.getOwnPropertyDescriptor(Object.getPrototypeOf(categories), 'memberKeys')
        || null;
    }
    const on = duplicateChannels();
    if (on && !memberKeysPatched) {
      // Showing categorized channels under the network means Lurker must treat them as uncategorized.
      Object.defineProperty(categories, 'memberKeys', {
        configurable: true,
        enumerable: true,
        get() {
          return EMPTY_KEYS;
        },
      });
      memberKeysPatched = true;
    } else if (!on && memberKeysPatched) {
      if (nativeMemberKeys) Object.defineProperty(categories, 'memberKeys', nativeMemberKeys);
      else delete categories.memberKeys;
      memberKeysPatched = false;
    }
    if (lastDuplicateState === on) return;
    const first = lastDuplicateState === null;
    lastDuplicateState = on;
    // The first pass only needs a redraw when categorized channels are being shown under the network.
    if (!first || on) refreshCategories();
  }

  function setDuplicateChannels(enabled) {
    writeValue(DUPLICATE_KEY, enabled === true);
    lastDuplicateState = null;
    syncDuplicateMembership();
    apply();
    syncSettingsRows();
  }

  function syncHideMode() {
    const list = document.querySelector('.buffer-list');
    if (!list) return;
    const mode = globalHide() ? 'all' : 'some';
    if (list.getAttribute('data-lurker-hide-mode') !== mode) list.setAttribute('data-lurker-hide-mode', mode);
  }

  function stampHideState() {
    if (!pinia() || listDragActive()) return;
    invalidateBufferIndex();
    syncHideMode();
    document.querySelectorAll('.buffer-list .net').forEach(net => {
      if (net.classList.contains('category') || net.classList.contains('system-net')) return;
      const head = net.querySelector(':scope > .net-head');
      if (!head) return;
      const network = networkFromHead(head);
      // A redraw can leave the title unmatched for a moment. Keep the current hide
      // state instead of flashing the channels back on.
      if (!network) return;
      const enabled = hideEnabled(network.id);
      const expanded = head.querySelector('.net-fold')?.getAttribute('aria-expanded');
      // A redraw can omit aria-expanded for a moment. Treat anything other than an
      // explicit expanded state as folded so the channels do not flash back on.
      const isFolded = expanded !== 'true' && (expanded === 'false' || network.collapsed === true);
      const hide = enabled && isFolded;
      const mark = enabled ? 'on' : (globalHide() ? 'off' : null);
      if (mark) {
        if (net.getAttribute('data-lurker-hide') !== mark) net.setAttribute('data-lurker-hide', mark);
      } else if (net.hasAttribute('data-lurker-hide')) {
        net.removeAttribute('data-lurker-hide');
      }
      net.classList.toggle('lurker-hide-channels-active', hide);
      setNetworkHidden(net, hide);
      if (hide) paintHead(head, hiddenTotals(network.id));
      else clearHead(head);
    });
    document.querySelectorAll('.buffer-list .net.category').forEach(net => {
      const head = net.querySelector(':scope > .net-head');
      if (!head) return;
      const category = categoryFromHead(head);
      // A redraw can leave the category name unmatched for a moment. Keep the current
      // hide state instead of flashing the channels back on.
      if (!category) return;
      const enabled = categoryHideEnabled(category.id);
      const expanded = head.querySelector('.net-fold')?.getAttribute('aria-expanded');
      const isFolded = expanded !== 'true' && (expanded === 'false' || category.collapsed === true);
      const hide = enabled && isFolded;
      const mark = enabled ? 'on' : (globalHide() ? 'off' : null);
      if (mark) {
        if (net.getAttribute('data-lurker-hide') !== mark) net.setAttribute('data-lurker-hide', mark);
      } else if (net.hasAttribute('data-lurker-hide')) {
        net.removeAttribute('data-lurker-hide');
      }
      net.classList.toggle('lurker-hide-channels-active', hide);
      setNetworkHidden(net, hide);
      if (hide) paintHead(head, categoryHiddenTotals(category));
      else clearHead(head);
    });
  }

  function setHiddenMark(node, hidden, dataKey) {
    if (hidden) {
      if (node.dataset[dataKey] !== '1') node.dataset[dataKey] = '1';
      if (node.style.getPropertyValue('display') !== 'none' || node.style.getPropertyPriority('display') !== 'important') {
        node.style.setProperty('display', 'none', 'important');
      }
    } else if (node.dataset[dataKey] === '1') {
      delete node.dataset[dataKey];
      node.style.removeProperty('display');
    }
  }

  function setNetworkHidden(net, hide) {
    net.querySelectorAll(':scope > ul.channels').forEach(list => {
      const rows = [...list.querySelectorAll(':scope > li')];
      const keepVisible = rows.some(row => row.classList.contains('lurker-always-show'));
      setHiddenMark(list, hide && !keepVisible, 'lurkerChannelsHidden');
      rows.forEach(row => setHiddenMark(row, hide && !row.classList.contains('lurker-always-show'), 'lurkerChannelHidden'));
    });
  }

  function apply() {
    if (applying || !pinia() || listDragActive()) return;
    applying = true;
    try {
      invalidateBufferIndex();
      syncDuplicateMembership();
      stampHideState();
      document.querySelectorAll('.buffer-list .net').forEach(net => {
        if (net.classList.contains('system-net')) return;
        const head = net.querySelector(':scope > .net-head');
        if (!head) return;
        if (net.classList.contains('category')) {
          const category = categoryFromHead(head);
          if (!category) return;
          if (net.classList.contains('lurker-hide-channels-active')) paintHead(head, categoryHiddenTotals(category));
          else clearHead(head);
          return;
        }
        const network = networkFromHead(head);
        if (!network) return;
        if (net.classList.contains('lurker-hide-channels-active')) paintHead(head, hiddenTotals(network.id));
        else clearHead(head);
      });
      syncAlwaysRows();
      applyOrders();
      syncMenu();
    } finally {
      applying = false;
      stampHideState();
      ignoreMutationsUntil = Date.now() + 80;
    }
  }

  function stampLike(node, sample) {
    const source = sample.querySelector('[data-v-00de50f6]') || sample;
    const names = [...sample.attributes, ...source.attributes]
      .map(attr => attr.name)
      .filter((name, index, all) => name.startsWith('data-v-') && all.indexOf(name) === index);
    const walk = (el, from) => {
      for (const name of names) {
        const value = from.getAttribute(name);
        if (value != null) el.setAttribute(name, value);
      }
      for (const child of el.children) walk(child, from);
    };
    for (const name of names) {
      const value = sample.getAttribute(name);
      if (value != null) node.setAttribute(name, value);
    }
    for (const child of node.children) walk(child, source);
  }

  function settingsQuery() {
    return document.querySelector('input[placeholder="Search settings…"]')?.value.trim().toLowerCase() || '';
  }

  function boolRow(sample, marker, key, label, description, checked, onChange) {
    const row = document.createElement('li');
    row.className = 'row';
    row.dataset.settingKey = key;
    row.dataset[marker] = '1';
    row.innerHTML = `
      <div class="head"><span class="headline"></span><span class="type">bool</span></div>
      <div class="key-sub"><code></code></div>
      <div class="desc"></div>
      <div class="editor"><label class="bool"><input type="checkbox"><span></span></label></div>
    `;
    row.querySelector('.headline').textContent = label;
    row.querySelector('code').textContent = key;
    row.querySelector('.desc').textContent = description;
    stampLike(row, sample);
    row.querySelector('input').addEventListener('change', event => onChange(event.target.checked));
    sample.after(row);
    return row;
  }

  function paintBoolRow(row, on) {
    const input = row.querySelector('input');
    const label = row.querySelector('.bool span');
    if (input && input.checked !== on) input.checked = on;
    if (label && label.textContent !== (on ? 'on' : 'off')) label.textContent = on ? 'on' : 'off';
    const query = settingsQuery();
    row.hidden = !!query && !row.textContent.toLowerCase().includes(query);
  }

  function syncSettingsRows() {
    const hideAnchor = document.querySelector('li.row[data-setting-key="look.buffer_list.unread_display"]');
    if (!hideAnchor) {
      document.querySelectorAll('li.row[data-lurker-hide-setting]').forEach(row => row.remove());
    } else {
      const list = hideAnchor.parentElement;
      let row = list.querySelector('li.row[data-lurker-hide-setting]');
      if (!row) {
        row = boolRow(
          hideAnchor,
          'lurkerHideSetting',
          SETTING_KEY,
          'Hide all channels when minimized',
          'When a network or category is collapsed, hide every channel under it, including channels with unread messages. The network or category shows the total unread for those hidden channels. Channels marked Always Show Channel stay visible.',
          globalHide(),
          setGlobalHide,
        );
      }
      paintBoolRow(row, globalHide());
    }

    const chatAnchor = document.querySelector('li.row[data-setting-key="chat.link_previews.enabled"]')
      || document.querySelector('li.row[data-setting-key="chat.inline_media.hide_urls"]')
      || document.querySelector('li.row[data-setting-key="chat.open_at_unread"]');
    if (!chatAnchor) {
      document.querySelectorAll('li.row[data-lurker-duplicate-setting]').forEach(row => row.remove());
      return;
    }
    const chatList = chatAnchor.parentElement;
    let duplicateRow = chatList.querySelector('li.row[data-lurker-duplicate-setting]');
    if (!duplicateRow) {
      duplicateRow = boolRow(
        chatAnchor,
        'lurkerDuplicateSetting',
        DUPLICATE_SETTING_KEY,
        'Show categorized channels under their network',
        'Channels placed in a category stay in that category and also appear under their original network.',
        duplicateChannels(),
        setDuplicateChannels,
      );
    }
    paintBoolRow(duplicateRow, duplicateChannels());
  }

  function networkListFromEvent(event) {
    if (!(event.target instanceof Element)) return null;
    const row = event.target.closest('.buffer-list .net:not(.category):not(.system-net) > ul.channels > li');
    if (!row || event.target.closest('.row-actions')) return null;
    return row;
  }

  function startDrag(event) {
    if (event.button !== 0) return;
    if (event.target instanceof Element && event.target.closest('.net-head, .category-head, .net-actions, .row-actions')) return;
    const row = networkListFromEvent(event);
    if (!row) return;
    const list = row.parentElement;
    const network = networkFromHead(row.closest('.net')?.querySelector(':scope > .net-head'));
    if (!network || !list) return;
    drag = {
      row,
      list,
      networkId: network.id,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
    };
  }

  function moveDrag(event) {
    if (!drag) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < 6) return;
    drag.moved = true;
    drag.row.classList.add('lurker-channel-dragging');
    const over = [...drag.list.children].find(row => {
      const rect = row.getBoundingClientRect();
      return event.clientY >= rect.top && event.clientY <= rect.bottom;
    });
    drag.list.querySelectorAll('.lurker-channel-drop').forEach(row => row.classList.remove('lurker-channel-drop'));
    if (!over || over === drag.row) return;
    over.classList.add('lurker-channel-drop');
    const rect = over.getBoundingClientRect();
    const before = event.clientY < rect.top + rect.height / 2;
    drag.list.insertBefore(drag.row, before ? over : over.nextSibling);
  }

  function endDrag() {
    if (!drag) return;
    const current = drag;
    drag = null;
    current.row.classList.remove('lurker-channel-dragging');
    current.list.querySelectorAll('.lurker-channel-drop').forEach(row => row.classList.remove('lurker-channel-drop'));
    if (!current.moved) return;
    suppressClick = true;
    const targets = [...current.list.children].map(row => channelFromRow(row)?.target).filter(Boolean);
    setChannelOrder(current.networkId, targets);
    setTimeout(() => { suppressClick = false; }, 0);
  }

  function start() {
    if (started) return;
    started = true;
    if (typeof GM_addStyle === 'function') GM_addStyle(STYLE);
    else {
      const style = document.createElement('style');
      style.textContent = STYLE;
      document.documentElement.append(style);
    }

    document.addEventListener('contextmenu', event => {
      if (!(event.target instanceof Element)) return;
      const row = event.target.closest('.buffer-list ul.channels > li');
      if (row) {
        menuChannel = channelFromRow(row);
        menuNetworkId = null;
        menuCategoryId = null;
        return;
      }
      menuChannel = null;
      const head = event.target.closest('.net-head');
      if (!head) {
        menuNetworkId = null;
        menuCategoryId = null;
        return;
      }
      if (head.classList.contains('category-head')) {
        const category = categoryFromHead(head);
        menuCategoryId = category ? category.id : null;
        menuNetworkId = null;
        return;
      }
      menuCategoryId = null;
      const network = networkFromHead(head);
      menuNetworkId = network ? network.id : null;
    }, true);

    let scheduleTick = () => {};
    const finishNativeDrag = () => {
      headDrag = null;
      endDrag();
      if (!nativeDrag) return;
      nativeDrag = false;
      if (nativeDragTimer) {
        clearTimeout(nativeDragTimer);
        nativeDragTimer = 0;
      }
      scheduleTick();
    };
    let nativeDragTimer = 0;
    let headDrag = null;
    const armNativeDrag = () => {
      nativeDrag = true;
      if (nativeDragTimer) clearTimeout(nativeDragTimer);
      nativeDragTimer = setTimeout(() => {
        nativeDragTimer = 0;
        if (!nativeDrag) return;
        nativeDrag = false;
        scheduleTick();
      }, 8000);
    };
    document.addEventListener('pointerdown', event => {
      if (event.button === 0 && event.target instanceof Element && event.target.closest('.buffer-list .net-head, .buffer-list .category-head, .buffer-list .drag-grip')) {
        headDrag = { x: event.clientX, y: event.clientY };
      } else {
        headDrag = null;
      }
      startDrag(event);
    }, true);
    document.addEventListener('dragstart', event => {
      if (!(event.target instanceof Element)) return;
      if (event.target.closest('.buffer-list .networks, .buffer-list .categories, .buffer-list .drag-grip')) armNativeDrag();
    }, true);
    document.addEventListener('pointermove', event => {
      if (headDrag && !nativeDrag && Math.hypot(event.clientX - headDrag.x, event.clientY - headDrag.y) >= 6) armNativeDrag();
      moveDrag(event);
    }, true);
    document.addEventListener('pointerup', finishNativeDrag, true);
    document.addEventListener('dragend', () => {
      if (nativeDragTimer) {
        clearTimeout(nativeDragTimer);
        nativeDragTimer = 0;
      }
      finishNativeDrag();
    }, true);
    document.addEventListener('pointercancel', () => {
      endDrag();
      if (!nativeDrag) return;
      setTimeout(() => {
        if (!nativeDrag) return;
        if (document.querySelector('.buffer-list .sortable-chosen, .buffer-list .sortable-drag, .buffer-list .drag-ghost')) return;
        finishNativeDrag();
      }, 0);
    }, true);
    document.addEventListener('click', event => {
      if (!suppressClick) return;
      event.preventDefault();
      event.stopPropagation();
    }, true);

    const tick = () => {
      apply();
      syncSettingsRows();
    };
    let tickTimer = 0;
    scheduleTick = () => {
      if (tickTimer) return;
      tickTimer = setTimeout(() => {
        tickTimer = 0;
        if (listDragActive()) return;
        tick();
      }, 80);
    };
    const ready = setInterval(() => {
      if (!document.body) return;
      tick();
      if (pinia()?.state?.value?.settings?.loaded) clearInterval(ready);
    }, 400);

    new MutationObserver(records => {
      if (syncingMenu) return;
      let listChanged = false;
      let otherChanged = false;
      for (const record of records) {
        const node = record.target instanceof Element ? record.target : record.target.parentElement;
        if (node?.closest?.('.buffer-list')) {
          listChanged = true;
          break;
        }
        if (node?.closest?.('.context-menu, .settings')) {
          otherChanged = true;
          continue;
        }
        for (const added of record.addedNodes) {
          if (added.nodeType !== Node.ELEMENT_NODE) continue;
          if (added.matches?.('.buffer-list') || added.querySelector?.('.buffer-list')) listChanged = true;
          else if (added.matches?.('.context-menu, .settings') || added.querySelector?.('.context-menu, .settings')) otherChanged = true;
        }
      }
      // Stamp hide immediately so a Vue redraw cannot paint the channels for a frame.
      if (listChanged) stampHideState();
      if ((listChanged || otherChanged) && !applying && Date.now() >= ignoreMutationsUntil) scheduleTick();
    }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-expanded'] });
    document.addEventListener('input', event => {
      if (event.target instanceof HTMLInputElement && event.target.placeholder === 'Search settings…') syncSettingsRows();
    });

    const watchStores = () => {
      const current = pinia();
      if (!current) return false;
      // The buffers store holds the message history. A Pinia subscription deep-walks
      // that state on every change and freezes the page, so unread updates are
      // picked up from the channel-list DOM instead.
      for (const name of ['networks', 'categories', 'favorites', 'ignores', 'settings']) {
        current._s.get(name)?.$subscribe?.(() => scheduleTick());
      }
      return true;
    };
    const storeReady = setInterval(() => {
      if (watchStores()) clearInterval(storeReady);
    }, 400);
    setInterval(() => {
      if (!document.querySelector('.buffer-list') || listDragActive()) return;
      const drifted = [...document.querySelectorAll('.buffer-list .net.lurker-hide-channels-active > ul.channels')].some(list => {
        return getComputedStyle(list).display !== 'none' && !list.querySelector(':scope > li.lurker-always-show');
      });
      if (drifted) stampHideState();
    }, 1000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
