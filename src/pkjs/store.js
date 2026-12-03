'use strict';

const STORAGE_KEY = 'chess-viewer-settings';
const GAMES_KEY = 'chess-viewer-games-v1';
const ETAG_KEY = 'chess-viewer-etags-v1';
const MODIFIED_KEY = 'chess-viewer-last-modified-v1';
const HTTP_CACHE_KEY = 'chess-viewer-http-cache-v1';
const PIN_KEY = 'chess-viewer-pin-v1';

const DEFAULTS = {
  ccUser: '',
  liUser: '',
  theme: 0,
  animations: true,
  modeMoves: true,
  modeClocks: true,
  modeRatings: true,
  modeSource: true,
  modeWallClock: true,
  pinEnable: true,
  remind1d: true,
  remind1h: true,
  remind10m: true
};

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (error) {
    console.error('Unable to read local data for ' + key + ': ' + error.message);
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (error) {
    console.error('Unable to save local data for ' + key + ': ' + error.message);
    return false;
  }
}

function unwrapClayValue(value) {
  return value && typeof value === 'object' && Object.prototype.hasOwnProperty.call(value, 'value') ?
    value.value : value;
}

function loadSettings() {
  const saved = readJson(STORAGE_KEY, null);
  if (saved) {
    return Object.assign({}, DEFAULTS, saved);
  }
  const clay = readJson('clay-settings', {});
  return Object.assign({}, DEFAULTS, {
    ccUser: unwrapClayValue(clay.CC_USER) || '',
    liUser: unwrapClayValue(clay.LI_USER) || '',
    theme: Number(unwrapClayValue(clay.THEME) || 0),
    animations: unwrapClayValue(clay.ANIMATIONS) !== false,
    modeMoves: unwrapClayValue(clay.MODE_MOVES) !== false,
    modeClocks: unwrapClayValue(clay.MODE_CLOCKS) !== false,
    modeRatings: unwrapClayValue(clay.MODE_RATINGS) !== false,
    modeSource: unwrapClayValue(clay.MODE_SOURCE) !== false,
    modeWallClock: unwrapClayValue(clay.MODE_WALL_CLOCK) !== false,
    pinEnable: unwrapClayValue(clay.PIN_ENABLE) !== false,
    remind1d: unwrapClayValue(clay.REMIND_1D) !== false,
    remind1h: unwrapClayValue(clay.REMIND_1H) !== false,
    remind10m: unwrapClayValue(clay.REMIND_10M) !== false
  });
}

function saveSettings(settings) {
  return writeJson(STORAGE_KEY, Object.assign({}, DEFAULTS, settings));
}

function loadGames() {
  return readJson(GAMES_KEY, {chesscom: [], lichess: []});
}

function saveGames(games) {
  return writeJson(GAMES_KEY, games);
}

function getEtag(url) {
  return readJson(ETAG_KEY, {})[url] || '';
}

function setEtag(url, value) {
  const etags = readJson(ETAG_KEY, {});
  if (value) {
    etags[url] = value;
  } else {
    delete etags[url];
  }
  return writeJson(ETAG_KEY, etags);
}

function getLastModified(url) {
  return readJson(MODIFIED_KEY, {})[url] || '';
}

function setLastModified(url, value) {
  const modified = readJson(MODIFIED_KEY, {});
  if (value) {
    modified[url] = value;
  } else {
    delete modified[url];
  }
  return writeJson(MODIFIED_KEY, modified);
}

function getHttpCache(url) {
  const cache = readJson(HTTP_CACHE_KEY, {});
  return Object.prototype.hasOwnProperty.call(cache, url) ? cache[url] : null;
}

function setHttpCache(url, response) {
  const cache = readJson(HTTP_CACHE_KEY, {});
  if (response === null) delete cache[url];
  else cache[url] = response;
  return writeJson(HTTP_CACHE_KEY, cache);
}

function loadPinTarget() {
  return readJson(PIN_KEY, null);
}

function savePinTarget(target) {
  return writeJson(PIN_KEY, target);
}

function clearPinTarget() {
  try {
    localStorage.removeItem(PIN_KEY);
  } catch (error) {
    console.error('Unable to clear the saved timeline pin: ' + error.message);
  }
}

function clearGames() {
  try {
    localStorage.removeItem(GAMES_KEY);
  } catch (error) {
    console.error('Unable to clear the cached games: ' + error.message);
  }
}

module.exports = {
  DEFAULTS: DEFAULTS,
  loadSettings: loadSettings,
  saveSettings: saveSettings,
  loadGames: loadGames,
  saveGames: saveGames,
  getEtag: getEtag,
  setEtag: setEtag,
  getLastModified: getLastModified,
  setLastModified: setLastModified,
  getHttpCache: getHttpCache,
  setHttpCache: setHttpCache,
  loadPinTarget: loadPinTarget,
  savePinTarget: savePinTarget,
  clearPinTarget: clearPinTarget,
  clearGames: clearGames
};
