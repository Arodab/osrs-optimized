import snapshot from './market-snapshot.json' with { type: 'json' };
import { productionPrices } from './trade.js';

// Chisel cutting at 2,700 attempts/h. Semi-precious gems use the Wiki's 1–99 success curve.
const gems = [
  ['Opal', 1, 1625, 1609, 15, [3.8, 129, 251]],
  ['Jade', 13, 1627, 1611, 20, [5, 101, 246]],
  ['Red topaz', 16, 1629, 1613, 25, [6.3, 91, 241]],
  ['Sapphire', 20, 1623, 1607, 50],
  ['Emerald', 27, 1621, 1605, 67.5],
  ['Ruby', 34, 1619, 1603, 85],
  ['Diamond', 43, 1617, 1601, 107.5],
  ['Dragonstone', 55, 1631, 1615, 137.5],
  ['Onyx', 67, 6571, 6573, 167.5],
  ['Zenyte', 89, 19496, 19493, 200],
];

export const cuttingMethods = gems.map(([name, level, input, output, xp, crush]) => ({
  id: `gem:${name}`, name: `Cut ${name.toLowerCase()}`, group: 'gems', level, gem: { input, output, xp, crush },
}));

export function gemGrowth(method, skillLevel) {
  const { xp, crush } = method.gem;
  const level = Math.max(method.level, skillLevel ?? method.level);
  const success = crush ? Math.round(crush[1] + (crush[2] - crush[1]) * (level - 1) / 98) / 256 : 1;
  const expectedXp = xp * success + (crush?.[0] ?? 0) * (1 - success);
  return { success, expectedXp, rate: expectedXp * 2700 };
}

export function evaluateGem(method, skillLevel, quotes, trade, customSale) {
  const { input, output } = method.gem;
  const growth = gemGrowth(method, skillLevel);
  const prices = productionPrices(quotes, snapshot, { inputs: [[input, 1]], output, trade, customSale });
  const { purchaseGp, netSaleGp } = prices;
  const netPerXp = purchaseGp === null || netSaleGp === null ? null : (netSaleGp * growth.success - purchaseGp) / growth.expectedXp;
  return { ...growth, ...prices, netPerXp };
}
