#!/bin/bash

# Dynasty Trade Tracker - Terraform Deployment Script
# This script builds Docker images and deploys infrastructure using Terraform

set -e  # Exit on error

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

echo -e "${GREEN}=== Dynasty Trade Tracker Terraform Deployment ===${NC}\n"

# Check if terraform is installed
if ! command -v terraform &> /dev/null; then
    echo -e "${RED}Error: Terraform is not installed${NC}"
    echo "Install it from: https://www.terraform.io/downloads"
    exit 1
fi

# Check if gcloud is installed
if ! command -v gcloud &> /dev/null; then
    echo -e "${RED}Error: gcloud CLI is not installed${NC}"
    echo "Install it from: https://cloud.google.com/sdk/docs/install"
    exit 1
fi

# Check if terraform.tfvars exists
if [ ! -f "terraform/terraform.tfvars" ]; then
    echo -e "${RED}Error: terraform/terraform.tfvars not found${NC}"
    echo -e "Copy the example file and fill in your values:"
    echo -e "  ${BLUE}cp terraform/terraform.tfvars.example terraform/terraform.tfvars${NC}"
    echo -e "  ${BLUE}nano terraform/terraform.tfvars${NC}"
    exit 1
fi

# Extract project_id from terraform.tfvars
PROJECT_ID=$(grep "project_id" terraform/terraform.tfvars | cut -d'"' -f2)

if [ -z "$PROJECT_ID" ]; then
    echo -e "${RED}Error: Could not extract project_id from terraform.tfvars${NC}"
    exit 1
fi

echo -e "${YELLOW}Using Project ID: $PROJECT_ID${NC}\n"

# Confirm before proceeding
read -p "Build images and deploy to GCP? (y/n) " -n 1 -r
echo
if [[ ! $REPLY =~ ^[Yy]$ ]]; then
    echo "Deployment cancelled"
    exit 0
fi

# Authenticate Docker with GCR
echo -e "\n${GREEN}Step 1: Authenticating Docker with Google Container Registry...${NC}"
gcloud auth configure-docker

# Build and push backend image
echo -e "\n${GREEN}Step 2: Building and pushing backend image...${NC}"
docker build -t gcr.io/$PROJECT_ID/dynasty-tracker-backend:latest ./backend
docker push gcr.io/$PROJECT_ID/dynasty-tracker-backend:latest

# Build and push frontend image (temporary without backend URL)
echo -e "\n${GREEN}Step 3: Building and pushing frontend image...${NC}"
docker build -t gcr.io/$PROJECT_ID/dynasty-tracker-frontend:latest ./frontend
docker push gcr.io/$PROJECT_ID/dynasty-tracker-frontend:latest

# Initialize Terraform
echo -e "\n${GREEN}Step 4: Initializing Terraform...${NC}"
cd terraform
terraform init

# Plan Terraform deployment
echo -e "\n${GREEN}Step 5: Planning Terraform deployment...${NC}"
terraform plan -out=tfplan

# Apply Terraform
echo -e "\n${GREEN}Step 6: Applying Terraform configuration...${NC}"
terraform apply tfplan

# Get backend URL from Terraform output
echo -e "\n${GREEN}Step 7: Getting backend URL...${NC}"
BACKEND_URL=$(terraform output -raw backend_url)
echo -e "${GREEN}Backend URL: $BACKEND_URL${NC}"

# Update frontend with backend URL
echo -e "\n${GREEN}Step 8: Rebuilding frontend with backend URL...${NC}"
cd ..
echo "VITE_API_URL=$BACKEND_URL" > frontend/.env.production

# Rebuild and push frontend with correct backend URL
docker build -t gcr.io/$PROJECT_ID/dynasty-tracker-frontend:latest ./frontend
docker push gcr.io/$PROJECT_ID/dynasty-tracker-frontend:latest

# Force update frontend service with new image
echo -e "\n${GREEN}Step 9: Updating frontend service with new image...${NC}"
gcloud run deploy dynasty-tracker-frontend \
  --image gcr.io/$PROJECT_ID/dynasty-tracker-frontend:latest \
  --platform managed \
  --region us-central1 \
  --project=$PROJECT_ID

# Get final URLs
cd terraform
FRONTEND_URL=$(terraform output -raw frontend_url)

echo -e "\n${GREEN}========================================${NC}"
echo -e "${GREEN}Deployment Complete!${NC}"
echo -e "${GREEN}========================================${NC}"
echo -e "\n${GREEN}Backend URL:${NC}  $BACKEND_URL"
echo -e "${GREEN}Frontend URL:${NC} $FRONTEND_URL"
echo -e "\n${GREEN}Your app is now live at:${NC} $FRONTEND_URL\n"

echo -e "${YELLOW}Note: Database is ephemeral on Cloud Run. Data will reset on container restarts.${NC}"
echo -e "${YELLOW}For production, consider migrating to Cloud SQL.${NC}\n"

# Instructions for future updates
echo -e "${BLUE}To update the deployment in the future:${NC}"
echo -e "  1. Make your code changes"
echo -e "  2. Run: ${GREEN}./deploy-terraform.sh${NC}"
echo -e "\n${BLUE}To destroy the infrastructure:${NC}"
echo -e "  ${GREEN}cd terraform && terraform destroy${NC}\n"
