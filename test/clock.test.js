import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { renderRoom } from '../src/generate-room.js';

const template = await readFile(new URL('../src/templates/room-template.svg', import.meta.url), 'utf8');
const weather = { temperature_2m: 25, time: '2027-01-01T05:45', weather_code: 0, is_day: 1 };

for (const [utc, wib, hourAngle, minuteAngle] of [
  ['2026-12-31T17:00:00Z', '00:00', 0, 0],
  ['2026-12-31T23:30:00Z', '06:30', 195, 180],
  ['2027-01-01T05:00:00Z', '12:00', 360, 0],
  ['2027-01-01T11:45:00Z', '18:45', 562.5, 270],
]) {
  test(`renders both hands and the update label at ${wib} WIB`, () => {
    const svg = renderRoom(template, weather, [], Date.parse(utc));
    assert.ok(svg.includes(`Diperbarui ${wib} WIB`));
    assert.ok(svg.includes('Jakarta · 05:45 WIB'));
    assert.match(svg, new RegExp(`id="hour-hand"[^>]*transform="rotate\\(${hourAngle} 220 31\\)"`));
    assert.match(svg, new RegExp(`id="minute-hand"[^>]*transform="rotate\\(${minuteAngle} 220 31\\)"`));
    assert.doesNotMatch(svg, /{{|}}/);
  });
}

test('rejects invalid timestamps and incomplete template markers', () => {
  assert.throws(() => renderRoom(template, weather, [], NaN), /Timestamp/);
  const broken = template.replace('{{hourAngle}}', '{{hourAngle}');
  assert.throws(() => renderRoom(broken, weather, []), /Penanda template/);
  const unknown = template.replace('</svg>', '{{unknown}}</svg>');
  assert.throws(() => renderRoom(unknown, weather, []), /Penanda template/);
});
