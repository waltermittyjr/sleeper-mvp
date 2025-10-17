# Deployment Guide for GCP Cloud Run

This guide walks you through deploying the Dynasty Trade Tracker to Google Cloud Platform using Cloud Run.

## Prerequisites

1. Google Cloud Platform account
2. `gcloud` CLI installed and configured
3. Docker installed locally
4. Billing enabled on your GCP project

## Step 1: Set Up GCP Project

```bash
# Set your project ID (replace with your actual project ID)
export PROJECT_ID="your-project-id"

# Set the project
gcloud config set project $PROJECT_ID

# Enable required APIs
gcloud services enable run.googleapis.com
gcloud services enable containerregistry.googleapis.com
gcloud services enable cloudbuild.googleapis.com
```

## Step 2: Build and Push Docker Images

### Backend Image

```bash
# Navigate to project root
cd /Users/joshgarner/git/dev/Sleeper/sleeper-claude

# Build the backend image
docker build -t gcr.io/$PROJECT_ID/dynasty-tracker-backend:latest ./backend

# Push to Google Container Registry
docker push gcr.io/$PROJECT_ID/dynasty-tracker-backend:latest
```

### Frontend Image

```bash
# Build the frontend image
docker build -t gcr.io/$PROJECT_ID/dynasty-tracker-frontend:latest ./frontend

# Push to Google Container Registry
docker push gcr.io/$PROJECT_ID/dynasty-tracker-frontend:latest
```

## Step 3: Deploy Backend to Cloud Run

```bash
# Deploy backend service
gcloud run deploy dynasty-tracker-backend \
  --image gcr.io/$PROJECT_ID/dynasty-tracker-backend:latest \
  --platform managed \
  --region us-central1 \
  --allow-unauthenticated \
  --memory 512Mi \
  --port 3001 \
  --set-env-vars NODE_ENV=production

# Get the backend URL
BACKEND_URL=$(gcloud run services describe dynasty-tracker-backend \
  --platform managed \
  --region us-central1 \
  --format 'value(status.url)')

echo "Backend URL: $BACKEND_URL"
```

## Step 4: Rebuild Frontend with Backend URL

The frontend needs to know the backend URL. Update the environment variable:

```bash
# Create production env file for frontend
echo "VITE_API_URL=$BACKEND_URL" > frontend/.env.production

# Rebuild frontend with the backend URL
docker build -t gcr.io/$PROJECT_ID/dynasty-tracker-frontend:latest ./frontend

# Push updated frontend
docker push gcr.io/$PROJECT_ID/dynasty-tracker-frontend:latest
```

## Step 5: Deploy Frontend to Cloud Run

```bash
# Deploy frontend service
gcloud run deploy dynasty-tracker-frontend \
  --image gcr.io/$PROJECT_ID/dynasty-tracker-frontend:latest \
  --platform managed \
  --region us-central1 \
  --allow-unauthenticated \
  --memory 256Mi \
  --port 80

# Get the frontend URL
FRONTEND_URL=$(gcloud run services describe dynasty-tracker-frontend \
  --platform managed \
  --region us-central1 \
  --format 'value(status.url)')

echo "Frontend URL: $FRONTEND_URL"
echo "Your app is live at: $FRONTEND_URL"
```

## Step 6: Configure CORS (if needed)

If you encounter CORS issues, update the backend CORS settings to allow the frontend URL.

## Database Persistence

**Important:** Cloud Run is stateless, so the SQLite database will reset on container restarts. For production, consider:

### Option 1: Cloud SQL (Recommended for Production)
- Migrate from SQLite to PostgreSQL
- Use Cloud SQL for managed database

### Option 2: Persistent Disk (Cloud Run doesn't support this directly)
- Use Cloud Storage + File mounting
- Or use Compute Engine instead

### Option 3: Keep SQLite for MVP
- Acceptable for MVP/testing
- Data persists during the container lifecycle
- Will be lost on redeployments

## Updating Your Application

When you make changes:

```bash
# Rebuild and push images
docker build -t gcr.io/$PROJECT_ID/dynasty-tracker-backend:latest ./backend
docker push gcr.io/$PROJECT_ID/dynasty-tracker-backend:latest

docker build -t gcr.io/$PROJECT_ID/dynasty-tracker-frontend:latest ./frontend
docker push gcr.io/$PROJECT_ID/dynasty-tracker-frontend:latest

# Redeploy (uses same command as initial deploy)
gcloud run deploy dynasty-tracker-backend \
  --image gcr.io/$PROJECT_ID/dynasty-tracker-backend:latest \
  --platform managed \
  --region us-central1

gcloud run deploy dynasty-tracker-frontend \
  --image gcr.io/$PROJECT_ID/dynasty-tracker-frontend:latest \
  --platform managed \
  --region us-central1
```

## Monitoring and Logs

```bash
# View backend logs
gcloud run logs read dynasty-tracker-backend \
  --platform managed \
  --region us-central1

# View frontend logs
gcloud run logs read dynasty-tracker-frontend \
  --platform managed \
  --region us-central1
```

## Cost Optimization

Cloud Run charges based on:
- Request count
- Compute time
- Memory allocation

Tips to reduce costs:
1. Set minimum instances to 0 (scales to zero when not in use)
2. Use appropriate memory allocation (backend: 512Mi, frontend: 256Mi)
3. Set request timeout appropriately
4. Monitor usage in GCP Console

## Estimated Monthly Costs

For low to moderate traffic (< 1000 requests/day):
- **Backend**: ~$5-10/month
- **Frontend**: ~$3-5/month
- **Total**: ~$8-15/month

Cloud Run includes a generous free tier:
- 2 million requests per month
- 360,000 GB-seconds of memory
- 180,000 vCPU-seconds of compute time

## Troubleshooting

### Container fails to start
```bash
# Check logs
gcloud run logs read dynasty-tracker-backend --region us-central1 --limit 50
```

### Frontend can't connect to backend
- Verify CORS settings
- Check VITE_API_URL is set correctly
- Ensure backend is deployed and accessible

### Database resets frequently
- This is expected with SQLite on Cloud Run
- Consider migrating to Cloud SQL for persistence

## Security Considerations

1. **API Rate Limiting**: Add rate limiting to prevent abuse
2. **Authentication**: Consider adding user authentication for tracking features
3. **HTTPS**: Cloud Run provides HTTPS by default
4. **Environment Variables**: Never commit sensitive data to git

## Custom Domain (Optional)

To use a custom domain:

```bash
gcloud run domain-mappings create \
  --service dynasty-tracker-frontend \
  --domain your-domain.com \
  --region us-central1
```

Follow the instructions to add DNS records.
