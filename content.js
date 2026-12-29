(() => {
  'use strict';

  const BUTTON_CLASS = 'xcs-save-btn';
  const TOAST_ID = 'xcs-toast';
  const PROCESSED_ATTR = 'data-xcs-bound';

  /**
   * Normalize a pbs.twimg.com image URL to full original resolution
   * and extract a clean extension + thumbnail URL.
   */
  function normalizeImageUrl(rawUrl) {
    try {
      const url = new URL(rawUrl);
      if (!url.hostname.endsWith('twimg.com')) return null;

      if (
        url.pathname.includes('/profile_images/') ||
        url.pathname.includes('/profile_banners/') ||
        url.pathname.includes('/emoji/') ||
        url.pathname.includes('/hashflags/')
      ) {
        return null;
      }

      const isMedia =
        url.pathname.includes('/media/') ||
        url.pathname.includes('/card_img/') ||
        url.pathname.includes('/ext_tw_video_thumb/') ||
        url.pathname.includes('/amplify_video_thumb/');

      if (!isMedia) return null;

      const format = url.searchParams.get('format') || inferExtFromPath(url.pathname) || 'jpg';
      const origUrl = new URL(url.toString());
      const thumbUrl = new URL(url.toString());

      if (url.pathname.includes('/media/')) {
        origUrl.searchParams.set('format', format);
        origUrl.searchParams.set('name', 'orig');
        thumbUrl.searchParams.set('format', format);
        thumbUrl.searchParams.set('name', 'small');
      } else {
        origUrl.searchParams.set('name', 'orig');
        thumbUrl.searchParams.set('name', 'small');
      }

      const key = `${url.origin}${url.pathname}`;
      return {
        key,
        url: origUrl.toString(),
        thumbUrl: thumbUrl.toString(),
        ext: format === 'jpeg' ? 'jpg' : format
      };
    } catch {
      return null;
    }
  }

  function inferExtFromPath(pathname) {
    const match = pathname.match(/\.([a-zA-Z0-9]+)$/);
    return match ? match[1].toLowerCase() : null;
  }

  function getTweetMeta(article) {
    let author = 'x_user';
    let tweetId = String(Date.now());

    const statusLink = article.querySelector('a[href*="/status/"]');
    if (statusLink) {
      const href = statusLink.getAttribute('href') || '';
      const match = href.match(/^\/([^/]+)\/status\/(\d+)/);
      if (match) {
        author = match[1].replace(/[^a-zA-Z0-9_-]/g, '');
        tweetId = match[2];
      }
    }

    return { author, tweetId };
  }

  function collectVisibleImages(article) {
    const found = new Map();
    const imgs = article.querySelectorAll('img[src*="twimg.com"]');

    for (const img of imgs) {
      const normalized = normalizeImageUrl(img.src);
      if (normalized && !found.has(normalized.key)) {
        found.set(normalized.key, {
          ...normalized,
          alt: (img.alt || '').trim()
        });
      }
    }

    return Array.from(found.values());
  }

  function findCarouselNextButton(article) {
    const candidates = article.querySelectorAll(
      'button[aria-label], div[role="button"][aria-label]'
    );
    for (const el of candidates) {
      const label = (el.getAttribute('aria-label') || '').toLowerCase();
      if (
        (label.includes('next') || label.includes('slide') || label.includes('right')) &&
        !label.includes('previous') &&
        !el.disabled &&
        el.getAttribute('aria-disabled') !== 'true' &&
        el.offsetParent !== null
      ) {
        return el;
      }
    }
    return null;
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function extractTweetImages(article, autoAdvance = true) {
    const collected = new Map();

    const addCurrent = () => {
      let added = 0;
      for (const item of collectVisibleImages(article)) {
        if (!collected.has(item.key)) {
          collected.set(item.key, item);
          added++;
        }
      }
      return added;
    };

    addCurrent();

    if (autoAdvance) {
      const MAX_STEPS = 20;
      let staleSteps = 0;

      for (let step = 0; step < MAX_STEPS; step++) {
        const nextBtn = findCarouselNextButton(article);
        if (!nextBtn) break;

        nextBtn.click();
        await sleep(350);

        const added = addCurrent();
        if (added === 0) {
          staleSteps++;
          if (staleSteps >= 2) break;
        } else {
          staleSteps = 0;
        }
      }
    }

    const meta = getTweetMeta(article);
    return {
      ...meta,
      images: Array.from(collected.values())
    };
  }

  function escapeAttr(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  async function dataUrlToPngBlob(dataUrl) {
    const img = new Image();
    img.src = dataUrl;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Failed to encode PNG'));
      }, 'image/png');
    });
  }

  /**
   * Copy fetched images to the clipboard as rich HTML (for Docs, Word, Notion, Notes, Email)
   * + plain URLs fallback (+ PNG bitmap when copying a single image).
   */
  async function copyImagesToClipboard(fetchedImages) {
    const htmlParts = fetchedImages.map(
      (img, idx) =>
        `<p><img src="${img.dataUrl}" alt="${escapeAttr(img.alt || `Slide ${idx + 1}`)}" /></p>`
    );
    const html = htmlParts.join('\n');
    const plain = fetchedImages.map((img) => img.url).join('\n');

    const clipboardData = {
      'text/html': new Blob([html], { type: 'text/html' }),
      'text/plain': new Blob([plain], { type: 'text/plain' })
    };

    if (fetchedImages.length === 1) {
      try {
        clipboardData['image/png'] = await dataUrlToPngBlob(fetchedImages[0].dataUrl);
      } catch {
        // Fallback to HTML + plain text
      }
    }

    await navigator.clipboard.write([new ClipboardItem(clipboardData)]);
  }

  function showToast(message, isError = false) {
    let toast = document.getElementById(TOAST_ID);
    if (!toast) {
      toast = document.createElement('div');
      toast.id = TOAST_ID;
      document.body.appendChild(toast);
    }

    toast.textContent = message;
    toast.className = isError ? 'xcs-toast xcs-toast-error xcs-toast-visible' : 'xcs-toast xcs-toast-visible';

    clearTimeout(toast._hideTimer);
    toast._hideTimer = setTimeout(() => {
      toast.classList.remove('xcs-toast-visible');
    }, 3200);
  }

  function createCopyButton(article, initialCount) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = BUTTON_CLASS;
    btn.title = 'Copy all carousel / post images to clipboard for pasting';
    btn.setAttribute('aria-label', 'Copy all images from this post');

    const label = initialCount > 1 ? `Copy (${initialCount})` : 'Copy';
    btn.innerHTML = `
      <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
        <path fill="currentColor" d="M16 1H6a2 2 0 0 0-2 2v12h2V3h10V1zm3 4H10a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2zm0 16H10V7h9v14z"/>
      </svg>
      <span>${label}</span>
    `;

    btn.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();

      if (btn.dataset.busy === 'true') return;
      btn.dataset.busy = 'true';
      btn.classList.add('xcs-busy');

      try {
        const result = await extractTweetImages(article, true);
        if (!result.images.length) {
          showToast('No images found in this post.', true);
          return;
        }

        const response = await chrome.runtime.sendMessage({
          type: 'FETCH_IMAGES_AS_DATA_URLS',
          images: result.images
        });

        if (!response?.ok || !response.images?.length) {
          showToast(response?.error || 'Could not fetch images.', true);
          return;
        }

        await copyImagesToClipboard(response.images);
        const n = response.images.length;
        showToast(`Copied ${n} image${n === 1 ? '' : 's'} — ready to paste (Ctrl+V)`);
      } catch (err) {
        showToast(`Copy failed: ${err.message}`, true);
      } finally {
        btn.dataset.busy = 'false';
        btn.classList.remove('xcs-busy');
      }
    });

    return btn;
  }

  let scanScheduled = false;
  function scheduleScan() {
    if (scanScheduled) return;
    scanScheduled = true;
    requestAnimationFrame(() => {
      scanScheduled = false;
      injectButtonsIntoTweets();
    });
  }

  function injectButtonsIntoTweets() {
    const articles = document.querySelectorAll(`article[data-testid="tweet"]:not([${PROCESSED_ATTR}])`);
    if (!articles.length) return;

    const BATCH = 15;
    let index = 0;

    function processBatch() {
      const end = Math.min(index + BATCH, articles.length);
      for (; index < end; index++) {
        const article = articles[index];
        const images = collectVisibleImages(article);
        if (!images.length) continue;

        const actionBar = article.querySelector('div[role="group"]:last-of-type');
        if (!actionBar || actionBar.querySelector(`.${BUTTON_CLASS}`)) continue;

        article.setAttribute(PROCESSED_ATTR, 'true');
        const btn = createCopyButton(article, images.length);
        actionBar.appendChild(btn);
      }

      if (index < articles.length) {
        requestAnimationFrame(processBatch);
      }
    }

    processBatch();
  }

  async function scanPage(autoAdvance = false) {
    const articles = Array.from(document.querySelectorAll('article[data-testid="tweet"]'));
    const tweets = [];

    for (const article of articles) {
      const visible = collectVisibleImages(article);
      if (!visible.length) continue;

      const data = autoAdvance
        ? await extractTweetImages(article, true)
        : { ...getTweetMeta(article), images: visible };

      if (data.images.length) {
        tweets.push(data);
      }
    }

    return { tweets };
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === 'SCAN_PAGE') {
      (async () => {
        try {
          const data = await scanPage(Boolean(message.autoAdvance));
          sendResponse({ ok: true, ...data });
        } catch (err) {
          sendResponse({ ok: false, error: err.message });
        }
      })();
      return true;
    }
    return false;
  });

  const observer = new MutationObserver(() => {
    scheduleScan();
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true
  });

  scheduleScan();
})();
