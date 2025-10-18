# Historical Data CSV Files

This directory contains historical player value data used for tracking trade values over time.

## CSV Files

- **`historical_data_1qb.csv`** - Historical player values for 1QB leagues
- **`historical_data_superflex.csv`** - Historical player values for Superflex leagues

## How It Works

When a user selects their league type (1QB or Superflex) in the Trade Analysis section, the backend automatically loads the corresponding CSV file to calculate historical trade values.

- If "1QB League" is selected → uses `historical_data_1qb.csv`
- If "Superflex" is selected → uses `historical_data_superflex.csv`

## CSV Format

Each CSV file should have the following structure:

```csv
Date,Player Name 1,Player Name 2,2025 Early 1st,2025 Mid 1st,...
2024-01-01,5000,3500,4500,4000,...
2024-02-01,5200,3600,4600,4100,...
```

### Required Columns

1. **Date** (YYYY-MM-DD format) - First column
2. **Player Names** - Each player gets their own column with values
3. **Draft Picks** - Format: `YYYY Position Round` (e.g., "2025 Mid 1st")

### Draft Pick Formats

The system recognizes these pick formats:
- `2025 Early 1st`
- `2025 Mid 1st`
- `2025 Late 1st`
- `2025 Early 2nd`
- ... and so on

## Data Sources

The values in these CSVs typically come from:
- KeepTradeCut dynasty rankings (historical snapshots)
- DynastyProcess trade values
- Fantasy Pros dynasty rankings
- Your own custom valuations

## Updating the Data

To update historical values:

1. Export new data from your source (KTC, DynastyProcess, etc.)
2. Format it to match the CSV structure above
3. Replace the appropriate file:
   - Replace `historical_data_1qb.csv` for 1QB league updates
   - Replace `historical_data_superflex.csv` for Superflex league updates
4. Redeploy the backend

## Current Setup

**Note:** Currently, both CSV files are copies of the same data. You should:

1. **Update `historical_data_1qb.csv`** with 1QB-specific player values
2. **Update `historical_data_superflex.csv`** with Superflex-specific values

The main differences between 1QB and Superflex values:
- **QBs are MORE valuable** in Superflex
- **RBs/WRs/TEs** typically have similar values in both formats
- **Draft picks** may have different values (early picks more valuable in Superflex due to QB value)

## Backend Implementation

The `historicalDataService.js` file handles:
- Loading the appropriate CSV based on league type
- Caching loaded data for performance
- Matching player names between Sleeper and CSV data
- Calculating trade values over time

### Cache Behavior

- Each CSV file is loaded once and cached in memory
- Separate caches for 1QB and Superflex data
- Cache persists until server restart

## File Size Considerations

- Current files are ~3.4MB each
- This is acceptable for deployment
- If files grow too large (>10MB), consider:
  - Reducing date granularity (monthly instead of daily)
  - Limiting to top 500-1000 players
  - Using a database instead of CSV

## Testing

After updating CSV files, test with:

```bash
# Start backend
npm run dev

# Test endpoint
curl -X POST http://localhost:3001/api/trades/historical-values \
  -H "Content-Type: application/json" \
  -d '{
    "trade": {...},
    "sleeperPlayers": {...},
    "startDate": "2024-01-01",
    "leagueType": "oneQB"
  }'
```

## Troubleshooting

### "Error loading historical data"
- Check that both CSV files exist
- Verify CSV format (Date column first)
- Check for parsing errors in logs

### "No historical data available"
- Ensure CSV has dates matching or after the trade date
- Check date format is YYYY-MM-DD
- Verify player names match between Sleeper and CSV

### Values seem incorrect
- Verify you're using the right CSV file (1QB vs Superflex)
- Check player name matching (case-sensitive)
- Ensure values are numeric (not text)
