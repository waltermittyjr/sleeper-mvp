# Dynasty Trade Tracker

A web application for tracking the value of your dynasty fantasy football trades over time using the Sleeper API.

## Features

- **League Integration**: Connect to your Sleeper league by entering your League ID
- **Team Selection**: Select your team from the league roster
- **Trade History**: View all trades involving your team
- **Trade Details**: See detailed breakdown of what was traded (players and draft picks)
- **Trade Value Calculation**: Calculate trade values using KeepTradeCut dynasty rankings
- **1QB & Superflex Support**: Choose your league type for accurate valuations
- **Detailed Value Breakdown**: See individual player values and net value for each team
- **Trade Tracking**: Save trades to track their value over time
- **Value Snapshots**: Store historical value data to see how trades age
- **Fully Containerized**: Ready to deploy to GCP or any container platform

## Technology Stack

- **Frontend**: React 19 + Vite + Recharts
- **Backend**: Node.js + Express + Cheerio (web scraping)
- **Database**: SQLite
- **Data Source**: KeepTradeCut Dynasty Rankings
- **Containerization**: Docker + Docker Compose

## Project Structure

```
sleeper-claude/
├── backend/
│   ├── server.js          # Express API server
│   ├── package.json       # Backend dependencies
│   ├── Dockerfile         # Backend container config
│   └── trades.db          # SQLite database (created at runtime)
├── frontend/
│   ├── src/
│   │   ├── App.jsx        # Main React component
│   │   └── App.css        # Styling
│   ├── package.json       # Frontend dependencies
│   ├── Dockerfile         # Frontend container config
│   └── nginx.conf         # Nginx configuration
└── docker-compose.yml     # Container orchestration
```

## Getting Started

### Prerequisites

- Docker and Docker Compose installed
- A Sleeper fantasy football league

### Running Locally with Docker

1. Clone the repository:
```bash
cd /Users/joshgarner/git/dev/Sleeper/sleeper-claude
```

2. Build and run the containers:
```bash
docker-compose up --build
```

3. Access the application:
   - Frontend: http://localhost
   - Backend API: http://localhost:3001

4. To stop the application:
```bash
docker-compose down
```

### Running in Development Mode

**Backend:**
```bash
cd backend
npm install
npm run dev
```

**Frontend:**
```bash
cd frontend
npm install
npm run dev
```

## API Endpoints

The backend provides the following endpoints:

- `GET /api/league/:leagueId` - Get league information
- `GET /api/league/:leagueId/rosters` - Get league rosters
- `GET /api/league/:leagueId/users` - Get league users
- `GET /api/league/:leagueId/transactions` - Get all trades for a league
- `GET /api/players` - Get all NFL players
- `POST /api/trades/track` - Track a trade
- `GET /api/trades/tracked/:userId` - Get tracked trades for a user
- `POST /api/trades/:trackedTradeId/snapshot` - Create a snapshot of a tracked trade
- `GET /api/trades/:trackedTradeId/snapshots` - Get snapshots for a tracked trade

## Deployment to GCP

### Using Cloud Run

1. **Build and push images to Google Container Registry:**

```bash
# Set your GCP project ID
export PROJECT_ID=your-gcp-project-id

# Build and tag the backend image
docker build -t gcr.io/$PROJECT_ID/dynasty-tracker-backend ./backend
docker push gcr.io/$PROJECT_ID/dynasty-tracker-backend

# Build and tag the frontend image
docker build -t gcr.io/$PROJECT_ID/dynasty-tracker-frontend ./frontend
docker push gcr.io/$PROJECT_ID/dynasty-tracker-frontend
```

2. **Deploy to Cloud Run:**

```bash
# Deploy backend
gcloud run deploy dynasty-tracker-backend \
  --image gcr.io/$PROJECT_ID/dynasty-tracker-backend \
  --platform managed \
  --region us-central1 \
  --allow-unauthenticated

# Deploy frontend
gcloud run deploy dynasty-tracker-frontend \
  --image gcr.io/$PROJECT_ID/dynasty-tracker-frontend \
  --platform managed \
  --region us-central1 \
  --allow-unauthenticated
```

### Using GKE (Google Kubernetes Engine)

1. Create a GKE cluster
2. Apply Kubernetes manifests (you'll need to create these based on the docker-compose.yml)
3. Expose services via Load Balancer

### Using Compute Engine

1. Create a VM instance
2. Install Docker and Docker Compose
3. Clone the repository
4. Run `docker-compose up -d`

## How to Use

1. **Enter League ID**: Find your Sleeper league ID in the URL when viewing your league (e.g., `https://sleeper.com/leagues/123456789` - the ID is `123456789`)

2. **Select Your Team**: Click on your team name from the list of league members

3. **Select a Trade**: Browse through your past trades and select one to view details

4. **Track the Trade**: Click "Track This Trade" to save it to the database for future value tracking

## Database Schema

**tracked_trades table:**
- `id`: Primary key
- `league_id`: Sleeper league ID
- `transaction_id`: Sleeper transaction ID
- `user_id`: User ID
- `user_name`: Display name
- `trade_data`: JSON data of the trade
- `tracked_at`: Timestamp

**trade_snapshots table:**
- `id`: Primary key
- `tracked_trade_id`: Foreign key to tracked_trades
- `snapshot_data`: JSON data of the trade value at snapshot time
- `created_at`: Timestamp

## Future Enhancements

- Player value calculations using fantasy point projections
- Trade value charts and graphs over time
- Multi-league support
- Trade comparison tool
- Email notifications for trade updates
- Integration with fantasy analytics APIs

## Contributing

Feel free to submit issues and enhancement requests!

## License

MIT License
# sleeper-mvp
