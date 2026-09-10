const { getDefaultConfig } = require('expo/metro-config');
const exclusionList = require('metro-config/src/defaults/exclusionList');

const config = getDefaultConfig(__dirname);

config.resolver.blockList = exclusionList([
  /[/\\]\.gradle-codex-run[/\\].*/,
  /[/\\]\.gradle-install[/\\].*/,
  /[/\\]\.gradle-local-maven[/\\].*/,
  /[/\\]\.expo-codex-home[/\\].*/,
  /[/\\]\.expo-export-[^/\\]+[/\\].*/,
  /[/\\]\.git[/\\].*/,
  /[/\\]\.npm-codex-cache[/\\].*/,
  /[/\\]\.gradle[/\\].*/,
  /[/\\]android[/\\]\.gradle[/\\].*/,
  /[/\\]android[/\\]build[/\\].*/,
  /[/\\]android[/\\]app[/\\]build[/\\].*/,
  /[/\\]android[/\\].*/,
  /[/\\]ios[/\\].*/,
]);

module.exports = config;
