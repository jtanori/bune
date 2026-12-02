import { AiGeneratorAdapter } from "./interface";
import { AiGenerationRequest, AiGenerationResponse, DeliverableContent, DeliverableContentSchema } from "../types";

/**
 * Deterministic AI Generator Adapter for automated tests, offline development,
 * and reliable zero-cost local execution.
 */
export class DeterministicAiGeneratorAdapter implements AiGeneratorAdapter {
  readonly providerName = "deterministic-test-adapter";

  async generateStructured(request: AiGenerationRequest): Promise<AiGenerationResponse> {
    const start = Date.now();
    const { input } = request;
    const isSpanish = input.targetLanguage === "es-MX";

    const content: DeliverableContent = {
      schemaVersion: "1.0.0",
      documentTitle: isSpanish
        ? `Guía Personalizada: ${input.productTitle}`
        : `Personalized Guide: ${input.productTitle}`,
      subtitle: isSpanish
        ? `Preparado exclusivamente para ${input.customerName}`
        : `Prepared exclusively for ${input.customerName}`,
      generatedFor: input.customerName,
      orderNumber: input.orderNumber,
      generatedAt: new Date().toISOString(),
      executiveSummary: isSpanish
        ? `Esta guía interactiva ha sido confeccionada para maximizar el valor de ${input.productTitle}. Incluye metodologías probadas, arquitectura de mejores prácticas y un plan de acción paso a paso.`
        : `This tailored guide has been crafted to maximize the value of ${input.productTitle}. It outlines proven methodologies, best-practice architectures, and a step-by-step action plan.`,
      sections: [
        {
          heading: isSpanish ? "1. Fundamentos y Configuración Inicial" : "1. Foundations and Core Setup",
          content: isSpanish
            ? "Establezca una línea base sólida asegurando que todos los requisitos previos estén configurados y verificados adecuadamente."
            : "Establish a robust baseline by ensuring all environment prerequisites and dependency contracts are verified.",
          keyTakeaways: [
            isSpanish ? "Alineación de objetivos técnicos" : "Technical objective alignment",
            isSpanish ? "Verificación de dependencias sin supuestos" : "Zero-assumption dependency verification",
          ],
          actionSteps: [
            isSpanish ? "Revisar variables de entorno requeridas" : "Audit required environment configurations",
            isSpanish ? "Ejecutar pruebas de humo de conectividad" : "Execute connectivity smoke tests",
          ],
        },
        {
          heading: isSpanish ? "2. Ejecución y Mejores Prácticas" : "2. Implementation Best Practices",
          content: isSpanish
            ? "Aplique principios modulares con aislamiento estricto y trazabilidad completa de eventos."
            : "Apply modular architecture with strict boundary isolation and comprehensive event auditability.",
          keyTakeaways: [
            isSpanish ? "Inmutabilidad de datos históricos" : "Historical data immutability",
            isSpanish ? "Diseño idempotente en todas las capas" : "Idempotent design across all layers",
          ],
          actionSteps: [
            isSpanish ? "Habilitar bloqueos de concurrencia seguros" : "Enable safe concurrency row locking",
            isSpanish ? "Monitorear registros de procesamiento" : "Monitor ingestion processing logs",
          ],
        },
        {
          heading: isSpanish ? "3. Optimización y Escalamiento" : "3. Optimization and Scale",
          content: isSpanish
            ? "Monitoree métricas operativas y optimice periódicamente para garantizar rendimiento de grado producción."
            : "Monitor core operational vitals and continuously optimize for reliable, sub-second latency.",
          keyTakeaways: [
            isSpanish ? "Monitoreo continuo de salud" : "Continuous operational health checks",
            isSpanish ? "Respaldo y recuperación verificable" : "Verifiable backup and disaster recovery",
          ],
          actionSteps: [
            isSpanish ? "Configurar alertas automáticas" : "Configure automated alert thresholds",
            isSpanish ? "Programar auditorías periódicas" : "Schedule recurring verification drills",
          ],
        },
      ],
      conclusion: isSpanish
        ? `¡Felicidades por su adquisición de ${input.productTitle}! Con este plan de ejecución, su implementación está garantizada para el éxito continuo.`
        : `Congratulations on acquiring ${input.productTitle}! By adhering to this structured plan, your implementation is equipped for long-term success.`,
      metadata: {
        productSku: input.productSku,
        adapterVersion: "1.0.0",
        engineMode: "deterministic",
      },
    };

    const validated = DeliverableContentSchema.parse(content);

    return {
      content: validated,
      provider: this.providerName,
      model: "rule-based-deterministic-v1",
      tokensUsed: {
        promptTokens: 120,
        completionTokens: 380,
        totalTokens: 500,
      },
      durationMs: Date.now() - start,
    };
  }
}
