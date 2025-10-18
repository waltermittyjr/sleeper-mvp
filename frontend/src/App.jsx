import { useState, useEffect } from 'react';
import axios from 'axios';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import './App.css';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:3001';

function App() {
  const [leagueId, setLeagueId] = useState('');
  const [league, setLeague] = useState(null);
  const [users, setUsers] = useState([]);
  const [rosters, setRosters] = useState([]);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [trades, setTrades] = useState([]);
  const [selectedTrade, setSelectedTrade] = useState(null);
  const [players, setPlayers] = useState({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [step, setStep] = useState(1);
  const [tradeValues, setTradeValues] = useState(null);
  const [showGraph, setShowGraph] = useState(false);
  const [leagueType, setLeagueType] = useState('oneQB');
  const [historicalData, setHistoricalData] = useState(null);
  const [loadingHistorical, setLoadingHistorical] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState('date');

  // Fetch players data on mount
  useEffect(() => {
    const fetchPlayers = async () => {
      try {
        const response = await axios.get(`${API_BASE}/api/players`);
        setPlayers(response.data);
      } catch (err) {
        console.error('Failed to fetch players:', err);
      }
    };
    fetchPlayers();
  }, []);

  // Dark mode effect
  useEffect(() => {
    if (darkMode) {
      document.documentElement.setAttribute('data-theme', 'dark');
    } else {
      document.documentElement.setAttribute('data-theme', 'light');
    }
  }, [darkMode]);

  const toggleDarkMode = () => {
    setDarkMode(!darkMode);
  };

  // Recalculate trade values and refetch historical data when league type changes
  useEffect(() => {
    if (showGraph && selectedTrade) {
      recalculateTradeValue();
    }
  }, [leagueType]); // Only run when leagueType changes

  const recalculateTradeValue = async () => {
    setLoading(true);
    setLoadingHistorical(true);
    try {
      const relevantPlayers = getRelevantPlayers(selectedTrade);

      // Calculate current values with new league type
      const response = await axios.post(`${API_BASE}/api/trades/calculate-value`, {
        trade: selectedTrade,
        sleeperPlayers: relevantPlayers,
        leagueType: leagueType
      });

      setTradeValues(response.data);

      // Fetch historical values with new league type
      fetchHistoricalValues();
    } catch (err) {
      setError('Failed to recalculate trade values.');
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleLeagueSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      // Fetch league info
      const leagueResponse = await axios.get(`${API_BASE}/api/league/${leagueId}`);
      setLeague(leagueResponse.data);

      // Fetch users
      const usersResponse = await axios.get(`${API_BASE}/api/league/${leagueId}/users`);
      setUsers(usersResponse.data);

      // Fetch rosters
      const rostersResponse = await axios.get(`${API_BASE}/api/league/${leagueId}/rosters`);
      setRosters(rostersResponse.data);

      setStep(2);
    } catch (err) {
      setError('Failed to fetch league information. Please check the League ID and try again.');
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleUserSelect = async (userId) => {
    setSelectedUserId(userId);
    setLoading(true);
    setError('');

    try {
      // Fetch all trades for the league
      const tradesResponse = await axios.get(`${API_BASE}/api/league/${leagueId}/transactions`);

      // Filter trades that involve the selected user
      const userTrades = tradesResponse.data.filter(trade => {
        const rosterIds = trade.roster_ids || [];
        const userRoster = rosters.find(r => r.owner_id === userId);
        return userRoster && rosterIds.includes(userRoster.roster_id);
      });

      setTrades(userTrades);
      setStep(3);
    } catch (err) {
      setError('Failed to fetch trades.');
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleTradeSelect = (trade) => {
    setSelectedTrade(trade);
    // Reset trade value state when selecting a new trade
    setTradeValues(null);
    setShowGraph(false);
    setHistoricalData(null);
    setStep(4);
  };

  const getPlayerName = (playerId) => {
    if (!playerId) return 'Unknown Player';
    const player = players[playerId];
    return player ? `${player.first_name} ${player.last_name} (${player.position})` : playerId;
  };

  const getPickDescription = (pickInfo) => {
    return `${pickInfo.season} Round ${pickInfo.round}${pickInfo.roster_id ? ` (Team ${pickInfo.roster_id})` : ''}`;
  };

  const getUserName = (userId) => {
    const user = users.find(u => u.user_id === userId);
    return user ? user.display_name : userId;
  };

  const getRosterOwner = (rosterId) => {
    const roster = rosters.find(r => r.roster_id === rosterId);
    if (!roster) return 'Unknown';
    return getUserName(roster.owner_id);
  };

  const getTradeParties = (trade) => {
    const parties = {};

    // Get all roster IDs involved in the trade
    const rosterIds = trade.roster_ids || [];

    rosterIds.forEach(rosterId => {
      const owner = getRosterOwner(rosterId);
      parties[rosterId] = {
        owner,
        adds: [],
        drops: []
      };
    });

    // Categorize adds by roster
    if (trade.adds) {
      Object.entries(trade.adds).forEach(([playerId, rosterId]) => {
        if (parties[rosterId]) {
          parties[rosterId].adds.push(playerId);
        }
      });
    }

    // Categorize drops by roster
    if (trade.drops) {
      Object.entries(trade.drops).forEach(([playerId, rosterId]) => {
        if (parties[rosterId]) {
          parties[rosterId].drops.push(playerId);
        }
      });
    }

    // Add draft picks
    // In Sleeper API:
    // - previous_owner_id: who had the pick before trade (who's giving it away)
    // - owner_id: who has the pick after trade (who's receiving it)
    // - roster_id: the original owner of the pick (which team's pick it is)
    if (trade.draft_picks) {
      trade.draft_picks.forEach(pick => {
        const givingRosterId = pick.previous_owner_id;
        const receivingRosterId = pick.owner_id;

        if (parties[givingRosterId]) {
          if (!parties[givingRosterId].picksGiven) {
            parties[givingRosterId].picksGiven = [];
          }
          parties[givingRosterId].picksGiven.push(pick);
        }

        if (parties[receivingRosterId]) {
          if (!parties[receivingRosterId].picksReceived) {
            parties[receivingRosterId].picksReceived = [];
          }
          parties[receivingRosterId].picksReceived.push(pick);
        }
      });
    }

    return parties;
  };

  // Helper to extract only relevant players from the trade
  const getRelevantPlayers = (trade) => {
    const relevantPlayerIds = new Set();

    // Get all player IDs from adds and drops
    if (trade.adds) {
      Object.keys(trade.adds).forEach(playerId => relevantPlayerIds.add(playerId));
    }
    if (trade.drops) {
      Object.keys(trade.drops).forEach(playerId => relevantPlayerIds.add(playerId));
    }

    // Create a smaller players object with only relevant players
    const relevantPlayers = {};
    relevantPlayerIds.forEach(playerId => {
      if (players[playerId]) {
        relevantPlayers[playerId] = players[playerId];
      }
    });

    return relevantPlayers;
  };

  const calculateTradeValue = async () => {
    setLoading(true);
    setLoadingHistorical(true);
    try {
      const relevantPlayers = getRelevantPlayers(selectedTrade);

      // Calculate current values
      const response = await axios.post(`${API_BASE}/api/trades/calculate-value`, {
        trade: selectedTrade,
        sleeperPlayers: relevantPlayers,
        leagueType: leagueType
      });

      setTradeValues(response.data);
      setShowGraph(true);

      // Fetch historical values
      fetchHistoricalValues();
    } catch (err) {
      setError('Failed to calculate trade values.');
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const fetchHistoricalValues = async () => {
    setLoadingHistorical(true);
    try {
      // Get trade date - convert Sleeper timestamp to YYYY-MM-DD
      const tradeDate = new Date(selectedTrade.status_updated);
      const startDate = tradeDate.toISOString().split('T')[0];

      const response = await axios.post(`${API_BASE}/api/trades/historical-values`, {
        trade: selectedTrade,
        sleeperPlayers: players,
        startDate: startDate,
        leagueType: leagueType
      });

      if (response.data.success) {
        setHistoricalData(response.data.historicalValues);
      }
    } catch (err) {
      console.error('Failed to fetch historical values:', err);
      // Don't show error to user, just log it
    } finally {
      setLoadingHistorical(false);
    }
  };

  // Prepare chart data from historical values
  const prepareChartData = (historicalValues) => {
    if (!historicalValues || historicalValues.length === 0) return [];

    return historicalValues.map(dataPoint => {
      const chartPoint = {
        date: dataPoint.date
      };

      // Add net value for each roster
      Object.entries(dataPoint.rosterValues).forEach(([rosterId, values]) => {
        chartPoint[`roster_${rosterId}`] = values.netValue;
      });

      return chartPoint;
    });
  };

  const trackTrade = async () => {
    setLoading(true);
    try {
      // First calculate the trade value if not already done
      let valueData = tradeValues;

      if (!valueData) {
        const relevantPlayers = getRelevantPlayers(selectedTrade);
        const valueResponse = await axios.post(`${API_BASE}/api/trades/calculate-value`, {
          trade: selectedTrade,
          sleeperPlayers: relevantPlayers,
          leagueType: leagueType
        });
        valueData = valueResponse.data;
        setTradeValues(valueData);
      }

      const user = users.find(u => u.user_id === selectedUserId);
      await axios.post(`${API_BASE}/api/trades/track`, {
        leagueId,
        transactionId: selectedTrade.transaction_id,
        userId: selectedUserId,
        userName: user.display_name,
        tradeData: selectedTrade,
        valueData: valueData,
        leagueType: leagueType
      });

      setShowGraph(true);
      alert('Trade tracked successfully! Value snapshot saved.');
    } catch (err) {
      setError('Failed to track trade.');
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const reset = () => {
    setLeagueId('');
    setLeague(null);
    setUsers([]);
    setRosters([]);
    setSelectedUserId('');
    setTrades([]);
    setSelectedTrade(null);
    setError('');
    setStep(1);
    setSearchQuery('');
  };

  // Filter and sort trades
  const getFilteredAndSortedTrades = () => {
    let filtered = [...trades];

    // Apply search filter
    if (searchQuery) {
      filtered = filtered.filter(trade => {
        const parties = trade.roster_ids?.map(id => getRosterOwner(id)).join(' ');
        return parties.toLowerCase().includes(searchQuery.toLowerCase());
      });
    }

    // Apply sorting
    if (sortBy === 'date') {
      filtered.sort((a, b) => b.status_updated - a.status_updated);
    }

    return filtered;
  };

  // Export trade data as JSON
  const exportTradeData = () => {
    if (!selectedTrade || !tradeValues) return;

    const exportData = {
      trade: selectedTrade,
      values: tradeValues,
      exportedAt: new Date().toISOString(),
      leagueInfo: {
        id: leagueId,
        name: league?.name
      }
    };

    const dataStr = JSON.stringify(exportData, null, 2);
    const dataBlob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(dataBlob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `trade-${selectedTrade.transaction_id}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  // Share trade analysis
  const shareTradeAnalysis = async () => {
    if (!selectedTrade || !tradeValues) return;

    const parties = Object.entries(tradeValues.rosterValues)
      .map(([rosterId, values]) => {
        const owner = getRosterOwner(Number(rosterId));
        return `${owner}: ${values.netValue > 0 ? '+' : ''}${values.netValue.toLocaleString()}`;
      })
      .join('\n');

    const shareText = `Dynasty Trade Analysis\n\nLeague: ${league?.name}\nDate: ${new Date(selectedTrade.status_updated).toLocaleDateString()}\n\nNet Values:\n${parties}\n\nTracked with Dynasty Trade Tracker`;

    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Dynasty Trade Analysis',
          text: shareText
        });
      } catch (err) {
        console.log('Share cancelled or failed:', err);
      }
    } else {
      // Fallback: copy to clipboard
      navigator.clipboard.writeText(shareText);
      alert('Trade analysis copied to clipboard!');
    }
  };

  const getStepLabel = (stepNum) => {
    const labels = {
      1: 'League',
      2: 'Team',
      3: 'Trades',
      4: 'Analysis'
    };
    return labels[stepNum];
  };

  return (
    <div className="app">
      {/* Dark Mode Toggle */}
      <button className="dark-mode-toggle" onClick={toggleDarkMode}>
        {darkMode ? '☀️' : '🌙'} {darkMode ? 'Light' : 'Dark'}
      </button>

      <header>
        <h1>Dynasty Trade Tracker</h1>
        <p>Track the value of your fantasy football trades over time</p>
      </header>

      <main>
        {/* Progress Indicator */}
        {step > 1 && (
          <div className="progress-indicator fade-in">
            {[1, 2, 3, 4].map(num => (
              <div key={num} className={`progress-step ${step === num ? 'active' : step > num ? 'completed' : ''}`}>
                <div className="progress-step-circle">
                  {step > num ? '✓' : num}
                </div>
                <div className="progress-step-label">{getStepLabel(num)}</div>
              </div>
            ))}
          </div>
        )}

        {error && <div className="error">{error}</div>}

        {/* Step 1: Enter League ID */}
        {step === 1 && (
          <div className="step fade-in">
            <h2>Step 1: Enter Your League ID</h2>
            <form onSubmit={handleLeagueSubmit}>
              <input
                type="text"
                value={leagueId}
                onChange={(e) => setLeagueId(e.target.value)}
                placeholder="Enter Sleeper League ID"
                required
              />
              <button type="submit" disabled={loading}>
                {loading ? (
                  <>
                    <span className="spinner"></span> Loading...
                  </>
                ) : (
                  'Load League'
                )}
              </button>
            </form>
          </div>
        )}

        {/* Step 2: Select Your Team */}
        {step === 2 && (
          <div className="step">
            <h2>Step 2: Select Your Team</h2>
            {league && <p className="league-name">{league.name}</p>}
            <div className="user-list">
              {users.map((user) => (
                <button
                  key={user.user_id}
                  className="user-button"
                  onClick={() => handleUserSelect(user.user_id)}
                  disabled={loading}
                >
                  <div className="user-avatar">
                    {user.avatar ? (
                      <img
                        src={`https://sleepercdn.com/avatars/thumbs/${user.avatar}`}
                        alt={user.display_name}
                      />
                    ) : (
                      <div className="avatar-placeholder">{user.display_name[0]}</div>
                    )}
                  </div>
                  <div className="user-name">{user.display_name}</div>
                </button>
              ))}
            </div>
            <button className="back-button" onClick={reset}>Back</button>
          </div>
        )}

        {/* Step 3: Select a Trade */}
        {step === 3 && (
          <div className="step fade-in">
            <h2>Step 3: Select a Trade</h2>

            {/* Search and Filter */}
            {trades.length > 0 && (
              <div className="search-filter-container">
                <div className="search-box">
                  <span className="search-icon">🔍</span>
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search by team name..."
                  />
                </div>
              </div>
            )}

            {trades.length === 0 ? (
              <div className="empty-state">
                <div className="empty-state-icon">📭</div>
                <h3>No Trades Found</h3>
                <p>This team hasn't made any trades yet this season.</p>
              </div>
            ) : getFilteredAndSortedTrades().length === 0 ? (
              <div className="empty-state">
                <div className="empty-state-icon">🔍</div>
                <h3>No Matches Found</h3>
                <p>Try adjusting your search criteria.</p>
              </div>
            ) : (
              <div className="trade-list">
                {getFilteredAndSortedTrades().map((trade) => {
                  const date = new Date(trade.status_updated);
                  return (
                    <button
                      key={trade.transaction_id}
                      className="trade-button"
                      onClick={() => handleTradeSelect(trade)}
                    >
                      <div className="trade-date">
                        {date.toLocaleDateString()} - Week {trade.leg}
                      </div>
                      <div className="trade-preview">
                        {trade.roster_ids?.map(id => getRosterOwner(id)).join(' ↔ ')}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
            <button className="back-button" onClick={() => setStep(2)}>Back</button>
          </div>
        )}

        {/* Step 4: View Trade Details */}
        {step === 4 && selectedTrade && (
          <div className="step fade-in">
            <h2>Trade Details</h2>
            <div className="trade-details">
              <div className="trade-meta">
                <strong>Date:</strong> {new Date(selectedTrade.status_updated).toLocaleDateString()}
                <br />
                <strong>Week:</strong> {selectedTrade.leg}
              </div>

              <div className="trade-parties">
                {Object.entries(getTradeParties(selectedTrade)).map(([rosterId, party]) => (
                  <div key={rosterId} className="party">
                    <h3>{party.owner}</h3>

                    {party.adds.length > 0 && (
                      <div className="party-section">
                        <h4>Received:</h4>
                        <ul>
                          {party.adds.map(playerId => (
                            <li key={playerId} className="player-item received">
                              + {getPlayerName(playerId)}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {party.picksReceived && party.picksReceived.length > 0 && (
                      <div className="party-section">
                        <h4>Picks Received:</h4>
                        <ul>
                          {party.picksReceived.map((pick, idx) => (
                            <li key={idx} className="pick-item received">
                              + {getPickDescription(pick)}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {party.drops.length > 0 && (
                      <div className="party-section">
                        <h4>Gave Away:</h4>
                        <ul>
                          {party.drops.map(playerId => (
                            <li key={playerId} className="player-item given">
                              - {getPlayerName(playerId)}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {party.picksGiven && party.picksGiven.length > 0 && (
                      <div className="party-section">
                        <h4>Picks Gave Away:</h4>
                        <ul>
                          {party.picksGiven.map((pick, idx) => (
                            <li key={idx} className="pick-item given">
                              - {getPickDescription(pick)}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Trade Value Analysis */}
              {showGraph && tradeValues && (
                <div className="trade-value-analysis">
                  <h3>Trade Value Analysis (KeepTradeCut)</h3>

                  <div className="league-type-selector">
                    <label>
                      <input
                        type="radio"
                        value="oneQB"
                        checked={leagueType === 'oneQB'}
                        onChange={(e) => setLeagueType(e.target.value)}
                      />
                      1QB League
                    </label>
                    <label>
                      <input
                        type="radio"
                        value="superflex"
                        checked={leagueType === 'superflex'}
                        onChange={(e) => setLeagueType(e.target.value)}
                      />
                      Superflex
                    </label>
                  </div>

                  <div className="value-summary">
                    {Object.entries(tradeValues.rosterValues).map(([rosterId, values]) => (
                      <div key={rosterId} className={`value-card ${values.netValue > 0 ? 'positive' : values.netValue < 0 ? 'negative' : 'neutral'}`}>
                        <h4>{getRosterOwner(Number(rosterId))}</h4>
                        <div className="value-stats">
                          <div className="stat">
                            <span className="label">Received:</span>
                            <span className="value received">{values.received.toLocaleString()}</span>
                          </div>
                          <div className="stat">
                            <span className="label">Gave Away:</span>
                            <span className="value given">{values.given.toLocaleString()}</span>
                          </div>
                          <div className="stat net">
                            <span className="label">Net Value:</span>
                            <span className={`value ${values.netValue > 0 ? 'positive' : values.netValue < 0 ? 'negative' : ''}`}>
                              {values.netValue > 0 ? '+' : ''}{values.netValue.toLocaleString()}
                            </span>
                          </div>
                        </div>

                        {/* Detailed breakdown */}
                        <div className="value-breakdown">
                          {values.receivedItems.length > 0 && (
                            <div className="breakdown-section">
                              <h5>Received:</h5>
                              <ul>
                                {values.receivedItems.map((item, idx) => (
                                  <li key={idx} className="tooltip">
                                    <span>{item.name}</span>
                                    <strong>{item.value.toLocaleString()}</strong>
                                    <span className="tooltip-text">
                                      {item.type === 'player' ? 'Player' : 'Draft Pick'} - KTC Value
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}
                          {values.givenItems.length > 0 && (
                            <div className="breakdown-section">
                              <h5>Gave Away:</h5>
                              <ul>
                                {values.givenItems.map((item, idx) => (
                                  <li key={idx} className="tooltip">
                                    <span>{item.name}</span>
                                    <strong>{item.value.toLocaleString()}</strong>
                                    <span className="tooltip-text">
                                      {item.type === 'player' ? 'Player' : 'Draft Pick'} - KTC Value
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Historical Value Chart */}
                  <div className="value-chart">
                    <h4>Value Over Time</h4>
                    {loadingHistorical && (
                      <div className="chart-loading">
                        <span className="spinner spinner-large"></span>
                        <span>Loading historical data...</span>
                      </div>
                    )}
                    {!loadingHistorical && historicalData && historicalData.length > 0 && (
                      <ResponsiveContainer width="100%" height={400}>
                        <LineChart data={prepareChartData(historicalData)}>
                          <CartesianGrid strokeDasharray="3 3" />
                          <XAxis
                            dataKey="date"
                            angle={-45}
                            textAnchor="end"
                            height={100}
                          />
                          <YAxis />
                          <Tooltip />
                          <Legend />
                          {Object.keys(selectedTrade.roster_ids || {}).map((rosterId, index) => {
                            const colors = ['#8884d8', '#82ca9d', '#ffc658', '#ff7c7c'];
                            return (
                              <Line
                                key={rosterId}
                                type="monotone"
                                dataKey={`roster_${selectedTrade.roster_ids[index]}`}
                                name={getRosterOwner(selectedTrade.roster_ids[index])}
                                stroke={colors[index % colors.length]}
                                strokeWidth={2}
                                dot={{ r: 4 }}
                              />
                            );
                          })}
                        </LineChart>
                      </ResponsiveContainer>
                    )}
                    {!loadingHistorical && (!historicalData || historicalData.length === 0) && (
                      <p className="chart-placeholder">
                        No historical data available for this trade period.
                      </p>
                    )}
                  </div>
                </div>
              )}

              <div className="trade-actions">
                {!showGraph && (
                  <button
                    className="track-button"
                    onClick={calculateTradeValue}
                    disabled={loading}
                  >
                    {loading ? (
                      <>
                        <span className="spinner"></span> Calculating...
                      </>
                    ) : (
                      'Calculate Trade Value'
                    )}
                  </button>
                )}
                {showGraph && (
                  <>
                    <button
                      className="track-button"
                      onClick={trackTrade}
                      disabled={loading}
                    >
                      {loading ? (
                        <>
                          <span className="spinner"></span> Tracking...
                        </>
                      ) : (
                        'Track This Trade'
                      )}
                    </button>

                    {/* Export and Share */}
                    <div className="export-share-container">
                      <button
                        className="export-button"
                        onClick={exportTradeData}
                        disabled={!tradeValues}
                      >
                        📥 Export Data
                      </button>
                      <button
                        className="share-button"
                        onClick={shareTradeAnalysis}
                        disabled={!tradeValues}
                      >
                        📤 Share Analysis
                      </button>
                    </div>
                  </>
                )}
                <button className="back-button" onClick={() => setStep(3)}>
                  Back to Trades
                </button>
                <button className="back-button" onClick={reset}>
                  Start Over
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default App;
