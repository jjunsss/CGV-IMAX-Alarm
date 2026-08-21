import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';

const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

async function fetchTargets(port) {
  const response = await fetch(`http://127.0.0.1:${port}/json`, {
    signal: AbortSignal.timeout(3_000),
  });
  if (!response.ok) {
    throw new Error(`Chrome 디버깅 포트 응답 오류: ${response.status}`);
  }
  return response.json();
}

async function createTarget(port, url) {
  const response = await fetch(
    `http://127.0.0.1:${port}/json/new?${encodeURIComponent(url)}`,
    { method: 'PUT', signal: AbortSignal.timeout(5_000) },
  );
  if (!response.ok) {
    throw new Error(`Chrome 탭 생성 오류: ${response.status}`);
  }
  return response.json();
}

export async function connectChrome({ chromePath, profilePath, port, startUrl, logger }) {
  let chromeProcess = null;
  try {
    await fetchTargets(port);
    logger(`기존 전용 Chrome에 연결합니다 (port ${port}).`);
  } catch {
    if (!process.env.DISPLAY) {
      throw new Error('GUI Chrome을 열 DISPLAY가 없습니다. headless 모드는 사용하지 않습니다.');
    }
    await mkdir(profilePath, { recursive: true });
    logger('CGV 확인용 GUI Chrome을 엽니다. 첫 실행이면 창이 한 번 나타날 수 있습니다.');
    chromeProcess = spawn(chromePath, [
      `--user-data-dir=${profilePath}`,
      `--remote-debugging-port=${port}`,
      '--remote-debugging-address=127.0.0.1',
      '--no-first-run',
      '--no-default-browser-check',
      '--start-minimized',
      startUrl,
    ], {
      detached: true,
      stdio: 'ignore',
      env: process.env,
    });
    chromeProcess.unref();

    const deadline = Date.now() + 60_000;
    while (Date.now() < deadline) {
      try {
        await fetchTargets(port);
        break;
      } catch {
        if (chromeProcess.exitCode !== null) {
          throw new Error(`Chrome이 일찍 종료되었습니다 (code ${chromeProcess.exitCode}).`);
        }
        await sleep(750);
      }
    }
  }

  let targets = await fetchTargets(port);
  let target = targets.find((item) => item.type === 'page' && item.url.includes('cgv.co.kr'));
  if (!target) {
    target = targets.find((item) => item.type === 'page') ?? await createTarget(port, startUrl);
  }

  const client = await CdpClient.connect(target.webSocketDebuggerUrl);
  await client.call('Runtime.enable');
  await client.call('Page.enable');
  if (!target.url.includes('cgv.co.kr')) {
    await client.call('Page.navigate', { url: startUrl });
    await sleep(8_000);
  }
  return { client, chromeProcess };
}

export class CdpClient {
  constructor(socket) {
    this.socket = socket;
    this.nextId = 1;
    this.pending = new Map();
    socket.addEventListener('message', (event) => this.onMessage(event));
    socket.addEventListener('close', () => this.rejectAll(new Error('Chrome 연결이 닫혔습니다.')));
    socket.addEventListener('error', () => this.rejectAll(new Error('Chrome 연결 오류가 발생했습니다.')));
  }

  static async connect(url) {
    const socket = new WebSocket(url);
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Chrome WebSocket 연결 시간 초과')), 10_000);
      socket.addEventListener('open', () => {
        clearTimeout(timer);
        resolve();
      }, { once: true });
      socket.addEventListener('error', () => {
        clearTimeout(timer);
        reject(new Error('Chrome WebSocket 연결 실패'));
      }, { once: true });
    });
    return new CdpClient(socket);
  }

  async onMessage(event) {
    let raw = event.data;
    if (typeof raw !== 'string') {
      raw = await raw.text();
    }
    const message = JSON.parse(raw);
    if (!message.id || !this.pending.has(message.id)) {
      return;
    }
    const { resolve, reject, timer } = this.pending.get(message.id);
    this.pending.delete(message.id);
    clearTimeout(timer);
    if (message.error) {
      reject(new Error(message.error.message));
    } else {
      resolve(message.result);
    }
  }

  call(method, params = {}, timeoutMs = 30_000) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`${method} 호출 시간 초과`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression, timeoutMs = 30_000) {
    const result = await this.call('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    }, timeoutMs);
    if (result.exceptionDetails) {
      throw new Error(result.exceptionDetails.exception?.description ?? '브라우저 JavaScript 실행 오류');
    }
    return result.result?.value;
  }

  close() {
    this.socket.close();
  }

  rejectAll(error) {
    for (const { reject, timer } of this.pending.values()) {
      clearTimeout(timer);
      reject(error);
    }
    this.pending.clear();
  }
}
