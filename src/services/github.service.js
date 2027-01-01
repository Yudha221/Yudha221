const account = 'Yudha221';
const api = 'https://api.github.com';
const limit = 5;

async function* pages(path, params, { allowEmpty = false } = {}) {
  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2026-03-10',
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }

  let url = new URL(path, api);
  url.search = new URLSearchParams({ ...params, per_page: '100' });
  const visited = new Set();
  while (url) {
    if (url.origin !== api || visited.has(url.href)) {
      throw new Error('Pagination GitHub tidak valid.');
    }
    visited.add(url.href);
    const signal = AbortSignal.timeout(10_000);
    let response;
    let body;
    try {
      response = await fetch(url, { headers, signal, redirect: 'error' });
      if (response.ok || response.status === 409 || response.status === 403) {
        body = await response.json();
      }
    } catch (error) {
      if (signal.aborted || error.name === 'TimeoutError') {
        throw new Error('Permintaan GitHub melewati batas waktu 10 detik.');
      }
      throw new Error('Gagal mengakses GitHub atau membaca respons JSON.');
    }
    if (allowEmpty && response.status === 409 && /repository is empty/i.test(body?.message)) {
      return;
    }
    if (response.status === 429 || (response.status === 403 &&
        (response.headers.get('x-ratelimit-remaining') === '0' ||
         response.headers.has('retry-after') || /rate limit/i.test(body?.message)))) {
      throw new Error('Batas permintaan GitHub tercapai. Coba lagi setelah kuota tersedia.');
    }
    if (!response.ok) throw new Error(`GitHub HTTP ${response.status}.`);
    if (!Array.isArray(body)) throw new Error('Format respons GitHub tidak valid.');
    yield body;

    const next = response.headers.get('link')?.match(/<([^>]+)>;\s*rel="next"/i);
    url = next ? new URL(next[1], url) : null;
  }
}

function isAutomated(entry) {
  const identities = [entry.author, entry.committer, entry.commit.author, entry.commit.committer];
  return identities.some(person => person?.type === 'Bot' ||
    /\[bot\]|github.actions|dependabot|renovate.bot/i.test(
      [person?.login, person?.name, person?.email].join(' ')
    )) || /\[bot\]|\[automated\]|\[skip ci\]|\b(?:automated|auto.generated|auto.update|github actions)\b/i
      .test(entry.commit.message);
}

async function collectCommits(repo, commits) {
  const path = `/repos/${account}/${encodeURIComponent(repo.name)}/commits`;
  const params = { sha: repo.default_branch, author: account };
  let added = 0;
  for await (const page of pages(path, params, { allowEmpty: true })) {
    for (const entry of page) {
      if (entry?.author?.login?.toLowerCase() !== account.toLowerCase()) continue;
      const { sha, commit } = entry;
      const date = Date.parse(commit?.committer?.date);
      if (!/^[a-f0-9]{40}$/i.test(sha) || typeof commit?.message !== 'string' ||
          !Number.isFinite(date)) {
        throw new Error('Data commit GitHub tidak valid.');
      }
      const key = sha.toLowerCase();
      if (isAutomated(entry) || commits.has(key)) continue;
      commits.set(key, { sha: key, message: commit.message, date });
      added++;
    }
    // Only the newest five eligible commits from each branch can enter the final list.
    if (added >= limit) break;
  }
}

export async function fetchGitHubActivity() {
  const commits = new Map();
  const languages = new Map();
  for await (const repos of pages(`/users/${account}/repos`, { type: 'owner' })) {
    for (const repo of repos) {
      if (typeof repo?.private !== 'boolean' || typeof repo.owner?.login !== 'string' ||
          typeof repo.name !== 'string' || !repo.name) {
        throw new Error('Data repositori GitHub tidak valid.');
      }
      if (repo.private || repo.owner.login.toLowerCase() !== account.toLowerCase() ||
          repo.name.toLowerCase() === account.toLowerCase()) continue;
      if (typeof repo.default_branch !== 'string' || !repo.default_branch) {
        throw new Error('Default branch GitHub tidak valid.');
      }
      if (typeof repo.language === 'string' && repo.language.trim()) {
        const language = repo.language.trim();
        languages.set(language, (languages.get(language) ?? 0) + 1);
      }
      await collectCommits(repo, commits);
    }
  }
  return {
    commits: [...commits.values()].sort((a, b) => b.date - a.date).slice(0, limit),
    languages: [...languages.keys()].sort((a, b) => languages.get(b) - languages.get(a) || a.localeCompare(b)),
  };
}

export async function fetchLatestCommits() {
  return (await fetchGitHubActivity()).commits;
}
