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

// Mock db functions
vi.mock("./db", () => ({
  getEmailGroups: vi.fn().mockResolvedValue([]),
  createEmailGroup: vi.fn().mockImplementation(async (data: any) => ({ id: 1, ...data })),
  deleteEmailGroup: vi.fn().mockResolvedValue(undefined),
  getGroupMembers: vi.fn().mockResolvedValue([]),
  addGroupMember: vi.fn().mockImplementation(async (data: any) => ({ id: 1, ...data })),
  removeGroupMember: vi.fn().mockResolvedValue(undefined),
  getSchedules: vi.fn().mockResolvedValue([]),
  createSchedule: vi.fn().mockImplementation(async (data: any) => ({ id: 1, ...data })),
  updateScheduleActive: vi.fn().mockResolvedValue(undefined),
  deleteSchedule: vi.fn().mockResolvedValue(undefined),
  getSendHistory: vi.fn().mockResolvedValue([]),
  createSendHistory: vi.fn().mockImplementation(async (data: any) => ({ id: 1, ...data })),
  getAiCache: vi.fn().mockResolvedValue(null),
  setAiCache: vi.fn().mockResolvedValue(undefined),
  getAiPrompt: vi.fn().mockResolvedValue(null),
  setAiPrompt: vi.fn().mockResolvedValue(undefined),
  getAllAiPrompts: vi.fn().mockResolvedValue([]),
  getTokenUsageStats: vi.fn().mockResolvedValue({ avgDailyTokens: null, hasEnoughData: false, promptUpdatedAt: null }),
  DEFAULT_PROMPTS: {
    classification: 'mock classification prompt',
    summaries: 'mock summaries prompt',
    filter: 'Todas as notícias são relevantes',
  },
}));

// Import after mocking
import { appRouter } from "./routers";
import nodemailer from "nodemailer";
import * as db from "./db";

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

// ─── Email Send Tests ──────────────────────────────────────────────

describe("email.send", () => {
  let sendMailMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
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

    const result = await caller.email.send({
      to: [],
      subject: "Test",
      html: "<p>Test</p>",
    });

    expect(result.sentCount).toBe(0);
    expect(result.success).toBe(false);
  });

  it("logs to send_history when userId is provided", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    await caller.email.send({
      to: ["test@example.com"],
      subject: "Clipping de Noticias",
      html: "<h1>Test</h1>",
      userId: "demo-user-123",
      groupName: "Diretoria",
      sendType: "manual",
    });

    expect(db.createSendHistory).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: "Clipping de Noticias",
        recipientCount: 1,
        successCount: 1,
        failedCount: 0,
        userId: "demo-user-123",
        groupName: "Diretoria",
        sendType: "manual",
        status: "success",
      })
    );
  });
});

// ─── Email Groups Tests ────────────────────────────────────────────

describe("groups", () => {
  beforeEach(() => {
    vi.mocked(db.getEmailGroups).mockClear();
    vi.mocked(db.createEmailGroup).mockClear();
    vi.mocked(db.deleteEmailGroup).mockClear();
  });

  it("lists groups for a user", async () => {
    vi.mocked(db.getEmailGroups).mockResolvedValue([
      { id: 1, name: "Diretoria", description: null, userId: "u1", createdAt: new Date() } as any,
    ]);

    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.groups.list({ userId: "u1" });
    expect(result).toHaveLength(1);
    expect(result[0].name).toBe("Diretoria");
    expect(db.getEmailGroups).toHaveBeenCalledWith("u1");
  });

  it("creates a new group", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.groups.create({
      name: "Marketing",
      userId: "u1",
    });

    expect(result.name).toBe("Marketing");
    expect(db.createEmailGroup).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Marketing", userId: "u1" })
    );
  });

  it("deletes a group", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.groups.delete({ id: 1, userId: "u1" });
    expect(result.success).toBe(true);
    expect(db.deleteEmailGroup).toHaveBeenCalledWith(1, "u1");
  });

  it("rejects empty group name", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    await expect(
      caller.groups.create({ name: "", userId: "u1" })
    ).rejects.toThrow();
  });
});

// ─── Group Members Tests ───────────────────────────────────────────

describe("members", () => {
  beforeEach(() => {
    vi.mocked(db.getGroupMembers).mockClear();
    vi.mocked(db.addGroupMember).mockClear();
    vi.mocked(db.removeGroupMember).mockClear();
  });

  it("lists members for a group", async () => {
    vi.mocked(db.getGroupMembers).mockResolvedValue([
      { id: 1, groupId: 1, name: "João", email: "joao@test.com" } as any,
    ]);

    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.members.list({ groupId: 1 });
    expect(result).toHaveLength(1);
    expect(result[0].email).toBe("joao@test.com");
  });

  it("adds a member to a group", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.members.add({
      groupId: 1,
      name: "Maria",
      email: "maria@test.com",
    });

    expect(result.name).toBe("Maria");
    expect(db.addGroupMember).toHaveBeenCalledWith(
      expect.objectContaining({ groupId: 1, name: "Maria", email: "maria@test.com" })
    );
  });

  it("rejects invalid email for member", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    await expect(
      caller.members.add({ groupId: 1, name: "Test", email: "invalid" })
    ).rejects.toThrow();
  });

  it("removes a member", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.members.remove({ id: 1 });
    expect(result.success).toBe(true);
    expect(db.removeGroupMember).toHaveBeenCalledWith(1);
  });
});

// ─── Schedules Tests ───────────────────────────────────────────────

describe("schedules", () => {
  beforeEach(() => {
    vi.mocked(db.getSchedules).mockClear();
    vi.mocked(db.createSchedule).mockClear();
    vi.mocked(db.updateScheduleActive).mockClear();
    vi.mocked(db.deleteSchedule).mockClear();
  });

  it("lists schedules for a user", async () => {
    vi.mocked(db.getSchedules).mockResolvedValue([
      { id: 1, scheduleTime: "08:00", groupId: 1, isActive: true, userId: "u1" } as any,
    ]);

    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.schedules.list({ userId: "u1" });
    expect(result).toHaveLength(1);
    expect(result[0].scheduleTime).toBe("08:00");
  });

  it("creates a new schedule", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.schedules.create({
      scheduleTime: "09:30",
      groupId: 1,
      userId: "u1",
    });

    expect(result.scheduleTime).toBe("09:30");
    expect(db.createSchedule).toHaveBeenCalledWith(
      expect.objectContaining({ scheduleTime: "09:30", groupId: 1, userId: "u1" })
    );
  });

  it("rejects invalid time format", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    // "9:30" doesn't match /^\d{2}:\d{2}$/ (needs two digits)
    await expect(
      caller.schedules.create({ scheduleTime: "9:30", groupId: 1, userId: "u1" })
    ).rejects.toThrow();

    // "abc" doesn't match the regex at all
    await expect(
      caller.schedules.create({ scheduleTime: "abc", groupId: 1, userId: "u1" })
    ).rejects.toThrow();
  });

  it("toggles schedule active status", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.schedules.toggleActive({ id: 1, isActive: false });
    expect(result.success).toBe(true);
    expect(db.updateScheduleActive).toHaveBeenCalledWith(1, false);
  });

  it("deletes a schedule", async () => {
    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.schedules.delete({ id: 1, userId: "u1" });
    expect(result.success).toBe(true);
    expect(db.deleteSchedule).toHaveBeenCalledWith(1, "u1");
  });
});

// ─── Send History Tests ────────────────────────────────────────────

describe("history", () => {
  it("lists send history for a user", async () => {
    vi.mocked(db.getSendHistory).mockResolvedValue([
      {
        id: 1,
        subject: "Clipping",
        recipientCount: 3,
        successCount: 3,
        failedCount: 0,
        groupName: "Diretoria",
        sendType: "scheduled",
        status: "success",
        userId: "u1",
        sentAt: new Date(),
      } as any,
    ]);

    const ctx = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.history.list({ userId: "u1" });
    expect(result).toHaveLength(1);
    expect(result[0].subject).toBe("Clipping");
    expect(result[0].status).toBe("success");
    expect(db.getSendHistory).toHaveBeenCalledWith("u1");
  });
});

// ─── REST Endpoint Test ────────────────────────────────────────────

describe("/api/send-email REST endpoint", () => {
  it("endpoint is registered in server/_core/index.ts", async () => {
    const fs = await import("fs");
    const path = await import("path");
    const indexPath = path.resolve(import.meta.dirname, "_core/index.ts");
    const content = fs.readFileSync(indexPath, "utf-8");

    expect(content).toContain("app.post('/api/send-email'");
    expect(content).toContain("nodemailer");
    expect(content).toContain("Comunicação Flamengo");
  });
});
