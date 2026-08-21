#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';

const [templatePath, outputPath, projectDir, nodePath, display, xauthority] = process.argv.slice(2);
if (![templatePath, outputPath, projectDir, nodePath, display, xauthority].every(Boolean)) {
  throw new Error('서비스 템플릿, 출력, 프로젝트, Node, DISPLAY, XAUTHORITY 경로가 필요합니다.');
}

const replacements = {
  '@PROJECT_DIR@': projectDir,
  '@NODE_PATH@': nodePath,
  '@DISPLAY@': display,
  '@XAUTHORITY@': xauthority,
};
for (const value of Object.values(replacements)) {
  if (/[\s"'\\]/.test(value)) {
    throw new Error(`공백이나 특수 문자가 없는 설치 경로를 사용하세요: ${value}`);
  }
}

let contents = await readFile(templatePath, 'utf8');
for (const [placeholder, value] of Object.entries(replacements)) {
  contents = contents.replaceAll(placeholder, value);
}
await writeFile(outputPath, contents, { mode: 0o644 });
