import { randomUUID } from 'node:crypto';
import { readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { fetchJakartaWeather } from './services/weather.service.js';
import { mapWeather } from './utils/weather-mapper.js';

const templatePath = new URL('./templates/room-template.svg', import.meta.url);
const outputPath = new URL('../assets/room.svg', import.meta.url);

function renderRoom(template, current) {
  const weather = mapWeather(current.weather_code);
  const reading = `${current.temperature_2m.toFixed(1)}°C · ${weather.label}`;
  const updated = `Jakarta · ${current.time.slice(11)} WIB`;
  const values = {
    theme: current.is_day === 1 ? 'day' : 'night',
    rain: weather.rain ? 'inline' : 'none',
    condition: weather.type,
    summary: `${reading}, ${updated}`,
    reading,
    updated,
  };

  // Only validated numbers, local time and predefined labels enter the SVG.
  let svg = template;
  for (const [key, value] of Object.entries(values)) {
    const marker = `{{${key}}}`;
    if (svg.indexOf(marker) === -1 || svg.indexOf(marker) !== svg.lastIndexOf(marker)) {
      throw new Error(`Penanda template ${marker} harus muncul tepat satu kali.`);
    }
    svg = svg.replace(marker, value);
  }
  if (!svg.startsWith('<svg ') || !svg.trimEnd().endsWith('</svg>') || svg.includes('{{')) {
    throw new Error('Template SVG tidak lengkap.');
  }
  return svg;
}

async function generateRoom() {
  const template = await readFile(templatePath, 'utf8');
  const current = await fetchJakartaWeather();
  const svg = renderRoom(template, current);

  // Keep the old illustration intact until the new file is complete.
  const temporary = new URL(`room-${randomUUID()}.tmp`, outputPath);
  try {
    await writeFile(temporary, svg, { flag: 'wx' });
    await rename(temporary, outputPath);
  } catch (error) {
    await unlink(temporary).catch(() => {});
    throw error;
  }
  console.log(`assets/room.svg diperbarui dari Open-Meteo untuk ${current.time} WIB.`);
}

generateRoom().catch((error) => {
  console.error(`Gagal membuat SVG: ${error.message}`);
  process.exitCode = 1;
});
