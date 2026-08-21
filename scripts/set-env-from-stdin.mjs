#!/usr/bin/env node
import { chmod, readFile, rename, writeFile } from 'node:fs/promises';

const envPath = process.argv[2];
if (!envPath) {
  throw new Error('환경 파일 경로가 필요합니다.');
}

const input = await new Promise((resolve, reject) => {
  const chunks = [];
  process.stdin.on('data', (chunk) => chunks.push(chunk));
  process.stdin.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
  process.stdin.on('error', reject);
});
const separator = input.indexOf('\0');
if (separator < 1) {
  throw new Error('KEY\\0VALUE 형식의 표준 입력이 필요합니다.');
}
const key = input.slice(0, separator);
const value = input.slice(separator + 1);
if (!/^[A-Z][A-Z0-9_]*$/.test(key) || /[\r\n\0]/.test(value)) {
  throw new Error('잘못된 환경 변수 이름 또는 값입니다.');
}

let contents = '';
try {
  contents = await readFile(envPath, 'utf8');
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

const lines = contents.split(/\r?\n/);
let replaced = false;
const nextLines = lines.map((line) => {
  if (line.startsWith(`${key}=`)) {
    replaced = true;
    return `${key}=${value}`;
  }
  return line;
});
if (!replaced) nextLines.push(`${key}=${value}`);

const temporary = `${envPath}.tmp`;
await writeFile(temporary, `${nextLines.join('\n').replace(/\n+$/, '')}\n`, { mode: 0o600 });
await chmod(temporary, 0o600);
await rename(temporary, envPath);
