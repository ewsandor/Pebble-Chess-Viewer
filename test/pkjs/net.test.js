'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const net = require('../../src/pkjs/net');
const store = require('../../src/pkjs/store');

test('honors freshness, validators, missing bodies, and retry-after', async function() {
  const data = {};
  const replies = [];
  const requests = [];
  let failCacheWrites = false;
  global.localStorage = {
    getItem: function(key) { return data[key] || null; },
    setItem: function(key, value) {
      if (failCacheWrites && key === 'chess-viewer-http-cache-v1') throw new Error('quota');
      data[key] = value;
    }
  };
  global.XMLHttpRequest = function() {
    this.headers = {};
    this.open = function(method, url) { this.url = url; };
    this.setRequestHeader = function(name, value) { this.headers[name] = value; };
    this.getResponseHeader = function(name) { return this.responseHeaders[name] || null; };
    this.send = function() {
      requests.push(this);
      const reply = replies.shift();
      this.status = reply.status;
      this.responseText = reply.body || '';
      this.responseHeaders = reply.headers || {};
      this.onload();
    };
  };
  const now = Date.now;
  let time = 1000000;
  Date.now = function() { return time; };
  try {
    replies.push({status: 200, body: 'first', headers: {
      'Cache-Control': 'max-age=10', ETag: '"v1"', 'Last-Modified': 'yesterday', Age: '2'
    }});
    assert.equal((await net.request('https://example.test/games')).body, 'first');
    time += 7000;
    assert.equal((await net.request('https://example.test/games')).body, 'first');
    assert.equal(requests.length, 1);
    time += 1000;
    replies.push({status: 304, headers: {'Cache-Control': 'max-age=5'}});
    assert.equal((await net.request('https://example.test/games')).body, 'first');
    assert.equal(requests[1].headers['If-None-Match'], '"v1"');
    assert.equal(requests[1].headers['If-Modified-Since'], 'yesterday');
    store.setHttpCache('https://example.test/games', null);
    replies.push({status: 200, body: 'second'});
    assert.equal((await net.request('https://example.test/games')).body, 'second');
    assert.equal(requests[2].headers['If-None-Match'], undefined);
    replies.push({status: 304}, {status: 200, body: 'recovered'});
    assert.equal((await net.request('https://example.test/missing')).body, 'recovered');
    replies.push({status: 200, body: '', headers: {'Cache-Control': 'max-age=10', ETag: 'empty'}});
    assert.equal((await net.request('https://example.test/empty')).body, '');
    assert.equal((await net.request('https://example.test/empty')).body, '');
    time += 10000;
    replies.push({status: 304});
    assert.equal((await net.request('https://example.test/empty')).body, '');
    assert.equal(requests[requests.length - 1].headers['If-None-Match'], 'empty');
    replies.push({status: 429, headers: {'Retry-After': '120'}});
    await assert.rejects(net.request('https://example.test/limited'), function(error) {
      return error.code === 'RATE_LIMIT' && error.retryAfter === 120000;
    });
    await assert.rejects(net.request('https://example.test/another'), function(error) {
      return error.code === 'RATE_LIMIT' && error.retryAfter === 120000;
    });
    replies.push({status: 200, body: 'private', headers: {'Cache-Control': 'no-store', ETag: 'x'}});
    await net.request('https://other.test/private');
    assert.equal(store.getHttpCache('https://other.test/private'), null);
    assert.equal(store.getEtag('https://other.test/private'), '');
    store.setHttpCache('https://other.test/quota', 'old');
    failCacheWrites = true;
    replies.push({status: 200, body: 'new', headers: {'Cache-Control': 'max-age=60', ETag: 'new'}});
    assert.equal((await net.request('https://other.test/quota')).body, 'new');
    failCacheWrites = false;
    replies.push({status: 200, body: 'newer'});
    assert.equal((await net.request('https://other.test/quota')).body, 'newer');
    assert.equal(requests[requests.length - 1].headers['If-None-Match'], undefined);
    replies.push({status: 200, body: 'cached', headers: {
      'Cache-Control': 'max-age=60', ETag: '"startup"'
    }});
    await net.request('https://other.test/startup');
    replies.push({status: 304, headers: {'Cache-Control': 'max-age=60'}});
    assert.equal((await net.request('https://other.test/startup', {revalidate: true})).body, 'cached');
    assert.equal(requests[requests.length - 1].headers['If-None-Match'], '"startup"');
  } finally {
    Date.now = now;
    delete global.localStorage;
    delete global.XMLHttpRequest;
  }
});
