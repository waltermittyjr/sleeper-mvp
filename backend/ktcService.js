import axios from 'axios';
import * as cheerio from 'cheerio';

let cachedPlayerValues = {};
let lastFetchTime = null;
const CACHE_DURATION = 3600000; // 1 hour in milliseconds

/**
 * Fetches player values from KeepTradeCut
 * Returns a map of player names to their values
 */
export async function fetchPlayerValues() {
  // Return cached values if still fresh
  if (lastFetchTime && Date.now() - lastFetchTime < CACHE_DURATION) {
    console.log('Using cached KeepTradeCut values');
    return cachedPlayerValues;
  }

  try {
    console.log('Fetching fresh KeepTradeCut values...');
    const response = await axios.get('https://keeptradecut.com/dynasty-rankings', {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36'
      }
    });

    const $ = cheerio.load(response.data);
    const scriptTags = $('script');

    let playersArray = null;

    // Find the script tag containing playersArray
    scriptTags.each((i, script) => {
      const content = $(script).html();
      if (content && content.includes('var playersArray')) {
        // Extract the playersArray JSON
        const match = content.match(/var playersArray = (\[[\s\S]*?\]);/);
        if (match) {
          try {
            playersArray = JSON.parse(match[1]);
          } catch (e) {
            console.error('Error parsing playersArray:', e);
          }
        }
      }
    });

    if (!playersArray) {
      console.error('Could not find playersArray in page');
      return cachedPlayerValues; // Return old cache if available
    }

    // Build a map of player data
    const playerValues = {};

    playersArray.forEach(player => {
      const playerName = player.playerName;
      const value = player.value || 0;
      const oneQBValue = player.oneQBValues?.value || value;
      const superflexValue = player.superflexValues?.value || value;

      playerValues[playerName] = {
        name: playerName,
        value: value,
        oneQBValue: oneQBValue,
        superflexValue: superflexValue,
        position: player.position,
        team: player.team,
        age: player.age,
        playerId: player.playerID,
        sleeperId: player.sleeperId // If available
      };
    });

    cachedPlayerValues = playerValues;
    lastFetchTime = Date.now();

    console.log(`Successfully fetched ${Object.keys(playerValues).length} player values from KeepTradeCut`);
    return playerValues;

  } catch (error) {
    console.error('Error fetching KeepTradeCut data:', error.message);
    return cachedPlayerValues; // Return old cache if available
  }
}

/**
 * Gets the value for a specific player by name
 */
export async function getPlayerValue(playerName, leagueType = 'oneQB') {
  const values = await fetchPlayerValues();
  const player = values[playerName];

  if (!player) {
    return null;
  }

  return leagueType === 'superflex' ? player.superflexValue : player.oneQBValue;
}

/**
 * Match Sleeper player ID to KTC player name
 * This is a helper function since player IDs may not directly match
 */
export function matchSleeperToKTC(sleeperPlayerName, ktcPlayers) {
  // Direct name match
  if (ktcPlayers[sleeperPlayerName]) {
    return ktcPlayers[sleeperPlayerName];
  }

  // Try normalized name matching (remove punctuation, lowercase)
  const normalizedSleeperName = sleeperPlayerName.toLowerCase().replace(/[^a-z\s]/g, '');

  for (const [ktcName, ktcData] of Object.entries(ktcPlayers)) {
    const normalizedKTCName = ktcName.toLowerCase().replace(/[^a-z\s]/g, '');
    if (normalizedSleeperName === normalizedKTCName) {
      return ktcData;
    }
  }

  return null;
}

export default {
  fetchPlayerValues,
  getPlayerValue,
  matchSleeperToKTC
};
