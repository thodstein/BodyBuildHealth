#!/usr/bin/env node
/**
 * build-windows-icon.mjs — детерминированно собирает иконку Windows-версии
 * (desktop/build/icon.ico + icon.png) из фирменного SVG (public/icon-192.svg).
 *
 * ICO = контейнер с PNG-кадрами 16/24/32/48/64/128/256 (Windows Vista+ и
 * electron-builder/resedit читают PNG-записи ICO). Скрипт идемпотентный,
 * запускается перед сборкой Windows и коммитит готовые файлы в репозиторий.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas, loadImage } from '@napi-rs/canvas';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'desktop', 'build');
const sizes = [16, 24, 32, 48, 64, 128, 256];

function renderPng(svgImage, size) {
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(svgImage, 0, 0, size, size);
  return canvas.toBuffer('image/png');
}

function buildIco(pngBuffers) {
  const headerSize = 6;
  const entrySize = 16;
  const header = Buffer.alloc(headerSize);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(pngBuffers.length, 4);

  const entries = [];
  const payloads = [];
  let offset = headerSize + entrySize * pngBuffers.length;
  for (const { size, buffer } of pngBuffers) {
    const entry = Buffer.alloc(entrySize);
    entry.writeUInt8(size >= 256 ? 0 : size, 0); // width (0 = 256)
    entry.writeUInt8(size >= 256 ? 0 : size, 1); // height (0 = 256)
    entry.writeUInt8(0, 2); // color count
    entry.writeUInt8(0, 3); // reserved
    entry.writeUInt16LE(1, 4); // planes
    entry.writeUInt16LE(32, 6); // bit count
    entry.writeUInt32LE(buffer.length, 8);
    entry.writeUInt32LE(offset, 12);
    entries.push(entry);
    payloads.push(buffer);
    offset += buffer.length;
  }
  return Buffer.concat([header, ...entries, ...payloads]);
}

async function main() {
  const svg = readFileSync(join(root, 'public', 'icon-192.svg'));
  const image = await loadImage(svg);
  mkdirSync(outDir, { recursive: true });

  const frames = sizes.map((size) => ({ size, buffer: renderPng(image, size) }));
  const png512 = renderPng(image, 512);
  writeFileSync(join(outDir, 'icon.png'), png512);
  writeFileSync(join(outDir, 'icon.ico'), buildIco(frames));

  console.log(`[windows-icon] desktop/build/icon.ico (${frames.length} размеров), desktop/build/icon.png (512x512)`);
}

main().catch((error) => {
  console.error('[windows-icon] ошибка:', error);
  process.exit(1);
});
