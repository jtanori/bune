import { DeliverableInput } from "./types";

export interface ComposedPrompts {
  systemPrompt: string;
  userPrompt: string;
}

/**
 * Composes deterministic system and user prompts for structured digital deliverable generation.
 */
export function composeDeliverablePrompts(input: DeliverableInput): ComposedPrompts {
  const languageDirective =
    input.targetLanguage === "es-MX"
      ? "Language: Mexican Spanish (es-MX). Use natural, professional, and accessible phrasing."
      : "Language: English (en-US). Use clean, authoritative, and actionable phrasing.";

  const systemPrompt = `You are the Expert Commerce AI Digital Deliverables Engine.
Your responsibility is to create bespoke, high-value, and actionable digital guides for customers who purchased specialized digital products.
You must return ONLY valid JSON conforming strictly to the requested schema.
Do NOT include markdown formatting, backticks, or preamble. Return raw JSON matching DeliverableContentSchema.
${languageDirective}`;

  const userPrompt = `Generate a personalized digital deliverable for:
- Customer Name: ${input.customerName}
- Order Number: ${input.orderNumber}
- Product: ${input.productTitle} (SKU: ${input.productSku})
${input.customPromptNotes ? `- Customer Custom Notes: ${input.customPromptNotes}` : ""}

Ensure the content contains:
1. An inspiring executive summary.
2. At least 3 detailed sections with concrete key takeaways and action steps.
3. An empowering conclusion with next steps.
4. Schema version must be "1.0.0".`;

  return { systemPrompt, userPrompt };
}
