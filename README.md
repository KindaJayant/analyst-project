# ResearchAgent

Enter an exchange ticker such as RELIANCE.NS. The server checks the symbol, price and currency returned by Yahoo Finance before calling the model. The agent can request news and web results. The stream delivers a report only when the issuer name matches the quote and all six sections and a sentiment are present.

A previous fallback could mix similarly named firms and supply sample prices during outages. The new workflow stops instead. This verifies identity at the quote and report boundaries. It cannot verify every news match, claim or timestamp. Quotes may be delayed. Educational use only.

## Local setup

Use Node 24 and npm ci. Set GEMINI_API_KEY (preferred) or OPENROUTER_API_KEY (only used without Gemini credentials) in .env.local, run npm run dev and open http://localhost:3000. Requests can incur provider charges. Do not submit sensitive information.

Run node evidence.test.mjs for offline fixtures covering issuer confusion, missing prices, malformed tickers and incomplete reports. Run npm run build before deploying. For a manual failure test, start without provider keys and verify the report page shows an error without sentiment.

## Provider configuration

The default model is Gemini 3.1 Flash-Lite. Override GEMINI_MODEL or OPENROUTER_MODEL on the server when changing providers. Verify both a matching quote and the six-section response before counting a run as successful. An HTTP 200 can still contain a terminal error event.
