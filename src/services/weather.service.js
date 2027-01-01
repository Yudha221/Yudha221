const forecast = new URL('https://api.open-meteo.com/v1/forecast');
forecast.search = new URLSearchParams({
  latitude: '-6.2',
  longitude: '106.85',
  timezone: 'Asia/Jakarta',
  current: 'temperature_2m,weather_code,is_day',
});

function validateCurrent(data) {
  const current = data?.current;
  if (data?.error || !Number.isFinite(current?.temperature_2m) ||
      !Number.isInteger(current.weather_code) || ![0, 1].includes(current.is_day)) {
    throw new Error('Data cuaca Jakarta tidak valid.');
  }

  // Open-Meteo returns local time without an offset when a timezone is requested.
  const time = current.time;
  if (typeof time !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(time) ||
      !Number.isFinite(Date.parse(time + 'Z')) ||
      new Date(time + 'Z').toISOString().slice(0, 16) !== time) {
    throw new Error('Waktu data cuaca Jakarta tidak valid.');
  }
  return current;
}

export async function fetchJakartaWeather() {
  const signal = AbortSignal.timeout(10_000);
  let data;
  try {
    const response = await fetch(forecast, { signal });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    data = await response.json();
  } catch (error) {
    if (signal.aborted || error.name === 'TimeoutError') {
      throw new Error('Permintaan Open-Meteo melewati batas waktu 10 detik.');
    }
    throw new Error(`Gagal mengambil data Open-Meteo: ${error.message}`, { cause: error });
  }
  return validateCurrent(data);
}
