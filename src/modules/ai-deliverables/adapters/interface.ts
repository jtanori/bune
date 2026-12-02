import { AiGenerationRequest, AiGenerationResponse } from "../types";

export interface AiGeneratorAdapter {
  readonly providerName: string;
  generateStructured(request: AiGenerationRequest): Promise<AiGenerationResponse>;
}
