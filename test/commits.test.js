import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { renderRoom } from '../src/generate-room.js';
import { fetchGitHubActivity, fetchLatestCommits } from '../src/services/github.service.js';

const template = await readFile(new URL('../src/templates/room-template.svg', import.meta.url), 'utf8');
const weather = { temperature_2m: 25, time: '2026-01-01T21:00', weather_code: 61, is_day: 0 };
const owner = { login: 'Yudha221' };
const repo = name => ({ name, owner, private: false, default_branch: 'trunk' });

function commit(day, message = 'Example') {
  return {
    sha: day.toString(16).repeat(40),
    author: owner,
    commit: { message, committer: { date: `2026-01-${String(day).padStart(2, '0')}T00:00:00Z` } },
  };
}

function page(url, data) {
  const next = new URL(url);
  next.searchParams.set('page', '2');
  return Response.json(data, { headers: { Link: `<${next}>; rel="next"` } });
}

test('paginates repositories and commits, skips automation and duplicates, sorts globally', async t => {
  t.mock.method(globalThis, 'fetch', async url => {
    const second = url.searchParams.get('page') === '2';
    assert.equal(url.origin, 'https://api.github.com');
    if (url.pathname === '/users/Yudha221/repos') {
      assert.equal(url.searchParams.get('type'), 'owner');
      return second ? Response.json([repo('other')]) : page(url, [
        repo('YUDHA221'), { ...repo('private'), private: true }, repo('empty'), repo('app'),
      ]);
    }
    assert.equal(url.searchParams.get('sha'), 'trunk');
    assert.equal(url.searchParams.get('author'), 'Yudha221');
    if (url.pathname === '/repos/Yudha221/empty/commits') {
      return Response.json({ message: 'Git Repository is empty.' }, { status: 409 });
    }
    if (url.pathname === '/repos/Yudha221/app/commits') {
      return second ? Response.json([commit(5), commit(3)]) : page(url, [
        { ...commit(12), author: { login: 'other' } },
        { ...commit(11), committer: { type: 'Bot' } },
        commit(10, 'Automated update'), commit(7),
      ]);
    }
    assert.equal(url.pathname, '/repos/Yudha221/other/commits');
    return Response.json([commit(8), commit(7), commit(6), commit(4), commit(2), commit(1)]);
  });
  const results = await fetchLatestCommits();
  assert.deepEqual(results.map(item => item.sha), [8, 7, 6, 5, 4].map(day => commit(day).sha));
});

test('ranks languages from public repositories and fills unused books with defaults', async t => {
  t.mock.method(globalThis, 'fetch', async url => {
    if (url.pathname === '/users/Yudha221/repos') {
      return Response.json([
        { ...repo('app'), language: 'TypeScript' },
        { ...repo('one'), language: 'Python' },
        { ...repo('two'), language: 'Python' },
        { ...repo('private'), private: true, language: 'Ruby' },
        { ...repo('empty'), language: null },
      ]);
    }
    return Response.json([]);
  });
  const { commits, languages } = await fetchGitHubActivity();
  assert.deepEqual(languages, ['Python', 'TypeScript']);
  const svg = renderRoom(template, weather, commits, undefined, languages);
  assert.deepEqual([...svg.matchAll(/<title>([^<]+)<\/title>/g)].slice(0, 3).map(m => m[1]),
    ['Python', 'TypeScript', 'JavaScript']);
  assert.ok(svg.includes('>TS</text>'));
  assert.ok(svg.includes('>JS</text>'));
});

test('renders clipped, escaped subjects and preserves the weather and theme', () => {
  const commits = [
    { sha: 'abcdef123', message: '<a>&"\'\u0000\nignored' },
    { sha: '123456789', message: 'A long message that is longer than the monitor' },
    { sha: '112233445', message: '$& {{theme}}' },
  ];
  const svg = renderRoom(template, weather, commits);
  assert.ok(svg.includes('&lt;a&gt;&amp;&quot;&apos;'));
  assert.ok(svg.includes('A long message that…'));
  assert.ok(svg.includes('$&amp; {{theme}}'));
  assert.ok(!svg.includes('ignored') && !svg.includes('\u0000'));
  assert.ok(svg.includes('data-theme="night"') && svg.includes('id="rain" display="inline"'));
  assert.ok(svg.includes('clip-path="url(#commit-viewport)"'));
  assert.ok(svg.includes('--commit-offset: -24px') && svg.includes('href="#commit-list" y="24"'));
});

test('empty results show a static message', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json([]));
  const svg = renderRoom(template, weather, await fetchLatestCommits());
  assert.ok(svg.includes('Belum ada commit'));
  assert.ok(!svg.includes('id="commit-scroll"'));
});

test('rate limits, API errors and timeouts fail instead of returning partial results', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 429 }));
  await assert.rejects(fetchLatestCommits(), /Batas permintaan/);
  fetch.mock.mockImplementation(async () => Response.json({ message: 'rate limit' }, { status: 403 }));
  await assert.rejects(fetchLatestCommits(), /Batas permintaan/);
  fetch.mock.mockImplementation(async () => new Response(null, { status: 503 }));
  await assert.rejects(fetchLatestCommits(), /HTTP 503/);
  fetch.mock.mockImplementation(async () => { throw new DOMException('Timeout', 'TimeoutError'); });
  await assert.rejects(fetchLatestCommits(), /batas waktu/);
});
