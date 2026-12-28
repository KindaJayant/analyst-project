import { tickerFor, checkQuote } from "@/lib/evidence";
import { NextResponse } from "next/server";
import type { FinancialData } from "@/types";

function formatIndianCurrency(num: number): string {
  if (num >= 10000000) {
    return (num / 10000000).toFixed(2) + " Cr";
  } else if (num >= 100000) {
    return (num / 100000).toFixed(2) + " L";
  }
  return num.toLocaleString();
}

type QuoteLike = {
  symbol?: string;
  longName?: string;
  shortName?: string;
  regularMarketPrice?: number | null;
  regularMarketChange?: number | null;
  regularMarketChangePercent?: number | null;
  currency?: string;
  marketCap?: number | null;
  trailingPE?: number | null;
  dividendYield?: number | null;
  fiftyTwoWeekHigh?: number | null;
  fiftyTwoWeekLow?: number | null;
  averageAnalystRating?: string | null;
};

export async function POST(request: Request) {
  try {
    const { ticker } = await request.json();
    const cleanTicker = tickerFor(ticker);
    const { default: YahooFinance } = await import("yahoo-finance2");
    const quote = await new YahooFinance().quote(cleanTicker) as QuoteLike;
    checkQuote(cleanTicker, quote);
    const isINR = quote.currency === "INR";
    const financialData: FinancialData = {
      ticker: cleanTicker,
      companyName: quote.longName || quote.shortName || cleanTicker,
      price: quote.regularMarketPrice ?? null,
      change: quote.regularMarketChange ?? null,
      changePercent: quote.regularMarketChangePercent ?? null,
      currency: quote.currency!,
      marketCap: quote.marketCap 
        ? (isINR ? formatIndianCurrency(quote.marketCap) : (quote.marketCap / 1e9).toFixed(2) + "B") 
        : null,
      peRatio: quote.trailingPE ?? null,
      dividendYield: quote.dividendYield ?? null,
      fiftyTwoWeekHigh: quote.fiftyTwoWeekHigh ?? null,
      fiftyTwoWeekLow: quote.fiftyTwoWeekLow ?? null,
      revenue: null,
      profitMargin: null,
      analystRating: quote.averageAnalystRating ?? null,
    };

    return NextResponse.json(financialData);
  } catch {
    return NextResponse.json({error:"A matching quote is unavailable."}, {status:502});
  }
}
