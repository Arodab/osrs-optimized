export const defaultTrade = { buy: 'instant', sell: 'instant' };

function price(quotes, id, side) {
  const amount = quotes?.[id]?.[side];
  return Number.isSafeInteger(amount) && amount > 0 ? amount : null;
}

export function buyPrice(quotes, id, trade = defaultTrade) {
  return price(quotes, id, trade.buy === 'slow' ? 'low' : 'high');
}

export function sellPrice(quotes, id, trade = defaultTrade) {
  return price(quotes, id, trade.sell === 'slow' ? 'high' : 'low');
}

export function afterTax(amount, id) {
  // Energy potion(4) is the only tax-exempt output among the priced recipes.
  return id === 3008 ? amount : amount - Math.min(Math.floor(amount / 50), 5000000);
}

export function productionPrices(quotes, fallback, { inputs, output, trade, customSale, yieldPerAttempt = 1 }) {
  const prices = tradeBreakdown(quotes, fallback, { inputs, outputs: [[output, yieldPerAttempt]], trade, customSale });
  const saleGp = prices.sell[0].unitGp;
  return { ...prices, purchaseGp: prices.materials, saleGp,
    netSaleGp: saleGp === null ? null : customSale ?? afterTax(saleGp, output) };
}

export function tradeBreakdown(quotes, fallback, { inputs, outputs = [], fee = 0, trade, customSale }) {
  const priced = (items, lookup, manual) => items.map(([id, quantity]) => {
    const current = manual ?? lookup(quotes, id, trade);
    return { id, quantity, unitGp: current ?? lookup(fallback, id, trade), fallback: current === null };
  });
  const buy = priced(inputs, buyPrice);
  const sell = priced(outputs, sellPrice, customSale);
  const sum = (lines, net = false) => lines.some(({ unitGp }) => unitGp === null) ? null
    : lines.reduce((total, { id, quantity, unitGp }) => total + quantity * (net && customSale == null ? afterTax(unitGp, id) : unitGp), 0);
  const cost = sum(buy);
  return { buy, sell, fee, materials: cost === null ? null : cost + fee,
    grossSale: sum(sell), value: sum(sell, true), wikiPriced: [...buy, ...sell].every((item) => !item.fallback) };
}
