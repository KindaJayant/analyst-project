export function tickerFor(input: string) {
  const symbol = input.trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9-]{0,14}(\.[A-Z]{1,4})?$/.test(symbol)) throw Error("Invalid ticker");
  return symbol;
}

export function checkQuote(input: string, quote: {symbol?:string, regularMarketPrice?:number|null, currency?:string}) {
  if (tickerFor(input) !== quote.symbol || !Number.isFinite(quote.regularMarketPrice) || !quote.currency)
    throw Error("Missing or mismatched quote");
}

export function checkReport(data: Record<string,unknown> | null, issuer: string) {
  const keys = ["OVERVIEW","FINANCIALS","NEWS","COMPETITION","RISK","SUMMARY"];
  return !!data && data.company === issuer && typeof data.overallSentiment === "string" &&
    ["Bullish","Neutral","Bearish"].includes(data.overallSentiment) &&
    Array.isArray(data.sections) && data.sections.length === keys.length &&
    data.sections.every((s,i) => s?.icon === keys[i] && typeof s.title === "string" &&
      s.title.trim() && typeof s.content === "string" && s.content.trim());
}
