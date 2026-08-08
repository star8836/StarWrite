'use strict';

const { cpSync, mkdirSync } = require('node:fs');
const { networkInterfaces } = require('node:os');
const { join } = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const projectRoot = join(__dirname, '..');
const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const port = process.env.PORT || '3000';

const build = spawnSync(npmCommand, ['run', 'build'], {
  cwd: projectRoot,
  env: { ...process.env, NODE_ENV: 'production' },
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

if (build.error) {
  console.error('Failed to start the production build:', build.error.message);
  process.exit(1);
}
if (build.status !== 0) process.exit(build.status || 1);

const standaloneRoot = join(projectRoot, '.next', 'standalone');
mkdirSync(join(standaloneRoot, '.next'), { recursive: true });
cpSync(join(projectRoot, '.next', 'static'), join(standaloneRoot, '.next', 'static'), {
  recursive: true,
  force: true,
});
cpSync(join(projectRoot, 'public'), join(standaloneRoot, 'public'), {
  recursive: true,
  force: true,
});

console.log('\nStarWrite production server:');
console.log(`  Computer: http://localhost:${port}`);
for (const addresses of Object.values(networkInterfaces())) {
  for (const address of addresses || []) {
    if (address.family === 'IPv4' && !address.internal && !address.address.startsWith('169.254.')) {
      console.log(`  LAN:      http://${address.address}:${port}`);
    }
  }
}
console.log('  Keep this terminal open while using StarWrite.\n');

const server = spawn(process.execPath, [join(standaloneRoot, 'server.js')], {
  cwd: standaloneRoot,
  env: {
    ...process.env,
    NODE_ENV: 'production',
    HOSTNAME: process.env.STARWRITE_HOST || '0.0.0.0',
    PORT: port,
  },
  stdio: 'inherit',
});

server.on('error', error => {
  console.error('Failed to start StarWrite:', error.message);
  process.exitCode = 1;
});
server.on('exit', code => {
  process.exitCode = code === null ? 1 : code;
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.kill(signal));
}
