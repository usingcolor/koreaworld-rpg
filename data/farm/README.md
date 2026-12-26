# Farm regions / 농업 지역

`regions.json` says what grows where in South Korea. `scripts/bake-farm-regions.mjs` turns it into `public/data/nature/farmland.json`, which `public/nature/farmland.js` reads.

- `greenhouseHa`: hectares of vegetables under plastic by province, Statistics Korea 2018 as printed in nongmin.com/311698 (South and North Gyeongsang, South Chungcheong, Gyeonggi) and state.gwd.go.kr (Gangwon, 2018). The other provinces share what is left of the national 51,997 ha: estimated.
- `croplandHa`: farmland by province, rounded: estimated. It only turns the hectares above into a share for counties without an entry of their own.
- `straw`: share of rice fields where the straw lies in wrapped bales in winter: estimated.
- `ginsengHa`: hectares by province, ginseng statistics 2016 of the Ministry of Agriculture (mafra.go.kr).
- `counties`: the share of farm blocks with each kind of farm in counties known for it. Which county is known for what follows its registered specialities and news of the farm press. **The shares are estimates**, set so that a drive through Seongju, Cheongsong or Geumsan looks like one, and are no statistics.
- Letters: `g` tunnel greenhouses, `v` greenhouses with several spans, `o` orchard, `n` ginseng under shade, `m` rows under film (garlic, onion, cabbage, spring onion), `b` cattle shed, `glow` greenhouses lit at night (perilla leaves, strawberries).

어느 시군에 무엇이 많은지는 알려진 주산지를 따랐고, 비율은 모두 추정입니다. 시도별 비닐하우스와 인삼 면적은 공개 통계입니다.
