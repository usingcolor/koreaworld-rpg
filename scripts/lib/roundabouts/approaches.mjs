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

export function fitRoundApproaches(tiles) {
  return { route13: route13(tiles), route31: route31(tiles) };
}
