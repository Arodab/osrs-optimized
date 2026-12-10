import { describe, expect, it } from 'vitest';
import { readAmount } from './amounts.js';
import { catalog, evaluateMethod, maxXp, methodAccess } from './training.js';
import { defaultAgility } from './praygility.js';
import { afterTax, buyPrice, sellPrice } from './trade.js';
import { parseSnapshot, selectQuotes } from './quote-snapshot.js';
import { alternativeIncome, skillPreferences } from './preferences.js';

it('retains only requested items and usable quotes in a timestamped snapshot', () => {
  const fetchedAt = '2026-11-22T03:43:00.000Z';
  const data = { 229: { high: 4, low: 3, highTime: 1 }, 269: { high: -1, low: '2' }, 999999: { high: 3 } };
  expect(selectQuotes(data)).toEqual({ 229: { high: 4, low: 3 } });
  expect(parseSnapshot({ data, fetchedAt }, Date.parse(fetchedAt))).toEqual({ fetchedAt, data: { 229: { high: 4, low: 3 } } });
  expect(parseSnapshot({ data }, Date.parse(fetchedAt))).toBeNull();
});

describe('planner amounts', () => {
  it('reads XP shorthand and localized grouping, clipping values above the XP cap', () => {
    expect(readAmount('750k', 'en', 'xp')).toBe(750000);
    expect(readAmount('2.5M', 'en', 'xp')).toBe(2500000);
    expect(readAmount('2,5m', 'pt-BR', 'xp')).toBe(2500000);
    expect(readAmount('5.000.000', 'pt-BR', 'xp')).toBe(5000000);
    expect(readAmount('250M', 'en', 'xp')).toBe(maxXp);
    expect(readAmount('201,111,000', 'en', 'xp')).toBe(maxXp);
    expect(readAmount('1.5', 'en', 'xp')).toBeNaN();
  });

  it('keeps unsuffixed income in millions and accepts signed GP per XP', () => {
    expect(readAmount('750K', 'en', 'income')).toBe(.75);
    expect(readAmount('2.5m', 'en', 'income')).toBe(2.5);
    expect(readAmount('2,5', 'pt-BR', 'income')).toBe(2.5);
    expect(readAmount('-3,25', 'pt-BR', 'signed')).toBe(-3.25);
    expect(readAmount('+2.5', 'en', 'signed')).toBe(2.5);
  });

  it('uses a shared income while keeping individual skill preferences', () => {
    const book = { farming: { bottomlessBucket: true } };
    expect(alternativeIncome(book)).toBe(1.3);
    book.alternativeIncome = readAmount('750k', 'en', 'income');
    expect(skillPreferences(book, 'farming').bottomlessBucket).toBe(true);
    skillPreferences(book, 'herblore');
    expect(alternativeIncome(book)).toBe(.75);
    expect(alternativeIncome({ alternativeIncome: 0 })).toBe(1.3);
  });
});

describe('Praygility opportunity cost', () => {
  const praygility = catalog('prayer', []).find(({ recipeName }) => recipeName === 'praygility');
  const settings = [50000000, 200000000, .4];
  const plan = { remaining: 150000000, gp: .4, valid: true };
  const evaluate = (agility, override) => evaluateMethod(praygility, 'prayer', settings, null, { ...plan, agility }, override);

  it('keeps the original estimate at 62k versus 65k and applies the alternative rate to training time only', () => {
    const prif = evaluate(defaultAgility);
    const ardy = evaluate({ ...defaultAgility, alternative: 70000 });
    const sepulchre = evaluate({ ...defaultAgility, alternative: 100000 });
    expect(prif.rate).toBe(4277800);
    expect(prif.practice).toBe(35.1);
    expect(ardy.rate).toBeCloseTo(1727573.08);
    expect(sepulchre.rate).toBeCloseTo(519570.85);
    expect(sepulchre.practice).toBeGreaterThan(ardy.practice);
    expect(sepulchre.gpHours).toBe(prif.gpHours);
    expect(sepulchre.balance).toBe(prif.balance);
  });

  it('uses adjusted training time with edited rates and preserves GP cost when Agility fully offsets training', () => {
    const override = evaluate({ combined: 0, alternative: 70000 }, 6500000);
    const noExtraTime = evaluate({ combined: 65000, alternative: 65000 });
    expect(override.rate).toBe(300000);
    expect(noExtraTime.rate).toBe(Infinity);
    expect(noExtraTime.practice).toBe(0);
    expect(noExtraTime.combined).toBeCloseTo(noExtraTime.gpHours);
  });
});

describe('method comparisons', () => {
  const settings = [5000000, 13000000, 1.3];
  const plan = { remaining: 8000000, gp: 1.3, valid: true };

  it('changes training time while preserving the GP estimate when a method rate is overridden', () => {
    const door = catalog('cons', []).find(({ recipeName }) => recipeName === 'oak door');
    const original = evaluateMethod(door, 'cons', settings, null, plan);
    const edited = evaluateMethod(door, 'cons', settings, null, plan, 1000000);
    expect(edited.practice).toBe(8);
    expect(edited.combined).toBeCloseTo(original.combined - 8);
    expect(edited.balance).toBe(original.balance);
  });

  it('uses the displayed per-plank price and servant fee to compute GP/XP for Construction', () => {
    const door = catalog('cons', []).find(({ recipeName }) => recipeName === 'oak door');
    const quotes = { 8778: { high: 500, low: 450 } };
    const result = evaluateMethod(door, 'cons', settings, quotes, { ...plan, trade: { buy: 'slow', sell: 'instant' } });
    expect(result.prices.buy).toEqual([{ id: 8778, quantity: 10, unitGp: 450, fallback: false }]);
    expect(result.prices.sell).toEqual([]);
    expect(result.prices.fee).toBe(624);
    expect(result.netPerXp).toBeCloseTo(-(10 * 450 + 624) / 600);
  });

  it('prices a repair kit using per-item sale quotes, batch yield and tax', () => {
    const [kits] = catalog('cons', [{ name: 'Repair kit', group: 'kits', tier: 0, quantity: 2, xp: 43.5, rate: 52200 }])
      .filter(({ boat }) => boat);
    const quotes = { 960: { high: 100 }, 4819: { high: 5 }, 1941: { high: 20 }, 31964: { low: 105 } };
    const result = evaluateMethod(kits, 'cons', settings, quotes, plan);
    expect(result.prices.buy.map(({ quantity, unitGp }) => [quantity, unitGp])).toEqual([[2, 100], [10, 5], [5, 20]]);
    expect(result.prices.sell).toMatchObject([{ id: 31964, quantity: 2, unitGp: 105 }]);
    expect(result.netPerXp).toBeCloseTo((2 * 103 - 350) / 43.5);
  });

  it('uses a custom GP/XP value for net cost and adjusted time', () => {
    const method = { name: 'Custom', rate: 1000000, balancePerXp: -2, custom: true };
    const result = evaluateMethod(method, 'cons', settings, null, plan);
    expect(result.balance).toBe(-16);
    expect(result.combined).toBeCloseTo(8 + 16 / 1.3);
  });

  it('keeps fossils out of regular Prayer results and prices new potions before refresh', () => {
    expect(catalog('prayer', []).every(({ name }) => !name.includes('fossil'))).toBe(true);
    const potion = catalog('herblore', []).find(({ name }) => name === 'Stamina');
    expect(potion.level).toBe(77);
    expect(potion.rate).toBe(280500);
    expect(Number.isFinite(potion.balancePerXp)).toBe(true);
  });

  it('prices Super combat as one 4-dose potion and two empty vials at level 90', () => {
    const potion = catalog('herblore', []).find(({ name }) => name === 'Super combat potion');
    expect(potion.rate).toBe(315000);
    expect(methodAccess(potion, 89)).toBe('locked');
    expect(methodAccess(potion, 90)).toBe('unlocked');
    const quotes = { 2436: { high: 1427 }, 2440: { high: 3050 }, 2442: { high: 3342 }, 269: { high: 3497 },
      12695: { low: 11000 }, 229: { low: 3 } };
    expect(evaluateMethod(potion, 'herblore', settings, quotes, plan).netPerXp).toBeCloseTo(-530 / 150);
    const goggles = { ...plan, herbloreGear: { amulet: true, goggles: true } };
    expect(evaluateMethod(potion, 'herblore', settings, quotes, goggles).netPerXp).toBeCloseTo((-530 + 349.7) / 150);
  });

  it('applies the charged amulet and goggles independently before and after a price refresh', () => {
    const potion = catalog('herblore', []).find(({ recipeName }) => recipeName === 'Prayer');
    const quotes = { 99: { high: 5500 }, 231: { high: 1000 }, 2434: { low: 8000 }, 21163: { high: 1800 } };
    const evaluate = (amulet, goggles, source = quotes) => evaluateMethod(potion, 'herblore', settings, source,
      { ...plan, herbloreGear: { amulet, goggles } });
    const unequipped = evaluate(false, false);
    expect(unequipped.netPerXp).toBeCloseTo((7840 * .75 - 6500) / 87.5);
    const withBoth = evaluate(true, true);
    expect(withBoth.netPerXp).toBeCloseTo((7840 * .7875 - 6400 - 27) / 87.5);
    expect(evaluate(false, true).netPerXp - unequipped.netPerXp).toBeCloseTo(100 / 87.5);
    expect(evaluate(true, false).netPerXp - unequipped.netPerXp).toBeCloseTo((7840 * .0375 - 27) / 87.5);
    expect(withBoth.rate).toBe(unequipped.rate);
    for (const method of catalog('herblore', [])) {
      const result = evaluateMethod(method, 'herblore', settings, null,
        { ...plan, trade: { buy: 'slow', sell: 'slow' }, herbloreGear: { amulet: true, goggles: true } });
      expect(Number.isFinite(result.netPerXp)).toBe(true);
    }
  });

  it('applies the goggles to all four dose-scaled ingredients and skips unsupported secondaries', () => {
    const methods = catalog('herblore', []);
    const evaluate = (name, goggles) => evaluateMethod(methods.find(({ recipeName }) => recipeName === name), 'herblore',
      settings, null, { ...plan, herbloreGear: { amulet: false, goggles } }).netPerXp;
    expect(evaluate('Stamina', true) - evaluate('Stamina', false)).toBeCloseTo(4 * .1 * 271 / 102);
    expect(evaluate('Arma brew', true)).toBe(evaluate('Arma brew', false));
  });

  it('keeps one row for each GE recipe and uses an untaxed manual sale price when supplied', () => {
    const crafting = catalog('craft', []);
    expect(crafting).toHaveLength(16);
    const [redBody] = crafting.filter(({ name }) => name === "Red d'hide bodies");
    const quotes = { 2507: { high: 2000, low: 1800 }, 2501: { high: 8500, low: 8000 } };
    expect(crafting.filter(({ name }) => name === redBody.name)).toHaveLength(1);
    const instant = evaluateMethod(redBody, 'craft', settings, quotes, plan);
    expect(instant.crafting).toMatchObject({ purchaseGp: 6000, saleGp: 8000 });
    expect(instant.netPerXp).toBeCloseTo(1840 / 234);
    const slow = { ...plan, trade: { buy: 'slow', sell: 'slow' } };
    const manual = evaluateMethod(redBody, 'craft', settings, quotes, slow, undefined, 8000);
    expect(manual.crafting).toMatchObject({ purchaseGp: 5400, saleGp: 8000, netSaleGp: 8000 });
    expect(manual.netPerXp).toBeCloseTo(2600 / 234);
    expect(evaluateMethod(redBody, 'craft', settings, quotes, slow, undefined, 0).netPerXp).toBeCloseTo(-5400 / 234);
  });

  it('includes precious and semi-precious gems and scales crushing with Crafting level', () => {
    const crafting = catalog('craft', []);
    const opal = crafting.find(({ name }) => name === 'Cut opal');
    const zenyte = crafting.find(({ name }) => name === 'Cut zenyte');
    const low = evaluateMethod(opal, 'craft', settings, null, { ...plan, skillLevel: 1 });
    const high = evaluateMethod(opal, 'craft', settings, null, { ...plan, skillLevel: 99 });
    expect(low.rate).toBeLessThan(high.rate);
    expect(Number.isFinite(low.netPerXp)).toBe(true);
    expect(zenyte.rate).toBe(540000);
    expect(methodAccess(zenyte, 88)).toBe('locked');
  });

  it('has prices for all built-in Crafting methods before a refresh', () => {
    const crafting = catalog('craft', []);
    expect(crafting.filter(({ group }) => group === 'gems')).toHaveLength(10);
    for (const method of crafting) {
      const result = evaluateMethod(method, 'craft', settings, null, plan);
      expect(result.crafting.purchaseGp).toBeGreaterThan(0);
      expect(result.crafting.saleGp).toBeGreaterThan(0);
      expect(Number.isFinite(result.netPerXp)).toBe(true);
    }
  });

  it('shows the full gem sell quote while GP/XP accounts for tax and crushing', () => {
    const opal = catalog('craft', []).find(({ id }) => id === 'gem:Opal');
    const quotes = { 1625: { high: 75, low: 65 }, 1609: { high: 220, low: 200 } };
    const lowLevel = { ...plan, skillLevel: 1, trade: { buy: 'slow', sell: 'instant' } };
    const result = evaluateMethod(opal, 'craft', settings, quotes, lowLevel);
    const success = 129 / 256;
    expect(result.crafting).toMatchObject({ purchaseGp: 65, saleGp: 200, netSaleGp: 196, wikiPriced: true });
    expect(result.netPerXp).toBeCloseTo((196 * success - 65) / (15 * success + 3.8 * (1 - success)));
    const partial = evaluateMethod(opal, 'craft', settings, { 1609: quotes[1609] }, lowLevel);
    expect(partial.crafting).toMatchObject({ purchaseGp: 60, saleGp: 200, wikiPriced: false });
  });

  it('includes the four tree groups and recalculates protection with the selected option', () => {
    const trees = catalog('farming', []);
    expect(trees).toHaveLength(23);
    expect(new Set(trees.map(({ group }) => group)).size).toBe(4);
    const apple = trees.find(({ name }) => name === 'Apple');
    const quotes = { 5496: { high: 10 }, 5986: { high: 8 }, 6034: { high: 50 }, 21483: { high: 100 } };
    const estimate = (protection) => evaluateMethod(apple, 'farming', settings, quotes, { ...plan, protection }).treeEstimate;
    expect(estimate('payment')).toMatchObject({ survival: 1, protectionCost: 72, wikiPriced: true });
    expect(estimate('super').survival).toBeCloseTo(.881);
    expect(estimate('ultra').survival).toBeCloseTo(.939);
    expect(estimate('ultra').protectionCost).toBe(100);
  });

  it('halves only the compost cost when the bottomless bucket is enabled', () => {
    const apple = catalog('farming', []).find(({ name }) => name === 'Apple');
    const quotes = { 5496: { high: 10 }, 5986: { high: 8 }, 6034: { high: 51 }, 21483: { high: 101 } };
    const estimate = (protection, bottomlessBucket) => evaluateMethod(apple, 'farming', settings, quotes,
      { ...plan, protection, bottomlessBucket }).treeEstimate;
    for (const mode of ['super', 'ultra']) {
      const regular = estimate(mode, false);
      const bottomless = estimate(mode, true);
      expect(bottomless.protectionCost).toBe(regular.protectionCost / 2);
      expect(bottomless.buy[1]).toMatchObject({ quantity: .5, unitGp: regular.protectionCost });
      expect(bottomless.materials).toBeCloseTo(regular.materials - bottomless.protectionCost);
      expect(bottomless.netPerXp).toBeCloseTo(regular.netPerXp + bottomless.protectionCost / regular.xp);
      expect(bottomless.rate).toBe(regular.rate);
      expect(bottomless.survival).toBe(regular.survival);
    }
    expect(estimate('payment', true)).toEqual(estimate('payment', false));
  });
});

it('uses each trade side independently and applies the rounded GE seller tax with exemptions', () => {
  const quotes = { 1: { low: 149, high: 200 } };
  const slowSell = { buy: 'instant', sell: 'slow' };
  const slowBuy = { buy: 'slow', sell: 'instant' };
  expect([buyPrice(quotes, 1, slowSell), sellPrice(quotes, 1, slowSell)]).toEqual([200, 200]);
  expect([buyPrice(quotes, 1, slowBuy), sellPrice(quotes, 1, slowBuy)]).toEqual([149, 149]);
  expect(afterTax(149, 1)).toBe(147);
  expect(afterTax(149, 3008)).toBe(149);
  expect(afterTax(500000000, 1)).toBe(495000000);
});
