// =============================================
//  Weather Forecast App — script.js
//  API: WeatherAPI (https://www.weatherapi.com)
// =============================================

const API_KEY     = 'b23437c51f0d46b18e0134147250901';
const BASE_URL    = 'https://api.weatherapi.com/v1/forecast.json';
const SEARCH_URL  = 'https://api.weatherapi.com/v1/search.json';

let unit          = 'C';
let lastData      = null;
let debounceTimer = null;
let activeSuggestionIndex = -1;
let currentSuggestions    = [];

// ──────────────────────────────────────────────
// Country code → flag emoji
// ──────────────────────────────────────────────
function countryFlag(countryCode) {
  if (!countryCode || countryCode.length !== 2) return '🌍';
  return countryCode
    .toUpperCase()
    .split('')
    .map(c => String.fromCodePoint(0x1F1E0 - 65 + c.charCodeAt(0)))
    .join('');
}

// ──────────────────────────────────────────────
// Celsius → Fahrenheit
// ──────────────────────────────────────────────
function toFahrenheit(c) {
  return Math.round(c * 9 / 5 + 32);
}

function displayTemp(c) {
  return (unit === 'C' ? Math.round(c) : toFahrenheit(c)) + '°';
}

// ──────────────────────────────────────────────
// Weather code → emoji
// ──────────────────────────────────────────────
function getWeatherIcon(code, isDay) {
  if (code === 1000) return isDay ? '☀️' : '🌙';
  if (code === 1003) return isDay ? '⛅' : '🌤️';
  if ([1006, 1009].includes(code)) return '☁️';
  if ([1030, 1135, 1147].includes(code)) return '🌫️';
  if ([1063, 1180, 1183, 1186, 1189, 1192, 1195, 1240, 1243, 1246].includes(code)) return '🌧️';
  if ([1066, 1114, 1117, 1210, 1213, 1216, 1219, 1222, 1225].includes(code)) return '❄️';
  if ([1069, 1072, 1168, 1171, 1198, 1201].includes(code)) return '🌨️';
  if ([1087, 1273, 1276, 1279, 1282].includes(code)) return '⛈️';
  if ([1150, 1153].includes(code)) return '🌦️';
  return '🌡️';
}

function getDayLabel(dateStr, index) {
  if (index === 0) return 'Today';
  return new Date(dateStr).toLocaleDateString('en', { weekday: 'short' });
}

// ──────────────────────────────────────────────
// Loader & Error helpers
// ──────────────────────────────────────────────
function showLoader(v) {
  document.getElementById('loader').classList.toggle('show', v);
}

function showError(msg) {
  const el = document.getElementById('error-msg');
  if (msg) { el.textContent = '⚠️  ' + msg; el.classList.add('show'); }
  else      { el.textContent = ''; el.classList.remove('show'); }
}

// ──────────────────────────────────────────────
// Render weather into the DOM
// ──────────────────────────────────────────────
function renderData(data) {
  const cur  = data.current;
  const loc  = data.location;
  const fore = data.forecast.forecastday;

  document.getElementById('city-name').textContent =
    loc.name + ', ' + loc.country;

  // Region / country sub-line
  const regionParts = [loc.region, loc.country].filter(Boolean);
  document.getElementById('city-region').textContent = regionParts.join(' · ');

  const localTime = new Date(loc.localtime);
  document.getElementById('city-date').textContent =
    localTime.toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'long' });

  document.getElementById('weather-icon').textContent =
    getWeatherIcon(cur.condition.code, cur.is_day);
  document.getElementById('condition').textContent  = cur.condition.text;

  const tv = unit === 'C' ? Math.round(cur.temp_c) : toFahrenheit(cur.temp_c);
  document.getElementById('main-temp').innerHTML = tv + '<sup>°</sup>';
  document.getElementById('feels-like').textContent =
    'Feels like ' + displayTemp(cur.feelslike_c);

  document.getElementById('humidity').textContent   = cur.humidity + '%';
  document.getElementById('wind').textContent       = Math.round(cur.wind_kph) + ' km/h';
  document.getElementById('visibility').textContent = Math.round(cur.vis_km) + ' km';
  document.getElementById('precip').textContent     =
    (fore[0]?.day?.daily_chance_of_rain ?? 0) + '%';

  const fc = document.getElementById('forecast-row');
  fc.innerHTML = '';
  fore.forEach((day, i) => {
    const card = document.createElement('div');
    card.className = 'forecast-card';
    card.innerHTML = `
      <div class="fc-day">${getDayLabel(day.date, i)}</div>
      <span class="fc-icon">${getWeatherIcon(day.day.condition.code, 1)}</span>
      <span class="fc-high">${displayTemp(day.day.maxtemp_c)}</span>
      <span class="fc-low">${displayTemp(day.day.mintemp_c)}</span>
    `;
    fc.appendChild(card);
  });
}

// ──────────────────────────────────────────────
// Unit toggle
// ──────────────────────────────────────────────
function setUnit(u) {
  unit = u;
  document.getElementById('btn-c').classList.toggle('active', u === 'C');
  document.getElementById('btn-f').classList.toggle('active', u === 'F');
  if (lastData) renderData(lastData);
}

// ──────────────────────────────────────────────
// Fetch weather for a city query or lat/lon string
// ──────────────────────────────────────────────
async function fetchWeather(query) {
  const input = document.getElementById('city-input');
  const q     = query || input.value.trim() || 'Chennai';

  showError(null);
  showLoader(true);
  closeSuggestions();

  try {
    const url = `${BASE_URL}?key=${API_KEY}&q=${encodeURIComponent(q)}&days=5&aqi=no&alerts=no`;
    const res  = await fetch(url);

    if (!res.ok) {
      throw new Error(res.status === 400
        ? 'City not found. Try a different spelling.'
        : 'Unable to fetch weather. Please try again.');
    }

    const data = await res.json();
    lastData = data;
    renderData(data);
    input.value = '';

  } catch (err) {
    showError(err.message || 'Something went wrong. Please try again.');
  } finally {
    showLoader(false);
  }
}

// ──────────────────────────────────────────────
// Autocomplete: fetch suggestions from search API
// ──────────────────────────────────────────────
async function fetchSuggestions(query) {
  try {
    const url = `${SEARCH_URL}?key=${API_KEY}&q=${encodeURIComponent(query)}`;
    const res  = await fetch(url);
    if (!res.ok) return [];
    return await res.json();  // Array of { id, name, region, country, country_code, lat, lon }
  } catch {
    return [];
  }
}

// ──────────────────────────────────────────────
// Autocomplete: render dropdown
// ──────────────────────────────────────────────
function renderSuggestions(results) {
  const list = document.getElementById('suggestions-list');
  list.innerHTML = '';
  activeSuggestionIndex = -1;
  currentSuggestions = results;

  if (!results.length) {
    list.innerHTML = '<li class="suggestions-empty">No cities found</li>';
    list.classList.add('open');
    return;
  }

  results.forEach((item, idx) => {
    const li = document.createElement('li');
    li.className = 'suggestion-item';
    li.dataset.index = idx;

    // Build meta line: region + country
    const meta = [item.region, item.country].filter(Boolean).join(', ');
    const flag = countryFlag(item.country_code || '');

    li.innerHTML = `
      <span class="suggestion-flag">${flag}</span>
      <span class="suggestion-text">
        <span class="suggestion-city">${item.name}</span>
        <span class="suggestion-meta">${meta}</span>
      </span>
    `;

    li.addEventListener('mousedown', (e) => {
      // mousedown fires before blur — use it to pick the suggestion
      e.preventDefault();
      pickSuggestion(idx);
    });

    list.appendChild(li);
  });

  list.classList.add('open');
}

function closeSuggestions() {
  const list = document.getElementById('suggestions-list');
  list.classList.remove('open');
  list.innerHTML = '';
  activeSuggestionIndex = -1;
  currentSuggestions = [];
}

function pickSuggestion(idx) {
  const item = currentSuggestions[idx];
  if (!item) return;
  closeSuggestions();
  // Use lat/lon for an exact match
  fetchWeather(`${item.lat},${item.lon}`);
}

// ──────────────────────────────────────────────
// Highlight active suggestion with keyboard
// ──────────────────────────────────────────────
function updateActiveItem(newIndex) {
  const list  = document.getElementById('suggestions-list');
  const items = list.querySelectorAll('.suggestion-item');
  items.forEach(el => el.classList.remove('active'));

  activeSuggestionIndex = newIndex;
  if (newIndex >= 0 && newIndex < items.length) {
    items[newIndex].classList.add('active');
    items[newIndex].scrollIntoView({ block: 'nearest' });
  }
}

// ──────────────────────────────────────────────
// Input event handlers
// ──────────────────────────────────────────────
function onInputChange(e) {
  const val = e.target.value.trim();

  clearTimeout(debounceTimer);
  if (val.length < 2) { closeSuggestions(); return; }

  debounceTimer = setTimeout(async () => {
    const results = await fetchSuggestions(val);
    renderSuggestions(results);
  }, 280);   // 280ms debounce — quick but not hammering the API
}

function onInputKeydown(e) {
  const list  = document.getElementById('suggestions-list');
  const isOpen = list.classList.contains('open');
  const count  = currentSuggestions.length;

  if (e.key === 'ArrowDown') {
    e.preventDefault();
    if (!isOpen) return;
    updateActiveItem(Math.min(activeSuggestionIndex + 1, count - 1));
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    if (!isOpen) return;
    updateActiveItem(Math.max(activeSuggestionIndex - 1, 0));
  } else if (e.key === 'Enter') {
    e.preventDefault();
    if (isOpen && activeSuggestionIndex >= 0) {
      pickSuggestion(activeSuggestionIndex);
    } else {
      fetchWeather();
    }
  } else if (e.key === 'Escape') {
    closeSuggestions();
  }
}

// ──────────────────────────────────────────────
// Boot
// ──────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  const input   = document.getElementById('city-input');
  const btn     = document.getElementById('search-btn');

  input.addEventListener('input',   onInputChange);
  input.addEventListener('keydown', onInputKeydown);
  input.addEventListener('blur',    () => setTimeout(closeSuggestions, 150));

  btn.addEventListener('click', () => fetchWeather());

  // Set placeholder date while loading
  document.getElementById('city-date').textContent = new Date().toLocaleDateString('en', {
    weekday: 'long', day: 'numeric', month: 'long'
  });

  fetchWeather('Chennai');
});
