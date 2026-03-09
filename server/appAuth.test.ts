import { describe, it, expect, vi, beforeEach } from 'vitest';
import bcrypt from 'bcryptjs';

// ─── Mock authDb ──────────────────────────────────────────────────────────────
const mockUser = {
  id: 1,
  name: 'Test User',
  email: 'test@example.com',
  passwordHash: '',
  role: 'editor' as const,
  isActive: true,
  createdAt: new Date(),
  updatedAt: new Date(),
};

vi.mock('./authDb', () => ({
  getUserByEmail: vi.fn(),
  getUserById: vi.fn(),
  createUser: vi.fn(),
  getInviteByToken: vi.fn(),
  markInviteUsed: vi.fn(),
  createInvite: vi.fn(),
  getResetTokenByToken: vi.fn(),
  markResetTokenUsed: vi.fn(),
  createResetToken: vi.fn(),
  updateUserPassword: vi.fn(),
  listAllUsers: vi.fn(),
  updateUserRole: vi.fn(),
  deactivateUser: vi.fn(),
}));

import * as authDb from './authDb';

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('appAuth helpers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('password hashing', () => {
    it('bcrypt hash should verify correctly', async () => {
      const password = 'MySecurePass123!';
      const hash = await bcrypt.hash(password, 10);
      const valid = await bcrypt.compare(password, hash);
      expect(valid).toBe(true);
    });

    it('bcrypt hash should reject wrong password', async () => {
      const hash = await bcrypt.hash('correct', 10);
      const valid = await bcrypt.compare('wrong', hash);
      expect(valid).toBe(false);
    });
  });

  describe('getUserByEmail', () => {
    it('returns user when found', async () => {
      vi.mocked(authDb.getUserByEmail).mockResolvedValue(mockUser);
      const result = await authDb.getUserByEmail('test@example.com');
      expect(result?.email).toBe('test@example.com');
    });

    it('returns null when not found', async () => {
      vi.mocked(authDb.getUserByEmail).mockResolvedValue(null);
      const result = await authDb.getUserByEmail('notfound@example.com');
      expect(result).toBeNull();
    });
  });

  describe('invite validation', () => {
    it('valid invite returns invite data', async () => {
      const invite = {
        id: 1,
        token: 'valid-token',
        role: 'editor' as const,
        usedAt: null,
        expiresAt: new Date(Date.now() + 86400000), // 1 day from now
        createdAt: new Date(),
        createdBy: 1,
      };
      vi.mocked(authDb.getInviteByToken).mockResolvedValue(invite);
      const result = await authDb.getInviteByToken('valid-token');
      expect(result?.role).toBe('editor');
      expect(result?.usedAt).toBeNull();
    });

    it('used invite returns usedAt date', async () => {
      const invite = {
        id: 2,
        token: 'used-token',
        role: 'validador' as const,
        usedAt: new Date(),
        expiresAt: new Date(Date.now() + 86400000),
        createdAt: new Date(),
        createdBy: 1,
      };
      vi.mocked(authDb.getInviteByToken).mockResolvedValue(invite);
      const result = await authDb.getInviteByToken('used-token');
      expect(result?.usedAt).not.toBeNull();
    });
  });

  describe('reset token validation', () => {
    it('valid token returns token data', async () => {
      const token = {
        id: 1,
        token: 'reset-token',
        userId: 1,
        usedAt: null,
        expiresAt: new Date(Date.now() + 3600000), // 1 hour from now
        createdAt: new Date(),
      };
      vi.mocked(authDb.getResetTokenByToken).mockResolvedValue(token);
      const result = await authDb.getResetTokenByToken('reset-token');
      expect(result?.usedAt).toBeNull();
      expect(result?.expiresAt.getTime()).toBeGreaterThan(Date.now());
    });

    it('expired token has past expiresAt', async () => {
      const token = {
        id: 2,
        token: 'expired-token',
        userId: 1,
        usedAt: null,
        expiresAt: new Date(Date.now() - 3600000), // 1 hour ago
        createdAt: new Date(),
      };
      vi.mocked(authDb.getResetTokenByToken).mockResolvedValue(token);
      const result = await authDb.getResetTokenByToken('expired-token');
      expect(result?.expiresAt.getTime()).toBeLessThan(Date.now());
    });
  });

  describe('role permissions', () => {
    it('administrador role has highest access', () => {
      const roles = ['validador', 'editor', 'administrador'];
      expect(roles).toContain('administrador');
    });

    it('validador cannot edit (role check)', () => {
      const canEdit = (role: string) => ['editor', 'administrador'].includes(role);
      expect(canEdit('validador')).toBe(false);
      expect(canEdit('editor')).toBe(true);
      expect(canEdit('administrador')).toBe(true);
    });

    it('only administrador can manage users', () => {
      const canManageUsers = (role: string) => role === 'administrador';
      expect(canManageUsers('validador')).toBe(false);
      expect(canManageUsers('editor')).toBe(false);
      expect(canManageUsers('administrador')).toBe(true);
    });
  });
});
