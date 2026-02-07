/**
 * SQLite Database Layer for Referral System
 * Bounty #69 - $30 USDC
 */

import Database from 'better-sqlite3';
import path from 'path';
import {
  Referrer,
  Referral,
  Click,
  ReferrerStats,
  LeaderboardEntry,
  ReferralStatus
} from './types';

const DB_PATH = process.env.DATABASE_PATH || path.join(__dirname, '..', 'data', 'referrals.db');

export class ReferralDatabase {
  private db: Database.Database;

  constructor(dbPath: string = DB_PATH) {
    // Ensure data directory exists
    const dir = path.dirname(dbPath);
    const fs = require('fs');
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    this.db = new Database(dbPath);
    this.db.pragma('journal_mode = WAL');
    this.initialize();
  }

  private initialize(): void {
    // Referrers table
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS referrers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        address TEXT UNIQUE NOT NULL,
        code TEXT UNIQUE NOT NULL,
        created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_referrers_code ON referrers(code);
      CREATE INDEX IF NOT EXISTS idx_referrers_address ON referrers(address);
    `);

    // Referrals table
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS referrals (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        referrer_code TEXT NOT NULL,
        referred_address TEXT NOT NULL,
        bounty_id TEXT NOT NULL,
        status TEXT DEFAULT 'pending' CHECK(status IN ('pending', 'completed', 'paid', 'expired')),
        payout REAL DEFAULT 0,
        created_at TEXT DEFAULT (datetime('now')),
        completed_at TEXT,
        FOREIGN KEY (referrer_code) REFERENCES referrers(code),
        UNIQUE(referred_address, bounty_id)
      );
      CREATE INDEX IF NOT EXISTS idx_referrals_code ON referrals(referrer_code);
      CREATE INDEX IF NOT EXISTS idx_referrals_status ON referrals(status);
      CREATE INDEX IF NOT EXISTS idx_referrals_referred ON referrals(referred_address);
    `);

    // Clicks table for tracking referral link clicks
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS clicks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        referrer_code TEXT NOT NULL,
        timestamp TEXT DEFAULT (datetime('now')),
        ip_hash TEXT NOT NULL,
        FOREIGN KEY (referrer_code) REFERENCES referrers(code)
      );
      CREATE INDEX IF NOT EXISTS idx_clicks_code ON clicks(referrer_code);
      CREATE INDEX IF NOT EXISTS idx_clicks_timestamp ON clicks(timestamp);
    `);
  }

  // ============ REFERRER OPERATIONS ============

  createReferrer(address: string, code: string): Referrer | null {
    try {
      const stmt = this.db.prepare(`
        INSERT INTO referrers (address, code) VALUES (?, ?)
      `);
      stmt.run(address.toLowerCase(), code);
      return this.getReferrerByCode(code);
    } catch (error: any) {
      if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
        return null;
      }
      throw error;
    }
  }

  getReferrerByCode(code: string): Referrer | null {
    const stmt = this.db.prepare(`
      SELECT * FROM referrers WHERE code = ?
    `);
    return stmt.get(code) as Referrer | null;
  }

  getReferrerByAddress(address: string): Referrer | null {
    const stmt = this.db.prepare(`
      SELECT * FROM referrers WHERE address = ?
    `);
    return stmt.get(address.toLowerCase()) as Referrer | null;
  }

  codeExists(code: string): boolean {
    const stmt = this.db.prepare(`
      SELECT 1 FROM referrers WHERE code = ?
    `);
    return !!stmt.get(code);
  }

  // ============ REFERRAL OPERATIONS ============

  createReferral(
    referrerCode: string,
    referredAddress: string,
    bountyId: string
  ): Referral | null {
    try {
      const stmt = this.db.prepare(`
        INSERT INTO referrals (referrer_code, referred_address, bounty_id)
        VALUES (?, ?, ?)
      `);
      const result = stmt.run(referrerCode, referredAddress.toLowerCase(), bountyId);
      return this.getReferralById(result.lastInsertRowid as number);
    } catch (error: any) {
      if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
        return null;
      }
      throw error;
    }
  }

  getReferralById(id: number): Referral | null {
    const stmt = this.db.prepare(`
      SELECT * FROM referrals WHERE id = ?
    `);
    return stmt.get(id) as Referral | null;
  }

  getReferralsByCode(code: string): Referral[] {
    const stmt = this.db.prepare(`
      SELECT * FROM referrals WHERE referrer_code = ?
      ORDER BY created_at DESC
    `);
    return stmt.all(code) as Referral[];
  }

  updateReferralStatus(id: number, status: ReferralStatus, payout?: number): boolean {
    const stmt = this.db.prepare(`
      UPDATE referrals
      SET status = ?,
          payout = COALESCE(?, payout),
          completed_at = CASE WHEN ? IN ('completed', 'paid') THEN datetime('now') ELSE completed_at END
      WHERE id = ?
    `);
    const result = stmt.run(status, payout, status, id);
    return result.changes > 0;
  }

  completeReferral(id: number, payout: number): boolean {
    return this.updateReferralStatus(id, 'completed', payout);
  }

  markReferralPaid(id: number): boolean {
    return this.updateReferralStatus(id, 'paid');
  }

  // ============ CLICK TRACKING ============

  recordClick(referrerCode: string, ipHash: string): Click | null {
    try {
      const stmt = this.db.prepare(`
        INSERT INTO clicks (referrer_code, ip_hash) VALUES (?, ?)
      `);
      const result = stmt.run(referrerCode, ipHash);
      return this.getClickById(result.lastInsertRowid as number);
    } catch (error) {
      console.error('Error recording click:', error);
      return null;
    }
  }

  getClickById(id: number): Click | null {
    const stmt = this.db.prepare(`
      SELECT * FROM clicks WHERE id = ?
    `);
    return stmt.get(id) as Click | null;
  }

  getClickCount(referrerCode: string): number {
    const stmt = this.db.prepare(`
      SELECT COUNT(*) as count FROM clicks WHERE referrer_code = ?
    `);
    const result = stmt.get(referrerCode) as { count: number };
    return result.count;
  }

  getUniqueClickCount(referrerCode: string): number {
    const stmt = this.db.prepare(`
      SELECT COUNT(DISTINCT ip_hash) as count FROM clicks WHERE referrer_code = ?
    `);
    const result = stmt.get(referrerCode) as { count: number };
    return result.count;
  }

  // ============ STATISTICS ============

  getReferrerStats(address: string): ReferrerStats | null {
    const referrer = this.getReferrerByAddress(address);
    if (!referrer) return null;

    const statsStmt = this.db.prepare(`
      SELECT
        COUNT(*) as total_referrals,
        SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) as pending_referrals,
        SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as completed_referrals,
        SUM(CASE WHEN status = 'paid' THEN 1 ELSE 0 END) as paid_referrals,
        SUM(CASE WHEN status IN ('completed', 'paid') THEN payout ELSE 0 END) as total_earnings,
        SUM(CASE WHEN status = 'completed' THEN payout ELSE 0 END) as pending_earnings
      FROM referrals WHERE referrer_code = ?
    `);
    const stats = statsStmt.get(referrer.code) as any;
    const clickCount = this.getClickCount(referrer.code);

    return {
      address: referrer.address,
      code: referrer.code,
      total_clicks: clickCount,
      total_referrals: stats.total_referrals || 0,
      pending_referrals: stats.pending_referrals || 0,
      completed_referrals: stats.completed_referrals || 0,
      paid_referrals: stats.paid_referrals || 0,
      total_earnings: stats.total_earnings || 0,
      pending_earnings: stats.pending_earnings || 0
    };
  }

  // ============ LEADERBOARD ============

  getLeaderboard(limit: number = 10, timeframe: 'all' | 'month' | 'week' = 'all'): LeaderboardEntry[] {
    let timeFilter = '';
    if (timeframe === 'month') {
      timeFilter = "AND r.created_at >= datetime('now', '-1 month')";
    } else if (timeframe === 'week') {
      timeFilter = "AND r.created_at >= datetime('now', '-7 days')";
    }

    const stmt = this.db.prepare(`
      SELECT
        ref.address,
        ref.code,
        COUNT(r.id) as total_referrals,
        SUM(CASE WHEN r.status IN ('completed', 'paid') THEN 1 ELSE 0 END) as completed_referrals,
        SUM(CASE WHEN r.status IN ('completed', 'paid') THEN r.payout ELSE 0 END) as total_earnings
      FROM referrers ref
      LEFT JOIN referrals r ON ref.code = r.referrer_code ${timeFilter}
      GROUP BY ref.address, ref.code
      HAVING total_referrals > 0
      ORDER BY total_earnings DESC, completed_referrals DESC
      LIMIT ?
    `);

    const results = stmt.all(limit) as any[];
    return results.map((row, index) => ({
      rank: index + 1,
      address: row.address,
      code: row.code,
      total_referrals: row.total_referrals || 0,
      completed_referrals: row.completed_referrals || 0,
      total_earnings: row.total_earnings || 0
    }));
  }

  // ============ UTILITY ============

  close(): void {
    this.db.close();
  }

  // Get pending referrals for payout processing
  getPendingPayouts(): Referral[] {
    const stmt = this.db.prepare(`
      SELECT * FROM referrals WHERE status = 'completed'
      ORDER BY completed_at ASC
    `);
    return stmt.all() as Referral[];
  }

  // Batch mark referrals as paid
  markReferralsPaid(ids: number[]): number {
    const placeholders = ids.map(() => '?').join(',');
    const stmt = this.db.prepare(`
      UPDATE referrals SET status = 'paid' WHERE id IN (${placeholders})
    `);
    const result = stmt.run(...ids);
    return result.changes;
  }

  // Check if address was already referred for a bounty
  isAlreadyReferred(address: string, bountyId: string): boolean {
    const stmt = this.db.prepare(`
      SELECT 1 FROM referrals WHERE referred_address = ? AND bounty_id = ?
    `);
    return !!stmt.get(address.toLowerCase(), bountyId);
  }
}

// Singleton instance
let dbInstance: ReferralDatabase | null = null;

export function getDatabase(): ReferralDatabase {
  if (!dbInstance) {
    dbInstance = new ReferralDatabase();
  }
  return dbInstance;
}

export function closeDatabase(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}
