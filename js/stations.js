// 캠퍼스 투어 장소 목록 (미니게임 장소 1~14번, 돌아보는 순서는 조마다 자유)
// spots는 지도(assets/map.webp, 가로 1504 × 세로 1396) 위에 번호가 찍히는 위치예요.
// 건물이 여러 개인 장소도 번호는 하나만 표시해요. (상상관 8번, 테크노큐브 12번처럼 대표 건물에)
// 조각 고르는 화면 뒤에 깔리는 건물 그림은 assets/bldg/장소ID.webp 예요.
// label을 넣으면 지도에 이름이 함께 표시돼요. (지도에 이름이 없는 곳만)
// 미션 내용, 숫자, 기호는 여기 적지 않고 운영진 화면에서 입력해요. (미리 보이지 않게)

export const MAP_W = 1504;
export const MAP_H = 1396;

export const STATIONS = [
  { id: 's01', no: 1,  name: '1학·2학', place: '제1학생회관, 제2학생회관',
    spots: [{ x: 197, y: 602 }] },
  { id: 's02', no: 2,  name: '기숙사', place: '불암학사, KB학사, 성림학사, 수림학사',
    spots: [{ x: 300, y: 255 }] },
  { id: 's03', no: 3,  name: '향학로', place: '다산관 옆 길',
    spots: [{ x: 458, y: 720 }] },
  { id: 's04', no: 4,  name: '국제관·다빈치관', place: '국제관, 다빈치관',
    spots: [{ x: 512, y: 300 }] },
  { id: 's05', no: 5,  name: '붕어방', place: '붕어방 연못',
    spots: [{ x: 640, y: 600, label: '붕어방' }] },
  { id: 's06', no: 6,  name: '체육관·운동장·100주년기념관', place: '체육관, 운동장, 100주년기념관',
    spots: [{ x: 957, y: 1168, label: '운동장' }] },
  { id: 's07', no: 7,  name: '테크노파크·청운관', place: '서울테크노파크, 청운관',
    spots: [{ x: 1054, y: 332 }] },
  { id: 's08', no: 8,  name: '상상관·무궁관·미래관', place: '상상관, 무궁관, 미래관',
    spots: [{ x: 866, y: 901 }] },
  { id: 's09', no: 9,  name: '프론티어관', place: '프론티어관',
    spots: [{ x: 215, y: 1023 }] },
  { id: 's10', no: 10, name: '다산관', place: '다산관',
    spots: [{ x: 559, y: 807 }] },
  { id: 's11', no: 11, name: '창조관', place: '창조관',
    spots: [{ x: 754, y: 432 }] },
  { id: 's12', no: 12, name: '대륙관·아름관·테크노큐브', place: '대륙관, 아름관, 테크노큐브',
    spots: [{ x: 980, y: 959 }] },
  { id: 's13', no: 13, name: '창학관', place: '창학관',
    spots: [{ x: 826, y: 643 }] },
  { id: 's14', no: 14, name: '어의관', place: '어의관',
    spots: [{ x: 179, y: 430 }] },
];

// QR을 찍기 전부터 보여줄 안내 (QR을 찾는 것 자체가 미션인 장소)
// 다른 장소는 "도착하면 건물에 붙은 QR을 찍으세요"가 나와요.
export const BEFORE_SCAN = {
  s03: '향학로 가로수 어딘가에 QR 스티커(보물)가 숨어 있어요. 찾아서 찍으세요.',
  s10: '다산관 곳곳에 QR이 붙어 있지만 대부분 가짜예요. 진짜 QR을 찾아서 찍으세요.',
};

// 지도에 작은 표시만 (미션과 관계없음)
export const LANDMARKS = [
  { note: '집결', x: 284, y: 432 },   // 어의관 이름 오른쪽
];

export const stationById = Object.fromEntries(STATIONS.map((s) => [s.id, s]));
