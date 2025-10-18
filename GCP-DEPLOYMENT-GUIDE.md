# Complete GCP Deployment Guide - Dynasty Trade Tracker

This is your complete guide to deploying and managing the Dynasty Trade Tracker on Google Cloud Platform using Terraform.

## Table of Contents
1. [Initial Setup](#initial-setup)
2. [First-Time Deployment](#first-time-deployment)
3. [Verifying Deployment](#verifying-deployment)
4. [Updating Your App](#updating-your-app)
5. [Complete Teardown](#complete-teardown)
6. [Cost Management](#cost-management)
7. [Troubleshooting](#troubleshooting)

---

## Initial Setup

### Prerequisites Checklist

Before you begin, install these tools:

- [ ] **Terraform** (>= 1.0)
  ```bash
  # macOS
  brew install terraform

  # Or download from: https://www.terraform.io/downloads
  terraform --version  # Verify installation
  ```

- [ ] **Google Cloud SDK**
  ```bash
  # macOS
  brew install --cask google-cloud-sdk

  # Or download from: https://cloud.google.com/sdk/docs/install
  gcloud --version  # Verify installation
  ```

- [ ] **Docker**
  ```bash
  docker --version  # Should already be installed
  ```

### Step 1: Set Up GCP Project

1. **Create a GCP Project** (if you don't have one):
   - Go to: https://console.cloud.google.com/
   - Click "Create Project"
   - Name it something like: `dynasty-tracker`
   - Note your Project ID (e.g., `dynasty-tracker-12345`)

2. **Enable Billing**:
   - Go to: https://console.cloud.google.com/billing
   - Link your project to a billing account
   - ⚠️ **Required**: GCP requires billing to be enabled even for free tier

3. **Set as Default Project**:
   ```bash
   gcloud config set project YOUR-PROJECT-ID
   ```

### Step 2: Authenticate

```bash
# Authenticate your Google account
gcloud auth login

# Set up application default credentials
gcloud auth application-default login

# Configure Docker to push to GCR
gcloud auth configure-docker
```

### Step 3: Configure Terraform Variables

```bash
# Navigate to your project directory
cd /Users/joshgarner/git/sleeper-claude/sleeper-claude

# Copy the example file
cp terraform/terraform.tfvars.example terraform/terraform.tfvars

# Edit with your values
nano terraform/terraform.tfvars
```

**Update `terraform/terraform.tfvars`** with:
```hcl
project_id     = "YOUR-PROJECT-ID"        # Replace with your actual project ID
region         = "us-central1"            # Or your preferred region
image_tag      = "latest"
min_instances  = "0"                      # Scale to zero (no cost when idle)
max_instances  = "10"                     # Prevent runaway costs
```

Save and close (Ctrl+X, then Y, then Enter in nano).

---

## First-Time Deployment

### Option 1: Automated Deployment (Recommended)

This is the easiest way - one script does everything:

```bash
# Make sure you're in the project root
cd /Users/joshgarner/git/sleeper-claude/sleeper-claude

# Make the script executable (first time only)
chmod +x deploy-terraform.sh

# Run the deployment
./deploy-terraform.sh
```

**What this does:**
1. ✅ Authenticates Docker with GCR
2. ✅ Builds backend Docker image
3. ✅ Builds frontend Docker image
4. ✅ Pushes images to Google Container Registry
5. ✅ Initializes Terraform
6. ✅ Creates all GCP infrastructure
7. ✅ Configures networking and security
8. ✅ Rebuilds frontend with correct API URL
9. ✅ Displays your live URLs

**Expected Duration:** 5-10 minutes

When complete, you'll see:
```
========================================
Deployment Complete!
========================================

Backend URL:  https://dynasty-tracker-backend-xxxxx.run.app
Frontend URL: https://dynasty-tracker-frontend-xxxxx.run.app

Your app is now live at: https://dynasty-tracker-frontend-xxxxx.run.app
```

### Option 2: Manual Step-by-Step Deployment

If you prefer more control:

```bash
# Step 1: Build and push backend
export PROJECT_ID="your-project-id"
docker build -t gcr.io/$PROJECT_ID/dynasty-tracker-backend:latest ./backend
docker push gcr.io/$PROJECT_ID/dynasty-tracker-backend:latest

# Step 2: Build and push frontend
docker build -t gcr.io/$PROJECT_ID/dynasty-tracker-frontend:latest ./frontend
docker push gcr.io/$PROJECT_ID/dynasty-tracker-frontend:latest

# Step 3: Deploy infrastructure
cd terraform
terraform init
terraform plan
terraform apply

# Step 4: Get backend URL and rebuild frontend
BACKEND_URL=$(terraform output -raw backend_url)
cd ..
echo "VITE_API_URL=$BACKEND_URL" > frontend/.env.production

# Step 5: Rebuild and redeploy frontend with backend URL
docker build -t gcr.io/$PROJECT_ID/dynasty-tracker-frontend:latest ./frontend
docker push gcr.io/$PROJECT_ID/dynasty-tracker-frontend:latest
gcloud run deploy dynasty-tracker-frontend \
  --image gcr.io/$PROJECT_ID/dynasty-tracker-frontend:latest \
  --region us-central1

# Step 6: Get your URLs
cd terraform
terraform output
```

---

## Verifying Deployment

### Check Your URLs

```bash
cd terraform
terraform output
```

You should see:
```
backend_url = "https://dynasty-tracker-backend-xxxxx.run.app"
frontend_url = "https://dynasty-tracker-frontend-xxxxx.run.app"
```

### Test the Application

1. **Open the Frontend URL** in your browser
2. **Enter a Sleeper League ID** (test with: `1049405890992189440`)
3. **Verify** you can see league data and calculate trade values

### View in GCP Console

- **Cloud Run Services**: https://console.cloud.google.com/run
- **Container Images**: https://console.cloud.google.com/gcr
- **Logs**: https://console.cloud.google.com/logs

### Check Logs (if needed)

```bash
# Backend logs
gcloud run logs read dynasty-tracker-backend --region us-central1 --limit 50

# Frontend logs
gcloud run logs read dynasty-tracker-frontend --region us-central1 --limit 50
```

---

## Updating Your App

When you make code changes and want to redeploy:

### Quick Update

```bash
cd /Users/joshgarner/git/sleeper-claude/sleeper-claude
./deploy-terraform.sh
```

This rebuilds everything and redeploys. **Duration:** ~5 minutes

### Update Only Backend

```bash
export PROJECT_ID=$(gcloud config get-value project)

# Rebuild and push
docker build -t gcr.io/$PROJECT_ID/dynasty-tracker-backend:latest ./backend
docker push gcr.io/$PROJECT_ID/dynasty-tracker-backend:latest

# Redeploy
cd terraform
terraform apply -auto-approve
```

### Update Only Frontend

```bash
export PROJECT_ID=$(gcloud config get-value project)

# Get backend URL
cd terraform
BACKEND_URL=$(terraform output -raw backend_url)
cd ..

# Rebuild with backend URL
echo "VITE_API_URL=$BACKEND_URL" > frontend/.env.production
docker build -t gcr.io/$PROJECT_ID/dynasty-tracker-frontend:latest ./frontend
docker push gcr.io/$PROJECT_ID/dynasty-tracker-frontend:latest

# Redeploy
gcloud run deploy dynasty-tracker-frontend \
  --image gcr.io/$PROJECT_ID/dynasty-tracker-frontend:latest \
  --region us-central1
```

---

## Complete Teardown

### 🚨 IMPORTANT: This Destroys Everything

When you're done testing or want to remove everything from GCP:

### Step 1: Destroy Terraform Resources

```bash
cd /Users/joshgarner/git/sleeper-claude/sleeper-claude/terraform

# Preview what will be destroyed
terraform plan -destroy

# Destroy everything
terraform destroy
```

You'll be prompted:
```
Do you really want to destroy all resources?
  Terraform will destroy all your managed infrastructure, as shown above.
  There is no undo. Only 'yes' will be accepted to confirm.

  Enter a value:
```

Type `yes` and press Enter.

**This removes:**
- ✅ Both Cloud Run services (frontend & backend)
- ✅ Load balancers
- ✅ Static IP addresses
- ✅ Network endpoint groups
- ✅ Cloud Armor security policies
- ✅ All associated IAM permissions
- ✅ **ALL YOUR DATA** (SQLite database is ephemeral)

**Duration:** 2-5 minutes

### Step 2: Delete Docker Images (Optional)

Terraform doesn't delete Docker images. To remove them:

```bash
export PROJECT_ID=$(gcloud config get-value project)

# List images
gcloud container images list --repository=gcr.io/$PROJECT_ID

# Delete backend image
gcloud container images delete gcr.io/$PROJECT_ID/dynasty-tracker-backend:latest --quiet

# Delete frontend image
gcloud container images delete gcr.io/$PROJECT_ID/dynasty-tracker-frontend:latest --quiet
```

### Step 3: Disable APIs (Optional)

If you want to completely clean up:

```bash
gcloud services disable run.googleapis.com
gcloud services disable containerregistry.googleapis.com
gcloud services disable cloudbuild.googleapis.com
gcloud services disable compute.googleapis.com
```

⚠️ **Warning**: Only do this if you're not using these services for anything else!

### Step 4: Delete the GCP Project (Nuclear Option)

If you want to completely remove everything:

```bash
gcloud projects delete YOUR-PROJECT-ID
```

⚠️ **WARNING**: This deletes EVERYTHING in the project. Cannot be undone.

### Verify Complete Teardown

```bash
# Should show no resources
cd terraform
terraform show

# Should show no services
gcloud run services list --region us-central1
```

---

## Cost Management

### What Does This Cost?

With the default configuration (`min_instances = "0"`):

- **When IDLE (no one using it):** $0/month (scales to zero)
- **When ACTIVE:** ~$0.05-0.20 per 1,000 requests
- **Cloud Run free tier:** 2 million requests/month FREE
- **Load Balancer:** ~$18/month (if using the load balancer setup)

### ⚠️ Note About the Current Setup

The Terraform config includes a **Load Balancer with Cloud Armor** for geo-restriction (USA only). This costs ~$18/month even when idle.

**To reduce costs to $0 when idle:**

You can simplify the deployment to use direct Cloud Run URLs (no load balancer):

1. Edit `terraform/main.tf` and comment out the load balancer sections (lines 189-312)
2. Remove the Cloud Armor policy (lines 156-186)
3. Redeploy with `./deploy-terraform.sh`

This removes the $18/month cost but also removes geo-restrictions.

### Monitor Costs

```bash
# Check Cloud Run service details
gcloud run services describe dynasty-tracker-backend --region us-central1
gcloud run services describe dynasty-tracker-frontend --region us-central1

# View metrics
gcloud monitoring metrics-descriptors list
```

**GCP Console:**
- Billing: https://console.cloud.google.com/billing
- Cloud Run Metrics: https://console.cloud.google.com/run

### Set Up Budget Alerts

1. Go to: https://console.cloud.google.com/billing/budgets
2. Click "Create Budget"
3. Set amount: e.g., $50/month
4. Set alerts at: 50%, 90%, 100%
5. Add your email for notifications

---

## Troubleshooting

### "Terraform not found"

```bash
brew install terraform
# or download from: https://www.terraform.io/downloads
```

### "gcloud not found"

```bash
brew install --cask google-cloud-sdk
# or download from: https://cloud.google.com/sdk/docs/install
```

### "Permission denied" errors

```bash
gcloud auth login
gcloud auth application-default login
```

### "API not enabled" errors

```bash
gcloud services enable run.googleapis.com
gcloud services enable containerregistry.googleapis.com
gcloud services enable cloudbuild.googleapis.com
gcloud services enable compute.googleapis.com
```

### Docker push fails

```bash
gcloud auth configure-docker
```

### Frontend can't connect to backend

The deployment script handles this automatically, but if you have issues:

```bash
# Get backend URL
cd terraform
BACKEND_URL=$(terraform output -raw backend_url)

# Rebuild frontend with correct URL
cd ..
echo "VITE_API_URL=$BACKEND_URL" > frontend/.env.production
docker build -t gcr.io/$PROJECT_ID/dynasty-tracker-frontend:latest ./frontend
docker push gcr.io/$PROJECT_ID/dynasty-tracker-frontend:latest

# Force update
gcloud run deploy dynasty-tracker-frontend \
  --image gcr.io/$PROJECT_ID/dynasty-tracker-frontend:latest \
  --region us-central1
```

### Service not starting - Check logs

```bash
# View recent logs
gcloud run logs read dynasty-tracker-backend --region us-central1 --limit 50

# View live logs
gcloud run logs tail dynasty-tracker-backend --region us-central1
```

### Terraform state locked

If deployment was interrupted:

```bash
cd terraform
terraform force-unlock LOCK_ID
```

### Reset Terraform completely

```bash
cd terraform
rm -rf .terraform .terraform.lock.hcl terraform.tfstate terraform.tfstate.backup
terraform init
```

### Service showing old version

```bash
# Force Cloud Run to pull latest image
gcloud run deploy dynasty-tracker-frontend \
  --image gcr.io/$PROJECT_ID/dynasty-tracker-frontend:latest \
  --region us-central1 \
  --no-traffic \
  --tag=new

# Then route traffic to new revision
gcloud run services update-traffic dynasty-tracker-frontend \
  --region us-central1 \
  --to-latest
```

---

## Quick Reference Commands

```bash
# Deploy everything
./deploy-terraform.sh

# View URLs
cd terraform && terraform output

# View infrastructure
cd terraform && terraform show

# Update deployment
./deploy-terraform.sh

# Check logs
gcloud run logs read dynasty-tracker-backend --region us-central1 --limit 50

# Destroy everything
cd terraform && terraform destroy

# Delete Docker images
gcloud container images delete gcr.io/$PROJECT_ID/dynasty-tracker-backend:latest --quiet
gcloud container images delete gcr.io/$PROJECT_ID/dynasty-tracker-frontend:latest --quiet
```

---

## Resources

- **Terraform Docs**: https://registry.terraform.io/providers/hashicorp/google/latest/docs
- **Cloud Run Docs**: https://cloud.google.com/run/docs
- **GCP Console**: https://console.cloud.google.com/
- **GCP Pricing Calculator**: https://cloud.google.com/products/calculator

---

## Summary

**To Deploy:**
```bash
./deploy-terraform.sh
```

**To Update:**
```bash
./deploy-terraform.sh
```

**To Destroy:**
```bash
cd terraform && terraform destroy
```

That's it! 🚀
