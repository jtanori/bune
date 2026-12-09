import { describe, it, expect } from "vitest";
import { DeliverableInputSchema, DeliverableContentSchema } from "@/modules/ai-deliverables/types";
import { composeDeliverablePrompts } from "@/modules/ai-deliverables/prompts";
import { DeterministicAiGeneratorAdapter } from "@/modules/ai-deliverables/adapters/deterministic";
import {
  renderDeliverableToHtml,
  renderDeliverableToPdfBuffer,
} from "@/modules/ai-deliverables/renderer";

describe("Unit: AI Deliverables Module", () => {
  it("validates input schemas and prompt composition", () => {
    const input = DeliverableInputSchema.parse({
      customerName: "Jane Doe",
      orderNumber: "ORD-TEST-001",
      productTitle: "AI Mastery Kit",
      productSku: "AI-MASTERY-01",
      targetLanguage: "en",
    });

    const prompts = composeDeliverablePrompts(input);
    expect(prompts.systemPrompt).toContain("Expert Commerce AI Digital Deliverables Engine");
    expect(prompts.userPrompt).toContain("Jane Doe");
    expect(prompts.userPrompt).toContain("ORD-TEST-001");
  });

  it("generates deterministic structured output conforming to Zod schema", async () => {
    const adapter = new DeterministicAiGeneratorAdapter();
    const input = {
      customerName: "Carlos Santana",
      orderNumber: "ORD-MX-123",
      productTitle: "Kit Digital Profesional",
      productSku: "KIT-PRO-01",
      targetLanguage: "es-MX" as const,
    };

    const prompts = composeDeliverablePrompts(input);
    const result = await adapter.generateStructured({
      input,
      systemPrompt: prompts.systemPrompt,
      userPrompt: prompts.userPrompt,
    });

    expect(result.content.schemaVersion).toBe("1.0.0");
    expect(result.content.generatedFor).toBe("Carlos Santana");
    expect(result.content.sections.length).toBeGreaterThanOrEqual(3);
    expect(DeliverableContentSchema.safeParse(result.content).success).toBe(true);
  });

  it("renders semantic HTML and valid PDF binary buffer", async () => {
    const adapter = new DeterministicAiGeneratorAdapter();
    const input = {
      customerName: "Alice Walker",
      orderNumber: "ORD-PDF-999",
      productTitle: "Architecture Blueprint",
      productSku: "ARCH-BLUEPRINT-01",
      targetLanguage: "en" as const,
    };

    const prompts = composeDeliverablePrompts(input);
    const result = await adapter.generateStructured({
      input,
      systemPrompt: prompts.systemPrompt,
      userPrompt: prompts.userPrompt,
    });

    const html = renderDeliverableToHtml(result.content);
    expect(html).toContain("<!DOCTYPE html>");
    expect(html).toContain("Alice Walker");
    expect(html).toContain("Executive Overview");

    const pdfBuffer = renderDeliverableToPdfBuffer(result.content);
    expect(Buffer.isBuffer(pdfBuffer)).toBe(true);
    expect(pdfBuffer.toString("utf-8", 0, 5)).toBe("%PDF-");
  });
});
