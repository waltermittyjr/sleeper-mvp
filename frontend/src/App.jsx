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
        startDate: startDate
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
  };

  return (
    <div className="app">
      <header>
        <h1>Dynasty Trade Tracker</h1>
        <p>Track the value of your fantasy football trades over time</p>
      </header>

      <main>
        {error && <div className="error">{error}</div>}

        {/* Step 1: Enter League ID */}
        {step === 1 && (
          <div className="step">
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
                {loading ? 'Loading...' : 'Load League'}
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
          <div className="step">
            <h2>Step 3: Select a Trade</h2>
            {trades.length === 0 ? (
              <p>No trades found for this team.</p>
            ) : (
              <div className="trade-list">
                {trades.map((trade) => {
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
          <div className="step">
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
                                  <li key={idx}>
                                    {item.name}: <strong>{item.value.toLocaleString()}</strong>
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
                                  <li key={idx}>
                                    {item.name}: <strong>{item.value.toLocaleString()}</strong>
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
                      <p className="chart-loading">Loading historical data...</p>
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
                    {loading ? 'Calculating...' : 'Calculate Trade Value'}
                  </button>
                )}
                {showGraph && (
                  <button
                    className="track-button"
                    onClick={trackTrade}
                    disabled={loading}
                  >
                    {loading ? 'Tracking...' : 'Track This Trade'}
                  </button>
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
