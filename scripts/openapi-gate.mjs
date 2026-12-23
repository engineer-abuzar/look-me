import { spawnSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';

const generatedPath = '/tmp/creator-openapi.generated.json';
const baselinePath = 'docs/openapi.json';

const generated = spawnSync(
  'pnpm',
  ['--filter', '@creator/api', 'exec', 'tsx', 'src/generate-openapi.ts'],
  {
    env: { ...process.env, OPENAPI_OUTPUT: generatedPath },
    stdio: 'inherit',
  },
);
if (generated.status !== 0) {
  process.exit(generated.status ?? 1);
}

const [baselineText, generatedText] = await Promise.all([
  readFile(baselinePath, 'utf8').catch(() => ''),
  readFile(generatedPath, 'utf8'),
]);
if (!baselineText) {
  await writeFile(baselinePath, generatedText, 'utf8');
  console.error('Created missing docs/openapi.json; review and commit the baseline');
  process.exit(1);
}

const baseline = JSON.parse(baselineText);
const current = JSON.parse(generatedText);

if (baseline.openapi !== current.openapi) {
  throw new Error(`OpenAPI version changed: ${baseline.openapi} -> ${current.openapi}`);
}

for (const [path, baselineMethods] of Object.entries(baseline.paths ?? {})) {
  if (!current.paths?.[path]) {
    throw new Error(`OpenAPI breaking change: removed path ${path}`);
  }
  for (const method of Object.keys(baselineMethods)) {
    if (method === 'parameters') continue;
    if (!current.paths[path][method]) {
      throw new Error(`OpenAPI breaking change: removed ${method.toUpper()} ${path}`);
    }
  }
}

if (canonicalJson(baseline) !== canonicalJson(current)) {
  throw new Error(
    'OpenAPI document differs from committed docs/openapi.json; regenerate and review the diff',
  );
}

console.log('OpenAPI baseline matches generated API and no baseline paths/operations were removed');

function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}
