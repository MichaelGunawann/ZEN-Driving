export interface WeatherData {
  temperature: number;
  description: string;
  icon: string;
  isGoodToDrive: boolean;
  windSpeed: number;
}

const WMO: Record<number, { description: string; icon: string; safe: boolean }> = {
  0: { description: 'Clear sky', icon: '☀️', safe: true },
  1: { description: 'Mainly clear', icon: '🌤️', safe: true },
  2: { description: 'Partly cloudy', icon: '⛅', safe: true },
  3: { description: 'Overcast', icon: '☁️', safe: true },
  45: { description: 'Foggy', icon: '🌫️', safe: false },
  51: { description: 'Light drizzle', icon: '🌦️', safe: true },
  61: { description: 'Slight rain', icon: '🌧️', safe: true },
  63: { description: 'Moderate rain', icon: '🌧️', safe: false },
  65: { description: 'Heavy rain', icon: '🌧️', safe: false },
  80: { description: 'Rain showers', icon: '🌦️', safe: true },
  95: { description: 'Thunderstorm', icon: '⛈️', safe: false },
};

export const getWeather = async (lat: number, lon: number): Promise<WeatherData> => {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code,wind_speed_10m&wind_speed_unit=kmh`;
  const res = await fetch(url);
  const data = await res.json();
  const code = data.current.weather_code as number;
  const meta = WMO[code] ?? { description: 'Unknown', icon: '🌡️', safe: true };
  return {
    temperature: Math.round(data.current.temperature_2m),
    windSpeed: Math.round(data.current.wind_speed_10m),
    description: meta.description,
    icon: meta.icon,
    isGoodToDrive: meta.safe,
  };
};
