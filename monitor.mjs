#!/usr/bin/env node
import { readFile, rename, writeFile, mkdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { connectChrome } from './src/cdp.mjs';
import {
  addDaysYmd,
  extractBookableDates,
  filterImaxShowtimes,
  findNewShowtimes,
  formatDateKorean,
  formatTime,
  normalizeYmd,
  showtimeKey,
  todayYmd,
} from './src/core.mjs';
import { resolveTheaters, theaterSummary } from './src/theaters.mjs';

const PROJECT_DIR = path.dirname(fileURLToPath(import.meta.url));
const STATE_PATH = path.join(PROJECT_DIR, 'data', 'state.json');
const COMPANY_CODE = 'A420';

class BlockedError extends Error {}

function log(message) {
  console.log(`[${new Date().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}] ${message}`);
}

function parseEnv(contents) {
  const values = {};
  for (const rawLine of contents.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const separator = line.indexOf('=');
    if (separator < 1) continue;
    const key = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    values[key] = value;
  }
  return values;
}

async function loadLocalEnv() {
  try {
    const local = parseEnv(await readFile(path.join(PROJECT_DIR, '.env'), 'utf8'));
    for (const [key, value] of Object.entries(local)) {
      if (process.env[key] === undefined) process.env[key] = value;
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

function csv(value) {
  return String(value ?? '').split(',').map((item) => item.trim()).filter(Boolean);
}

function bool(value, fallback = false) {
  if (value === undefined || value === '') return fallback;
  return ['1', 'true', 'yes', 'y', 'on'].includes(String(value).toLowerCase());
}

function positiveNumber(value, fallback, minimum = 1) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= minimum ? parsed : fallback;
}

function buildConfig() {
  return {
    slackWebhookUrl: process.env.SLACK_WEBHOOK_URL ?? '',
    slackBotToken: process.env.SLACK_BOT_TOKEN ?? '',
    slackChannelId: process.env.SLACK_CHANNEL_ID ?? '',
    slackAlertUserId: process.env.SLACK_ALERT_USER_ID ?? '',
    startupTestFile: process.env.CGV_STARTUP_TEST_FILE ?? '',
    theaters: resolveTheaters(process.env.CGV_THEATERS),
    movieKeywords: csv(process.env.CGV_MOVIE_KEYWORDS),
    dates: csv(process.env.CGV_DATES).map(normalizeYmd).filter(Boolean),
    daysAhead: positiveNumber(process.env.CGV_DAYS_AHEAD, 21),
    pollMs: positiveNumber(process.env.CGV_POLL_SECONDS, 300, 60) * 1_000,
    requestGapMs: positiveNumber(process.env.CGV_REQUEST_GAP_SECONDS, 5, 2) * 1_000,
    chromePath: process.env.CGV_CHROME_PATH || '/usr/bin/google-chrome',
    chromePort: positiveNumber(process.env.CGV_CHROME_DEBUG_PORT, 9224, 1024),
    chromeProfile: process.env.CGV_CHROME_PROFILE ||
      path.join(process.env.HOME, '.local/share/cgv-imax-alert/chrome-profile'),
    notifyExisting: bool(process.env.CGV_NOTIFY_EXISTING, false),
  };
}

async function readState() {
  try {
    const state = JSON.parse(await readFile(STATE_PATH, 'utf8'));
    if (!state.initializedSites) {
      const siteNumbers = new Set(
        [...Object.values(state.seen ?? {}), ...(state.current ?? [])]
          .map((showtime) => String(showtime?.siteNo ?? ''))
          .filter(Boolean),
      );
      state.initializedSites = Object.fromEntries([...siteNumbers].map((siteNo) => [siteNo, true]));
    }
    state.version = 2;
    return state;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return {
      version: 2,
      initializedSites: {},
      seen: {},
      current: [],
      lastCheckedAt: null,
      lastBlockedAlertAt: null,
    };
  }
}

async function saveState(state) {
  await mkdir(path.dirname(STATE_PATH), { recursive: true });
  const temporary = `${STATE_PATH}.tmp`;
  await writeFile(temporary, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
  await rename(temporary, STATE_PATH);
}

async function fetchThroughCgvPage(client, requestPath) {
  const expression = `(async () => {
    const response = await fetch(${JSON.stringify(requestPath)}, {
      credentials: 'include',
      headers: { Accept: 'application/json' }
    });
    return { status: response.status, text: await response.text() };
  })()`;
  const result = await client.evaluate(expression, 45_000);
  if (!result || typeof result.status !== 'number') {
    throw new Error('CGV 응답을 읽지 못했습니다.');
  }
  if (result.status === 403 || result.status === 429) {
    throw new BlockedError(`CGV가 요청을 제한했습니다 (HTTP ${result.status}).`);
  }
  if (result.status !== 200) {
    throw new Error(`CGV API 오류: HTTP ${result.status}`);
  }
  let parsed;
  try {
    parsed = JSON.parse(result.text);
  } catch {
    if (/비정상|접근|차단|forbidden|captcha/i.test(result.text)) {
      throw new BlockedError('CGV 접근 제한 페이지가 반환되었습니다.');
    }
    throw new Error('CGV가 JSON이 아닌 응답을 반환했습니다.');
  }
  if (parsed.statusCode !== undefined && Number(parsed.statusCode) !== 0) {
    throw new Error(`CGV API 상태 오류: ${parsed.statusMessage ?? parsed.statusCode}`);
  }
  return parsed;
}

async function assertNormalPage(client) {
  const page = await client.evaluate(`({
    url: location.href,
    title: document.title,
    text: (document.body?.innerText || '').slice(0, 3000)
  })`);
  if (!page?.url?.includes('cgv.co.kr')) {
    throw new Error(`CGV 페이지가 아닙니다: ${page?.url ?? 'unknown'}`);
  }
  if (/비정상적인 접근|access denied|forbidden|captcha|접근이 제한/i.test(`${page.title}\n${page.text}`)) {
    throw new BlockedError('CGV 접근 제한 화면을 감지했습니다.');
  }
}

async function resolveDates(client, config, theater, fetchCgv) {
  if (config.dates.length > 0) {
    return [...new Set(config.dates)].sort();
  }
  const payload = await fetchCgv(
    `/api/v1/booking/searchSiteScnscYmdListBySite?coCd=${COMPANY_CODE}&siteNo=${theater.siteNo}`,
  );
  const start = todayYmd();
  const end = addDaysYmd(start, config.daysAhead);
  return extractBookableDates(payload).filter((date) => date >= start && date <= end);
}

async function scan(client, config) {
  await assertNormalPage(client);
  let lastRequestAt = 0;
  const fetchCgv = async (requestPath) => {
    const remaining = config.requestGapMs - (Date.now() - lastRequestAt);
    if (lastRequestAt > 0 && remaining > 0) {
      await new Promise((resolve) => setTimeout(resolve, remaining));
    }
    const payload = await fetchThroughCgvPage(client, requestPath);
    lastRequestAt = Date.now();
    return payload;
  };
  const showtimes = [];
  for (const theater of config.theaters) {
    const dates = await resolveDates(client, config, theater, fetchCgv);
    if (dates.length === 0) {
      throw new Error(`${theater.name}: CGV가 예매 가능한 날짜를 반환하지 않았습니다.`);
    }
    log(`${theater.name}: ${dates.length}개 날짜를 확인합니다 (${dates[0]} ~ ${dates.at(-1)}).`);

    for (let index = 0; index < dates.length; index += 1) {
      const date = dates[index];
      const payload = await fetchCgv(
        `/api/v1/booking/searchMovScnInfo?coCd=${COMPANY_CODE}&siteNo=${theater.siteNo}&scnYmd=${date}&rtctlScopCd=08`,
      );
      showtimes.push(...filterImaxShowtimes(payload, {
        siteNo: theater.siteNo,
        movieKeywords: config.movieKeywords,
      }));
      log(`${theater.shortName} ${date} 확인 완료 (${index + 1}/${dates.length})`);
    }
  }
  const unique = new Map(showtimes.map((showtime) => [showtimeKey(showtime), showtime]));
  return [...unique.values()];
}

function buildSlackMessage(showtimes, config) {
  const lines = ['🎬 CGV IMAX 새 회차가 열렸습니다'];
  let previousSite = null;
  let previousDate = null;
  for (const showtime of showtimes) {
    const theater = config.theaters.find((item) => item.siteNo === showtime.siteNo);
    if (showtime.siteNo !== previousSite) {
      lines.push('', `🎦 ${showtime.siteName || theater?.name || showtime.siteNo}`);
      previousSite = showtime.siteNo;
      previousDate = null;
    }
    if (showtime.date !== previousDate) {
      lines.push('', `📅 ${formatDateKorean(showtime.date)}`);
      previousDate = showtime.date;
    }
    const time = `${formatTime(showtime.startTime)}${showtime.endTime ? `–${formatTime(showtime.endTime)}` : ''}`;
    const seats = showtime.availableSeats === null
      ? ''
      : ` · 잔여 ${showtime.availableSeats}${showtime.totalSeats === null ? '' : `/${showtime.totalSeats}`}석`;
    lines.push(`• ${time} · ${showtime.movieName || '영화명 미확인'} · ${showtime.screenName}${seats}`);
  }
  lines.push('', '예매 확인:');
  for (const siteNo of [...new Set(showtimes.map((showtime) => showtime.siteNo))]) {
    const theater = config.theaters.find((item) => item.siteNo === siteNo);
    if (theater) lines.push(`• ${theater.shortName}: ${theater.bookingUrl}`);
  }
  lines.push('', '이 프로그램은 알림만 보내며 좌석 선택이나 예매를 하지 않습니다.');
  return lines.join('\n');
}

async function sendSlack(config, text, { required = false } = {}) {
  if (!config.slackWebhookUrl && !config.slackBotToken) {
    if (required) {
      throw new Error('Slack Webhook 또는 Slack CLI Bot token이 필요합니다.');
    }
    log('Slack 전송 설정이 없어 알림 전송을 건너뜁니다.');
    return false;
  }

  if (config.slackWebhookUrl) {
    if (!/^https:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+$/.test(config.slackWebhookUrl)) {
      throw new Error('SLACK_WEBHOOK_URL 형식이 올바르지 않습니다.');
    }
    const response = await fetch(config.slackWebhookUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(20_000),
    });
    const responseText = await response.text();
    if (!response.ok || responseText.trim() !== 'ok') {
      throw slackHttpError(response, responseText);
    }
    return true;
  }

  let channelId = config.slackChannelId;
  if (!channelId && config.slackAlertUserId) {
    const conversation = await callSlackApi(config, 'conversations.open', {
      users: config.slackAlertUserId,
      return_im: true,
    });
    channelId = conversation.channel?.id;
  }
  if (!channelId) {
    throw new Error('SLACK_ALERT_USER_ID 또는 SLACK_CHANNEL_ID가 필요합니다.');
  }
  await callSlackApi(config, 'chat.postMessage', { channel: channelId, text });
  return true;
}

async function callSlackApi(config, method, body) {
  const response = await fetch(`https://slack.com/api/${method}`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${config.slackBotToken}`,
      'content-type': 'application/json; charset=utf-8',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  const responseText = await response.text();
  if (!response.ok) {
    throw slackHttpError(response, responseText);
  }
  let payload;
  try {
    payload = JSON.parse(responseText);
  } catch {
    throw new Error(`Slack ${method} 응답을 읽지 못했습니다.`);
  }
  if (!payload.ok) {
    throw new Error(`Slack ${method} 실패: ${payload.error ?? 'unknown_error'}`);
  }
  return payload;
}

function slackHttpError(response, responseText) {
  const retryAfter = response.headers.get('retry-after');
  const detail = response.status === 429 && retryAfter
    ? `HTTP 429, Retry-After ${retryAfter}초`
    : `HTTP ${response.status}: ${responseText.slice(0, 200)}`;
  return new Error(`Slack 전송 실패: ${detail}`);
}

async function processScan(client, config, { notify = true } = {}) {
  const state = await readState();
  const current = await scan(client, config);
  const initialSiteNumbers = new Set(
    config.theaters
      .filter((theater) => !state.initializedSites[theater.siteNo])
      .map((theater) => theater.siteNo),
  );
  const added = findNewShowtimes(current, state.seen).filter(
    (showtime) => config.notifyExisting || !initialSiteNumbers.has(showtime.siteNo),
  );

  if (added.length > 0) {
    const message = buildSlackMessage(added, config);
    console.log(`\n${message}\n`);
    if (notify) await sendSlack(config, message);
  }

  for (const showtime of current) {
    state.seen[showtimeKey(showtime)] = showtime;
  }
  for (const theater of config.theaters) state.initializedSites[theater.siteNo] = true;
  state.initialized = true;
  state.current = current;
  state.lastCheckedAt = new Date().toISOString();
  await saveState(state);

  if (initialSiteNumbers.size > 0) {
    log(`새 극장 기준 상태를 저장했습니다: ${theaterSummary(config.theaters)}, 대상 IMAX 회차 ${current.length}개.`);
  } else {
    log(`대상 IMAX 회차 ${current.length}개, 새 회차 ${added.length}개.`);
  }
  return { current, added, initialSiteNumbers };
}

async function sendStartupTestIfRequested(config) {
  if (!config.startupTestFile) return;
  try {
    await readFile(config.startupTestFile, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return;
    throw error;
  }

  await sendSlack(
    config,
    `✅ CGV IMAX 최종 알림 테스트 성공\n감시 극장: ${theaterSummary(config.theaters)}\n확인 간격: 전체 검사 후 ${Math.round(config.pollMs / 60_000)}분\n자동 감시 서비스가 실행 중입니다.\n${new Date().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}`,
    { required: true },
  );
  await unlink(config.startupTestFile);
  log('Slack 최종 테스트 DM을 보냈고 일회성 테스트 표식을 제거했습니다.');
}

async function main() {
  await loadLocalEnv();
  const config = buildConfig();
  const args = new Set(process.argv.slice(2));

  if (args.has('--test-notification')) {
    await sendSlack(
      config,
      `✅ CGV IMAX Slack 알림 테스트 성공\n감시 극장: ${theaterSummary(config.theaters)}\n확인 간격: 전체 검사 후 ${Math.round(config.pollMs / 60_000)}분\n${new Date().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}`,
      { required: true },
    );
    log('Slack 테스트 메시지를 보냈습니다.');
    return;
  }

  await sendStartupTestIfRequested(config);

  const { client } = await connectChrome({
    chromePath: config.chromePath,
    profilePath: config.chromeProfile,
    port: config.chromePort,
    startUrl: config.theaters[0].detailUrl,
    logger: log,
  });

  const once = args.has('--once');
  const notify = !args.has('--no-notify');
  let consecutiveErrors = 0;
  try {
    while (true) {
      try {
        await processScan(client, config, { notify });
        consecutiveErrors = 0;
        if (once) break;
        log(`${Math.round(config.pollMs / 60_000)}분 뒤 다시 확인합니다.`);
        await new Promise((resolve) => setTimeout(resolve, config.pollMs));
      } catch (error) {
        if (once) throw error;
        if (error instanceof BlockedError) {
          log(`${error.message} 우회하지 않고 6시간 동안 확인을 중단합니다.`);
          const state = await readState();
          const sixHours = 6 * 60 * 60 * 1_000;
          const lastAlert = state.lastBlockedAlertAt ? Date.parse(state.lastBlockedAlertAt) : 0;
          if (Date.now() - lastAlert > sixHours) {
            await sendSlack(config, `⚠️ CGV IMAX 감시 중 접근 제한을 감지했습니다.\n감시 극장: ${theaterSummary(config.theaters)}\n우회하지 않고 6시간 동안 확인을 중단합니다.\n${error.message}`);
            state.lastBlockedAlertAt = new Date().toISOString();
            await saveState(state);
          }
          await new Promise((resolve) => setTimeout(resolve, sixHours));
          continue;
        }
        consecutiveErrors += 1;
        const backoff = Math.min(config.pollMs * (2 ** consecutiveErrors), 60 * 60 * 1_000);
        log(`오류: ${error.message}. ${Math.round(backoff / 60_000)}분 후 재시도합니다.`);
        await new Promise((resolve) => setTimeout(resolve, backoff));
      }
    }
  } finally {
    client.close();
  }
}

main().catch((error) => {
  log(`실행 실패: ${error.stack ?? error.message}`);
  process.exitCode = 1;
});
