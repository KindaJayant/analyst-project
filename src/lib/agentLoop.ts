import {checkReport,tickerFor} from "./evidence";
import { callGemini } from "@/lib/gemini";
import { getToolDescriptionsForPrompt, callTool } from "@/lib/tools";
import {
  AgentStep,
  AgentMessage,
  ToolCall,
  ToolName,
  ResearchReport,
  ReportSection,
  FinancialData,
} from "@/types";

const MAX_STEPS = 8;
const VALID_TOOLS: ToolName[] = ["search", "financials", "news"];

function createSystemPrompt(company: string): string {
  const tools = getToolDescriptionsForPrompt();
  return `You are a professional autonomous research analyst. Your objective is to research "${company}" and produce a structured, high-fidelity investment brief.

## Tools
${tools}

## Protocol
1. Initialize research plan (4-6 steps).
2. Execute tool calls sequentially.
3. Observe results and verify data integrity.
4. Reflect on findings; retry with alternate queries if results are insufficient.
5. Finalize synthesis into a structured report.

## Critical Instructions
- Response must be VALID JSON only. No explanations, no markdown outside JSON.
- If a tool returns no data, adjust parameters and retry.
- For Indian assets, prioritize NSE/BSE data (use .NS or .BO suffixes).
- Use professional financial terminology. No emojis or informal language.
- BE OPINIONATED: Do not default to "Neutral" if the data shows extreme distress, high debt, or poor growth. Provide a realistic sentiment (Bearish/Bullish) based on data.
- FORMATTING: Every report section content MUST be written as a bulleted list of 4-6 distinct analytical points. 
- Ensure all figures are attributed to tools and not hallucinated.

## Operational JSON Formats

Research Plan:
{"action":"plan","plan":["step 1","step 2",...]}

Tool Execution:
{"action":"tool_call","tool":"search|financials|news","args":{"param":"value"},"reasoning":"professional justification"}

Assessment:
{"action":"reflect","assessment":"analytical assessment","needsRetry":true|false,"retryStrategy":"alternative approach if needed"}

Synthesis:
{"action":"synthesize"}`;
}

const SYNTHESIS_PROMPT = `Generate a formal investment report based on the gathered data.
Respond with ONLY valid JSON in this exact structure:
{
  "company": "Official Company Name",
  "overallSentiment": "Bullish" | "Neutral" | "Bearish",
  "sections": [
    {"title": "Company Overview", "icon": "OVERVIEW", "content": "- Business description and scale...\\n- Core industry position...\\n- Strategic focus..."},
    {"title": "Financial Snapshot", "icon": "FINANCIALS", "content": "- Price and valuation context...\\n- Revenue/Profitability trends...\\n- Balance sheet health (debt/cash)..."},
    {"title": "Recent News & Developments", "icon": "NEWS", "content": "- Key event 1 (date)...\\n- Key event 2 (date)..."},
    {"title": "Competitive Landscape", "icon": "COMPETITION", "content": "- Market share vs peers...\\n- Peer 1 comparison...\\n- Peer 2 comparison..."},
    {"title": "Risk Factors", "icon": "RISK", "content": "- Primary risk 1...\\n- Primary risk 2...\\n- Primary risk 3..."},
    {"title": "Investment Summary", "icon": "SUMMARY", "content": "- Consolidated Bull case...\\n- Consolidated Bear case...\\n- Final investment verdict..."}
  ]
}

CRITICAL FORMATTING:
1. Use ONLY bullet points prefixed with "- " for content.
2. DO NOT use newlines inside a single bullet point.
3. Use exactly one bullet point per line.
4. If a company is in distress (high debt, negative growth, regulatory issues), the sentiment MUST be BEARISH. Do not be overly neutral.
No preamble, no code fences. Only the JSON object.`;

function parseJSON(text: string): Record<string, unknown> | null {
  try {
    const cleaned = text.trim();
    // Try extraction if code fences exist
    const jsonMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/);
    const toParse = jsonMatch ? jsonMatch[1].trim() : cleaned.match(/\{[\s\S]*\}/)?.[0] || cleaned;
    return JSON.parse(toParse);
  } catch {
    return null;
  }
}

export async function* runAgentLoop(
  company: string,
  baseUrl?: string
): AsyncGenerator<AgentMessage> {
  let stepId = 0;
  let verified = "";
  const conversationHistory: { role: "user" | "model"; text: string }[] = [];
  const systemPrompt = createSystemPrompt(company);

  const emitStep = (
    type: AgentStep["type"],
    content: string,
    extra?: Partial<AgentStep>
  ): AgentMessage => {
    stepId++;
    return {
      type: "step",
      step: {
        id: stepId,
        type,
        content,
        timestamp: Date.now(),
        ...extra,
      },
    };
  };

  try {
    yield emitStep("plan", `Initializing research pipeline for ${company}...`);

    const ticker = tickerFor(company);
    const snapshot = await callTool("financials", {ticker}, baseUrl);
    const quote = snapshot.data as FinancialData | null;
    if (!snapshot.success || !quote || quote.ticker !== ticker || !quote.companyName || !Number.isFinite(quote.price))
      throw Error("No verified quote");
    verified = quote.companyName + " (" + ticker + ") · " + quote.currency + " " + quote.price + " · Yahoo Finance, possibly delayed.";
    yield emitStep("tool_result", "Matched " + ticker + " to " + quote.companyName, {toolResult:snapshot});
    const initialPrompt = `RESEARCH CONTEXT: The user wants a professional investment brief for "${company}".
Use only this issuer and quote: ${JSON.stringify(quote)}.
Begin with the highest-confidence next action immediately. Prefer gathering ticker, financials, and news efficiently before synthesis.`;

    conversationHistory.push({ role: "user", text: initialPrompt });
    yield emitStep(
      "plan",
      "Research plan established. Beginning direct data acquisition to stay within free-tier rate limits."
    );

    let iterations = 0;
    while (iterations < MAX_STEPS) {
      iterations++;

      conversationHistory.push({
        role: "user",
        text: "Proceed to next action. If data is sufficient for all report sections, respond with {\"action\":\"synthesize\"}. Otherwise, execute next tool call.",
      });

      const actionResponse = await callGemini(
        systemPrompt,
        conversationHistory
      );
      conversationHistory.push({ role: "model", text: actionResponse });

      const actionData = parseJSON(actionResponse);
      if (!actionData) {
        yield emitStep("error", "Failed to parse system response. Re-evaluating...");
        conversationHistory.push({
          role: "user",
          text: "Invalid response format. Adhere to the specified JSON schema.",
        });
        continue;
      }

      if (actionData.action === "synthesize") {
        yield emitStep("synthesis", "Information gathering complete. Synthesizing final investment brief.");
        break;
      }

      if (actionData.action === "tool_call") {
        const toolName = actionData.tool as string;
        const args = actionData.args as Record<string, string>;
        const reasoning = (actionData.reasoning as string) || "";

        if (!VALID_TOOLS.includes(toolName as ToolName)) {
          yield emitStep("error", `Configuration error: invalid tool ${toolName}`);
          conversationHistory.push({
            role: "user",
            text: `Tool "${toolName}" is not categorized. Categorized tools: ${VALID_TOOLS.join(", ")}`,
          });
          continue;
        }

        const toolCall: ToolCall = {
          tool: toolName as ToolName,
          args,
          reasoning,
        };

        yield emitStep(
          "tool_call",
          reasoning || `Executing ${toolName} acquisition...`,
          { toolCall }
        );

        const result = toolName === "financials" ? snapshot : await callTool(toolName as ToolName, args, baseUrl);

        if (result.success) {
          yield emitStep("tool_result", `${toolName.toUpperCase()} data acquired.`, {
            toolResult: result,
          });
          conversationHistory.push({
            role: "user",
            text: `Tool result: ${JSON.stringify(result.data, null, 2).substring(0, 3000)}\n\nAssess sufficiency and determine next operation.`,
          });
        } else {
          yield emitStep(
            "tool_result",
            `${toolName.toUpperCase()} error: ${result.error}`,
            { toolResult: result }
          );
          conversationHistory.push({
            role: "user",
            text: `Tool result error: ${result.error}\n\nAdjust query parameters or switch tool.`,
          });
        }

        continue;
      }

      if (actionData.action === "reflect") {
        yield emitStep("reflection", (actionData.assessment as string) || "Reflecting on acquired data.");
        continue;
      }

      yield emitStep("reflection", "Processing...");
    }

    conversationHistory.push({
      role: "user",
      text: SYNTHESIS_PROMPT + "\nSet company exactly to " + JSON.stringify(quote.companyName),
    });

    const synthesisResponse = await callGemini(
      systemPrompt,
      conversationHistory
    );

    const reportData = parseJSON(synthesisResponse);
    if (!reportData || !checkReport(reportData,quote.companyName)) throw Error("Incomplete report");
    const report: ResearchReport = {
      company: quote.companyName,
      generatedAt: new Date().toISOString(),
      sections: reportData.sections as ReportSection[],
      overallSentiment: reportData.overallSentiment as ResearchReport["overallSentiment"],
    };
    yield {type:"report",report};
    yield {type:"done"};
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    let reason = "The model did not return a complete, matching report.";
    if (/quota|rate limit/i.test(message)) reason = "The model provider has reached its request limit.";
    else if (/credential|401|403|API key/i.test(message)) reason = "The research service needs a working model connection.";
    else if (/API error/.test(message)) reason = "The model provider rejected the request.";
    yield {type:"error",error:verified
      ? verified + " " + reason + " No sentiment was generated."
      : "No matching quote available. Check the ticker and exchange or try again later."};
  }
}
