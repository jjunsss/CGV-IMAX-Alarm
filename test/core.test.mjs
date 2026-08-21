import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractBookableDates,
  filterImaxShowtimes,
  findNewShowtimes,
  normalizeYmd,
  showtimeKey,
} from '../src/core.mjs';
import { resolveTheaters, theaterSummary } from '../src/theaters.mjs';

test('날짜를 정규화하고 잘못된 날짜를 거부한다', () => {
  assert.equal(normalizeYmd('2026-08-13'), '20260813');
  assert.equal(normalizeYmd('2026-02-30'), null);
});

test('센텀 IMAX와 영화 키워드에 맞는 회차만 고른다', () => {
  const payload = {
    data: [
      {
        siteNo: '0089', scnYmd: '20260820', scnsNo: '008', scnsNm: 'IMAX관',
        tcscnsGradCd: '03', scnSseq: '1', prodNo: 'P1', movNm: '오디세이',
        scnsrtTm: '1030', scnendTm: '1330', frSeatCnt: 300, stcnt: 300,
      },
      {
        siteNo: '0089', scnYmd: '20260820', scnsNo: '004', scnsNm: '4DX관',
        scnSseq: '2', prodNo: 'P1', movNm: '오디세이', scnsrtTm: '1100',
      },
      {
        siteNo: 'P004', scnYmd: '20260820', scnsNo: '008', scnsNm: 'IMAX관',
        tcscnsGradCd: '03', scnSseq: '3', prodNo: 'P1', movNm: '오디세이', scnsrtTm: '1200',
      },
    ],
  };
  const result = filterImaxShowtimes(payload, { movieKeywords: ['오디세이'] });
  assert.equal(result.length, 1);
  assert.equal(result[0].availableSeats, 300);
});

test('이미 본 회차와 새 회차를 구분한다', () => {
  const first = {
    siteNo: '0089', date: '20260820', screenNo: '008', sequence: '1',
    productNo: 'P1', movieNo: '', startTime: '1030', movieName: '오디세이',
  };
  const second = { ...first, sequence: '2', startTime: '1400' };
  const seen = { [showtimeKey(first)]: first };
  assert.deepEqual(findNewShowtimes([first, second], seen), [second]);
});

test('중첩 응답에서 예매 가능 날짜를 추출한다', () => {
  assert.deepEqual(extractBookableDates({ data: [{ scnYmd: '20260814' }, { inner: { scnYmd: '20260813' } }] }), [
    '20260813',
    '20260814',
  ]);
});

test('센텀과 용산을 함께 선택할 수 있다', () => {
  const theaters = resolveTheaters('centum,yongsan,centum');
  assert.deepEqual(theaters.map((theater) => theater.siteNo), ['0089', '0013']);
  assert.equal(theaterSummary(theaters), '센텀시티, 용산아이파크몰');
});

test('알 수 없는 극장 ID는 거부한다', () => {
  assert.throws(() => resolveTheaters('gangnam'), /지원하지 않는 극장 ID/);
});

test('같은 시간이어도 서로 다른 극장 회차는 구분한다', () => {
  const centum = {
    siteNo: '0089', date: '20260820', screenNo: '008', sequence: '1',
    productNo: 'P1', movieNo: '', startTime: '1030', movieName: '오디세이',
  };
  const yongsan = { ...centum, siteNo: '0013', screenNo: '001' };
  assert.notEqual(showtimeKey(centum), showtimeKey(yongsan));
});
