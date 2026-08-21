const SEOUL_TIME_ZONE = 'Asia/Seoul';

export function normalizeYmd(value) {
  const digits = String(value ?? '').replace(/[^0-9]/g, '');
  if (!/^\d{8}$/.test(digits)) {
    return null;
  }
  const year = Number(digits.slice(0, 4));
  const month = Number(digits.slice(4, 6));
  const day = Number(digits.slice(6, 8));
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return digits;
}

export function todayYmd(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: SEOUL_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}${values.month}${values.day}`;
}

export function addDaysYmd(ymd, days) {
  const normalized = normalizeYmd(ymd);
  if (!normalized) {
    throw new Error(`잘못된 날짜: ${ymd}`);
  }
  const date = new Date(Date.UTC(
    Number(normalized.slice(0, 4)),
    Number(normalized.slice(4, 6)) - 1,
    Number(normalized.slice(6, 8)),
  ));
  date.setUTCDate(date.getUTCDate() + Number(days));
  return [
    date.getUTCFullYear(),
    String(date.getUTCMonth() + 1).padStart(2, '0'),
    String(date.getUTCDate()).padStart(2, '0'),
  ].join('');
}

export function collectObjects(value, output = []) {
  if (!value || typeof value !== 'object') {
    return output;
  }
  if (!Array.isArray(value)) {
    output.push(value);
  }
  for (const child of Object.values(value)) {
    if (child && typeof child === 'object') {
      collectObjects(child, output);
    }
  }
  return output;
}

function textContains(value, needles) {
  const haystack = String(value ?? '').toLocaleLowerCase('ko-KR');
  return needles.some((needle) => haystack.includes(needle));
}

export function filterImaxShowtimes(payload, {
  siteNo = '0089',
  movieKeywords = [],
  screenKeywords = ['IMAX', '아이맥스'],
} = {}) {
  const normalizedMovieKeywords = movieKeywords
    .map((value) => String(value).trim().toLocaleLowerCase('ko-KR'))
    .filter(Boolean);
  const normalizedScreenKeywords = screenKeywords
    .map((value) => String(value).trim().toLocaleLowerCase('ko-KR'))
    .filter(Boolean);

  const matches = [];
  for (const item of collectObjects(payload)) {
    const scnYmd = normalizeYmd(item.scnYmd);
    const rawStartTime = String(item.scnsrtTm ?? '').replace(/[^0-9]/g, '');
    const startTime = rawStartTime.padStart(4, '0');
    const itemSiteNo = String(item.siteNo ?? '');
    if (!scnYmd || !/^\d{3,4}$/.test(rawStartTime) || itemSiteNo !== String(siteNo)) {
      continue;
    }

    const screenValues = [
      item.scnsNm,
      item.scnsEnm,
      item.tcscnsGradNm,
      item.movkndDsplNm,
      item.scrnNm,
    ];
    const isImax = String(item.tcscnsGradCd ?? '') === '03' ||
      screenValues.some((value) => textContains(value, normalizedScreenKeywords));
    if (!isImax) {
      continue;
    }

    const movieName = String(item.movNm ?? item.prodNm ?? item.movieName ?? '').trim();
    if (
      normalizedMovieKeywords.length > 0 &&
      !textContains(movieName, normalizedMovieKeywords)
    ) {
      continue;
    }

    matches.push({
      siteNo: itemSiteNo,
      siteName: String(item.siteNm ?? '센텀시티'),
      date: scnYmd,
      screenNo: String(item.scnsNo ?? ''),
      screenName: String(item.scnsNm ?? item.scnsEnm ?? 'IMAX'),
      sequence: String(item.scnSseq ?? ''),
      productNo: String(item.prodNo ?? ''),
      movieNo: String(item.movNo ?? ''),
      movieName,
      startTime,
      endTime: (() => {
        const raw = String(item.scnendTm ?? '').replace(/[^0-9]/g, '');
        return /^\d{3,4}$/.test(raw) ? raw.padStart(4, '0') : '';
      })(),
      availableSeats: numberOrNull(item.frSeatCnt),
      totalSeats: numberOrNull(item.stcnt),
      rating: String(item.movGradNm ?? item.movGradCd ?? ''),
      format: String(item.tcscnsGradNm ?? item.movkndDsplNm ?? 'IMAX'),
    });
  }

  const unique = new Map();
  for (const showtime of matches) {
    unique.set(showtimeKey(showtime), showtime);
  }
  return [...unique.values()].sort(compareShowtimes);
}

function numberOrNull(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function showtimeKey(showtime) {
  return [
    showtime.siteNo,
    showtime.date,
    showtime.screenNo,
    showtime.sequence,
    showtime.productNo || showtime.movieNo,
    showtime.startTime,
  ].join('|');
}

export function compareShowtimes(a, b) {
  return `${a.date}${a.startTime}${a.movieName}`.localeCompare(
    `${b.date}${b.startTime}${b.movieName}`,
    'ko-KR',
  );
}

export function findNewShowtimes(current, seen = {}) {
  return current.filter((showtime) => !(showtimeKey(showtime) in seen));
}

export function extractBookableDates(payload) {
  return [...new Set(
    collectObjects(payload)
      .map((item) => normalizeYmd(item.scnYmd))
      .filter(Boolean),
  )].sort();
}

export function formatDateKorean(ymd) {
  const normalized = normalizeYmd(ymd);
  const date = new Date(Date.UTC(
    Number(normalized.slice(0, 4)),
    Number(normalized.slice(4, 6)) - 1,
    Number(normalized.slice(6, 8)),
  ));
  const weekday = new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'UTC',
    weekday: 'short',
  }).format(date);
  return `${normalized.slice(0, 4)}-${normalized.slice(4, 6)}-${normalized.slice(6, 8)}(${weekday})`;
}

export function formatTime(value) {
  const digits = String(value ?? '').replace(/[^0-9]/g, '').padStart(4, '0');
  return `${digits.slice(0, 2)}:${digits.slice(2, 4)}`;
}
