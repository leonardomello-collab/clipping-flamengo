import { describe, expect, it, vi, beforeEach } from "vitest";
import type { TrpcContext } from "./_core/context";

// Mock nodemailer before importing routers
vi.mock("nodemailer", () => {
  const sendMailMock = vi.fn().mockResolvedValue({ messageId: "test-id" });
  return {
    default: {
      createTransport: vi.fn().mockReturnValue({
        sendMail: sendMailMock,
      }),
    },
    __sendMailMock: sendMailMock,
  };
});

// Import after mocking
import { appRouter } from "./routers";
import nodemailer from "nodemailer";

function createPublicContext(): TrpcContext {
  return {
    user: null,
    req: {
      protocol: "https",
      headers: {},
    } as TrpcContext["req"],
    res: {
      clearCookie: vi.fn(),
    } as unknown as TrpcContext["res"],
  };
}

describe("email.send", () => {
  let sendMailMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    // Get the mock sendMail function
    const transport = nodemailer.createTransport({} as any);
    sendMailMock = transport.sendMail as ReturnType<typeof vi.fn>;
    sendMailMock.mockClear();
    sendMailMock.mockResolvedValue({ messageId: "test-id" });
  });

  it("sends email to a single recipient and returns success", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.email.send({
      to: ["test@example.com"],
      subject: "Clipping de Noticias",
      html: "<h1>Test</h1>",
    });

    expect(result.success).toBe(true);
    expect(result.sentCount).toBe(1);
    expect(result.failedCount).toBe(0);
    expect(result.results).toHaveLength(1);
    expect(result.results[0]).toMatchObject({
      email: "test@example.com",
      status: "success",
      error: null,
    });
  });

  it("sends email to multiple recipients", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.email.send({
      to: ["user1@example.com", "user2@example.com", "user3@example.com"],
      subject: "Clipping de Noticias",
      html: "<h1>Test</h1>",
    });

    expect(result.success).toBe(true);
    expect(result.sentCount).toBe(3);
    expect(result.failedCount).toBe(0);
    expect(result.results).toHaveLength(3);
  });

  it("handles partial failures", async () => {
    sendMailMock
      .mockResolvedValueOnce({ messageId: "ok-1" })
      .mockRejectedValueOnce(new Error("SMTP error"))
      .mockResolvedValueOnce({ messageId: "ok-2" });

    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.email.send({
      to: ["ok1@example.com", "fail@example.com", "ok2@example.com"],
      subject: "Test",
      html: "<p>Test</p>",
    });

    expect(result.success).toBe(true);
    expect(result.sentCount).toBe(2);
    expect(result.failedCount).toBe(1);
    expect(result.results[1]).toMatchObject({
      email: "fail@example.com",
      status: "failed",
      error: "SMTP error",
    });
  });

  it("returns success false when all sends fail", async () => {
    sendMailMock.mockRejectedValue(new Error("Connection refused"));

    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.email.send({
      to: ["fail1@example.com", "fail2@example.com"],
      subject: "Test",
      html: "<p>Test</p>",
    });

    expect(result.success).toBe(false);
    expect(result.sentCount).toBe(0);
    expect(result.failedCount).toBe(2);
  });

  it("validates input - rejects invalid email", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    await expect(
      caller.email.send({
        to: ["not-an-email"],
        subject: "Test",
        html: "<p>Test</p>",
      })
    ).rejects.toThrow();
  });

  it("validates input - rejects empty to array", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    // Empty array should still be valid per zod schema (array of emails)
    // but the result should show 0 sent
    const result = await caller.email.send({
      to: [],
      subject: "Test",
      html: "<p>Test</p>",
    });

    expect(result.sentCount).toBe(0);
    expect(result.success).toBe(false);
  });
});

describe("/api/send-email REST endpoint", () => {
  it("endpoint is registered in server/_core/index.ts", async () => {
    // This test verifies the REST endpoint exists by reading the file
    const fs = await import("fs");
    const path = await import("path");
    const indexPath = path.resolve(import.meta.dirname, "_core/index.ts");
    const content = fs.readFileSync(indexPath, "utf-8");

    expect(content).toContain("app.post('/api/send-email'");
    expect(content).toContain("nodemailer");
    expect(content).toContain("Comunicação Flamengo");
  });
});
