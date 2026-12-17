'use strict';

const fs = require('fs');
const path = require('path');

const FSINDEX_NAME = 'WebClient.fsindex.txt';
const METADATA_NAME = 'WebClient.metadata.json';
const HEADER = 'rbxfsindex 1\n';
const HEADER_BUF = Buffer.from(HEADER, 'utf8');

function isFsIndexBuffer(buf) {
  return buf.length >= HEADER_BUF.length && buf.subarray(0, HEADER_BUF.length).equals(HEADER_BUF);
}

function parseFsIndex(buf) {
  const data = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
  if (!isFsIndexBuffer(data)) throw new Error('WebClient.fsindex.txt: unsupported header');
  const out = [];
  let prev = Buffer.alloc(0);
  let pos = HEADER_BUF.length;
  const readUntil = byte => {
    const idx = data.indexOf(byte, pos);
    if (idx < 0) throw new Error('WebClient.fsindex.txt: truncated line');
    const slice = data.subarray(pos, idx);
    pos = idx + 1;
    return slice;
  };
  const readNum = slice => {
    const str = slice.toString('utf8');
    if (!/^[0-9]+$/.test(str)) throw new Error(`WebClient.fsindex.txt: malformed number ${str}`);
    return Number(str);
  };
  while (pos < data.length) {
    const prefixLen = readNum(readUntil(9));
    const suffix = readUntil(9);
    if (suffix.includes(10)) throw new Error('WebClient.fsindex.txt: malformed line');
    const size = readNum(readUntil(10));
    if (prefixLen > prev.length) throw new Error('WebClient.fsindex.txt: malformed prefix length');
    const full = Buffer.allocUnsafe(prefixLen + suffix.length);
    prev.copy(full, 0, 0, prefixLen);
    suffix.copy(full, prefixLen);
    out.push({ path: full.toString('utf8'), size });
    prev = full;
  }
  return out;
}

function formatFsIndex(list) {
  const deduped = new Map();
  for (const entry of list) {
    const p = String(entry.path || '');
    deduped.set(p, Number(entry.size) || 0);
  }
  const entries = [...deduped.entries()].map(([p, size]) => ({
    buf: Buffer.from(p, 'utf8'),
    size,
  }));
  entries.sort((a, b) => Buffer.compare(a.buf, b.buf));
  const chunks = [HEADER_BUF];
  let prev = Buffer.alloc(0);
  for (const { buf, size } of entries) {
    const limit = Math.min(prev.length, buf.length);
    let prefix = 0;
    while (prefix < limit && prev[prefix] === buf[prefix]) prefix++;
    chunks.push(Buffer.from(`${prefix}\t`, 'utf8'), buf.subarray(prefix), Buffer.from(`\t${size}\n`, 'utf8'));
    prev = buf;
  }
  return Buffer.concat(chunks);
}

function parseManifestBuffer(buf) {
  const data = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
  if (isFsIndexBuffer(data)) return { kind: 'fsindex', list: parseFsIndex(data) };
  return { kind: 'metadata', list: JSON.parse(data.toString('utf8')) };
}

function formatManifestBuffer(list, kind) {
  if (kind === 'fsindex') return formatFsIndex(list);
  return Buffer.from(JSON.stringify(list));
}

function findManifest(dir) {
  const fsindex = path.join(dir, FSINDEX_NAME);
  if (fs.existsSync(fsindex)) return { kind: 'fsindex', name: FSINDEX_NAME, full: fsindex };
  const metadata = path.join(dir, METADATA_NAME);
  if (fs.existsSync(metadata)) return { kind: 'metadata', name: METADATA_NAME, full: metadata };
  return null;
}

function readManifest(filePath) {
  return parseManifestBuffer(fs.readFileSync(filePath));
}

module.exports = {
  FSINDEX_NAME,
  METADATA_NAME,
  isFsIndexBuffer,
  parseFsIndex,
  formatFsIndex,
  parseManifestBuffer,
  formatManifestBuffer,
  findManifest,
  readManifest,
};
