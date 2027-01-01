import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { fetchGitHubActivity } from './services/github.service.js';
import { fetchJakartaWeather } from './services/weather.service.js';
import { jakartaTime } from './utils/jakarta-time.js';
import { mapWeather } from './utils/weather-mapper.js';

const templatePath = new URL('./templates/room-template.svg', import.meta.url);
const outputPath = new URL('../assets/room.svg', import.meta.url);
const validator = fileURLToPath(new URL('../scripts/validate-svg.py', import.meta.url));
const runFile = promisify(execFile);

function escapeXml(text) {
  return text.replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&apos;');
}

function commitSubject(message) {
  const subject = message.split(/\r?\n/, 1)[0].trim().replace(/\s+/g, ' ');
  const characters = Array.from(subject);
  return characters.length > 20 ? characters.slice(0, 19).join('') + '…' : subject;
}

function renderCommits(commits) {
  if (!commits.length) {
    return '<text x="89" y="68" fill="#b7dcff">Belum ada commit</text>';
  }

  const rowHeight = 8;
  const rows = commits.map(({ sha, message }, index) => {
    const y = 66 + index * rowHeight;
    return `<g class="commit">
            <text x="89" y="${y}" fill="#ffbd65">${escapeXml(sha.slice(0, 7))}</text>
            <text x="89" y="${y + 3.5}" fill="#b7dcff">${escapeXml(commitSubject(message))}</text>
          </g>`;
  }).join('\n          ');
  const height = commits.length * rowHeight;
  const list = `<g id="commit-list">\n          ${rows}\n        </g>`;
  if (height <= 23) return list;

  // Repeat the same list once so the end of the animation matches its start.
  return `<g id="commit-scroll" style="--commit-offset: -${height}px">
        ${list}
        <use href="#commit-list" y="${height}"/>
      </g>`;
}

function renderLanguageBooks(languages) {
  const labels = { JavaScript: 'JS', TypeScript: 'TS' };
  const titles = [...new Set([...languages, 'JavaScript', 'TypeScript', 'PHP'])].slice(0, 3);
  const values = {};
  for (const [index, title] of titles.entries()) {
    const label = Array.from(Object.hasOwn(labels, title) ? labels[title] : title);
    const short = label.length > 8 ? label.slice(0, 7).join('') + '…' : label.join('');
    values[`language${index + 1}`] = escapeXml(title);
    values[`label${index + 1}`] = escapeXml(short);
    values[`size${index + 1}`] = Math.min(4.5, 22 / Array.from(short).length).toFixed(1);
  }
  return values;
}

export function renderRoom(template, current, commits, timestamp = Date.now(), languages = []) {
  const clock = jakartaTime(timestamp);
  const weather = mapWeather(current.weather_code);
  const reading = `${current.temperature_2m.toFixed(1)}°C · ${weather.label}`;
  const values = {
    ...renderLanguageBooks(languages),
    theme: current.is_day === 1 ? 'day' : 'night',
    rain: weather.rain ? 'inline' : 'none',
    condition: weather.type,
    summary: escapeXml(`${reading}, Jakarta · ${current.time.slice(11)} WIB`),
    reading: escapeXml(reading),
    updated: escapeXml(`Diperbarui ${clock.label}`),
    hourAngle: clock.hourAngle,
    minuteAngle: clock.minuteAngle,
    commits: renderCommits(commits),
  };

  for (const key of Object.keys(values)) {
    const marker = `{{${key}}}`;
    if (template.indexOf(marker) === -1 || template.indexOf(marker) !== template.lastIndexOf(marker)) {
      throw new Error(`Penanda template ${marker} harus muncul tepat satu kali.`);
    }
  }
  if (!template.startsWith('<svg ') || !template.trimEnd().endsWith('</svg>')) {
    throw new Error('Template SVG tidak lengkap.');
  }
  // Validate the template before inserting literal braces from commit subjects.
  if (/{{|}}/.test(template.replace(/{{\w+}}/g, ''))) {
    throw new Error('Penanda template tidak valid.');
  }
  return template.replace(/{{(\w+)}}/g, (_, key) => {
    if (!Object.hasOwn(values, key)) throw new Error('Penanda template tidak dikenal.');
    return values[key];
  });
}

async function generateRoom() {
  const template = await readFile(templatePath, 'utf8');
  const [current, { commits, languages }] = await Promise.all([
    fetchJakartaWeather(),
    fetchGitHubActivity(),
  ]);
  const svg = renderRoom(template, current, commits, Date.now(), languages);

  // Keep the old illustration intact until the new file is complete.
  const temporary = new URL(`room-${randomUUID()}.tmp`, outputPath);
  try {
    await writeFile(temporary, svg, { flag: 'wx' });
    await runFile('python', [validator, fileURLToPath(temporary)]);
    await rename(temporary, outputPath);
  } catch (error) {
    await unlink(temporary).catch(() => {});
    throw error;
  }
  console.log(`assets/room.svg diperbarui dengan ${commits.length} commit dan cuaca ${current.time} WIB.`);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  generateRoom().catch((error) => {
    console.error(`Gagal membuat SVG: ${error.message}`);
    process.exitCode = 1;
  });
}
