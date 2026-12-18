import { execFileSync } from 'node:child_process';

const output = execFileSync('pnpm', ['licenses', 'ls', '--prod', '--json'], {
  encoding: 'utf8',
  stdio: ['ignore', 'pipe', 'pipe'],
});
const rows = JSON.parse(output);
const forbidden = /^(?:AGPL|GPL|SSPL)/i;
const unknown = [];
const violations = [];

for (const [name, licenses] of Object.entries(rows)) {
  const values = Array.isArray(licenses) ? licenses : [licenses];
  for (const license of values) {
    const value = typeof license === 'string' ? license : String(license);
    if (/unknown|undefined|n\/a/i.test(value)) unknown.push(`${name}: ${value}`);
    if (forbidden.test(value)) violations.push(`${name}: ${value}`);
  }
}

if (violations.length) {
  console.error(`Forbidden production licenses:\n${violations.join('\n')}`);
  process.exit(1);
}
if (unknown.length) {
  console.error(`Unknown production licenses:\n${unknown.join('\n')}`);
  process.exit(1);
}
console.log('Production dependency license names resolved; no AGPL/GPL/SSPL licenses found');
