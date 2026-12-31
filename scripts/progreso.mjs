#!/usr/bin/env node
// Progress tracker for OpenSpec tasks
// Usage: node scripts/progreso.mjs

import { readFileSync, writeFileSync } from 'fs';
import { resolve } from 'path';

const TASKS_FILE = resolve('openspec/changes/backtesting-platform/tasks.md');
const README_FILE = resolve('README.md');
const START_MARKER = '<!-- progreso:inicio -->';
const END_MARKER = '<!-- progreso:fin -->';

function main() {
  // Read tasks.md
  let tasksContent;
  try {
    tasksContent = readFileSync(TASKS_FILE, 'utf-8');
  } catch {
    console.error(`Error: No se encuentra ${TASKS_FILE}`);
    process.exit(1);
  }

  // Count checkboxes
  const completed = (tasksContent.match(/- \[x\]/gi) || []).length;
  const pending = (tasksContent.match(/- \[ \]/g) || []).length;
  const total = completed + pending;

  if (total === 0) {
    console.error('Error: No se encontraron tareas en tasks.md');
    process.exit(1);
  }

  const percentage = Math.floor((completed / total) * 100);
  const barLength = 20;
  const filled = Math.round((percentage / 100) * barLength);
  const bar = '█'.repeat(filled) + '░'.repeat(barLength - filled);

  const progressLine = `${bar} ${percentage} % (${completed}/${total} tareas)`;

  // Read and update README
  let readmeContent;
  try {
    readmeContent = readFileSync(README_FILE, 'utf-8');
  } catch {
    console.error(`Error: No se encuentra ${README_FILE}`);
    process.exit(1);
  }

  const startIdx = readmeContent.indexOf(START_MARKER);
  const endIdx = readmeContent.indexOf(END_MARKER);

  if (startIdx === -1 || endIdx === -1) {
    console.error('Error: Marcadores de progreso no encontrados en README.md');
    process.exit(1);
  }

  const before = readmeContent.slice(0, startIdx + START_MARKER.length);
  const after = readmeContent.slice(endIdx);
  const newContent = before + '\n' + progressLine + '\n' + after;

  writeFileSync(README_FILE, newContent, 'utf-8');
  console.log(`Progreso actualizado: ${progressLine}`);
}

main();