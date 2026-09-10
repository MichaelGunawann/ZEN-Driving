#!/usr/bin/env node
const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const valueAfter = (flag) => {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : '';
};

const projectRoot = path.resolve(__dirname, '..');
const prebuiltRoot = path.join(projectRoot, '.tmp-build', 'prebuilt-release');
const bundleSource = path.join(prebuiltRoot, 'index.android.bundle');
const sourceMapSource = path.join(prebuiltRoot, 'index.android.bundle.map');
const resSource = path.join(prebuiltRoot, 'res');
const bundleOutput = valueAfter('--bundle-output');
const assetsDest = valueAfter('--assets-dest');
const sourceMapOutput = valueAfter('--sourcemap-output');

function copyDir(source, target) {
  if (!fs.existsSync(source)) return;
  fs.mkdirSync(target, { recursive: true });
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    const from = path.join(source, entry.name);
    const to = path.join(target, entry.name);
    if (entry.isDirectory()) copyDir(from, to);
    else fs.copyFileSync(from, to);
  }
}

if (!bundleOutput) {
  console.error('Missing --bundle-output');
  process.exit(1);
}

if (!fs.existsSync(bundleSource)) {
  console.error(`Prebuilt bundle not found: ${bundleSource}`);
  process.exit(1);
}

fs.mkdirSync(path.dirname(bundleOutput), { recursive: true });
fs.copyFileSync(bundleSource, bundleOutput);

if (assetsDest) {
  copyDir(resSource, assetsDest);
}

if (sourceMapOutput && fs.existsSync(sourceMapSource)) {
  fs.mkdirSync(path.dirname(sourceMapOutput), { recursive: true });
  fs.copyFileSync(sourceMapSource, sourceMapOutput);
}

console.log(`Using prebuilt Expo bundle: ${bundleOutput}`);
