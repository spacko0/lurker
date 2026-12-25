// ==UserScript==
// @name            Lurker – Media Previews
// @namespace       https://github.com/spacko0/lurker/media-previews
// @version         1.6.8
// @description     Shows Giphy and Klipy links as pictures. Loads from this Lurker server by default, or from an external proxy you set.
// @match           *://*/*
// @downloadURL     https://raw.githubusercontent.com/spacko0/lurker/main/media-previews/Lurker-MediaPreviews.user.js
// @updateURL       https://raw.githubusercontent.com/spacko0/lurker/main/media-previews/Lurker-MediaPreviews.user.js
// @connect         klipy.com
// @grant           GM_addStyle
// @grant           GM_xmlhttpRequest
// @grant           GM_getValue
// @grant           GM_setValue
// @run-at          document-start
// ==/UserScript==

(function () {
  'use strict';

  const INLINE_MEDIA = 'chat.inline_media.enabled';
  const DEFAULT_PROXY = 'https://wsrv.nl/?n=-1&url={url}';
  const LEGACY_PROXY = 'https://wsrv.nl/?url={url}';

  function readSetting(key, fallback) {
    try { return GM_getValue(key, fallback); } catch { return fallback; }
  }

  function writeSetting(key, value) {
    try { GM_setValue(key, value); } catch { /* Tampermonkey storage is unavailable in a plain page. */ }
  }

  /** @returns {'lurker'|'external'} */
  function proxyService() {
    return readSetting('proxyService', 'lurker') === 'external' ? 'external' : 'lurker';
  }

  function proxyTemplate() {
    const value = String(readSetting('proxyTemplate', DEFAULT_PROXY) || '').trim();
    if (!value || value === LEGACY_PROXY) return DEFAULT_PROXY;
    return value;
  }

  /** @returns {?string} */
  function normalizeProxyTemplate(value) {
    const text = String(value || '').trim();
    if (!/^https?:\/\//i.test(text)) return null;
    if (text.includes('{url}')) return text;
    if (/[?&][^=]+=$/.test(text) || text.endsWith('?') || text.endsWith('&')) return `${text}{url}`;
    return null;
  }

  GM_addStyle(`
    .lurker-link-preview {
      display: block;
      max-width: min(360px, 100%);
      max-height: 240px;
      margin: 4px 0;
      border-radius: 6px;
      object-fit: contain;
      cursor: zoom-in;
    }
    .lurker-media-viewer {
      position: fixed;
      inset: 0;
      z-index: 10000;
      display: grid;
      place-items: center;
      padding: 28px;
      background: rgba(0, 0, 0, 0.84);
      cursor: zoom-out;
    }
    .lurker-media-viewer img {
      max-width: min(90vw, 720px);
      max-height: 90vh;
      object-fit: contain;
      border-radius: 8px;
      cursor: default;
      box-shadow: 0 12px 40px rgba(0, 0, 0, 0.55);
    }
    li.row[data-lurker-media-setting] input:disabled {
      opacity: 0.55;
    }
    li.row[data-lurker-media-setting] .lurker-media-error {
      margin-top: 6px;
      color: #ffb4b4;
    }
    a.msg-link[data-lurker-media-hidden] {
      display: none !important;
    }
  `);

  function pinia() {
    return document.querySelector('[data-v-app]')?.__vue_app__?.config.globalProperties.$pinia || null;
  }

  /** Lurker's inline image preview. Page cards are a separate setting and stay unused here. */
  function builtInPreviewEnabled() {
    const store = pinia();
    if (!store) return false;
    const feature = store.state.value?.config?.features?.linkPreviews === true;
    const settings = store._s.get('settings');
    return feature && settings?.effective?.(INLINE_MEDIA) === true;
  }

  function lurkerProxyAvailable() {
    return pinia()?.state.value?.config?.features?.linkPreviews === true;
  }

  function useLurkerContainer() {
    return proxyService() === 'lurker' && builtInPreviewEnabled();
  }

  function hideInlineUrls() {
    const settings = pinia()?._s.get('settings');
    return settings?.effective?.('chat.inline_media.hide_urls') === true;
  }

  function giphyLink(href) {
    try {
      const host = new URL(href).hostname.replace(/^www\./, '').toLowerCase();
      return host === 'giphy.com' || host.endsWith('.giphy.com');
    } catch {
      return false;
    }
  }

  function externalSrc(url) {
    const built = proxyTemplate().replaceAll('{url}', encodeURIComponent(url));
    try {
      const parsed = new URL(built);
      const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
      // wsrv returns only the first frame of a GIF unless every page is requested.
      if ((host === 'wsrv.nl' || host === 'images.weserv.nl') && !parsed.searchParams.has('n')) {
        parsed.searchParams.set('n', '-1');
      }
      return parsed.href;
    } catch {
      return built;
    }
  }

  /** Keep only an address served by this Lurker site. */
  function lurkerAddress(src) {
    try {
      const url = new URL(src, location.origin);
      if (url.origin !== location.origin) return null;
      if (!url.pathname.startsWith('/api/link-preview/media/')) return null;
      return url.pathname + url.search;
    } catch {
      return null;
    }
  }

  /**
   * Ask Lurker to fetch the picture. The returned address is served by this Lurker server.
   * @param {string} url
   * @returns {Promise<?string>}
   */
  async function lurkerProxySrc(url) {
    if (!lurkerProxyAvailable()) return null;
    try {
      const response = await fetch('/api/link-preview/resolve', {
        method: 'POST',
        credentials: 'include',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ urls: [url] }),
      });
      if (!response.ok) return null;
      const data = await response.json();
      const preview = data.previews?.find(item => item.url === url) || data.previews?.[0];
      if (preview?.status === 'ok' && preview.kind === 'image' && preview.src) return lurkerAddress(preview.src);
    } catch { /* No picture is shown unless Lurker returns its own media address. */ }
    return null;
  }

  /**
   * @param {string} url
   * @returns {Promise<?string>}
   */
  async function fallbackSrc(url) {
    if (proxyService() === 'external') return externalSrc(url);
    return lurkerProxySrc(url);
  }

  /**
   * A browser-loadable picture for a Giphy link or a direct image URL.
   * @param {string} href
   * @returns {?string}
   */
  function directPreviewUrl(href) {
    let url;
    try { url = new URL(href); } catch { return null; }
    const host = url.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'giphy.com' || host.endsWith('.giphy.com')) {
      const parts = url.pathname.split('/').filter(Boolean);
      let id = null;
      if ((parts[0] === 'gifs' || parts[0] === 'stickers' || parts[0] === 'clips') && parts[1]) {
        id = parts[1].split('-').pop();
      } else {
        const fileAt = parts.findIndex(part => /^(?:giphy|giphy-downsized)(?:-\w+)?\.(?:gif|webp)$/i.test(part) || /^\d+\.(?:gif|webp)$/i.test(part));
        id = fileAt > 0 ? parts[fileAt - 1]
          : (/^[A-Za-z0-9]{5,}\.gif$/i.test(parts.at(-1) || '') ? parts.at(-1).replace(/\.gif$/i, '') : null);
      }
      return id && /^[A-Za-z0-9]{5,}$/.test(id) && !id.startsWith('v1') ? `https://i.giphy.com/${id}.gif` : null;
    }
    if (/\.(?:gif|png|jpe?g|webp|avif)$/i.test(url.pathname)) return url.href;
    return null;
  }

  /**
   * @param {string} href
   * @returns {?{kind: string, slug: string}}
   */
  function klipyPage(href) {
    let url;
    try { url = new URL(href); } catch { return null; }
    const matchHost = url.hostname.replace(/^www\./, '').toLowerCase();
    if (matchHost !== 'klipy.com') return null;
    const match = url.pathname.match(/^\/(gifs|clips|stickers|memes)\/([A-Za-z0-9_-]+)\/?$/);
    return match ? { kind: match[1], slug: match[2] } : null;
  }

  /** @returns {?{url: string, width: number, height: number}} */
  function klipyFile(file, sizes) {
    if (!file) return null;
    for (const size of sizes) {
      const gif = file[size]?.gif;
      if (gif?.url) return { url: gif.url, width: Number(gif.width) || 0, height: Number(gif.height) || 0 };
    }
    for (const size of sizes) {
      const webp = file[size]?.webp;
      if (webp?.url) return { url: webp.url, width: Number(webp.width) || 0, height: Number(webp.height) || 0 };
    }
    return null;
  }

  /**
   * Chat only shows about 240px, so the inline picture uses Klipy's small file.
   * The medium file stays available for the enlarged viewer.
   * @returns {?{inline: string, full: string, width: number, height: number}}
   */
  function klipyMedia(data) {
    const file = data?.file;
    const full = klipyFile(file, ['md', 'hd', 'sm', 'xs']);
    const inline = klipyFile(file, ['sm', 'md', 'hd', 'xs']);
    return full && inline ? { inline: inline.url, full: full.url, width: inline.width, height: inline.height } : null;
  }

  function urlsIn(text) {
    return [...String(text || '').matchAll(/https?:\/\/[^\s<>"']+/gi)].map(match => match[0].replace(/[),.]+$/, ''));
  }

  /** Replace Giphy page links with the gif URL Lurker can preview. Klipy needs its API, so it is left for later. */
  function rewriteGiphyText(text) {
    if (!text || !/giphy\.com/i.test(text)) return text;
    let next = text;
    for (const href of urlsIn(text)) {
      const direct = directPreviewUrl(href);
      if (direct && direct !== href && next.includes(href)) next = next.split(href).join(direct);
    }
    return next;
  }

  function rewriteEvent(event) {
    if (!event || typeof event !== 'object') return;
    if ((event.type === 'message' || event.type === 'action') && typeof event.text === 'string') {
      event.text = rewriteGiphyText(event.text);
    }
  }

  function rewriteFrame(data) {
    if (typeof data !== 'string' || (data[0] !== '{' && data[0] !== '[')) return data;
    if (!useLurkerContainer()) return data;
    let payload;
    try { payload = JSON.parse(data); } catch { return data; }
    const events = Array.isArray(payload?.events) ? payload.events : null;
    if (events) events.forEach(rewriteEvent);
    else rewriteEvent(payload);
    return JSON.stringify(payload);
  }

  const NativeWebSocket = window.WebSocket;
  class PreviewSocket extends NativeWebSocket {
    constructor(url, protocols) {
      super(url, protocols);
      if (!String(url).includes('/ws')) return;
      this.addEventListener('message', event => {
        const rewritten = rewriteFrame(event.data);
        if (rewritten !== event.data) Object.defineProperty(event, 'data', { value: rewritten });
      });
    }
  }
  window.WebSocket = PreviewSocket;

  /**
   * The chat list turns scroll anchoring off, so a picture that grows the list moves the messages being read.
   * Keep the same messages in view, and stay at the bottom if that is where the reader already was.
   * @param {!Element} anchor
   * @param {function(): void} mutate
   */
  function withStableScroll(anchor, mutate) {
    const list = anchor.closest('.message-list');
    if (!list) {
      mutate();
      return;
    }
    const top = list.scrollTop;
    const height = list.scrollHeight;
    const atBottom = height - top - list.clientHeight < 48;
    const anchorBottom = anchor.getBoundingClientRect().bottom;
    const listBottom = list.getBoundingClientRect().bottom;
    mutate();
    const delta = list.scrollHeight - height;
    if (!delta) return;
    if (atBottom) list.scrollTop = list.scrollHeight - list.clientHeight;
    else if (anchorBottom <= listBottom) list.scrollTop = top + delta;
  }

  function insertLinkPreview(link, src, fullSrc) {
    if (!link.isConnected || link.nextElementSibling?.classList.contains('lurker-link-preview')) return;
    if (link.dataset.lurkerPreviewLoading === src) return;
    link.dataset.lurkerPreviewSrc = src;
    link.dataset.lurkerFullSrc = fullSrc || src;
    link.dataset.lurkerPreviewLoading = src;
    if (fullSrc && fullSrc !== src) link.dataset.lurkerFullDirect = fullSrc;
    const image = document.createElement('img');
    image.className = 'lurker-link-preview';
    image.alt = '';
    image.referrerPolicy = 'no-referrer';
    image.dataset.lurkerFullSrc = fullSrc || src;
    if (fullSrc && fullSrc !== src) image.dataset.lurkerFullDirect = fullSrc;
    image.onload = () => {
      delete link.dataset.lurkerPreviewLoading;
      if (!link.isConnected || link.nextElementSibling?.classList.contains('lurker-link-preview')) return;
      withStableScroll(link, () => {
        link.after(image);
        if (hideInlineUrls()) link.dataset.lurkerMediaHidden = '1';
      });
    };
    image.onerror = () => {
      delete link.dataset.lurkerPreviewLoading;
      image.remove();
      delete link.dataset.lurkerMediaHidden;
    };
    image.src = src;
  }

  function messageHasNativePreview(link) {
    return !!link.closest('.body')?.querySelector('img.inline-image');
  }

  function showFallback(link, direct, full, size) {
    if (!direct || !link.isConnected || messageHasNativePreview(link)) return;
    const fullDirect = full || direct;
    fallbackSrc(direct).then(src => {
      if (!src || !link.isConnected || messageHasNativePreview(link)) return;
      insertLinkPreview(link, src, fullDirect, size);
    });
  }

  function resolveKlipy(page) {
    return new Promise(resolve => {
      GM_xmlhttpRequest({
        method: 'GET',
        url: `https://klipy.com/api/proxy/${page.kind}/${encodeURIComponent(page.slug)}`,
        timeout: 15_000,
        onload: res => {
          if (res.status !== 200) return resolve(null);
          try { resolve(klipyMedia(JSON.parse(res.responseText)?.data)); }
          catch { resolve(null); }
        },
        onerror: () => resolve(null),
        ontimeout: () => resolve(null),
      });
    });
  }

  function addLinkPreviews(root) {
    const scope = root instanceof Element ? root : document.body;
    const links = scope.matches?.('a.msg-link') ? [scope] : [...scope.querySelectorAll?.('a.msg-link') || []];
    for (const link of links) {
      if (link.dataset.lurkerPreview) {
        // A redraw can drop the picture and leave the link marked as done.
        if (
          link.dataset.lurkerPreviewSrc
          && !link.dataset.lurkerPreviewLoading
          && !messageHasNativePreview(link)
          && !link.nextElementSibling?.classList.contains('lurker-link-preview')
        ) {
          insertLinkPreview(link, link.dataset.lurkerPreviewSrc, link.dataset.lurkerFullSrc);
        }
        continue;
      }
      const href = link.href;
      const direct = directPreviewUrl(href);
      const klipy = direct ? null : klipyPage(href);
      if (!direct && !klipy) continue;
      if (messageHasNativePreview(link)) continue;
      // Give Lurker a moment to show its own preview for a direct image URL.
      if (builtInPreviewEnabled() && direct && direct === href && proxyService() !== 'external') {
        link.dataset.lurkerPreview = '1';
        setTimeout(() => {
          if (!link.isConnected || messageHasNativePreview(link)) return;
          showFallback(link, direct);
        }, 700);
        continue;
      }
      link.dataset.lurkerPreview = '1';
      if (klipy) {
        resolveKlipy(klipy).then(media => {
          if (!media || !link.isConnected) return;
          showFallback(link, media.inline, media.full, { width: media.width, height: media.height });
        });
        continue;
      }
      showFallback(link, direct);
    }
  }

  /** @type {?HTMLElement} */
  let viewer = null;

  function closeViewer() {
    viewer?.remove();
    viewer = null;
  }

  function openViewer(url) {
    closeViewer();
    const box = document.body.appendChild(document.createElement('div'));
    box.className = 'lurker-media-viewer';
    box.tabIndex = -1;
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Picture');
    const image = document.createElement('img');
    image.src = url;
    image.alt = '';
    box.append(image);
    box.addEventListener('click', event => {
      if (event.target === box) closeViewer();
    });
    viewer = box;
    box.focus();
  }

  function refreshFallbackPreviews() {
    document.querySelectorAll('a.msg-link[data-lurker-preview]').forEach(link => {
      delete link.dataset.lurkerPreview;
      delete link.dataset.lurkerPreviewSrc;
      delete link.dataset.lurkerFullSrc;
      delete link.dataset.lurkerFullDirect;
      delete link.dataset.lurkerPreviewLoading;
      delete link.dataset.lurkerPreviewWidth;
      delete link.dataset.lurkerPreviewHeight;
    });
    document.querySelectorAll('img.lurker-link-preview').forEach(img => img.remove());
    document.querySelectorAll('a.msg-link[data-lurker-media-hidden]').forEach(link => {
      delete link.dataset.lurkerMediaHidden;
    });
    addLinkPreviews(document.body);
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

  function settingRow(sample, key, label, type, description) {
    const row = document.createElement('li');
    row.className = 'row';
    row.dataset.settingKey = key;
    row.dataset.lurkerMediaSetting = '1';
    row.innerHTML = `
      <div class="head"><span class="headline"></span><span class="type"></span></div>
      <div class="key-sub"><code></code></div>
      <div class="desc"></div>
      <div class="editor"></div>
    `;
    row.querySelector('.headline').textContent = label;
    row.querySelector('.type').textContent = type;
    row.querySelector('code').textContent = key;
    row.querySelector('.desc').textContent = description;
    stampLike(row, sample);
    return row;
  }

  function settingsQuery() {
    return document.querySelector('input[placeholder="Search settings…"]')?.value.trim().toLowerCase() || '';
  }

  function rowMatches(row, query) {
    if (!query) return true;
    return row.textContent.toLowerCase().includes(query);
  }

  function syncSettingsRows() {
    const anchor = document.querySelector('li.row[data-setting-key="chat.inline_media.hide_urls"]')
      || document.querySelector('li.row[data-setting-key="chat.inline_media.enabled"]');
    if (!anchor) {
      document.querySelectorAll('li.row[data-lurker-media-setting]').forEach(row => row.remove());
      return;
    }
    const list = anchor.parentElement;
    let source = list.querySelector('li.row[data-lurker-media-setting="source"]');
    let address = list.querySelector('li.row[data-lurker-media-setting="address"]');
    if (!source) {
      source = settingRow(
        anchor,
        'lurker.media.proxy',
        'Picture source',
        'enum',
        'Where Giphy and Klipy pictures load from. Lurker uses this server, so the image host does not see your address.',
      );
      source.dataset.lurkerMediaSetting = 'source';
      const select = document.createElement('select');
      select.innerHTML = '<option value="lurker">Lurker</option><option value="external">External proxy</option>';
      source.querySelector('.editor').append(select);
      stampLike(source, anchor);
      select.addEventListener('change', () => {
        writeSetting('proxyService', select.value === 'external' ? 'external' : 'lurker');
        syncSettingsRows();
        refreshFallbackPreviews();
      });
      anchor.after(source);
    }
    if (!address) {
      address = settingRow(
        anchor,
        'lurker.media.proxy_url',
        'External proxy address',
        'string',
        'Used when Picture source is External proxy. Put {url} where the picture address goes.',
      );
      address.dataset.lurkerMediaSetting = 'address';
      const input = document.createElement('input');
      input.type = 'text';
      input.spellcheck = false;
      address.querySelector('.editor').append(input);
      const error = document.createElement('div');
      error.className = 'lurker-media-error';
      error.hidden = true;
      address.append(error);
      stampLike(address, anchor);
      input.addEventListener('change', () => {
        const next = normalizeProxyTemplate(input.value);
        if (!next) {
          error.hidden = false;
          error.textContent = 'Enter an http or https proxy address that includes {url}.';
          input.value = proxyTemplate();
          return;
        }
        error.hidden = true;
        writeSetting('proxyTemplate', next);
        input.value = next;
        refreshFallbackPreviews();
      });
      source.after(address);
    }
    const select = source.querySelector('select');
    const input = address.querySelector('input');
    if (select.value !== proxyService()) select.value = proxyService();
    if (document.activeElement !== input && input.value !== proxyTemplate()) input.value = proxyTemplate();
    input.disabled = proxyService() !== 'external';
    const query = settingsQuery();
    source.hidden = !rowMatches(source, query);
    address.hidden = !rowMatches(address, query);
  }

  function start() {
    document.addEventListener('click', event => {
      if (event.button !== 0 || !(event.target instanceof Element)) return;
      const preview = event.target.closest('.lurker-link-preview');
      if (!preview?.src) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.metaKey || event.ctrlKey) {
        window.open(preview.src, '_blank', 'noopener');
        return;
      }
      if (event.shiftKey || event.altKey) return;
      const fullDirect = preview.dataset.lurkerFullDirect;
      if (!fullDirect) {
        openViewer(preview.src);
        return;
      }
      fallbackSrc(fullDirect).then(src => openViewer(src || preview.src));
    }, true);

    document.addEventListener('keydown', event => {
      if (event.key === 'Escape') closeViewer();
    });

    const tick = () => {
      syncSettingsRows();
      if (!pinia()) return;
      addLinkPreviews(document.body);
    };
    const ready = setInterval(() => {
      if (!document.body) return;
      tick();
      if (pinia()?.state.value?.settings?.loaded) clearInterval(ready);
    }, 400);

    new MutationObserver(records => {
      syncSettingsRows();
      let previewRemoved = false;
      for (const record of records) {
        for (const node of record.removedNodes) {
          if (node.nodeType === Node.ELEMENT_NODE && (node.matches?.('img.lurker-link-preview') || node.querySelector?.('img.lurker-link-preview'))) {
            previewRemoved = true;
          }
        }
        for (const node of record.addedNodes) {
          if (node.nodeType === Node.ELEMENT_NODE) addLinkPreviews(node);
        }
      }
      if (previewRemoved) addLinkPreviews(document.body);
    }).observe(document.documentElement, { childList: true, subtree: true });

    document.addEventListener('input', event => {
      if (event.target instanceof HTMLInputElement && event.target.placeholder === 'Search settings…') syncSettingsRows();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
