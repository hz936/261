#!/usr/bin/env node

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

try {
  execSync('chcp 65001 > nul', { stdio: 'ignore', shell: true });
} catch (e) {
}

console.log('Starting development environment...\n');

function runCommand(name, command) {
  console.log(`\n${'='.repeat(50)}`);
  console.log(`Running: ${name}`);
  console.log(`${'='.repeat(50)}\n`);
  
  try {
    execSync(command, {
      stdio: 'inherit',
      shell: true,
      env: {
        ...process.env,
        NODE_OPTIONS: '--max-old-space-size=4096'
      }
    });
    console.log(`\n✓ ${name} completed\n`);
  } catch (error) {
    console.error(`\n✗ ${name} failed\n`);
    process.exit(1);
  }
}

try {
  runCommand('Clean dist folder', 'rm -rf dist');
  runCommand('Build Electron', 'npx tsc -p tsconfig.electron.json');
  runCommand('Start services', 'concurrently "npm run next" "npm run wait-and-electron"');
  
  console.log('✓ Development environment started successfully!');
} catch (error) {
  console.error('✗ Failed to start development environment:', error.message);
  process.exit(1);
}
