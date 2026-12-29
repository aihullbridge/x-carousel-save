'use strict';

/**
 * Convert an ArrayBuffer to a base64 string without call-stack overflow.
 */
function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Fetch image URLs from pbs.twimg.com (bypassing page CORS via host_permissions)
 * and return base64 data URLs ready for clipboard / canvas pasting.
 */
async function fetchImagesAsDataUrls(images) {
  if (!Array.isArray(images) || images.length === 0) {
    return { ok: false, error: 'No images provided.' };
  }

  const results = [];
  for (const img of images) {
    if (!img?.url) continue;
    try {
      const response = await fetch(img.url);
      if (!response.ok) continue;
      const contentType = response.headers.get('content-type') || 'image/jpeg';
      const buffer = await response.arrayBuffer();
      const base64 = arrayBufferToBase64(buffer);
      results.push({
        ...img,
        mimeType: contentType.split(';')[0].trim(),
        dataUrl: `data:${contentType.split(';')[0].trim()};base64,${base64}`
      });
    } catch {
      // Skip failed image and continue with the rest
    }
  }

  if (results.length === 0) {
    return { ok: false, error: 'Could not fetch carousel images.' };
  }

  return { ok: true, images: results };
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'FETCH_IMAGES_AS_DATA_URLS') {
    (async () => {
      try {
        const result = await fetchImagesAsDataUrls(message.images || []);
        sendResponse(result);
      } catch (err) {
        sendResponse({ ok: false, error: err.message || String(err) });
      }
    })();
    return true;
  }

  return false;
});
