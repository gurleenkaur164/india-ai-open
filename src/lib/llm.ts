import type { LanguageModel } from "ai";

interface Price {
  input: number;
  output: number;
}

const PRICES: Record<string, Price> = {
  "gemini-3.5-flash-lite": { input: 0.3, output: 2.5 },
  "gemini-3.5-flash": { input: 1.5, output: 9 },
  "gemini-2.5-flash": { input: 0.3, output: 2.5 },
  "gemini-2.5-flash-lite": { input: 0.1, output: 0.4 },
  "gemini-2.0-flash": { input: 0.1, output: 0.4 },
  "gemini-3-flash-preview": { input: 0.5, output: 3 },
  "llama-3.3-70b-versatile": { input: 0.59, output: 0.79 },
  "openai/gpt-oss-120b": { input: 0.15, output: 0.6 },
  "openai/gpt-oss-20b": { input: 0.075, output: 0.3 },
  "moonshotai/kimi-k2-instruct-0905": { input: 1, output: 3 },
};

export interface ModelChoice {
  provider: "google" | "groq" | "openrouter";
  modelId: string;
}

export function modelChoice(): ModelChoice {
  const explicit = process.env.LLM_PROVIDER as ModelChoice["provider"] | undefined;
  const provider: ModelChoice["provider"] =
    explicit ?? (process.env.GOOGLE_GENERATIVE_AI_API_KEY ? "google" : process.env.GROQ_API_KEY ? "groq" : process.env.OPENROUTER_API_KEY ? "openrouter" : "google");
  const defaults = { google: "gemini-3.5-flash-lite", groq: "openai/gpt-oss-120b", openrouter: "google/gemini-3.5-flash-lite" };
  return { provider, modelId: process.env.LLM_MODEL || defaults[provider] };
}

export function llmConfigured(): boolean {
  return Boolean(process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GROQ_API_KEY || process.env.OPENROUTER_API_KEY);
}

export async function getModel(): Promise<{ model: LanguageModel; choice: ModelChoice }> {
  const choice = modelChoice();
  if (choice.provider === "groq") {
    const { groq } = await import("@ai-sdk/groq");
    return { model: groq(choice.modelId), choice };
  }
  if (choice.provider === "openrouter") {
    const { createOpenAICompatible } = await import("@ai-sdk/openai-compatible");
    const or = createOpenAICompatible({ name: "openrouter", baseURL: "https://openrouter.ai/api/v1", apiKey: process.env.OPENROUTER_API_KEY });
    return { model: or(choice.modelId), choice };
  }
  const { google } = await import("@ai-sdk/google");
  return { model: google(choice.modelId), choice };
}

export function costUsd(modelId: string, inputTokens: number, outputTokens: number): number | null {
  const key = modelId.replace(/^google\//, "");
  const p = PRICES[key];
  if (!p) return null;
  return (inputTokens * p.input + outputTokens * p.output) / 1_000_000;
}
