// 캠퍼스 투어 장소 목록 (별첨 1. 캠퍼스 투어 동선 기준, 돌아보는 순서는 조마다 자유)
// spots는 지도(assets/map.webp, 가로 1504 × 세로 1396) 위에 도장 자리가 찍히는 위치예요.
// 건물이 여러 개인 장소는 건물마다 같은 번호의 도장 자리가 하나씩 생겨요.
// label을 넣으면 지도에 이름이 함께 표시돼요. (지도에 이름이 없는 곳만)
// 미션 내용, 숫자, 기호는 여기 적지 않고 운영진 화면에서 입력해요. (미리 보이지 않게)

export const MAP_W = 1504;
export const MAP_H = 1396;

export const STATIONS = [
  { id: 's02', no: 2,  name: '기숙사', place: '불암학사, KB학사, 성림학사, 수림학사',
    spots: [{ x: 157, y: 210 }, { x: 157, y: 257 }, { x: 157, y: 306 }, { x: 333, y: 210 }] },
  { id: 's03', no: 3,  name: '향학로', place: '다산관 옆 길',
    spots: [{ x: 458, y: 720 }] },
  { id: 's04', no: 4,  name: '국제관·다빈치관', place: '국제관, 다빈치관',
    spots: [{ x: 375, y: 413 }, { x: 572, y: 308 }] },
  { id: 's05', no: 5,  name: '붕어방', place: '붕어방 연못',
    spots: [{ x: 640, y: 600, label: '붕어방' }] },
  { id: 's06', no: 6,  name: '체육관·운동장·100주년기념관', place: '체육관, 운동장, 100주년기념관',
    spots: [{ x: 898, y: 1091 }, { x: 957, y: 1168, label: '운동장' }, { x: 687, y: 1091 }] },
  { id: 's07', no: 7,  name: '테크노파크·청운관', place: '서울테크노파크, 청운관',
    spots: [{ x: 1071, y: 245 }, { x: 1140, y: 423 }] },
  { id: 's08', no: 8,  name: '상상관·무궁관·미래관', place: '상상관, 무궁관, 미래관',
    spots: [{ x: 866, y: 901 }, { x: 1180, y: 867 }, { x: 1282, y: 971 }] },
  { id: 's09', no: 9,  name: '프론티어관', place: '프론티어관',
    spots: [{ x: 215, y: 1023 }] },
  { id: 's10', no: 10, name: '다산관', place: '다산관',
    spots: [{ x: 559, y: 807 }] },
  { id: 's11', no: 11, name: '창조관', place: '창조관',
    spots: [{ x: 754, y: 432 }] },
  { id: 's12', no: 12, name: '대륙관·아름관·테크노큐브', place: '대륙관, 아름관, 테크노큐브',
    spots: [{ x: 980, y: 959 }, { x: 1128, y: 959 }, { x: 1143, y: 1098 }] },
  { id: 's13', no: 13, name: '창학관', place: '창학관',
    spots: [{ x: 826, y: 643 }] },
];

// 미션이 없는 장소 (지도에 작은 표시만)
export const LANDMARKS = [
  { note: '집결', x: 179, y: 430 },   // 어의관
];

export const stationById = Object.fromEntries(STATIONS.map((s) => [s.id, s]));
