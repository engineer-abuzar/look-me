import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

const root = process.cwd();
const workspaceRoots = ['apps', 'packages'];
const extensions = ['.ts', '.tsx', '.mts', '.cts'];
const sourceFiles = [];

async function collect(directory) {
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') return;
    throw error;
  }
  for (const entry of entries) {
    if (['node_modules', 'dist', 'coverage', 'generated', '.expo'].includes(entry.name)) continue;
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) await collect(fullPath);
    else if (entry.isFile() && /\.(?:ts|tsx|mts|cts)$/.test(entry.name)) sourceFiles.push(fullPath);
  }
}

for (const folder of workspaceRoots) await collect(path.join(root, folder));

async function fileAt(candidate) {
  try {
    if ((await stat(candidate)).isFile()) return candidate;
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
      return undefined;
    }
    throw error;
  }
  return undefined;
}

async function resolveImport(from, specifier) {
  let candidate;
  if (specifier.startsWith('.')) {
    candidate = path.resolve(path.dirname(from), specifier);
  } else if (specifier.startsWith('@creator/')) {
    const [packageName, ...subpath] = specifier.slice('@creator/'.length).split('/');
    candidate = path.join(root, 'packages', packageName, 'src', ...subpath);
    if (subpath.length === 0) candidate = path.join(candidate, 'index.ts');
  } else {
    return undefined;
  }

  const candidates = [];
  const extension = path.extname(candidate);
  if (extension === '.js' || extension === '.jsx') {
    const stem = candidate.slice(0, -extension.length);
    candidates.push(...extensions.map((item) => `${stem}${item}`));
  } else if (extension) {
    candidates.push(candidate);
  } else {
    candidates.push(...extensions.map((item) => `${candidate}${item}`));
    candidates.push(...extensions.map((item) => path.join(candidate, `index${item}`)));
  }
  for (const file of candidates) {
    const resolved = await fileAt(file);
    if (resolved) return resolved;
  }
  return undefined;
}

const graph = new Map();
for (const source of sourceFiles) {
  const contents = await readFile(source, 'utf8');
  const specifiers = new Set();
  const fromStatements = /\b(?:import|export)\s+(?:type\s+)?[\s\S]*?\sfrom\s*['"]([^'"]+)['"]/g;
  const sideEffectImports = /\bimport\s*['"]([^'"]+)['"]/g;
  const dynamicImports = /\bimport\(\s*['"]([^'"]+)['"]\s*\)/g;
  for (const pattern of [fromStatements, sideEffectImports, dynamicImports]) {
    for (const match of contents.matchAll(pattern)) specifiers.add(match[1]);
  }
  const dependencies = [];
  for (const specifier of specifiers) {
    const dependency = await resolveImport(source, specifier);
    if (dependency) dependencies.push(dependency);
  }
  graph.set(source, dependencies);
}

const visiting = new Set();
const visited = new Set();
const stack = [];
const cycles = [];
function visit(file) {
  if (visiting.has(file)) {
    const start = stack.indexOf(file);
    cycles.push([...stack.slice(start), file]);
    return;
  }
  if (visited.has(file)) return;
  visiting.add(file);
  stack.push(file);
  for (const dependency of graph.get(file) ?? []) visit(dependency);
  stack.pop();
  visiting.delete(file);
  visited.add(file);
}
for (const file of graph.keys()) visit(file);

if (cycles.length > 0) {
  for (const cycle of cycles) {
    console.error(
      `Import cycle:\n${cycle.map((file) => `  ${path.relative(root, file)}`).join('\n')}`,
    );
  }
  process.exitCode = 1;
} else {
  console.log(`No import cycles found across ${graph.size} application and package source files.`);
}
