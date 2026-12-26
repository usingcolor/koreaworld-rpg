// Fit the through streets before cutting the circulating lane. Each pair of cuts
// must be on the same street even if the address line changes tile on the island.
// These are decimetre game centre lines, not survey lane paths. See docs/ASSETS.md.
function road(tiles, key, c, width, x, z, X, Z) {
  const match = tiles.get(key)?.roads.filter(q => q.c === c && q.w10 === width && !q.fl &&
    q.pts[0] === x && q.pts[1] === z && q.pts.at(-2) === X && q.pts.at(-1) === Z);
  if (match?.length === 1) return match[0].pts;
}

// Route 13. The old chord went 16.5 m south of a ring of radius 14.8 m.
// Midpoints of the opposing inner lanes, with short ties to the side roads.
function route13(tiles) {
  const west = road(tiles, '13,506', 2, 173, 6504.3,253201, 6965.6,253212.2);
  const east = road(tiles, '14,506', 2, 173, 6965.6,253212.2, 7355.5,253465.9);
  const north = road(tiles, '14,506', 2, 144, 7009.8,252979.1, 7017.9,253222.6);
  const south = road(tiles, '14,506', 3, 55, 7029.6,253225.1, 7002.9,253281.5);
  if (!west || !east || !north || !south || west.at(-16) !== 6889.5 || east[4] !== 7144.9) return false;
  const seam = [6965.6,253203.2], hub = [7020,253206.1];
  west.splice(-14, 14, 6907.8,253209.5, 6924.5,253207, 6937,253205.3, 6951,253204, ...seam);
  east.splice(0, 4, ...seam, 6985.9,253203.2, ...hub, 7055.3,253212.8, 7063.2,253214.8,
    7074,253217.9, 7090,253223.3, 7106,253229.9, 7129.4,253240.9);
  north.splice(-2, 2, ...hub);
  south.splice(0, 2, ...hub, 7028,253233);
  return true;
}

// Route 31. A short end on the north-east got thrown away as a stub. Keep the
// seam beyond the lane. The A2 south approach meets a farm road at grade.
// Leave both narrow frontage roads in place.
function route31(tiles) {
  const west = road(tiles, '412,348', 2, 216, 206073.6,174141.1, 206404.6,174001.3);
  const mid = road(tiles, '412,347', 2, 216, 206404.6,174001.3, 206444.5,173989.2);
  const east = road(tiles, '413,347', 2, 216, 206444.5,173989.2, 207047.7,173753.2);
  const farm = road(tiles, '412,348', 3, 58, 206509.6,174139.2, 206455.4,174144.1);
  if (!west || !mid || !east || !farm || west.at(-8) !== 206345.5 || mid.length !== 4 || farm.length !== 4) return false;
  const a = [206405.7,174013], hub = [206431,174002.5], b = [206464.6,173980.9];
  west.splice(-6, 6, 206366.1,174022.2, 206383,174016, ...a);
  mid.splice(0, 4, ...a, ...hub, ...b);
  east.splice(0, 2, ...b, 206475.2,173975.5);
  const tie = [206486.8,174141.3];
  farm.splice(2, 0, ...tie);
  tiles.get('412,348').roads.push({ c: 2, fl: 0, w10: 158,
    pts: [...hub, 206439.9,174025.5, 206448.9,174047.5, 206471.2,174102.5, 206480.9,174126.5, ...tie] });
  return true;
}

// Some surveyed arms stop just short of the circulating lane, or share an
// old turn vertex that leaves a sub-6 m stub after cutting. Move the common
// vertex in the packs so rendering, vehicles and routes see the same junction.
// An approach can span two road tiles. Change a junction only as a whole.
function fitArms(tiles, specs) {
  const paths = specs.map(([key, c, w, x, z, X, Z]) => road(tiles, key, c, w, x, z, X, Z));
  if (paths.some((p, i) => !p || p.length !== specs[i][7] * 2)) return false;
  for (const [i, row] of specs.entries()) {
    const [first, count, ...points] = row.slice(8);
    paths[i].splice(2 * first, 2 * count, ...points);
  }
  return true;
}

function sideRoads(tiles) {
  // Each row identifies a tile, road class, width in dm, original endpoints
  // and vertex count, then the range (first, count) and new centre points.
  const a = [-30306,182495.2], sw = [-30330.5,182527.2];
  const b = [-24649,90940.3], c = [-7496.7,192940.5], d = [901.3,250922.2];
  const e = [67443.4,277604.3];
  return [
    // Route 26: the east and west roads met the SW arm behind the circle.
    fitArms(tiles, [
      ['-61,364',2,180, -29995.3,182017.3,-30305.1,182490.2, 2, 1,1, -30226,182371.2,-30289.5,182465.3,...a],
      ['-61,365',2,180, -30305.1,182490.2,-30318,182530.1, 2, 0,2, ...a,-30319.3,182518.2,...sw],
      ['-61,365',3,58, -30213.6,182479.6,-30315.7,182523, 2, 1,1, -30238,182488.2,-30271.9,182495.5,...a],
      ['-61,365',3,86, -30403.7,182494.7,-30313.3,182515.5, 2, 1,1, -30344,182493.6,...a],
      ['-61,365',3,65, -30315.7,182523,-30509.5,182605, 3, 0,1, ...sw,-30359,182545.2],
    ]),
    // Route 40, road 712 and Route 13: connect the two halves on the circle.
    fitArms(tiles, [
      ['-50,181',3,101, -24640,90958.9,-24480.6,90659.7, 8, 0,3, ...b,-24646.5,90904.5,-24642,90885.3],
      ['-50,182',3,101, -24683,91467.1,-24640,90958.9, 5, 4,1, -24652,91013.3,-24653.4,90975.5,...b],
    ]),
    fitArms(tiles, [
      ['-16,385',3,55, -7498.1,192923,-7506.2,192516, 6, 0,1, ...c,-7498.1,192903.5],
      ['-15,385',3,55, -7379,193004.8,-7498.1,192923, 3, 1,2, -7471.7,192951.5,...c],
      ['-15,385',4,52, -7472.1,193032,-7492.8,192940.1, 3, 1,2, -7489.2,192977,...c],
    ]),
    fitArms(tiles, [
      ['1,501',3,86, 897,250942.8,946.7,250528.9, 6, 0,1, ...d,906.1,250896.2],
      ['1,502',3,86, 732.7,251507.4,897,250942.8, 7, 6,1, 896.2,250948.6,...d],
    ]),
    // East of the bridge, two address lines share one two-way road to the fork.
    // A2 places the NE arm on the ring, not on the east road.
    fitArms(tiles, [
      ['134,555',1,82, 67425.3,277621.8,67454.7,277611.7, 2, 1,1, ...e],
      ['134,555',1,82, 67454.7,277611.7,67505,277612.3, 4, 0,3, ...e,67470.4,277608.2,67488.4,277608.9],
      ['134,555',1,80, 67511,277613.3,67299.3,277493.6, 21, 0,8, ...e],
      ['135,555',1,80, 67997.4,278008.2,67511,277613.3, 8, 7,1, 67505,277612.3],
      ['134,555',4,43, 67483.2,277609.7,67378.9,277510.2, 7, 0,3, ...e,67465.1,277588.5,67465.5,277582.8],
    ]),
  ];
}

export function fitRoundApproaches(tiles) {
  return { route13: route13(tiles), route31: route31(tiles), branches: sideRoads(tiles) };
}
