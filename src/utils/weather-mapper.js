// WMO weather interpretation codes from the Open-Meteo forecast API.
const conditions = [
  { codes: [0, 1], type: 'clear', label: 'Cerah', rain: false },
  { codes: [2, 3], type: 'cloudy', label: 'Berawan', rain: false },
  { codes: [45, 48], type: 'cloudy', label: 'Berkabut', rain: false },
  { codes: [51, 53, 55, 56, 57], type: 'rainy', label: 'Gerimis', rain: true },
  { codes: [61, 63, 65, 66, 67, 80, 81, 82], type: 'rainy', label: 'Hujan', rain: true },
  { codes: [95, 96, 97, 99], type: 'thunderstorm', label: 'Badai petir', rain: true },
];

export function mapWeather(code) {
  return conditions.find(({ codes }) => codes.includes(code)) ??
    { type: 'unknown', label: 'Tak dikenal', rain: false };
}
