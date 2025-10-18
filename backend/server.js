import express from 'express';
import cors from 'cors';
import axios from 'axios';
import Database from 'better-sqlite3';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { existsSync, mkdirSync } from 'fs';
import cron from 'node-cron';
import { fetchPlayerValues, matchSleeperToKTC } from './ktcService.js';
import { calculateTradeHistory } from './historicalDataService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const app = express();
const PORT = process.env.PORT || 8080;
const SLEEPER_API_BASE = 'https://api.sleeper.app/v1';

// Ensure data directory exists
const dataDir = join(__dirname, 'data');
if (!existsSync(dataDir)) {
  mkdirSync(dataDir, { recursive: true });
}

// Initialize SQLite database
const db = new Database(join(dataDir, 'trades.db'));

// Create tables
db.exec(`
  CREATE TABLE IF NOT EXISTS tracked_trades (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    league_id TEXT NOT NULL,
    transaction_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    user_name TEXT NOT NULL,
    trade_data TEXT NOT NULL,
    tracked_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(league_id, transaction_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS trade_snapshots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tracked_trade_id INTEGER NOT NULL,
    snapshot_data TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (tracked_trade_id) REFERENCES tracked_trades(id)
  );
`);

app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

// Get league information
app.get('/api/league/:leagueId', async (req, res) => {
  try {
    const { leagueId } = req.params;
    const response = await axios.get(`${SLEEPER_API_BASE}/league/${leagueId}`);
    res.json(response.data);
  } catch (error) {
    res.status(error.response?.status || 500).json({
      error: 'Failed to fetch league information',
      message: error.message
    });
  }
});

// Get league rosters
app.get('/api/league/:leagueId/rosters', async (req, res) => {
  try {
    const { leagueId } = req.params;
    const response = await axios.get(`${SLEEPER_API_BASE}/league/${leagueId}/rosters`);
    res.json(response.data);
  } catch (error) {
    res.status(error.response?.status || 500).json({
      error: 'Failed to fetch rosters',
      message: error.message
    });
  }
});

// Get league users
app.get('/api/league/:leagueId/users', async (req, res) => {
  try {
    const { leagueId } = req.params;
    const response = await axios.get(`${SLEEPER_API_BASE}/league/${leagueId}/users`);
    res.json(response.data);
  } catch (error) {
    res.status(error.response?.status || 500).json({
      error: 'Failed to fetch users',
      message: error.message
    });
  }
});

// Get all transactions for a league (across all weeks)
app.get('/api/league/:leagueId/transactions', async (req, res) => {
  try {
    const { leagueId } = req.params;

    // Get league info to determine the number of weeks
    const leagueResponse = await axios.get(`${SLEEPER_API_BASE}/league/${leagueId}`);
    const league = leagueResponse.data;

    // Get current NFL state to know the current week
    const stateResponse = await axios.get(`${SLEEPER_API_BASE}/state/nfl`);
    const currentWeek = stateResponse.data.week;

    // Fetch transactions for all weeks (1 to current week)
    const weeks = Array.from({ length: currentWeek }, (_, i) => i + 1);
    const transactionPromises = weeks.map(week =>
      axios.get(`${SLEEPER_API_BASE}/league/${leagueId}/transactions/${week}`)
        .then(response => response.data)
        .catch(() => []) // Return empty array if week has no transactions
    );

    const allTransactions = await Promise.all(transactionPromises);

    // Flatten and filter for trades only
    const trades = allTransactions
      .flat()
      .filter(transaction => transaction.type === 'trade')
      .sort((a, b) => b.status_updated - a.status_updated); // Most recent first

    res.json(trades);
  } catch (error) {
    res.status(error.response?.status || 500).json({
      error: 'Failed to fetch transactions',
      message: error.message
    });
  }
});

// Get all NFL players (for displaying player names)
app.get('/api/players', async (req, res) => {
  try {
    const response = await axios.get(`${SLEEPER_API_BASE}/players/nfl`);
    res.json(response.data);
  } catch (error) {
    res.status(error.response?.status || 500).json({
      error: 'Failed to fetch players',
      message: error.message
    });
  }
});

// Get KTC player values
app.get('/api/ktc/values', async (req, res) => {
  try {
    const values = await fetchPlayerValues();
    res.json(values);
  } catch (error) {
    res.status(500).json({
      error: 'Failed to fetch KTC values',
      message: error.message
    });
  }
});

// Calculate trade values with KTC data
app.post('/api/trades/calculate-value', async (req, res) => {
  try {
    const { trade, sleeperPlayers, leagueType = 'oneQB' } = req.body;
    const ktcValues = await fetchPlayerValues();

    // Helper function to get player name from Sleeper ID
    const getPlayerName = (playerId) => {
      const player = sleeperPlayers[playerId];
      if (!player) return null;
      return `${player.first_name} ${player.last_name}`;
    };

    // Calculate values for each roster involved
    const rosterValues = {};

    trade.roster_ids?.forEach(rosterId => {
      rosterValues[rosterId] = {
        received: 0,
        given: 0,
        receivedItems: [],
        givenItems: []
      };
    });

    // Process player adds (what each roster received)
    if (trade.adds) {
      Object.entries(trade.adds).forEach(([playerId, rosterId]) => {
        const playerName = getPlayerName(playerId);
        if (playerName) {
          const ktcPlayer = matchSleeperToKTC(playerName, ktcValues);
          const value = ktcPlayer ? (leagueType === 'superflex' ? ktcPlayer.superflexValue : ktcPlayer.oneQBValue) : 0;

          if (rosterValues[rosterId]) {
            rosterValues[rosterId].received += value;
            rosterValues[rosterId].receivedItems.push({
              name: playerName,
              value: value,
              type: 'player'
            });
          }
        }
      });
    }

    // Process player drops (what each roster gave away)
    if (trade.drops) {
      Object.entries(trade.drops).forEach(([playerId, rosterId]) => {
        const playerName = getPlayerName(playerId);
        if (playerName) {
          const ktcPlayer = matchSleeperToKTC(playerName, ktcValues);
          const value = ktcPlayer ? (leagueType === 'superflex' ? ktcPlayer.superflexValue : ktcPlayer.oneQBValue) : 0;

          if (rosterValues[rosterId]) {
            rosterValues[rosterId].given += value;
            rosterValues[rosterId].givenItems.push({
              name: playerName,
              value: value,
              type: 'player'
            });
          }
        }
      });
    }

    // Process draft picks
    // In Sleeper API:
    // - previous_owner_id: who had the pick before trade (who's giving it away)
    // - owner_id: who has the pick after trade (who's receiving it)
    // - roster_id: the original owner of the pick (which team's pick it is)
    if (trade.draft_picks) {
      trade.draft_picks.forEach(pick => {
        const pickValue = estimatePickValue(pick, leagueType);

        // Who's giving away the pick
        const givingRosterId = pick.previous_owner_id;
        // Who's receiving the pick
        const receivingRosterId = pick.owner_id;

        // Add to receiving roster
        if (rosterValues[receivingRosterId]) {
          rosterValues[receivingRosterId].received += pickValue;
          rosterValues[receivingRosterId].receivedItems.push({
            name: `${pick.season} Round ${pick.round}`,
            value: pickValue,
            type: 'pick'
          });
        }

        // Subtract from giving roster
        if (rosterValues[givingRosterId]) {
          rosterValues[givingRosterId].given += pickValue;
          rosterValues[givingRosterId].givenItems.push({
            name: `${pick.season} Round ${pick.round}`,
            value: pickValue,
            type: 'pick'
          });
        }
      });
    }

    // Calculate net value for each roster
    Object.keys(rosterValues).forEach(rosterId => {
      rosterValues[rosterId].netValue = rosterValues[rosterId].received - rosterValues[rosterId].given;
    });

    res.json({
      success: true,
      rosterValues,
      calculatedAt: new Date().toISOString()
    });

  } catch (error) {
    res.status(500).json({
      error: 'Failed to calculate trade value',
      message: error.message
    });
  }
});

// Helper function to estimate draft pick values
function estimatePickValue(pick, leagueType = 'oneQB') {
  const currentYear = new Date().getFullYear();
  const yearsOut = pick.season - currentYear;

  // Base values for picks (these are rough estimates, can be refined)
  const baseValues = leagueType === 'superflex'
    ? { 1: 6000, 2: 3000, 3: 1500, 4: 500 }
    : { 1: 5000, 2: 2500, 3: 1200, 4: 400 };

  const baseValue = baseValues[pick.round] || 200;

  // Depreciate future picks slightly
  const depreciationFactor = Math.pow(0.9, yearsOut);

  return Math.round(baseValue * depreciationFactor);
}

// Track a trade with initial value snapshot
app.post('/api/trades/track', async (req, res) => {
  try {
    const { leagueId, transactionId, userId, userName, tradeData, valueData, sleeperPlayers, leagueType } = req.body;

    const stmt = db.prepare(`
      INSERT INTO tracked_trades (league_id, transaction_id, user_id, user_name, trade_data)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(league_id, transaction_id, user_id) DO UPDATE SET
        trade_data = excluded.trade_data,
        tracked_at = CURRENT_TIMESTAMP
    `);

    const result = stmt.run(
      leagueId,
      transactionId,
      userId,
      userName,
      JSON.stringify(tradeData)
    );

    const trackedTradeId = result.lastInsertRowid || result.changes;

    // Create initial value snapshot if value data provided
    if (valueData || sleeperPlayers) {
      let snapshotData = valueData;

      // If value data not provided, calculate it
      if (!snapshotData && sleeperPlayers) {
        const ktcValues = await fetchPlayerValues();
        const getPlayerName = (playerId) => {
          const player = sleeperPlayers[playerId];
          if (!player) return null;
          return `${player.first_name} ${player.last_name}`;
        };

        const rosterValues = {};
        tradeData.roster_ids?.forEach(rosterId => {
          rosterValues[rosterId] = { received: 0, given: 0, receivedItems: [], givenItems: [] };
        });

        // Calculate values (same logic as calculate-value endpoint)
        if (tradeData.adds) {
          Object.entries(tradeData.adds).forEach(([playerId, rosterId]) => {
            const playerName = getPlayerName(playerId);
            if (playerName && rosterValues[rosterId]) {
              const ktcPlayer = matchSleeperToKTC(playerName, ktcValues);
              const value = ktcPlayer ? (leagueType === 'superflex' ? ktcPlayer.superflexValue : ktcPlayer.oneQBValue) : 0;
              rosterValues[rosterId].received += value;
              rosterValues[rosterId].receivedItems.push({ name: playerName, value, type: 'player' });
            }
          });
        }

        if (tradeData.drops) {
          Object.entries(tradeData.drops).forEach(([playerId, rosterId]) => {
            const playerName = getPlayerName(playerId);
            if (playerName && rosterValues[rosterId]) {
              const ktcPlayer = matchSleeperToKTC(playerName, ktcValues);
              const value = ktcPlayer ? (leagueType === 'superflex' ? ktcPlayer.superflexValue : ktcPlayer.oneQBValue) : 0;
              rosterValues[rosterId].given += value;
              rosterValues[rosterId].givenItems.push({ name: playerName, value, type: 'player' });
            }
          });
        }

        if (tradeData.draft_picks) {
          tradeData.draft_picks.forEach(pick => {
            const pickValue = estimatePickValue(pick, leagueType);

            // Who's giving away the pick
            const givingRosterId = pick.previous_owner_id;
            // Who's receiving the pick
            const receivingRosterId = pick.owner_id;

            // Add to receiving roster
            if (rosterValues[receivingRosterId]) {
              rosterValues[receivingRosterId].received += pickValue;
              rosterValues[receivingRosterId].receivedItems.push({ name: `${pick.season} Round ${pick.round}`, value: pickValue, type: 'pick' });
            }

            // Subtract from giving roster
            if (rosterValues[givingRosterId]) {
              rosterValues[givingRosterId].given += pickValue;
              rosterValues[givingRosterId].givenItems.push({ name: `${pick.season} Round ${pick.round}`, value: pickValue, type: 'pick' });
            }
          });
        }

        Object.keys(rosterValues).forEach(rosterId => {
          rosterValues[rosterId].netValue = rosterValues[rosterId].received - rosterValues[rosterId].given;
        });

        snapshotData = { rosterValues, calculatedAt: new Date().toISOString() };
      }

      // Store initial snapshot
      const snapshotStmt = db.prepare(`
        INSERT INTO trade_snapshots (tracked_trade_id, snapshot_data)
        VALUES (?, ?)
      `);

      snapshotStmt.run(trackedTradeId, JSON.stringify(snapshotData));
    }

    res.json({
      success: true,
      trackedTradeId: trackedTradeId
    });
  } catch (error) {
    console.error('Track trade error:', error);
    res.status(500).json({
      error: 'Failed to track trade',
      message: error.message
    });
  }
});

// Get tracked trades for a user
app.get('/api/trades/tracked/:userId', (req, res) => {
  try {
    const { userId } = req.params;

    const stmt = db.prepare(`
      SELECT * FROM tracked_trades
      WHERE user_id = ?
      ORDER BY tracked_at DESC
    `);

    const trades = stmt.all(userId);
    const parsedTrades = trades.map(trade => ({
      ...trade,
      trade_data: JSON.parse(trade.trade_data)
    }));

    res.json(parsedTrades);
  } catch (error) {
    res.status(500).json({
      error: 'Failed to fetch tracked trades',
      message: error.message
    });
  }
});

// Create a snapshot of a tracked trade
app.post('/api/trades/:trackedTradeId/snapshot', (req, res) => {
  try {
    const { trackedTradeId } = req.params;
    const { snapshotData } = req.body;

    const stmt = db.prepare(`
      INSERT INTO trade_snapshots (tracked_trade_id, snapshot_data)
      VALUES (?, ?)
    `);

    const result = stmt.run(trackedTradeId, JSON.stringify(snapshotData));

    res.json({
      success: true,
      snapshotId: result.lastInsertRowid
    });
  } catch (error) {
    res.status(500).json({
      error: 'Failed to create snapshot',
      message: error.message
    });
  }
});

// Get snapshots for a tracked trade
app.get('/api/trades/:trackedTradeId/snapshots', (req, res) => {
  try {
    const { trackedTradeId } = req.params;

    const stmt = db.prepare(`
      SELECT * FROM trade_snapshots
      WHERE tracked_trade_id = ?
      ORDER BY created_at ASC
    `);

    const snapshots = stmt.all(trackedTradeId);
    const parsedSnapshots = snapshots.map(snapshot => ({
      ...snapshot,
      snapshot_data: JSON.parse(snapshot.snapshot_data)
    }));

    res.json(parsedSnapshots);
  } catch (error) {
    res.status(500).json({
      error: 'Failed to fetch snapshots',
      message: error.message
    });
  }
});

// Get historical trade values over time
app.post('/api/trades/historical-values', async (req, res) => {
  try {
    const { trade, sleeperPlayers, startDate, leagueType } = req.body;

    if (!trade || !sleeperPlayers) {
      return res.status(400).json({
        error: 'Missing required parameters',
        message: 'trade and sleeperPlayers are required'
      });
    }

    // Default to oneQB if not specified
    const type = leagueType || 'oneQB';

    const historicalValues = calculateTradeHistory(trade, sleeperPlayers, startDate, type);

    res.json({
      success: true,
      historicalValues
    });
  } catch (error) {
    console.error('Historical values error:', error);
    res.status(500).json({
      error: 'Failed to calculate historical values',
      message: error.message
    });
  }
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
