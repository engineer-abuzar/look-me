import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const roots = ['apps', 'packages', 'prisma', 'scripts', 'docs', '.github'];
const excluded = new Set(['node_modules', 'dist', '.git', 'generated']);
const patterns = [
  /(?:AKIA|ASIA)[A-Z0-9]{16}/,
  /(?:password|secret|token)\s*[:=]\s*['"][^'\"]{8,}['"]/i,
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
];

async function walk(root) {
  const entries = await readdir(root, { withFileTypes: true }).catch(() => []);
  const files = [];
  for (const entry of entries) {
    if (excluded.has(entry.name) || entry.name === '.env') continue;
    const full = path.join(root, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(full)));
    else files.push(full);
  }
  return files;
}

const findings = [];
for (const root of roots) {
  for (const file of await walk(root)) {
    const content = await readFile(file, 'utf8').catch(() => '');
    for (const pattern of patterns) {
      if (pattern.test(content)) findings.push(`${file}: ${pattern}`);
    }
  }
}

if (findings.length) {
  console.error(findings.join('\n'));
  process.exit(1);
}
console.log('No high-confidence secret patterns found in source and CI paths');
