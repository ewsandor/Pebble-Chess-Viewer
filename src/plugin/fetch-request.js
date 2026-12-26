'use strict';

// The part of XMLHttpRequest that net.js uses, on top of fetch: the only HTTP client
// plugins are promised.
function FetchRequest() {
  this.status = 0;
  this.responseText = '';
  this.timeout = 0;
  this.headers = {};
}

FetchRequest.prototype.open = function(method, url) {
  this.method = method;
  this.url = url;
};

FetchRequest.prototype.setRequestHeader = function(name, value) {
  this.headers[name] = value;
};

FetchRequest.prototype.getResponseHeader = function(name) {
  return this.response ? this.response.headers.get(name) : null;
};

FetchRequest.prototype.send = function() {
  const self = this;
  let settled = false;
  let timer = null;
  function settle(callback, value) {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    callback(value);
  }
  if (self.timeout) {
    timer = setTimeout(function() { settle(self.ontimeout); }, self.timeout);
  }
  fetch(self.url, {method: self.method, headers: self.headers}).then(function(response) {
    return response.text().then(function(body) {
      if (settled) return;
      self.response = response;
      self.status = response.status;
      self.responseText = body;
      settle(self.onload);
    });
  }).catch(function(error) {
    settle(self.onerror, error);
  });
};

module.exports = FetchRequest;
