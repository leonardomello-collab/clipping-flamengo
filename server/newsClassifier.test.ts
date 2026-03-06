import { describe, it, expect, vi, beforeEach } from "vitest";
import { classifyArticlesWithAI } from "./newsClassifier";

// Mock ENV
vi.mock("./_core/env", () => ({
  ENV: {
    openaiApiKey: "test-key",
  },
}));

describe("newsClassifier", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("should return fallback themes when no articles provided", async () => {
    const result = await classifyArticlesWithAI([]);
    expect(result.size).toBe(0);
  });

  it("should return fallback themes when OpenAI API fails", async () => {
    // Mock fetch to fail
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Network error")));

    const articles = [
      { id: "1", title: "Flamengo vence o Fluminense", description: "Clássico carioca" },
      { id: "2", title: "Leonardo Jardim apresentado", description: "Novo técnico do Flamengo" },
    ];

    const result = await classifyArticlesWithAI(articles);
    expect(result.size).toBe(2);
    expect(result.get("1")).toBe("Outros Destaques");
    expect(result.get("2")).toBe("Outros Destaques");
  });

  it("should return fallback when OpenAI returns invalid JSON", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: "invalid json {{" } }],
      }),
    }));

    const articles = [
      { id: "1", title: "Flamengo x Vasco", description: "Derby carioca" },
    ];

    const result = await classifyArticlesWithAI(articles);
    expect(result.get("1")).toBe("Outros Destaques");
  });

  it("should correctly map themes from OpenAI response", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [{
          message: {
            content: JSON.stringify({
              articles: [
                { id: "0", theme: "Leonardo Jardim" },
                { id: "1", theme: "Final do Carioca" },
                { id: "2", theme: "Outros Assuntos" },
              ],
            }),
          },
        }],
      }),
    }));

    const articles = [
      { id: "0", title: "Jardim é apresentado no Flamengo", description: "Novo técnico" },
      { id: "1", title: "Fla x Flu no Maracanã", description: "Final do Carioca" },
      { id: "2", title: "Eleições nos EUA", description: "Política americana" },
    ];

    const result = await classifyArticlesWithAI(articles);
    expect(result.get("0")).toBe("Leonardo Jardim");
    expect(result.get("1")).toBe("Final do Carioca");
    expect(result.get("2")).toBe("Outros Assuntos");
  });

  it("should fill missing articles with fallback theme", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [{
          message: {
            content: JSON.stringify({
              articles: [
                { id: "0", theme: "Leonardo Jardim" },
                // id "1" missing from response
              ],
            }),
          },
        }],
      }),
    }));

    const articles = [
      { id: "0", title: "Jardim no Flamengo", description: "" },
      { id: "1", title: "Outra notícia", description: "" },
    ];

    const result = await classifyArticlesWithAI(articles);
    expect(result.get("0")).toBe("Leonardo Jardim");
    expect(result.get("1")).toBe("Outros Destaques");
  });

  it("should handle OpenAI API error response gracefully", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: false,
      text: async () => "Unauthorized",
    }));

    const articles = [
      { id: "0", title: "Flamengo vence", description: "Vitória do Fla" },
    ];

    const result = await classifyArticlesWithAI(articles);
    expect(result.get("0")).toBe("Outros Destaques");
  });

  it("should deduplicate articles when OpenAI returns same ID multiple times", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [{
          message: {
            content: JSON.stringify({
              articles: [
                { id: "0", theme: "Leonardo Jardim" },
                { id: "0", theme: "Polêmicas" }, // duplicate ID with different theme
                { id: "1", theme: "Final do Carioca" },
              ],
            }),
          },
        }],
      }),
    }));

    const articles = [
      { id: "0", title: "Jardim no Flamengo", description: "" },
      { id: "1", title: "Final do Carioca", description: "" },
    ];

    const result = await classifyArticlesWithAI(articles);
    // First occurrence wins — each article has exactly one theme
    expect(result.get("0")).toBe("Leonardo Jardim");
    expect(result.get("1")).toBe("Final do Carioca");
    expect(result.size).toBe(2);
  });
});
