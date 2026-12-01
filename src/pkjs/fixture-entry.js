'use strict';

const log = require('./log');
log.enableDebug();

const app = require('./index');
app.enableFixtureMode(require('./fixtures'));
