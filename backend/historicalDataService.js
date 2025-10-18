import { readFileSync } from 'fs';
import { parse } from 'csv-parse/sync';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

let historicalData1QB = null;
let historicalDataSuperflex = null;

/**
 * Load and parse the historical CSV data
 * Returns an object with dates as keys and player values as nested objects
 * @param {string} leagueType - Either 'oneQB' or 'superflex'
 */
export function loadHistoricalData(leagueType = 'oneQB') {
  // Check if already loaded
  const cache = leagueType === 'superflex' ? historicalDataSuperflex : historicalData1QB;
  if (cache) {
    return cache;
  }

  try {
    // Determine which CSV file to load
    const csvFileName = leagueType === 'superflex'
      ? 'historical_data_superflex.csv'
      : 'historical_data_1qb.csv';

    const csvPath = join(__dirname, csvFileName);
    const fileContent = readFileSync(csvPath, 'utf-8');

    // Parse CSV
    const records = parse(fileContent, {
      columns: true,
      skip_empty_lines: true,
      trim: true
    });

    // Transform into a more usable format
    // Structure: { 'YYYY-MM-DD': { 'Player Name': value, ... }, ... }
    const parsedData = {};

    records.forEach(record => {
      const date = record.Date;
      if (!date) return;

      parsedData[date] = {};

      // For each column (except Date), store the player value
      Object.keys(record).forEach(playerName => {
        if (playerName !== 'Date') {
          const value = parseFloat(record[playerName]);
          parsedData[date][playerName] = isNaN(value) ? 0 : value;
        }
      });
    });

    // Cache the loaded data
    if (leagueType === 'superflex') {
      historicalDataSuperflex = parsedData;
    } else {
      historicalData1QB = parsedData;
    }

    console.log(`Loaded ${leagueType} historical data for ${Object.keys(parsedData).length} dates`);
    return parsedData;
  } catch (error) {
    console.error('Error loading historical data:', error);
    return {};
  }
}

/**
 * Get historical values for a specific player
 * @param {string} leagueType - Either 'oneQB' or 'superflex'
 */
export function getPlayerHistory(playerName, startDate = null, endDate = null, leagueType = 'oneQB') {
  const data = loadHistoricalData(leagueType);
  const history = [];

  const dates = Object.keys(data).sort();

  for (const date of dates) {
    if (startDate && date < startDate) continue;
    if (endDate && date > endDate) break;

    const value = data[date][playerName] || 0;
    history.push({ date, value });
  }

  return history;
}

/**
 * Match Sleeper player name to historical data player name
 * Uses fuzzy matching similar to KTC matching
 */
export function matchSleeperToHistorical(sleeperPlayerName, historicalData) {
  // Direct match
  if (historicalData[sleeperPlayerName]) {
    return sleeperPlayerName;
  }

  // Normalize and try fuzzy match
  const normalizedSleeper = sleeperPlayerName.toLowerCase().replace(/[^a-z\s]/g, '');

  for (const historicalName of Object.keys(historicalData)) {
    const normalizedHistorical = historicalName.toLowerCase().replace(/[^a-z\s]/g, '');
    if (normalizedSleeper === normalizedHistorical) {
      return historicalName;
    }
  }

  return null;
}

/**
 * Match draft pick notation to historical data format
 * Converts Sleeper format to historical data format
 */
export function matchPickToHistorical(pick, historicalData) {
  // Try different pick formats
  const season = pick.season;
  const round = pick.round;

  // Common formats in the CSV: "2025 Early 1st", "2025 Mid 2nd", "2025 Late 3rd"
  const positions = ['Early', 'Mid', 'Late'];
  const roundNames = ['1st', '2nd', '3rd', '4th'];

  for (const position of positions) {
    const pickName = `${season} ${position} ${roundNames[round - 1]}`;
    if (historicalData[pickName] !== undefined) {
      return pickName;
    }
  }

  // Default to Mid position if we can't determine
  const defaultName = `${season} Mid ${roundNames[round - 1]}`;
  return defaultName;
}

/**
 * Calculate historical trade values for a specific trade
 * Returns data points for graphing over time
 * @param {string} leagueType - Either 'oneQB' or 'superflex'
 */
export function calculateTradeHistory(trade, sleeperPlayers, startDate = null, leagueType = 'oneQB') {
  const data = loadHistoricalData(leagueType);

  // Get all dates sorted
  const allDates = Object.keys(data).sort();

  // Filter dates to start from trade date or startDate
  let relevantDates = allDates;
  if (startDate) {
    relevantDates = allDates.filter(date => date >= startDate);
  }

  // Sample dates monthly instead of every date for better performance
  const monthlyDates = sampleMonthly(relevantDates);

  const result = [];

  for (const date of monthlyDates) {
    const dateData = data[date];
    if (!dateData) continue;

    // Calculate values for each roster involved
    const rosterValues = {};

    trade.roster_ids?.forEach(rosterId => {
      rosterValues[rosterId] = {
        received: 0,
        given: 0
      };
    });

    // Process player adds (what each roster received)
    if (trade.adds) {
      Object.entries(trade.adds).forEach(([playerId, rosterId]) => {
        const player = sleeperPlayers[playerId];
        if (!player) return;

        const playerName = `${player.first_name} ${player.last_name}`;
        const matchedName = matchSleeperToHistorical(playerName, dateData);

        if (matchedName && rosterValues[rosterId]) {
          const value = dateData[matchedName] || 0;
          rosterValues[rosterId].received += value;
        }
      });
    }

    // Process player drops (what each roster gave away)
    if (trade.drops) {
      Object.entries(trade.drops).forEach(([playerId, rosterId]) => {
        const player = sleeperPlayers[playerId];
        if (!player) return;

        const playerName = `${player.first_name} ${player.last_name}`;
        const matchedName = matchSleeperToHistorical(playerName, dateData);

        if (matchedName && rosterValues[rosterId]) {
          const value = dateData[matchedName] || 0;
          rosterValues[rosterId].given += value;
        }
      });
    }

    // Process draft picks
    if (trade.draft_picks) {
      trade.draft_picks.forEach(pick => {
        const pickName = matchPickToHistorical(pick, dateData);
        const pickValue = dateData[pickName] || 0;

        const givingRosterId = pick.previous_owner_id;
        const receivingRosterId = pick.owner_id;

        if (rosterValues[receivingRosterId]) {
          rosterValues[receivingRosterId].received += pickValue;
        }

        if (rosterValues[givingRosterId]) {
          rosterValues[givingRosterId].given += pickValue;
        }
      });
    }

    // Calculate net values
    Object.keys(rosterValues).forEach(rosterId => {
      rosterValues[rosterId].netValue = rosterValues[rosterId].received - rosterValues[rosterId].given;
    });

    result.push({
      date,
      rosterValues
    });
  }

  return result;
}

/**
 * Sample dates to get approximately one date per month
 */
function sampleMonthly(dates) {
  if (dates.length === 0) return [];

  const monthly = [];
  let lastMonth = null;

  for (const date of dates) {
    const [year, month] = date.split('-');
    const yearMonth = `${year}-${month}`;

    if (yearMonth !== lastMonth) {
      monthly.push(date);
      lastMonth = yearMonth;
    }
  }

  return monthly;
}

export default {
  loadHistoricalData,
  getPlayerHistory,
  matchSleeperToHistorical,
  matchPickToHistorical,
  calculateTradeHistory
};
