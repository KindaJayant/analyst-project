import assert from 'node:assert/strict';
import {checkQuote, checkReport, tickerFor} from './src/lib/evidence.ts';
const quote = {symbol:"RELIANCE.NS",regularMarketPrice:100,currency:"INR"};
checkQuote("reliance.ns",quote);
assert.throws(()=>checkQuote("RPOWER.NS",quote));
assert.throws(()=>checkQuote("RELIANCE.NS",{...quote,regularMarketPrice:null}));
assert.throws(()=>tickerFor("Reliance Power"));
const issuer="Reliance Industries Limited";
const sections="OVERVIEW FINANCIALS NEWS COMPETITION RISK SUMMARY".split(" ").map(icon=>({icon,title:icon,content:"Fixture"}));
const report={company:issuer,overallSentiment:"Neutral",sections};
assert.ok(checkReport(report,issuer));
for (const override of [{company:"Reliance Power"},{overallSentiment:null},{sections:sections.slice(1)},{sections:Array(6).fill(sections[0])}])
  assert.ok(!checkReport({...report,...override},issuer));
