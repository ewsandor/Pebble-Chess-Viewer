'use strict';

let debugEnabled = false;

function enableDebug() {
  debugEnabled = true;
}

function debug(message, detail) {
  if (debugEnabled) {
    console.log('[Chess Viewer] ' + message + (detail ? ': ' + detail : ''));
  }
}

function warning(message, detail) {
  if (debugEnabled) {
    console.warn('[Chess Viewer] ' + message + (detail ? ': ' + detail : ''));
  }
}

function error(message, detail) {
  console.error('[Chess Viewer] ' + message + (detail ? ': ' + detail : ''));
}

function info(message) {
  debug(message);
}

module.exports = {
  enableDebug: enableDebug,
  debug: debug,
  warning: warning,
  error: error,
  info: info
};
