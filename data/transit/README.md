# 서울 지하철 시각표 / Seoul metro timetable

`public/data/seoul-rail-times.bin`은 1~9호선 보통 열차의 역별 시각과 역별 시간대 승하차입니다. 읽는 쪽은 `public/journey/rail-timetable.js`, 검사는 `node tests/seoul-rail-timetable.mjs`입니다.

`public/data/seoul-rail-times.bin` holds the times of local trains at each station of lines 1 to 9, and boardings and alightings by hour. `public/journey/rail-timetable.js` reads it and `node tests/seoul-rail-timetable.mjs` checks it.

| 자료 / Data | 기준일 / Release | 쓰임 / Use |
|---|---|---|
| [OA-22522](https://data.seoul.go.kr/dataList/OA-22522/F/1/datasetView.do) 서울교통공사 열차 시각표 | 2025-09-30 | 열차 번호별 역 시각, 평일, 토요일, 휴일 / Times by train on weekdays, Saturdays and holidays |
| [OA-12921](https://data.seoul.go.kr/dataList/OA-12921/F/1/datasetView.do) 역별 시간대 승하차 | 2025-12 | 12월 하루 평균 / December daily mean |
| [OA-12034](https://data.seoul.go.kr/dataList/OA-12034/S/1/datasetView.do) 역간 표준 소요시간 | 2024-08-10 | `seoul-subway-legs.csv`: 어느 구간까지 서울 시각표로 볼지 / Which links the timetable covers |

세 자료 모두 이용허락범위 제한이 없습니다. All three are published without restrictions on use.

알아 둘 점 / Limits:

- 급행은 들어 있지 않습니다. 9호선과 1호선의 급행만 서는 시각은 나오지 않습니다. / Express trains are left out.
- 1호선은 도봉산에서 온수와 금천구청까지, 4호선은 남태령까지입니다. 그래서 열차의 종점을 알 수 없어 방면은 다음 역 이름으로 적습니다. / Lines 1 and 4 stop at the edge of the source, so a direction is named after the next station, not the terminus.
- 오전 6시 전 승하차는 5시 칸, 자정 뒤는 0시 칸에 모여 있습니다. / Counts before 6:00 sit in the 5:00 slot and those after midnight in the 0:00 slot.

다시 만들기 (원본 CSV는 저장소에 넣지 않습니다) / Rebuild (keep the source CSV files out of the repository):

```sh
node scripts/build-seoul-subway-network.mjs --check
node scripts/import-seoul-rail.mjs timetable.csv ridership.csv 2025-12
node scripts/pack-seoul-rail.mjs raw/seoul/seoul-subway-real.json
```
