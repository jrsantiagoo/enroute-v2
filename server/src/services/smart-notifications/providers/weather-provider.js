import { ProviderError } from "./provider-error.js";

// Open-Meteo is free and needs no API key. See https://open-meteo.com/en/docs
const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";
const REQUEST_TIMEOUT_MS = 8000;
const WEATHER_TTL_MS = 15 * 60 * 1000;
const MAX_STALE_MS = 3 * 60 * 60 * 1000;
const weatherCache = new Map();

async function getJson(url, fetchImpl) {
    const request = () =>
        fetchImpl(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    let response = await request();
    // Open-Meteo rate limits shared IPs. One short retry is often enough.
    if (response.status === 429) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        response = await request();
    }
    if (!response.ok)
        throw new ProviderError(`weather HTTP ${response.status}`);
    return response.json();
}

// Current rainfall plus a 16-day daily forecast.
async function requestWeather({ lat, lng }, fetchImpl = fetch) {
    const url = new URL(FORECAST_URL);
    url.search = new URLSearchParams({
        latitude: lat,
        longitude: lng,
        timezone: "Asia/Manila",
        forecast_days: 16,
        current: "precipitation",
        daily: "precipitation_sum,precipitation_probability_max",
    });

    const json = await getJson(url, fetchImpl);
    if (!json.daily?.time)
        throw new ProviderError("weather: malformed response");

    return {
        fetchedAt: new Date(),
        currentPrecipMm: json.current?.precipitation ?? 0,
        daily: Object.fromEntries(
            json.daily.time.map((day, i) => [
                day,
                {
                    precipMm: json.daily.precipitation_sum[i] ?? 0,
                    probMax:
                        json.daily.precipitation_probability_max?.[i] ?? null,
                },
            ]),
        ),
    };
}

export async function fetchWeather(coords, fetchImpl = fetch) {
    // Only real network calls are cached. Tests pass their own fetch.
    if (fetchImpl !== fetch) return requestWeather(coords, fetchImpl);

    const key = `${coords.lat},${coords.lng}`;
    const hit = weatherCache.get(key);
    const now = Date.now();
    if (hit && now - hit.at < WEATHER_TTL_MS) return hit.value;

    try {
        const value = await requestWeather(coords, fetchImpl);
        weatherCache.set(key, { at: now, value });
        return value;
    } catch (error) {
        // Rate limited or briefly down: reuse the last good result so live data does not flip to "unavailable".
        if (hit && now - hit.at < MAX_STALE_MS) return hit.value;
        throw error;
    }
}

// Past daily rainfall excluding today, used to label historical trips as rainy or dry. Open-Meteo allows at most 92 past days.
export async function fetchDailyWeatherHistory(
    { lat, lng },
    pastDays,
    fetchImpl = fetch,
) {
    const url = new URL(FORECAST_URL);
    url.search = new URLSearchParams({
        latitude: lat,
        longitude: lng,
        timezone: "Asia/Manila",
        past_days: Math.min(92, Math.max(1, pastDays)),
        forecast_days: 1,
        daily: "precipitation_sum",
    });

    const json = await getJson(url, fetchImpl);
    if (!json.daily?.time)
        throw new ProviderError("weather history: malformed response");

    return json.daily.time.slice(0, -1).map((day, i) => ({
        dateKey: day,
        precipMm: json.daily.precipitation_sum[i] ?? 0,
    }));
}
