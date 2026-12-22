// 캠퍼스 투어 장소 목록 (별첨 1. 캠퍼스 투어 동선 기준)
// x, y는 지도(assets/map.svg, 가로 1420 × 세로 930) 위의 위치입니다.
// 위치가 실제와 조금 다르면 숫자만 고치면 됩니다.
// 미션 내용·숫자·부호는 여기 적지 않고 관리자 화면에서 입력합니다. (미리 보이지 않게)

export const MAP_W = 1420;
export const MAP_H = 930;

export const STATIONS = [
  { id: 's02', no: 2,  name: '기숙사',        place: '불암·KB·성림학사 일대',      x: 118,  y: 300 },
  { id: 's03', no: 3,  name: '향학로',        place: '정문에서 이어지는 길',        x: 728,  y: 612 },
  { id: 's04', no: 4,  name: '국제관·다빈치관', place: '국제관, 다빈치관',           x: 322,  y: 212 },
  { id: 's05', no: 5,  name: '붕어방',        place: '붕어방 연못',                x: 528,  y: 408 },
  { id: 's06', no: 6,  name: '체육관·운동장',  place: '체육관, 운동장, 100주년기념관', x: 990,  y: 712 },
  { id: 's07', no: 7,  name: '테크노파크·청운관', place: '서울테크노파크, 청운관',     x: 652,  y: 140 },
  { id: 's08', no: 8,  name: '상상관·무궁관·미래관', place: '상상관, 무궁관, 미래관', x: 1150, y: 416 },
  { id: 's09', no: 9,  name: '프론티어관',     place: '프론티어관',                 x: 470,  y: 690 },
  { id: 's10', no: 10, name: '다산관',        place: '다산관',                     x: 606,  y: 482 },
  { id: 's11', no: 11, name: '창조관',        place: '창조관',                     x: 506,  y: 218 },
  { id: 's12', no: 12, name: '대륙관·아름관·테크노큐브', place: '대륙관, 아름관, Techno Cube', x: 1118, y: 560 },
  { id: 's13', no: 13, name: '창학관',        place: '창학관',                     x: 742,  y: 372 },
];

// 미션이 없는 장소 (지도 표시용)
export const LANDMARKS = [
  { label: '제1학생회관', note: '출발', x: 300, y: 404 },
  { label: '제2학생회관', note: '출발', x: 930, y: 590 },
  { label: '어의관',     note: '집결', x: 206, y: 292 },
  { label: '정문',       note: '',    x: 752, y: 880 },
];

export const stationById = Object.fromEntries(STATIONS.map((s) => [s.id, s]));
