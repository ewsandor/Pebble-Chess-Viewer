'use strict';

const store = require('./store');
const log = require('./log');

let requestQueue = Promise.resolve();
const freshUntil = {};
const rateLimitedUntil = {};
const invalidCache = {};
let defaultTimeout = 20000;
let useHttpCache = true;
let Transport = null;

// The plugin runs without XMLHttpRequest and must leave the app's HTTP cache alone.
function configure(options) {
  Transport = options.transport || null;
  useHttpCache = options.cache !== false;
  defaultTimeout = options.timeout || 20000;
}

function rememberFreshness(url, xhr) {
  const control = xhr.getResponseHeader('Cache-Control') || '';
  const match = control.match(/(?:^|,)\s*max-age\s*=\s*"?(\d+)/i);
  const date = Date.parse(xhr.getResponseHeader('Date') || '');
  const age = Math.max(0, Number(xhr.getResponseHeader('Age')) || 0,
    Number.isFinite(date) ? (Date.now() - date) / 1000 : 0);
  freshUntil[url] = match && !/\b(no-cache|no-store)\b/i.test(control) ?
    Date.now() + Math.max(0, Number(match[1]) - age) * 1000 : 0;
}

function retryAfter(xhr) {
  const value = xhr.getResponseHeader('Retry-After');
  if (!value) return 0;
  const seconds = Number(value);
  return Number.isFinite(seconds) ? Math.max(0, seconds * 1000) :
    Math.max(0, Date.parse(value) - Date.now()) || 0;
}

function request(url, options) {
  const requestOptions = options || {};
  const operation = function(unconditional) {
    return new Promise(function(resolve, reject) {
      const origin = (url.match(/^https?:\/\/[^/]+/i) || [url])[0].toLowerCase();
      const remaining = rateLimitedUntil[origin] - Date.now();
      if (remaining > 0) {
        reject({code: 'RATE_LIMIT', status: 429, url: url, retryAfter: remaining});
        return;
      }
      const cached = !useHttpCache || invalidCache[url] ? null : store.getHttpCache(url);
      if (!unconditional && !requestOptions.revalidate && cached !== null &&
          Date.now() < freshUntil[url]) {
        resolve({body: cached, status: 200, notModified: true});
        return;
      }
      const xhr = Transport ? new Transport() : new XMLHttpRequest();
      xhr.open('GET', url, true);
      xhr.timeout = requestOptions.timeout || defaultTimeout;
      xhr.setRequestHeader('Accept', requestOptions.accept || 'application/json');
      xhr.setRequestHeader('X-Requested-With', 'Pebble-Chess-Viewer/0.4.0');
      const etag = !unconditional && cached !== null && store.getEtag(url);
      if (etag) {
        xhr.setRequestHeader('If-None-Match', etag);
      }
      const modified = !unconditional && cached !== null && store.getLastModified(url);
      if (modified) xhr.setRequestHeader('If-Modified-Since', modified);
      try {
        xhr.setRequestHeader('User-Agent', 'Pebble-Chess-Viewer/0.4.0');
      } catch (error) {
        log.debug('User-Agent header unavailable', error.message);
      }
      xhr.onload = function() {
        if (xhr.status === 304) {
          if (cached === null) {
            reject({code: 'CACHE_MISS', status: 304, url: url});
            return;
          }
          rememberFreshness(url, xhr);
          resolve({body: cached, status: 304, notModified: true});
          return;
        }
        if (xhr.status < 200 || xhr.status >= 300) {
          const delay = retryAfter(xhr);
          if (xhr.status === 429) rateLimitedUntil[origin] = Date.now() + Math.max(60000, delay);
          reject({code: xhr.status === 429 ? 'RATE_LIMIT' : 'HTTP_ERROR',
            status: xhr.status, url: url, retryAfter: delay});
          return;
        }
        if (!useHttpCache) {
          resolve({body: xhr.responseText, status: xhr.status, notModified: false});
          return;
        }
        const responseEtag = xhr.getResponseHeader('ETag');
        const noStore = /\bno-store\b/i.test(xhr.getResponseHeader('Cache-Control') || '');
        const saved = store.setHttpCache(url, noStore ? null : xhr.responseText);
        const etagSaved = store.setEtag(url, noStore || !saved ? '' : responseEtag);
        const modifiedSaved = store.setLastModified(url,
          noStore || !saved ? '' : xhr.getResponseHeader('Last-Modified'));
        invalidCache[url] = !saved || !etagSaved || !modifiedSaved;
        if (!invalidCache[url]) rememberFreshness(url, xhr);
        else freshUntil[url] = 0;
        resolve({body: xhr.responseText, status: xhr.status, notModified: false});
      };
      xhr.onerror = function(error) {
        // fetch rejects with NotAllowedError when the user has not allowed the domain.
        const denied = error && error.name === 'NotAllowedError';
        reject({code: denied ? 'PERMISSION_DENIED' : 'NETWORK_ERROR', status: xhr.status, url: url});
      };
      xhr.ontimeout = function() {
        reject({code: 'TIMEOUT', status: xhr.status, url: url});
      };
      xhr.onabort = function() {
        reject({code: 'ABORTED', status: xhr.status, url: url});
      };
      try {
        xhr.send();
      } catch (error) {
        reject({code: 'REQUEST_ERROR', message: error.message, url: url});
      }
    });
  };
  const run = function() {
    return operation(false).catch(function(error) {
      if (error.code !== 'CACHE_MISS') throw error;
      return operation(true);
    });
  };
  const result = requestQueue.then(run, run);
  requestQueue = result.then(function() {}, function() {});
  return result;
}

function parseJson(response) {
  try {
    return JSON.parse(response.body);
  } catch (error) {
    const parseError = new Error('Invalid JSON response: ' + error.message);
    parseError.code = 'INVALID_JSON';
    throw parseError;
  }
}

module.exports = {
  configure: configure,
  request: request,
  parseJson: parseJson
};
