// Road decks of Han bridges at their surveyed heights: [station along the axis, height] in metres, from one end of the slab to the other.
// Median A2 lane heights of the NGII HD map (KOGL Type 1), every 10 m, thinned to 7 cm. scripts/build-han-bridges.mjs takes both ends
// from here, public/nature/han-bridge.js repeats the rows.
// 한강 다리 상판의 실측 높이: [축을 따라 잰 거리, 높이].
export const surveyed = {
  17: [[-53,25.21],[-30,25.25],[390,23.3],[490,22.84],[828,21.53]], // Yeongdong
  19: [[114,24.77],[410,25.47],[600,25.61],[860,25.34],[1142,24.53]], // Jamsil
  22: [[252,23.72],[410,24.09],[540,24.21],[670,24.21],[870,23.88],[1120,23.07],[1150,22.75],[1187,21.96]], // Cheonho
  23: [[204,25.34],[300,25.81],[410,26.16],[490,26.26],[590,26.19],[760,25.72],[900,25.13],[940,25.17],[990,25.02],[1030,24.63],[1050,24.03],[1068,23.66]], // Gwangjin
};
