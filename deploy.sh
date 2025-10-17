#!/bin/bash

# Dynasty Trade Tracker - GCP Cloud Run Deployment Script
# This script automates the deployment process to Google Cloud Run

set -e  # Exit on error

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

echo -e "${GREEN}=== Dynasty Trade Tracker Deployment ===${NC}\n"

# Check if PROJECT_ID is set
if [ -z "$PROJECT_ID" ]; then
    echo -e "${RED}Error: PROJECT_ID environment variable is not set${NC}"
    echo "Please set it with: export PROJECT_ID=\"your-project-id\""
    exit 1
fi

echo -e "${YELLOW}Using Project ID: $PROJECT_ID${NC}\n"

# Confirm before proceeding
read -p "Deploy to GCP Cloud Run? (y/n) " -n 1 -r
echo
if [[ ! $REPLY =~ ^[Yy]$ ]]; then
    echo "Deployment cancelled"
    exit 0
fi

echo -e "\n${GREEN}Step 1: Enabling required GCP APIs...${NC}"
gcloud services enable run.googleapis.com --project=$PROJECT_ID
gcloud services enable containerregistry.googleapis.com --project=$PROJECT_ID
gcloud services enable cloudbuild.googleapis.com --project=$PROJECT_ID

echo -e "\n${GREEN}Step 2: Building and pushing backend image...${NC}"
docker build -t gcr.io/$PROJECT_ID/dynasty-tracker-backend:latest ./backend
docker push gcr.io/$PROJECT_ID/dynasty-tracker-backend:latest

echo -e "\n${GREEN}Step 3: Deploying backend to Cloud Run...${NC}"
gcloud run deploy dynasty-tracker-backend \
  --image gcr.io/$PROJECT_ID/dynasty-tracker-backend:latest \
  --platform managed \
  --region us-central1 \
  --allow-unauthenticated \
  --memory 512Mi \
  --port 3001 \
  --set-env-vars NODE_ENV=production \
  --project=$PROJECT_ID

echo -e "\n${GREEN}Step 4: Getting backend URL...${NC}"
BACKEND_URL=$(gcloud run services describe dynasty-tracker-backend \
  --platform managed \
  --region us-central1 \
  --project=$PROJECT_ID \
  --format 'value(status.url)')

echo -e "${GREEN}Backend URL: $BACKEND_URL${NC}"

echo -e "\n${GREEN}Step 5: Configuring frontend with backend URL...${NC}"
echo "VITE_API_URL=$BACKEND_URL" > frontend/.env.production

echo -e "\n${GREEN}Step 6: Building and pushing frontend image...${NC}"
docker build -t gcr.io/$PROJECT_ID/dynasty-tracker-frontend:latest ./frontend
docker push gcr.io/$PROJECT_ID/dynasty-tracker-frontend:latest

echo -e "\n${GREEN}Step 7: Deploying frontend to Cloud Run...${NC}"
gcloud run deploy dynasty-tracker-frontend \
  --image gcr.io/$PROJECT_ID/dynasty-tracker-frontend:latest \
  --platform managed \
  --region us-central1 \
  --allow-unauthenticated \
  --memory 256Mi \
  --port 80 \
  --project=$PROJECT_ID

echo -e "\n${GREEN}Step 8: Getting frontend URL...${NC}"
FRONTEND_URL=$(gcloud run services describe dynasty-tracker-frontend \
  --platform managed \
  --region us-central1 \
  --project=$PROJECT_ID \
  --format 'value(status.url)')

echo -e "\n${GREEN}========================================${NC}"
echo -e "${GREEN}Deployment Complete!${NC}"
echo -e "${GREEN}========================================${NC}"
echo -e "\n${GREEN}Backend URL:${NC}  $BACKEND_URL"
echo -e "${GREEN}Frontend URL:${NC} $FRONTEND_URL"
echo -e "\n${GREEN}Your app is now live at:${NC} $FRONTEND_URL\n"

echo -e "${YELLOW}Note: Database is ephemeral on Cloud Run. Data will reset on container restarts.${NC}"
echo -e "${YELLOW}For production, consider migrating to Cloud SQL.${NC}\n"
