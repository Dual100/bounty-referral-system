# Referral System

**Bounty #69 - $30 USDC**

A complete referral tracking system for bounty boards. Track referrals, manage bonuses, and view leaderboards.

## Features

- Unique referral links for each user
- Track who referred whom
- Automatic bonus calculation on bounty completion
- Click tracking with privacy-preserving IP hashing
- Leaderboard with timeframe filters
- Admin endpoints for payout management
- Rate limiting and security headers
- SQLite database for easy deployment

## Quick Start

### Local Development

```bash
# Install dependencies
npm install

# Copy environment file
cp .env.example .env

# Start development server
npm run dev

# Or with auto-reload
npm run dev:watch
```

### Production Build

```bash
# Build TypeScript
npm run build

# Start production server
npm start
```

### Docker

```bash
# Build image
docker build -t referral-system .

# Run container
docker run -d \
  -p 3000:3000 \
  -v referral-data:/app/data \
  -e BASE_URL=https://your-domain.com \
  -e API_KEY=your-secret-key \
  referral-system
```

## API Endpoints

### Health Check

```bash
GET /health
```

Response:
```json
{
  "success": true,
  "status": "healthy",
  "timestamp": "2024-01-15T10:30:00.000Z",
  "version": "1.0.0"
}
```

### Register as Referrer

```bash
POST /referrers
Content-Type: application/json

{
  "address": "0x742d35Cc6634C0532925a3b844Bc9e7595f0ab12"
}
```

Response:
```json
{
  "success": true,
  "message": "Referrer registered successfully",
  "data": {
    "referrer": {
      "id": 1,
      "address": "0x742d35cc6634c0532925a3b844bc9e7595f0ab12",
      "code": "AbC12xYz",
      "created_at": "2024-01-15T10:30:00"
    },
    "referral_link": "https://your-domain.com/ref/AbC12xYz"
  }
}
```

### Track Referral Click

```bash
GET /ref/:code
```

Tracks the click and redirects to bounty board. Sets a 30-day cookie for attribution.

Query parameters:
- `redirect` - Custom redirect URL (default: BOUNTY_BOARD_URL)

### Track Successful Referral

```bash
POST /referrals/track
Content-Type: application/json
X-API-Key: your-api-key

{
  "referrer_code": "AbC12xYz",
  "referred_address": "0x1234567890123456789012345678901234567890",
  "bounty_id": "bounty-123"
}
```

Response:
```json
{
  "success": true,
  "message": "Referral tracked successfully",
  "data": {
    "id": 1,
    "referrer_code": "AbC12xYz",
    "referred_address": "0x1234567890123456789012345678901234567890",
    "bounty_id": "bounty-123",
    "status": "pending",
    "payout": 0,
    "created_at": "2024-01-15T10:35:00"
  }
}
```

### Complete Referral (Bounty Completed)

```bash
POST /referrals/:id/complete
Content-Type: application/json
X-API-Key: your-api-key

{
  "bounty_payout": 100
}
```

Response:
```json
{
  "success": true,
  "message": "Referral completed successfully",
  "data": {
    "referral": {
      "id": 1,
      "status": "completed",
      "payout": 10
    },
    "bonus_percent": 10,
    "payout": 10
  }
}
```

### Mark Referral as Paid

```bash
POST /referrals/:id/pay
X-API-Key: your-api-key
```

### Get Referrer Stats

```bash
GET /referrers/:address/stats
```

Response:
```json
{
  "success": true,
  "data": {
    "address": "0x742d35cc6634c0532925a3b844bc9e7595f0ab12",
    "code": "AbC12xYz",
    "total_clicks": 150,
    "total_referrals": 25,
    "pending_referrals": 5,
    "completed_referrals": 15,
    "paid_referrals": 5,
    "total_earnings": 250.50,
    "pending_earnings": 150.00
  }
}
```

### Get Referrer's Referrals

```bash
GET /referrers/:address/referrals
```

### Leaderboard

```bash
GET /leaderboard?limit=10&timeframe=month
```

Query parameters:
- `limit` - Number of entries (max 100, default 10)
- `timeframe` - Filter: `all`, `month`, `week`

Response:
```json
{
  "success": true,
  "data": {
    "timeframe": "month",
    "entries": [
      {
        "rank": 1,
        "address": "0x742d35cc6634c0532925a3b844bc9e7595f0ab12",
        "code": "AbC12xYz",
        "total_referrals": 25,
        "completed_referrals": 20,
        "total_earnings": 500.00
      }
    ]
  }
}
```

### Admin: Get Pending Payouts

```bash
GET /admin/pending-payouts
X-API-Key: your-api-key
```

### Admin: Batch Mark as Paid

```bash
POST /admin/batch-pay
Content-Type: application/json
X-API-Key: your-api-key

{
  "ids": [1, 2, 3, 4, 5]
}
```

## Integration Example

### Bounty Board Integration

1. When a user clicks a referral link, they land on your bounty board with `?ref=CODE`
2. Store the referral code (from URL or cookie)
3. When user completes a bounty, call the track and complete endpoints:

```javascript
// When user signs up via referral
const refCode = new URLSearchParams(window.location.search).get('ref');
if (refCode) {
  await fetch('/referrals/track', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-API-Key': API_KEY
    },
    body: JSON.stringify({
      referrer_code: refCode,
      referred_address: userAddress,
      bounty_id: bountyId
    })
  });
}

// When bounty is completed and paid
await fetch(`/referrals/${referralId}/complete`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'X-API-Key': API_KEY
  },
  body: JSON.stringify({
    bounty_payout: 100 // USDC
  })
});
```

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `PORT` | Server port | 3000 |
| `BASE_URL` | Base URL for referral links | http://localhost:3000 |
| `BOUNTY_BOARD_URL` | Redirect URL after click | https://bounties.openclaw.ai |
| `REFERRAL_BONUS_PERCENT` | Bonus % of bounty | 10 |
| `DATABASE_PATH` | SQLite database path | ./data/referrals.db |
| `API_KEY` | API key for admin endpoints | (none) |
| `IP_SALT` | Salt for IP hashing | referral-salt |

## Database Schema

### referrers
| Column | Type | Description |
|--------|------|-------------|
| id | INTEGER | Primary key |
| address | TEXT | Ethereum address (unique) |
| code | TEXT | Unique referral code |
| created_at | TEXT | ISO timestamp |

### referrals
| Column | Type | Description |
|--------|------|-------------|
| id | INTEGER | Primary key |
| referrer_code | TEXT | FK to referrers |
| referred_address | TEXT | Referred user address |
| bounty_id | TEXT | Bounty identifier |
| status | TEXT | pending/completed/paid/expired |
| payout | REAL | Bonus amount |
| created_at | TEXT | ISO timestamp |
| completed_at | TEXT | Completion timestamp |

### clicks
| Column | Type | Description |
|--------|------|-------------|
| id | INTEGER | Primary key |
| referrer_code | TEXT | FK to referrers |
| timestamp | TEXT | ISO timestamp |
| ip_hash | TEXT | Privacy-preserving IP hash |

## Security

- Rate limiting: 100 req/15min general, 10 req/hour for registration
- Helmet.js security headers
- CORS enabled
- IP hashing for privacy
- API key authentication for admin endpoints
- Input validation on all endpoints
- SQL injection prevention via parameterized queries

## License

MIT
