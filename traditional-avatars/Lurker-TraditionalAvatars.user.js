// ==UserScript==
// @name            Lurker – Traditional Avatars
// @namespace       https://github.com/spacko0/lurker/traditional-avatars
// @version         1.2.12
// @description     Shows avatars in Lurker's traditional layout and opens the tapped avatar larger beside it.
// @match           *://*/*
// @downloadURL     https://raw.githubusercontent.com/spacko0/lurker/main/traditional-avatars/Lurker-TraditionalAvatars.user.js
// @updateURL       https://raw.githubusercontent.com/spacko0/lurker/main/traditional-avatars/Lurker-TraditionalAvatars.user.js
// @grant           GM_addStyle
// @run-at          document-end
// ==/UserScript==

(function () {
  'use strict';

  const TRADITIONAL_NICK = '.line.type-message > .prefix .nick-ref';

  GM_addStyle(`
    .line.type-message > .prefix:has(> .lurker-trad-avatar) {
      display: inline-flex !important;
      align-items: center;
      gap: 0.3em;
    }
    .lurker-trad-avatar {
      width: 1.5em !important;
      height: 1.5em !important;
      border-radius: 3px;
      flex: 0 0 auto;
      background: var(--bg-soft, #2a3140) center / cover no-repeat;
      overflow: hidden;
      cursor: pointer;
    }
    .lurker-trad-avatar .initial {
      width: 100%;
      height: 100%;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 0.72em;
      font-weight: 600;
      line-height: 1;
    }
    body[data-lurker-off~="DECORATE_CHAT_AVATARS"] .lurker-trad-avatar { display: none !important; }
    .nick-avatar { cursor: pointer; }
    .nick-avatar.lurker-avatar-empty { display: none !important; }

    .lurker-avatar-viewer {
      position: fixed;
      z-index: 10000;
      padding: 4px;
      background: rgba(16, 16, 16, 0.96);
      border-radius: 8px;
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.55);
      cursor: zoom-out;
    }
    .lurker-avatar-viewer img {
      display: block;
      width: auto;
      height: auto;
      max-width: min(360px, 80vw);
      max-height: min(220px, 70vw);
      object-fit: contain;
      border-radius: 6px;
      background: #111;
      cursor: zoom-out;
    }
  `);

  /** User Display paints the picture as a CSS background on .nick-avatar. */
  function avatarUrl(element) {
    const image = element.querySelector('img');
    if (image?.currentSrc || image?.src) return image.currentSrc || image.src;
    const background = getComputedStyle(element).backgroundImage;
    if (!background || background === 'none') return null;
    const match = background.match(/^url\((['"]?)(.*)\1\)$/);
    const url = match?.[2];
    return url && url !== 'none' ? url : null;
  }

  function avatarsEnabled() {
    const off = document.body?.dataset.lurkerOff || '';
    return !off.split(/\s+/).includes('DECORATE_CHAT_AVATARS');
  }

  /** An avatar with no picture is only an initial. Leave those users without an avatar. */
  function syncAvatarVisibility() {
    for (const avatar of document.querySelectorAll('.nick-avatar')) {
      avatar.classList.toggle('lurker-avatar-empty', !avatarUrl(avatar));
    }
  }

  /**
   * Traditional layout has no avatar slot. The inserted .nick-avatar is what User Display already knows how to paint.
   * @param {!Element} nickElement
   */
  function ensureTraditionalAvatar(nickElement) {
    const prefix = nickElement.closest('.prefix');
    const nickKey = nickElement.textContent.trim().toLowerCase();
    if (!prefix?.parentElement?.matches('.line.type-message') || !nickKey) return;

    let avatar = prefix.querySelector(':scope > .lurker-trad-avatar');
    // A reused line can change nick. Replacing the avatar lets User Display look the new nick up.
    if (avatar && avatar.title !== nickKey) {
      avatar.remove();
      avatar = null;
    }
    if (!avatar) {
      avatar = document.createElement('span');
      avatar.className = 'nick-avatar lurker-trad-avatar';
      const initial = document.createElement('span');
      initial.className = 'initial';
      avatar.append(initial);
      prefix.insertBefore(avatar, prefix.firstChild);
    }
    avatar.title = nickKey;
    const initial = avatar.querySelector('.initial');
    if (initial && initial.textContent !== nickKey.charAt(0).toUpperCase()) {
      initial.textContent = nickKey.charAt(0).toUpperCase();
    }
  }

  function syncTraditionalAvatars() {
    if (!avatarsEnabled()) {
      document.querySelectorAll('.lurker-trad-avatar').forEach(avatar => avatar.remove());
      return;
    }
    for (const nick of document.querySelectorAll(TRADITIONAL_NICK)) ensureTraditionalAvatar(nick);
    syncAvatarVisibility();
  }

  /** @type {?HTMLElement} */
  let viewer = null;
  /** @type {?Element} */
  let viewerAnchor = null;
  /** @type {?function(!Event): void} */
  let viewerCloser = null;

  function closeViewer() {
    if (viewerCloser) {
      document.removeEventListener('pointerdown', viewerCloser, true);
      viewerCloser = null;
    }
    viewer?.remove();
    viewer = null;
    viewerAnchor = null;
  }

  function placePopover(box, anchor) {
    const margin = 8;
    const gap = 8;
    const anchorRect = anchor.getBoundingClientRect();
    const rect = box.getBoundingClientRect();
    const width = rect.width || 228;
    const height = rect.height || 228;
    let left = anchorRect.right + gap;
    let top = anchorRect.top + (anchorRect.height - height) / 2;
    if (left + width > window.innerWidth - margin) left = anchorRect.left - width - gap;
    if (top + height > window.innerHeight - margin) top = window.innerHeight - height - margin;
    if (top < margin) top = margin;
    if (left < margin) left = margin;
    box.style.left = `${Math.round(left)}px`;
    box.style.top = `${Math.round(top)}px`;
  }

  function openViewer(url, nick, anchor) {
    if (viewer && viewerAnchor === anchor) {
      closeViewer();
      return;
    }
    closeViewer();
    const box = document.body.appendChild(document.createElement('div'));
    box.className = 'lurker-avatar-viewer';
    box.tabIndex = -1;
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', nick ? `${nick} avatar` : 'Avatar');
    const image = document.createElement('img');
    image.src = url;
    image.alt = nick || '';
    box.append(image);
    const place = () => placePopover(box, anchor);
    place();
    image.addEventListener('load', place);
    box.addEventListener('click', () => closeViewer());
    const closer = event => {
      if (!(event.target instanceof Element)) return;
      if (box.contains(event.target)) return;
      // The opening click's avatar is handled by the click toggle, so this press must not close and reopen it.
      if (anchor.contains(event.target)) return;
      closeViewer();
    };
    viewerCloser = closer;
    viewerAnchor = anchor;
    setTimeout(() => {
      if (viewerCloser !== closer) return;
      document.addEventListener('pointerdown', closer, true);
    }, 0);
    viewer = box;
    box.focus();
  }

  document.addEventListener('click', event => {
    if (event.button !== 0 || !(event.target instanceof Element)) return;
    const avatar = event.target.closest('.nick-avatar');
    const url = avatar && avatarUrl(avatar);
    if (!url) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.metaKey || event.ctrlKey) {
      window.open(url, '_blank', 'noopener');
      return;
    }
    if (event.shiftKey || event.altKey) return;
    openViewer(url, avatar.getAttribute('title') || '', avatar);
  }, true);

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') closeViewer();
  });

  /**
   * Avatars, rank icons, and user icons arrive after Lurker has already placed the chat.
   * The message list does not keep its scroll anchor, so that late growth otherwise
   * leaves the reader short of the bottom, or shifts the lines they were reading.
   * @type {?{ list: Element, top: number, height: number, atBottom: boolean, anchorId: ?string, anchorOffset: number, path: string }}
   */
  let scrollMemory = null;
  /** @type {?Element} */
  let boundList = null;

  function readScroll(list) {
    const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 48;
    const listTop = list.getBoundingClientRect().top;
    let anchorId = null;
    let anchorOffset = 0;
    for (const line of list.querySelectorAll('.line[data-msg-id]')) {
      const rect = line.getBoundingClientRect();
      if (rect.bottom > listTop + 1) {
        anchorId = line.getAttribute('data-msg-id');
        anchorOffset = rect.top - listTop;
        break;
      }
    }
    return {
      list,
      top: list.scrollTop,
      height: list.scrollHeight,
      atBottom,
      anchorId,
      anchorOffset,
      path: location.pathname,
    };
  }

  function rememberScroll() {
    const list = document.querySelector('.message-list');
    if (!list) return;
    if (boundList !== list) {
      boundList?.removeEventListener('scroll', rememberScroll);
      boundList = list;
      list.addEventListener('scroll', rememberScroll, { passive: true });
    }
    const next = readScroll(list);
    // A decoration can grow the list without moving scrollTop. Keep the earlier place until keepScroll restores it.
    if (
      scrollMemory
      && scrollMemory.list === list
      && scrollMemory.path === next.path
      && next.height !== scrollMemory.height
      && Math.abs(next.top - scrollMemory.top) < 1
    ) return;
    scrollMemory = next;
  }

  function keepScroll() {
    const list = document.querySelector('.message-list');
    if (!list) return;
    if (!scrollMemory || scrollMemory.list !== list || scrollMemory.path !== location.pathname) {
      rememberScroll();
      return;
    }
    if (list.scrollHeight === scrollMemory.height) {
      rememberScroll();
      return;
    }
    if (scrollMemory.atBottom) {
      list.scrollTop = list.scrollHeight - list.clientHeight;
    } else if (scrollMemory.anchorId) {
      const anchor = list.querySelector(`.line[data-msg-id="${CSS.escape(scrollMemory.anchorId)}"]`);
      if (anchor) {
        const delta = anchor.getBoundingClientRect().top - list.getBoundingClientRect().top - scrollMemory.anchorOffset;
        if (Math.abs(delta) > 0.5) list.scrollTop += delta;
      }
    }
    scrollMemory = readScroll(list);
  }

  let scanning = false;
  function scan() {
    if (scanning) return;
    scanning = true;
    try {
      rememberScroll();
      syncTraditionalAvatars();
      syncAvatarVisibility();
      keepScroll();
    } finally { scanning = false; }
  }

  scan();
  setInterval(() => {
    rememberScroll();
    syncAvatarVisibility();
    keepScroll();
  }, 500);
  new MutationObserver(scan).observe(document.documentElement, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['data-lurker-site', 'data-lurker-off', 'style', 'class'],
  });
})();
