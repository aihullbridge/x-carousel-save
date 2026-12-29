'use strict';

const statusEl = document.getElementById('status');
const galleryEl = document.getElementById('gallery');
const selectedCountEl = document.getElementById('selectedCount');
const autoAdvanceToggle = document.getElementById('autoAdvanceToggle');
const rescanBtn = document.getElementById('rescanBtn');
const selectAllBtn = document.getElementById('selectAllBtn');
const selectNoneBtn = document.getElementById('selectNoneBtn');
const copyRichBtn = document.getElementById('copyRichBtn');
const copyPngBtn = document.getElementById('copyPngBtn');
const copyUrlsBtn = document.getElementById('copyUrlsBtn');

let currentTweets = [];
const selectedKeys = new Set();

function setStatus(message, isError = false) {
  statusEl.textContent = message;
  statusEl.className = isError ? 'status error' : 'status';
  statusEl.hidden = false;
  galleryEl.hidden = true;
}

function updateSelectionUI() {
  const count = selectedKeys.size;
  selectedCountEl.textContent = `${count} selected`;
  const disabled = count === 0;
  copyRichBtn.disabled = disabled;
  copyPngBtn.disabled = disabled;
  copyUrlsBtn.disabled = disabled;
}

function getSelectedItems() {
  const items = [];
  for (const tweet of currentTweets) {
    for (const img of tweet.images) {
      if (selectedKeys.has(img.key)) {
        items.push({
          ...img,
          author: tweet.author,
          tweetId: tweet.tweetId
        });
      }
    }
  }
  return items;
}

function escapeAttr(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

async function loadImage(dataUrl) {
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  return img;
}

/**
 * Stitch one or more data-URL images vertically into a single PNG Blob.
 */
async function stitchToPngBlob(fetchedImages) {
  const loaded = [];
  for (const item of fetchedImages) {
    loaded.push(await loadImage(item.dataUrl));
  }

  const gap = loaded.length > 1 ? 12 : 0;
  const maxWidth = Math.max(...loaded.map((im) => im.naturalWidth));
  const totalHeight =
    loaded.reduce((sum, im) => sum + im.naturalHeight, 0) + gap * (loaded.length - 1);

  const canvas = document.createElement('canvas');
  canvas.width = maxWidth;
  canvas.height = totalHeight;
  const ctx = canvas.getContext('2d');

  if (loaded.length > 1) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, maxWidth, totalHeight);
  }

  let y = 0;
  for (const im of loaded) {
    const x = Math.floor((maxWidth - im.naturalWidth) / 2);
    ctx.drawImage(im, x, y);
    y += im.naturalHeight + gap;
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to create PNG'));
    }, 'image/png');
  });
}

function renderGallery(tweets) {
  galleryEl.textContent = '';
  selectedKeys.clear();
  currentTweets = tweets;

  if (!tweets.length) {
    setStatus('No carousel or post images found on this X page. Scroll to a post with images and click Rescan.');
    updateSelectionUI();
    return;
  }

  for (const tweet of tweets) {
    const group = document.createElement('section');
    group.className = 'tweet-group';

    const header = document.createElement('div');
    header.className = 'tweet-header';

    const authorSpan = document.createElement('span');
    authorSpan.className = 'tweet-author';
    authorSpan.textContent = `@${tweet.author}`;

    const countSpan = document.createElement('span');
    countSpan.textContent = `${tweet.images.length} image${tweet.images.length === 1 ? '' : 's'}`;

    header.append(authorSpan, countSpan);
    group.appendChild(header);

    const grid = document.createElement('div');
    grid.className = 'thumb-grid';

    for (const img of tweet.images) {
      selectedKeys.add(img.key);

      const card = document.createElement('label');
      card.className = 'thumb-card selected';

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.className = 'thumb-check';
      checkbox.checked = true;
      checkbox.dataset.key = img.key;

      checkbox.addEventListener('change', () => {
        if (checkbox.checked) {
          selectedKeys.add(img.key);
          card.classList.add('selected');
        } else {
          selectedKeys.delete(img.key);
          card.classList.remove('selected');
        }
        updateSelectionUI();
      });

      const thumb = document.createElement('img');
      thumb.src = img.thumbUrl || img.url;
      thumb.alt = img.alt || 'X image';
      thumb.loading = 'lazy';

      card.append(checkbox, thumb);
      grid.appendChild(card);
    }

    group.appendChild(grid);
    galleryEl.appendChild(group);
  }

  statusEl.hidden = true;
  galleryEl.hidden = false;
  updateSelectionUI();
}

async function scanActiveTab() {
  setStatus('Scanning current X tab…');
  copyRichBtn.disabled = true;
  copyPngBtn.disabled = true;
  copyUrlsBtn.disabled = true;

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || !tab.url) {
      setStatus('Could not inspect the active tab.', true);
      return;
    }

    const isX = /^https:\/\/(x\.com|twitter\.com)\//i.test(tab.url);
    if (!isX) {
      setStatus('Open an X (x.com) post or timeline in Brave to scan carousel images.');
      return;
    }

    const response = await chrome.tabs.sendMessage(tab.id, {
      type: 'SCAN_PAGE',
      autoAdvance: autoAdvanceToggle.checked
    });

    if (!response?.ok) {
      setStatus(response?.error || 'Could not scan page. Try refreshing the X tab.', true);
      return;
    }

    renderGallery(response.tweets || []);
  } catch {
    setStatus('Refresh the X tab once after installing the extension, then click Rescan.', true);
  }
}

selectAllBtn.addEventListener('click', () => {
  const checkboxes = galleryEl.querySelectorAll('.thumb-check');
  for (const cb of checkboxes) {
    cb.checked = true;
    selectedKeys.add(cb.dataset.key);
    cb.closest('.thumb-card')?.classList.add('selected');
  }
  updateSelectionUI();
});

selectNoneBtn.addEventListener('click', () => {
  const checkboxes = galleryEl.querySelectorAll('.thumb-check');
  for (const cb of checkboxes) {
    cb.checked = false;
    cb.closest('.thumb-card')?.classList.remove('selected');
  }
  selectedKeys.clear();
  updateSelectionUI();
});

function flashButton(btn, label, originalLabel) {
  btn.textContent = label;
  setTimeout(() => {
    btn.textContent = originalLabel;
    updateSelectionUI();
  }, 1800);
}

copyRichBtn.addEventListener('click', async () => {
  const items = getSelectedItems();
  if (!items.length) return;

  const orig = copyRichBtn.textContent;
  copyRichBtn.disabled = true;
  copyRichBtn.textContent = 'Copying…';

  try {
    const res = await chrome.runtime.sendMessage({
      type: 'FETCH_IMAGES_AS_DATA_URLS',
      images: items
    });

    if (!res?.ok || !res.images?.length) {
      flashButton(copyRichBtn, 'Failed', orig);
      return;
    }

    const html = res.images
      .map((img, idx) => `<p><img src="${img.dataUrl}" alt="${escapeAttr(img.alt || `Slide ${idx + 1}`)}" /></p>`)
      .join('\n');
    const plain = res.images.map((img) => img.url).join('\n');

    const clipboardData = {
      'text/html': new Blob([html], { type: 'text/html' }),
      'text/plain': new Blob([plain], { type: 'text/plain' })
    };

    if (res.images.length === 1) {
      try {
        clipboardData['image/png'] = await stitchToPngBlob(res.images);
      } catch {
        // Fallback to HTML + plain text
      }
    }

    await navigator.clipboard.write([new ClipboardItem(clipboardData)]);
    flashButton(copyRichBtn, `Copied ${res.images.length}!`, orig);
  } catch {
    flashButton(copyRichBtn, 'Failed', orig);
  }
});

copyPngBtn.addEventListener('click', async () => {
  const items = getSelectedItems();
  if (!items.length) return;

  const orig = copyPngBtn.textContent;
  copyPngBtn.disabled = true;
  copyPngBtn.textContent = 'Stitching…';

  try {
    const res = await chrome.runtime.sendMessage({
      type: 'FETCH_IMAGES_AS_DATA_URLS',
      images: items
    });

    if (!res?.ok || !res.images?.length) {
      flashButton(copyPngBtn, 'Failed', orig);
      return;
    }

    const pngBlob = await stitchToPngBlob(res.images);
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
    flashButton(copyPngBtn, 'Copied PNG!', orig);
  } catch {
    flashButton(copyPngBtn, 'Failed', orig);
  }
});

copyUrlsBtn.addEventListener('click', async () => {
  const items = getSelectedItems();
  if (!items.length) return;
  const orig = copyUrlsBtn.textContent;
  await navigator.clipboard.writeText(items.map((i) => i.url).join('\n'));
  flashButton(copyUrlsBtn, 'Copied!', orig);
});

rescanBtn.addEventListener('click', () => {
  scanActiveTab();
});

(async () => {
  const { autoAdvance = true } = await chrome.storage.local.get('autoAdvance');
  autoAdvanceToggle.checked = autoAdvance;
  autoAdvanceToggle.addEventListener('change', async () => {
    await chrome.storage.local.set({ autoAdvance: autoAdvanceToggle.checked });
  });
  await scanActiveTab();
})();
