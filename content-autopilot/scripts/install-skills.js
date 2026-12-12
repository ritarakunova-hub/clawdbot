#!/usr/bin/env node
/**
 * Синхронизация навыков проекта в корень, который сканирует DSH.
 * DSH читает <projectRoot>/.dsh/skills, а не .claude/skills.
 */
const fs = require('node:fs');
const path = require('node:path');

function findProjectRoot(start) {
  let current = path.resolve(start);
  while (true) {
    if (fs.existsSync(path.join(current, '.git'))) return current;
    const parent = path.dirname(current);
    if (parent === current) return path.resolve(start);
    current = parent;
  }
}

const source = path.join(__dirname, '..', '.claude', 'skills');
if (!fs.existsSync(source)) {
  console.error('Нет .claude/skills — сначала установите навыки.');
  process.exit(1);
}

const rootArgIndex = process.argv.indexOf('--root');
const explicitRoot = rootArgIndex > -1 ? process.argv[rootArgIndex + 1] : '';
const root = explicitRoot ? path.resolve(explicitRoot) : findProjectRoot(process.cwd());
const target = path.join(root, '.dsh', 'skills');
fs.mkdirSync(target, { recursive: true });

let copied = 0;
for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const from = path.join(source, entry.name);
  if (!fs.existsSync(path.join(from, 'SKILL.md'))) continue;
  const to = path.join(target, entry.name);
  fs.rmSync(to, { recursive: true, force: true });
  fs.cpSync(from, to, { recursive: true });
  copied += 1;
}

console.log('Навыки синхронизированы: ' + copied);
console.log('Источник: ' + source);
console.log('Цель DSH: ' + target);
