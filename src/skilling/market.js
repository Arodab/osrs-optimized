import { afterTax, buyPrice, materialCost, productionPrices, sellPrice } from './trade.js';
import currentQuotes from './market-snapshot.json' with { type: 'json' };

export const defaultHerbloreGear = { amulet: true, goggles: false };
const chemistryAmulet = 21163;
const bonusDoseChance = .15;
const potion = (xp, base, secondary, output, gogglesEligible = true) => ({
  xp, inputs: [[base, 1], [secondary, 1]], output: [output, .75], amuletEligible: true,
  savedIngredient: gogglesEligible ? secondary : undefined,
});

export const additionalPotions = {
  Attack: { level: 3, ...potion(25, 91, 221, 2428) },
  Strength: { level: 12, ...potion(50, 95, 225, 113) },
  Restore: { level: 22, ...potion(62.5, 97, 223, 2430) },
  Energy: { level: 26, ...potion(67.5, 97, 1975, 3008) },
  'Super attack': { level: 45, ...potion(100, 101, 221, 2436) },
  'Super energy': { level: 52, ...potion(117.5, 103, 2970, 3016) },
  'Super strength': { level: 55, ...potion(125, 105, 225, 2440) },
  'Super defence': { level: 66, ...potion(150, 107, 239, 2442) },
  Antifire: { level: 69, ...potion(157.5, 2483, 241, 2452) },
  Stamina: { level: 77, xp: 102, mixesPerHour: 2750, inputs: [[3016, 1], [12640, 4]], output: [12625, 1], savedIngredient: 12640 },
  'Super antifire': { level: 92, xp: 130, inputs: [[2452, 1], [21975, 1]], output: [21978, 1], savedIngredient: 21975 },
  'Super combat': { level: 90, xp: 150, mixesPerHour: 2100, inputs: [[2436, 1], [2440, 1], [2442, 1], [269, 1]],
    output: [12695, 1], savedIngredient: 269, byproducts: [[229, 2]] },
};

// Potion quotes from the site's Dec 9, 2026 shared snapshot, plus the Wiki guide
// price for recharging until the first shared snapshot includes the amulet.
const potionQuotes = {
  ...currentQuotes,
  91: { high: 483, low: 480 }, 221: { high: 4, low: 3 }, 2428: { high: 14, low: 12 },
  95: { high: 469, low: 467 }, 225: { high: 197, low: 192 }, 113: { high: 113, low: 100 },
  97: { high: 539, low: 520 }, 223: { high: 144, low: 141 }, 2430: { high: 32, low: 30 },
  1975: { high: 47, low: 54 }, 3008: { high: 139, low: 112 }, 101: { high: 1558, low: 1521 },
  2436: { high: 1694, low: 1691 }, 103: { high: 2129, low: 2118 }, 2970: { high: 138, low: 136 },
  3016: { high: 2470, low: 2452 }, 105: { high: 2489, low: 2400 }, 2440: { high: 2847, low: 2835 },
  107: { high: 2294, low: 2249 }, 239: { high: 728, low: 707 }, 2442: { high: 3165, low: 3160 },
  2483: { high: 1590, low: 1538 }, 241: { high: 66, low: 61 }, 2452: { high: 735, low: 699 },
  12640: { high: 271, low: 260 }, 12625: { high: 2749, low: 2646 }, 21975: { high: 19995, low: 19665 },
  21978: { high: 19200, low: 18500 }, 3004: { high: 6850, low: 6843 }, 3024: { high: 8549, low: 8348 },
  109: { high: 1597, low: 1567 }, 245: { high: 998, low: 990 }, 2444: { high: 2178, low: 2118 },
  3002: { high: 2161, low: 2127 }, 6693: { high: 3449, low: 3427 }, 6685: { high: 5484, low: 5337 },
  31668: { high: 3158, low: 3153 }, 31710: { high: 1194, low: 1190 }, 31650: { high: 1369, low: 1322 },
  11994: { high: 125, low: 112 }, 22209: { high: 18007, low: 17962 }, 27272: { high: 1980, low: 1895 },
  27202: { high: 2049, low: 2000 }, 3138: { high: 46, low: 44 }, 3040: { high: 112, low: 111 },
  99: { high: 5324, low: 5323 }, 231: { high: 806, low: 805 }, 2434: { high: 8048, low: 7889 },
  30100: { high: 8706, low: 8343 }, 29993: { high: 33442, low: 32543 }, 30125: { high: 50000, low: 49000 },
  30137: { high: 40000, low: 39300 },
  [chemistryAmulet]: { high: 1649, low: 1649 },
};

export default (() => {
  // Plank, nails, quantities per kit batch, and tradeable outputs by wood tier.
  const wood = [
    [960, 4819, 2, 10, 31964, 32041],
    [8778, 4820, 2, 10, 31967, 32044],
    [8780, 1539, 2, 10, 31970, 32047],
    [8782, 4822, 2, 10, 31973, 32050],
    [31432, 4823, 2, 10, 31976, 32053],
    [31435, 4824, 1, 10, 31979, 32056],
    [31438, 31406, 1, 5, 31982, 32059],
  ];
  const construction = {
    'oak door': { xp: 60, inputs: [[8778, 1]], fee: 60 * 1.04 },
    'mahog tables': { xp: 140, inputs: [[8782, 1]], fee: 140 * .37 },
    benches: { xp: 140, inputs: [[8782, 1]], fee: 140 * .37 },
    'mahog homes': { xp: 385, inputs: [[8782, 1], [2353, .5 / 12.7]] },
  };
  const crafting = {
    green: { xp: 186, inputs: [[1745, 3]], output: [1135, 1] },
    blue: { xp: 210, inputs: [[2505, 3]], output: [2499, 1] },
    red: { xp: 234, inputs: [[2507, 3]], output: [2501, 1] },
    black: { xp: 258, inputs: [[2509, 3]], output: [2503, 1] },
    'air bstaff': { xp: 137.5, inputs: [[573, 1], [1391, 1]], output: [1397, 1] },
    'fire bstaff': { xp: 125, inputs: [[569, 1], [1391, 1]], output: [1393, 1] },
  };
  const prayer = {
    Dragon: { xp: 504, inputs: [[536, 1]] },
    Hydra: { xp: 770, inputs: [[22786, 1]] },
    Dagganoth: { xp: 875, inputs: [[6729, 1]] },
    Superior: { xp: 1050, inputs: [[22124, 1]] },
    praygility: { xp: 585, inputs: [[25772, 3], [21880, 1], [566, 1]] },
  };
  const herblore = {
    ...additionalPotions,
    'Super restore': potion(142.5, 3004, 223, 3024),
    Ranging: potion(162.5, 109, 245, 2444),
    'Sara brew': potion(180, 3002, 6693, 6685),
    'Arma brew': potion(205, 31668, 31710, 31650, false),
    'Ext. Super antifire': { xp: 160, inputs: [[21978, 1], [11994, 4]], output: [22209, 1], savedIngredient: 11994 },
    Remedy: potion(200, 109, 27272, 27202),
    Magic: potion(172.5, 2483, 3138, 3040),
    Prayer: potion(87.5, 99, 231, 2434),
    'Prayer regen': potion(132, 30100, 29993, 30125),
    Goading: potion(132, 97, 29993, 30137),
  };
  // Keep the spreadsheet's non-rune revenue and costs fixed when repricing output.
  const runecraft = {
    blood: [565, 1550, 331, 903000],
    soul: [566, 1550, 287, 711800],
    'solo muds': [4698, 11000, 115, 2024000],
    Nats: [561, 8500, 170, 4577800],
  };
  const flipping = { 'Super restore': [3026, 3024], 'Sara brew': [6687, 6685], Prayer: [139, 2434] };
  const recipes = { cons: construction, craft: crafting, prayer, herblore };
  const fossilSupplies = [[21543, 1], [21545, 1]];
  const itemIds = [
    ...Object.values(recipes).flatMap((group) => Object.values(group).flatMap(({ inputs, output, byproducts = [] }) =>
      [...inputs, ...(output ? [output] : []), ...byproducts].map(([id]) => id))),
    ...wood.flatMap(([plank, nails, , , kit, hull]) => [plank, nails, kit, hull]), 1941,
    ...Object.values(runecraft).map(([id]) => id), ...Object.values(flipping).flat(),
    ...fossilSupplies.map(([id]) => id), chemistryAmulet,
  ];

  function recipeValue(quotes, { inputs, output, byproducts = [], fee = 0 }, trade) {
    const cost = materialCost(quotes, inputs, trade);
    if (cost === null) return null;
    const materials = cost + fee;
    let value = 0;
    for (const [id, quantity] of output ? [output, ...byproducts] : byproducts) {
      const sale = sellPrice(quotes, id, trade);
      if (sale === null) return null;
      value += quantity * afterTax(sale, id);
    }
    return { materials, value };
  }

  function balancePerXp(quotes, sheet, name, rate, trade) {
    if (!quotes) return null;
    if (sheet === 'rc') {
      if (!Object.hasOwn(runecraft, name)) return null;
      const [id, quantity, basePrice, baseProfit] = runecraft[name];
      const sale = sellPrice(quotes, id, trade);
      return sale === null ? null : (baseProfit + quantity * (afterTax(sale, id) - basePrice)) / rate;
    }
    const items = recipes[sheet];
    if (!items || !Object.hasOwn(items, name)) return null;
    const recipe = items[name];
    const totals = recipeValue(quotes, recipe, trade);
    return totals === null ? null : (totals.value - totals.materials) / recipe.xp;
  }

  function craftingPrices(quotes, name, trade, customSale) {
    const { inputs, output: [output], xp } = crafting[name];
    const prices = productionPrices(quotes, currentQuotes, { inputs, output, trade, customSale });
    const { purchaseGp, netSaleGp } = prices;
    return { ...prices, netPerXp: purchaseGp === null || netSaleGp === null ? null : (netSaleGp - purchaseGp) / xp };
  }

  function herbloreEstimate(quotes, name, trade, gear = defaultHerbloreGear) {
    const recipe = herblore[name];
    const amulet = gear.amulet && recipe.amuletEligible;
    const inputs = gear.goggles && recipe.savedIngredient
      ? recipe.inputs.map(([id, amount]) => [id, id === recipe.savedIngredient ? amount * .9 : amount])
      : recipe.inputs;
    const [id, quantity] = recipe.output;
    const equipped = {
      ...recipe, inputs,
      output: [id, amulet ? quantity + bonusDoseChance / 4 : quantity],
    };
    const rechargeQuote = amulet ? buyPrice(quotes, chemistryAmulet, trade) : 0;
    const live = quotes && recipeValue(quotes, equipped, trade);
    const estimate = live ?? recipeValue(potionQuotes, equipped, trade);
    const recharge = (rechargeQuote ?? buyPrice(potionQuotes, chemistryAmulet, trade)) * bonusDoseChance / 10;
    return { netPerXp: estimate ? (estimate.value - estimate.materials - recharge) / recipe.xp : null,
      wikiPriced: Boolean(live && rechargeQuote !== null) };
  }

  function boatValue(quotes, group, tier, quantity, trade) {
    if (!quotes) return null;
    const [plank, nails, planksUsed, nailsUsed, kit, hull] = wood[tier];
    const recipe = group === 'kits'
      ? { inputs: [[plank, planksUsed], [nails, nailsUsed], [1941, 5]], output: [kit, quantity] }
      : { inputs: [[plank, 5]], output: [hull, 1] };
    return recipeValue(quotes, recipe, trade);
  }

  function flip(quotes, name, trade) {
    if (!quotes || !Object.hasOwn(flipping, name)) return null;
    const [three, four] = flipping[name];
    const buy3 = buyPrice(quotes, three, trade);
    const sell3 = sellPrice(quotes, three, trade);
    const buy4 = buyPrice(quotes, four, trade);
    const sell4 = sellPrice(quotes, four, trade);
    if ([buy3, sell3, buy4, sell4].includes(null)) return null;
    return [buy3, sell3, buy4, sell4, 3 * afterTax(sell4, four) - 4 * buy3];
  }

  function fossilSupplyPair(quotes, trade) {
    return materialCost(quotes, fossilSupplies, trade) ?? 188;
  }

  return { balancePerXp, craftingPrices, herbloreEstimate, boatValue, flip, fossilSupplyPair, itemIds };
})();
