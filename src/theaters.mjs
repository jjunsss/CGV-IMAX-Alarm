export const THEATERS = Object.freeze({
  centum: Object.freeze({
    id: 'centum',
    siteNo: '0089',
    name: 'CGV 센텀시티',
    shortName: '센텀시티',
    detailUrl: 'https://cgv.co.kr/cnm/bzplcCgv/0089001',
    bookingUrl: 'https://cgv.co.kr/cnm/movieBook/cinema?siteNo=0089&siteNm=%EC%84%BC%ED%85%80%EC%8B%9C%ED%8B%B0',
  }),
  yongsan: Object.freeze({
    id: 'yongsan',
    siteNo: '0013',
    name: 'CGV 용산아이파크몰',
    shortName: '용산아이파크몰',
    detailUrl: 'https://cgv.co.kr/cnm/bzplcCgv/0013001',
    bookingUrl: 'https://cgv.co.kr/cnm/movieBook/cinema?siteNo=0013&siteNm=%EC%9A%A9%EC%82%B0%EC%95%84%EC%9D%B4%ED%8C%8C%ED%81%AC%EB%AA%B0',
  }),
});

export function resolveTheaters(value) {
  const ids = [...new Set(
    String(value ?? 'centum')
      .split(',')
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean),
  )];
  if (ids.length === 0) ids.push('centum');

  const unknown = ids.filter((id) => !(id in THEATERS));
  if (unknown.length > 0) {
    throw new Error(`지원하지 않는 극장 ID: ${unknown.join(', ')} (centum, yongsan만 지원)`);
  }
  return ids.map((id) => THEATERS[id]);
}

export function theaterSummary(theaters) {
  return theaters.map((theater) => theater.shortName).join(', ');
}
