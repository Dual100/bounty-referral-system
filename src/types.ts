/**
 * Referral System Types
 * Bounty #69 - $30 USDC
 */

export interface Referrer {
  id: number;
  address: string;
  code: string;
  created_at: string;
}

export interface Referral {
  id: number;
  referrer_code: string;
  referred_address: string;
  bounty_id: string;
  status: ReferralStatus;
  payout: number;
  created_at: string;
  completed_at: string | null;
}

export interface Click {
  id: number;
  referrer_code: string;
  timestamp: string;
  ip_hash: string;
}

export type ReferralStatus = 'pending' | 'completed' | 'paid' | 'expired';

export interface ReferrerStats {
  address: string;
  code: string;
  total_clicks: number;
  total_referrals: number;
  pending_referrals: number;
  completed_referrals: number;
  paid_referrals: number;
  total_earnings: number;
  pending_earnings: number;
}

export interface LeaderboardEntry {
  rank: number;
  address: string;
  code: string;
  total_referrals: number;
  completed_referrals: number;
  total_earnings: number;
}

export interface CreateReferrerRequest {
  address: string;
}

export interface CreateReferrerResponse {
  success: boolean;
  referrer?: Referrer;
  referral_link?: string;
  error?: string;
}

export interface TrackReferralRequest {
  referrer_code: string;
  referred_address: string;
  bounty_id: string;
  payout?: number;
}

export interface TrackReferralResponse {
  success: boolean;
  referral?: Referral;
  error?: string;
}

export interface CompleteReferralRequest {
  referral_id: number;
  payout: number;
}

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}

export interface PaginationParams {
  limit?: number;
  offset?: number;
}

export interface LeaderboardParams extends PaginationParams {
  timeframe?: 'all' | 'month' | 'week';
}
