/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
// The notice version the app uses now, so test customers don't get asked to accept a new notice.
const fs = require("fs");
const path = require("path");

const options = fs.readFileSync(path.join(__dirname, "../../src/lib/options.ts"), "utf8");
module.exports = options.match(/NOTICE_VERSION = "([^"]+)"/)[1];
