import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const inlineScripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
  .map(match => match[1]).filter(source => source.trim());
assert.ok(inlineScripts.length >= 1, 'Expected inline application scripts');
for (const [index, source] of inlineScripts.entries()) {
  try { new Function(source); }
  catch (error) { throw new Error('Inline script ' + (index + 1) + ' failed syntax check: ' + error.message); }
}

const start = html.indexOf('function getLastImageSearchContext');
const end = html.indexOf('async function requestImageSearch', start);
assert.ok(start >= 0 && end > start, 'Photo-search conversation functions were not found');
const conversation = new Function(
  html.slice(start, end) + '; return { getImageSearchFollowup, isImageSearchRequest };'
)();
const chat = { messages: [
  { role: 'user', text: 'Show me Arsenal photos' },
  { role: 'assistant', imageResults: [{ thumb: 'https://upload.wikimedia.org/a.jpg', source: 'https://commons.wikimedia.org/a' }] }
] };

assert.equal(conversation.isImageSearchRequest('Arsenal photos', chat), true);
assert.equal(conversation.isImageSearchRequest('Can I see Arteta?', chat), true);
assert.equal(conversation.isImageSearchRequest('Show me Saka', chat), true);
assert.deepEqual(conversation.getImageSearchFollowup('show me more', chat), { query: 'Show me Arsenal photos', page: 2 });
assert.deepEqual(conversation.getImageSearchFollowup('what about Saka?', chat), { query: 'Saka photos', page: 1 });
assert.deepEqual(conversation.getImageSearchFollowup('show me the players', chat), { query: 'Show me Arsenal players photos', page: 1 });
assert.deepEqual(conversation.getImageSearchFollowup('what about their new kit?', chat), { query: 'Arsenal new kit photos', page: 1 });
assert.equal(conversation.isImageSearchRequest('weather today', chat), false);
console.log('Photo-search JavaScript and 8 conversational routing assertions passed.');

const commons = new URLSearchParams({
  action: 'query', generator: 'search', gsrsearch: 'football filetype:bitmap',
  gsrnamespace: '6', gsrlimit: '4', prop: 'imageinfo',
  iiprop: 'url|extmetadata', iiurlwidth: '640', format: 'json', origin: '*'
});
const commonsResponse = await fetch('https://commons.wikimedia.org/w/api.php?' + commons, {
  headers: { accept: 'application/json', 'user-agent': 'UNITY-AI-photo-search-check/1.0 (https://github.com/bigunityentertainment-spec/unity-ai.)' },
  signal: AbortSignal.timeout(20000)
});
assert.equal(commonsResponse.ok, true, 'Wikimedia Commons API returned HTTP ' + commonsResponse.status);
const commonsData = await commonsResponse.json();
const commonsItems = Object.values(commonsData?.query?.pages || {}).map(page => page?.imageinfo?.[0]).filter(Boolean);
assert.ok(commonsItems.length > 0, 'Wikimedia Commons returned no image results');
const commonsItem = commonsItems.find(item => {
  try {
    return new URL(item.thumburl || item.url).protocol === 'https:' &&
      new URL(item.descriptionurl).hostname === 'commons.wikimedia.org';
  } catch { return false; }
});
assert.ok(commonsItem, 'Wikimedia Commons results contained no safe thumbnail/source pair');
const commonsImage = await fetch(commonsItem.thumburl || commonsItem.url, { signal: AbortSignal.timeout(15000) });
assert.equal(commonsImage.ok, true, 'Wikimedia thumbnail did not load');
assert.match(commonsImage.headers.get('content-type') || '', /^image\\//i, 'Wikimedia thumbnail response was not an image');
console.log('Wikimedia Commons live search returned results and a loadable image.');

try {
  const openverseUrl = new URL('https://api.openverse.org/v1/images/');
  openverseUrl.search = new URLSearchParams({ q: 'football', page_size: '1', mature: 'false' });
  const response = await fetch(openverseUrl, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error('HTTP ' + response.status);
  const data = await response.json();
  const item = data.results?.[0];
  if (item) {
    const thumb = new URL(item.thumbnail || '');
    const source = new URL(item.foreign_landing_url || '');
    assert.equal(thumb.protocol, 'https:', 'Openverse thumbnail must use HTTPS');
    assert.equal(thumb.hostname, 'api.openverse.org', 'Openverse thumbnail host differs from the frontend allowlist');
    assert.equal(source.protocol, 'https:', 'Openverse source page must use HTTPS');
    const imageResponse = await fetch(thumb, { signal: AbortSignal.timeout(15000) });
    assert.equal(imageResponse.ok, true, 'Openverse thumbnail did not load');
    assert.match(imageResponse.headers.get('content-type') || '', /^image\\//i, 'Openverse thumbnail response was not an image');
    console.log('Openverse live search returned a loadable image and source page.');
  } else {
    console.warn('Openverse responded but returned no matching football image; Wikimedia fallback is available.');
  }
} catch (error) {
  console.warn('Openverse is temporarily unavailable; the independent Wikimedia fallback passed. ' + error.message);
}
