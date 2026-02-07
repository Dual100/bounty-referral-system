/**
 * Referral System API Server
 * Bounty #69 - $30 USDC
 *
 * Features:
 * - Unique referral links for each user
 * - Track who referred whom
 * - Bonus payouts for successful referrals
 * - Leaderboard and statistics
 */

import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import crypto from 'crypto';
import { customAlphabet } from 'nanoid';
import { getDatabase, closeDatabase } from './database';
import {
  ApiResponse,
  CreateReferrerRequest,
  TrackReferralRequest,
  ReferrerStats,
  LeaderboardEntry,
  Referral
} from './types';

// Environment configuration
const PORT = parseInt(process.env.PORT || '3000', 10);
const BASE_URL = process.env.BASE_URL || `http://localhost:${PORT}`;
const BOUNTY_BOARD_URL = process.env.BOUNTY_BOARD_URL || 'https://bounties.openclaw.ai';
const REFERRAL_BONUS_PERCENT = parseFloat(process.env.REFERRAL_BONUS_PERCENT || '10');
const API_KEY = process.env.API_KEY; // Optional API key for admin endpoints

// Generate short unique codes (8 chars, alphanumeric)
const generateCode = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz', 8);

// Initialize Express app
const app = express();

// Middleware
app.use(helmet());
app.use(cors());
app.use(express.json());

// Rate limiting
const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100,
  message: { success: false, error: 'Too many requests, please try again later' }
});

const createLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 10,
  message: { success: false, error: 'Too many referrer registrations, please try again later' }
});

app.use(generalLimiter);

// Request logging middleware
app.use((req: Request, _res: Response, next: NextFunction) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
  next();
});

// Helper: Hash IP for privacy
function hashIP(ip: string): string {
  return crypto.createHash('sha256').update(ip + (process.env.IP_SALT || 'referral-salt')).digest('hex').slice(0, 16);
}

// Helper: Validate Ethereum address
function isValidAddress(address: string): boolean {
  return /^0x[a-fA-F0-9]{40}$/.test(address);
}

// Helper: API key authentication for admin endpoints
function requireApiKey(req: Request, res: Response, next: NextFunction): void {
  if (!API_KEY) {
    next();
    return;
  }
  const providedKey = req.headers['x-api-key'] as string;
  if (providedKey !== API_KEY) {
    res.status(401).json({ success: false, error: 'Invalid API key' });
    return;
  }
  next();
}

// ============ HEALTH CHECK ============

app.get('/health', (_req: Request, res: Response) => {
  res.json({
    success: true,
    status: 'healthy',
    timestamp: new Date().toISOString(),
    version: '1.0.0'
  });
});

// ============ REFERRER ENDPOINTS ============

/**
 * POST /referrers
 * Register as a referrer and get a unique referral code
 */
app.post('/referrers', createLimiter, (req: Request, res: Response) => {
  try {
    const { address } = req.body as CreateReferrerRequest;

    // Validate address
    if (!address) {
      res.status(400).json({
        success: false,
        error: 'Address is required'
      } as ApiResponse);
      return;
    }

    if (!isValidAddress(address)) {
      res.status(400).json({
        success: false,
        error: 'Invalid Ethereum address format'
      } as ApiResponse);
      return;
    }

    const db = getDatabase();

    // Check if address already registered
    const existing = db.getReferrerByAddress(address);
    if (existing) {
      res.status(200).json({
        success: true,
        message: 'Referrer already registered',
        data: {
          referrer: existing,
          referral_link: `${BASE_URL}/ref/${existing.code}`
        }
      } as ApiResponse);
      return;
    }

    // Generate unique code
    let code: string;
    let attempts = 0;
    do {
      code = generateCode();
      attempts++;
      if (attempts > 10) {
        throw new Error('Failed to generate unique code');
      }
    } while (db.codeExists(code));

    // Create referrer
    const referrer = db.createReferrer(address, code);
    if (!referrer) {
      res.status(500).json({
        success: false,
        error: 'Failed to create referrer'
      } as ApiResponse);
      return;
    }

    res.status(201).json({
      success: true,
      message: 'Referrer registered successfully',
      data: {
        referrer,
        referral_link: `${BASE_URL}/ref/${code}`
      }
    } as ApiResponse);
  } catch (error) {
    console.error('Error creating referrer:', error);
    res.status(500).json({
      success: false,
      error: 'Internal server error'
    } as ApiResponse);
  }
});

/**
 * GET /referrers/:address
 * Get referrer info by address
 */
app.get('/referrers/:address', (req: Request, res: Response) => {
  try {
    const { address } = req.params;

    if (!isValidAddress(address)) {
      res.status(400).json({
        success: false,
        error: 'Invalid Ethereum address format'
      } as ApiResponse);
      return;
    }

    const db = getDatabase();
    const referrer = db.getReferrerByAddress(address);

    if (!referrer) {
      res.status(404).json({
        success: false,
        error: 'Referrer not found'
      } as ApiResponse);
      return;
    }

    res.json({
      success: true,
      data: {
        referrer,
        referral_link: `${BASE_URL}/ref/${referrer.code}`
      }
    } as ApiResponse);
  } catch (error) {
    console.error('Error getting referrer:', error);
    res.status(500).json({
      success: false,
      error: 'Internal server error'
    } as ApiResponse);
  }
});

/**
 * GET /referrers/:address/stats
 * Get referrer statistics
 */
app.get('/referrers/:address/stats', (req: Request, res: Response) => {
  try {
    const { address } = req.params;

    if (!isValidAddress(address)) {
      res.status(400).json({
        success: false,
        error: 'Invalid Ethereum address format'
      } as ApiResponse);
      return;
    }

    const db = getDatabase();
    const stats = db.getReferrerStats(address);

    if (!stats) {
      res.status(404).json({
        success: false,
        error: 'Referrer not found'
      } as ApiResponse);
      return;
    }

    res.json({
      success: true,
      data: stats
    } as ApiResponse<ReferrerStats>);
  } catch (error) {
    console.error('Error getting stats:', error);
    res.status(500).json({
      success: false,
      error: 'Internal server error'
    } as ApiResponse);
  }
});

/**
 * GET /referrers/:address/referrals
 * Get all referrals for a referrer
 */
app.get('/referrers/:address/referrals', (req: Request, res: Response) => {
  try {
    const { address } = req.params;

    if (!isValidAddress(address)) {
      res.status(400).json({
        success: false,
        error: 'Invalid Ethereum address format'
      } as ApiResponse);
      return;
    }

    const db = getDatabase();
    const referrer = db.getReferrerByAddress(address);

    if (!referrer) {
      res.status(404).json({
        success: false,
        error: 'Referrer not found'
      } as ApiResponse);
      return;
    }

    const referrals = db.getReferralsByCode(referrer.code);

    res.json({
      success: true,
      data: referrals
    } as ApiResponse<Referral[]>);
  } catch (error) {
    console.error('Error getting referrals:', error);
    res.status(500).json({
      success: false,
      error: 'Internal server error'
    } as ApiResponse);
  }
});

// ============ REFERRAL TRACKING ENDPOINTS ============

/**
 * GET /ref/:code
 * Track referral click and redirect to bounty board
 */
app.get('/ref/:code', (req: Request, res: Response) => {
  try {
    const { code } = req.params;
    const redirectUrl = req.query.redirect as string || BOUNTY_BOARD_URL;

    const db = getDatabase();
    const referrer = db.getReferrerByCode(code);

    if (!referrer) {
      // Invalid code - still redirect but don't track
      res.redirect(redirectUrl);
      return;
    }

    // Track the click
    const clientIp = req.ip || req.headers['x-forwarded-for'] as string || 'unknown';
    const ipHash = hashIP(clientIp);
    db.recordClick(code, ipHash);

    // Set cookie to track referral across sessions
    res.cookie('ref_code', code, {
      maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax'
    });

    // Redirect to bounty board with referral code
    const separator = redirectUrl.includes('?') ? '&' : '?';
    res.redirect(`${redirectUrl}${separator}ref=${code}`);
  } catch (error) {
    console.error('Error tracking click:', error);
    res.redirect(BOUNTY_BOARD_URL);
  }
});

/**
 * POST /referrals/track
 * Track a new referral when someone signs up via referral link
 */
app.post('/referrals/track', requireApiKey, (req: Request, res: Response) => {
  try {
    const { referrer_code, referred_address, bounty_id } = req.body as TrackReferralRequest;

    // Validate required fields
    if (!referrer_code || !referred_address || !bounty_id) {
      res.status(400).json({
        success: false,
        error: 'referrer_code, referred_address, and bounty_id are required'
      } as ApiResponse);
      return;
    }

    if (!isValidAddress(referred_address)) {
      res.status(400).json({
        success: false,
        error: 'Invalid referred_address format'
      } as ApiResponse);
      return;
    }

    const db = getDatabase();

    // Verify referrer exists
    const referrer = db.getReferrerByCode(referrer_code);
    if (!referrer) {
      res.status(404).json({
        success: false,
        error: 'Invalid referrer code'
      } as ApiResponse);
      return;
    }

    // Prevent self-referral
    if (referrer.address.toLowerCase() === referred_address.toLowerCase()) {
      res.status(400).json({
        success: false,
        error: 'Self-referral not allowed'
      } as ApiResponse);
      return;
    }

    // Check if already referred for this bounty
    if (db.isAlreadyReferred(referred_address, bounty_id)) {
      res.status(409).json({
        success: false,
        error: 'Address already referred for this bounty'
      } as ApiResponse);
      return;
    }

    // Create referral
    const referral = db.createReferral(referrer_code, referred_address, bounty_id);
    if (!referral) {
      res.status(500).json({
        success: false,
        error: 'Failed to create referral'
      } as ApiResponse);
      return;
    }

    res.status(201).json({
      success: true,
      message: 'Referral tracked successfully',
      data: referral
    } as ApiResponse<Referral>);
  } catch (error) {
    console.error('Error tracking referral:', error);
    res.status(500).json({
      success: false,
      error: 'Internal server error'
    } as ApiResponse);
  }
});

/**
 * POST /referrals/:id/complete
 * Mark a referral as completed (bounty was completed)
 */
app.post('/referrals/:id/complete', requireApiKey, (req: Request, res: Response) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { bounty_payout } = req.body;

    if (isNaN(id)) {
      res.status(400).json({
        success: false,
        error: 'Invalid referral ID'
      } as ApiResponse);
      return;
    }

    const db = getDatabase();
    const referral = db.getReferralById(id);

    if (!referral) {
      res.status(404).json({
        success: false,
        error: 'Referral not found'
      } as ApiResponse);
      return;
    }

    if (referral.status !== 'pending') {
      res.status(400).json({
        success: false,
        error: `Referral already ${referral.status}`
      } as ApiResponse);
      return;
    }

    // Calculate referral bonus
    const payout = bounty_payout
      ? (bounty_payout * REFERRAL_BONUS_PERCENT) / 100
      : 0;

    const success = db.completeReferral(id, payout);

    if (!success) {
      res.status(500).json({
        success: false,
        error: 'Failed to complete referral'
      } as ApiResponse);
      return;
    }

    const updatedReferral = db.getReferralById(id);

    res.json({
      success: true,
      message: 'Referral completed successfully',
      data: {
        referral: updatedReferral,
        bonus_percent: REFERRAL_BONUS_PERCENT,
        payout
      }
    } as ApiResponse);
  } catch (error) {
    console.error('Error completing referral:', error);
    res.status(500).json({
      success: false,
      error: 'Internal server error'
    } as ApiResponse);
  }
});

/**
 * POST /referrals/:id/pay
 * Mark a referral bonus as paid
 */
app.post('/referrals/:id/pay', requireApiKey, (req: Request, res: Response) => {
  try {
    const id = parseInt(req.params.id, 10);

    if (isNaN(id)) {
      res.status(400).json({
        success: false,
        error: 'Invalid referral ID'
      } as ApiResponse);
      return;
    }

    const db = getDatabase();
    const referral = db.getReferralById(id);

    if (!referral) {
      res.status(404).json({
        success: false,
        error: 'Referral not found'
      } as ApiResponse);
      return;
    }

    if (referral.status !== 'completed') {
      res.status(400).json({
        success: false,
        error: `Cannot pay referral with status: ${referral.status}`
      } as ApiResponse);
      return;
    }

    const success = db.markReferralPaid(id);

    if (!success) {
      res.status(500).json({
        success: false,
        error: 'Failed to mark referral as paid'
      } as ApiResponse);
      return;
    }

    res.json({
      success: true,
      message: 'Referral marked as paid'
    } as ApiResponse);
  } catch (error) {
    console.error('Error marking referral paid:', error);
    res.status(500).json({
      success: false,
      error: 'Internal server error'
    } as ApiResponse);
  }
});

// ============ LEADERBOARD ============

/**
 * GET /leaderboard
 * Get top referrers leaderboard
 */
app.get('/leaderboard', (req: Request, res: Response) => {
  try {
    const limit = Math.min(parseInt(req.query.limit as string, 10) || 10, 100);
    const timeframe = (req.query.timeframe as 'all' | 'month' | 'week') || 'all';

    if (!['all', 'month', 'week'].includes(timeframe)) {
      res.status(400).json({
        success: false,
        error: 'Invalid timeframe. Use: all, month, or week'
      } as ApiResponse);
      return;
    }

    const db = getDatabase();
    const leaderboard = db.getLeaderboard(limit, timeframe);

    res.json({
      success: true,
      data: {
        timeframe,
        entries: leaderboard
      }
    } as ApiResponse<{ timeframe: string; entries: LeaderboardEntry[] }>);
  } catch (error) {
    console.error('Error getting leaderboard:', error);
    res.status(500).json({
      success: false,
      error: 'Internal server error'
    } as ApiResponse);
  }
});

// ============ ADMIN ENDPOINTS ============

/**
 * GET /admin/pending-payouts
 * Get all referrals pending payout
 */
app.get('/admin/pending-payouts', requireApiKey, (_req: Request, res: Response) => {
  try {
    const db = getDatabase();
    const pending = db.getPendingPayouts();

    const totalPayout = pending.reduce((sum, r) => sum + r.payout, 0);

    res.json({
      success: true,
      data: {
        count: pending.length,
        total_payout: totalPayout,
        referrals: pending
      }
    } as ApiResponse);
  } catch (error) {
    console.error('Error getting pending payouts:', error);
    res.status(500).json({
      success: false,
      error: 'Internal server error'
    } as ApiResponse);
  }
});

/**
 * POST /admin/batch-pay
 * Batch mark referrals as paid
 */
app.post('/admin/batch-pay', requireApiKey, (req: Request, res: Response) => {
  try {
    const { ids } = req.body as { ids: number[] };

    if (!ids || !Array.isArray(ids) || ids.length === 0) {
      res.status(400).json({
        success: false,
        error: 'ids array is required'
      } as ApiResponse);
      return;
    }

    const db = getDatabase();
    const updated = db.markReferralsPaid(ids);

    res.json({
      success: true,
      message: `Marked ${updated} referrals as paid`
    } as ApiResponse);
  } catch (error) {
    console.error('Error batch paying:', error);
    res.status(500).json({
      success: false,
      error: 'Internal server error'
    } as ApiResponse);
  }
});

// ============ ERROR HANDLING ============

// 404 handler
app.use((_req: Request, res: Response) => {
  res.status(404).json({
    success: false,
    error: 'Endpoint not found'
  } as ApiResponse);
});

// Global error handler
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error('Unhandled error:', err);
  res.status(500).json({
    success: false,
    error: 'Internal server error'
  } as ApiResponse);
});

// ============ SERVER STARTUP ============

const server = app.listen(PORT, () => {
  console.log(`
╔═══════════════════════════════════════════════════════════╗
║           Referral System API Server                      ║
║                  Bounty #69                               ║
╠═══════════════════════════════════════════════════════════╣
║  Server running on port ${PORT}                              ║
║  Base URL: ${BASE_URL.padEnd(42)}   ║
║  Bounty Board: ${BOUNTY_BOARD_URL.padEnd(38)} ║
║  Referral Bonus: ${REFERRAL_BONUS_PERCENT}%                                    ║
╚═══════════════════════════════════════════════════════════╝
  `);
});

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('SIGTERM received, shutting down gracefully...');
  server.close(() => {
    closeDatabase();
    console.log('Server closed');
    process.exit(0);
  });
});

process.on('SIGINT', () => {
  console.log('SIGINT received, shutting down gracefully...');
  server.close(() => {
    closeDatabase();
    console.log('Server closed');
    process.exit(0);
  });
});

export default app;
