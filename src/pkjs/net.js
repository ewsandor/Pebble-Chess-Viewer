'use strict';

const store = require('./store');
const log = require('./log');

let requestQueue = Promise.resolve();

function request(url, options) {
  const requestOptions = options || {};
  const operation = function() {
    return new Promise(function(resolve, reject) {
      const xhr = new XMLHttpRequest();
      xhr.open('GET', url, true);
      xhr.timeout = requestOptions.timeout || 20000;
      xhr.setRequestHeader('Accept', requestOptions.accept || 'application/json');
      xhr.setRequestHeader('X-Requested-With', 'Pebble-Chess-Viewer/0.1.0');
      const etag = store.getEtag(url);
      if (etag) {
        xhr.setRequestHeader('If-None-Match', etag);
      }
      try {
        xhr.setRequestHeader('User-Agent', 'Pebble-Chess-Viewer/0.1.0');
      } catch (error) {
        log.debug('User-Agent header unavailable', error.message);
      }
      xhr.onload = function() {
        if (xhr.status === 304) {
          const cached = store.getHttpCache(url);
          if (cached === null) {
            reject({code: 'CACHE_MISS', status: 304, url: url});
            return;
          }
          resolve({body: cached, status: 304, notModified: true});
          return;
        }
        if (xhr.status < 200 || xhr.status >= 300) {
          reject({code: xhr.status === 429 ? 'RATE_LIMIT' : 'HTTP_ERROR',
            status: xhr.status, url: url});
          return;
        }
        const responseEtag = xhr.getResponseHeader('ETag');
        if (responseEtag) {
          store.setEtag(url, responseEtag);
        }
        store.setHttpCache(url, xhr.responseText);
        resolve({body: xhr.responseText, status: xhr.status, notModified: false});
      };
      xhr.onerror = function() {
        reject({code: 'NETWORK_ERROR', status: xhr.status, url: url});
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
  const result = requestQueue.then(operation, operation);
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
  request: request,
  parseJson: parseJson
};
