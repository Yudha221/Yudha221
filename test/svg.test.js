import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { renderRoom } from '../src/generate-room.js';

const template = await readFile(new URL('../src/templates/room-template.svg', import.meta.url), 'utf8');
const validator = fileURLToPath(new URL('../scripts/validate-svg.py', import.meta.url));
const timestamp = Date.parse('2027-01-01T05:00:00Z');
const weather = { temperature_2m: 28, weather_code: 0, is_day: 1, time: '2027-01-01T12:00' };
const commits = [
  { sha: 'abcdef1', message: 'Fix <App> & clock' },
  { sha: 'abcdef2', message: 'Update {{theme}}' },
  { sha: 'abcdef3', message: 'Add weather' },
];

function validate(svg) {
  const result = spawnSync('python', [validator, '-'], { input: svg, encoding: 'utf8' });
  if (result.error) throw result.error;
  return result;
}

test('validates a daytime room with scrolling commits and a rainy night with no commits', () => {
  const day = renderRoom(template, weather, commits, timestamp);
  const night = renderRoom(template, { ...weather, is_day: 0, weather_code: 61 }, [], timestamp);
  assert.ok(day.includes('id="commit-scroll"'));
  assert.ok(day.includes('Update {{theme}}'));
  assert.ok(night.includes('id="rain" display="inline"'));
  for (const svg of [day, night]) {
    const result = validate(svg);
    assert.equal(result.status, 0, result.stderr);
  }
});

test('rejects malformed XML, unresolved placeholders, missing elements and broken references', () => {
  const svg = renderRoom(template, weather, commits, timestamp);
  const invalid = [
    svg.replace('</svg>', '<g></svg>'),
    svg.replace('App.jsx', '{{file}}'),
    svg.replace('rotate(360 220 31)', 'rotate({{hourAngle}} 220 31)'),
    svg.replace('id="hour-hand"', 'id="other-hand"'),
    svg.replace('href="#book-spine"', 'href="#missing"'),
    svg.replace('id="minute-hand"', 'id="hour-hand"'),
  ];
  for (const input of invalid) {
    const result = validate(input);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /SVG tidak valid/);
  }
});
