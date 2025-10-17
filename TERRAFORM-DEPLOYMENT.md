# Terraform Deployment Guide

This guide walks you through deploying the Dynasty Trade Tracker to Google Cloud Platform using Terraform.

## Prerequisites

1. **Terraform** installed (version >= 1.0)
   - Download from: https://www.terraform.io/downloads
   - Verify: `terraform --version`

2. **Google Cloud SDK** installed
   - Download from: https://cloud.google.com/sdk/docs/install
   - Verify: `gcloud --version`

3. **Docker** installed
   - Verify: `docker --version`

4. **GCP Project** with billing enabled
   - Create at: https://console.cloud.google.com/

5. **Authentication** set up
   ```bash
   gcloud auth login
   gcloud auth application-default login
   ```

## Quick Start

### 1. Configure Terraform Variables

```bash
# Copy the example file
cp terraform/terraform.tfvars.example terraform/terraform.tfvars

# Edit with your values
nano terraform/terraform.tfvars
```

Update `terraform/terraform.tfvars`:
```hcl
project_id     = "your-gcp-project-id"
region         = "us-central1"
image_tag      = "latest"
min_instances  = "0"    # Scale to zero when not in use
max_instances  = "10"   # Maximum instances under load
```

### 2. Deploy Everything

```bash
# Run the automated deployment script
./deploy-terraform.sh
```

This script will:
1. Authenticate Docker with GCR
2. Build and push backend Docker image
3. Build and push frontend Docker image
4. Initialize Terraform
5. Plan and apply infrastructure changes
6. Rebuild frontend with backend URL
7. Update frontend service
8. Display your live URLs

## Manual Deployment

If you prefer manual control:

### Step 1: Set up GCP authentication

```bash
gcloud auth login
gcloud auth application-default login
gcloud auth configure-docker
```

### Step 2: Build and push Docker images

```bash
# Get your project ID
export PROJECT_ID="your-project-id"

# Build and push backend
docker build -t gcr.io/$PROJECT_ID/dynasty-tracker-backend:latest ./backend
docker push gcr.io/$PROJECT_ID/dynasty-tracker-backend:latest

# Build and push frontend
docker build -t gcr.io/$PROJECT_ID/dynasty-tracker-frontend:latest ./frontend
docker push gcr.io/$PROJECT_ID/dynasty-tracker-frontend:latest
```

### Step 3: Deploy with Terraform

```bash
cd terraform

# Initialize Terraform
terraform init

# Review the plan
terraform plan

# Apply the configuration
terraform apply
```

### Step 4: Update frontend with backend URL

```bash
# Get backend URL
BACKEND_URL=$(cd terraform && terraform output -raw backend_url)

# Rebuild frontend with backend URL
cd ..
echo "VITE_API_URL=$BACKEND_URL" > frontend/.env.production
docker build -t gcr.io/$PROJECT_ID/dynasty-tracker-frontend:latest ./frontend
docker push gcr.io/$PROJECT_ID/dynasty-tracker-frontend:latest

# Update Cloud Run service
gcloud run deploy dynasty-tracker-frontend \
  --image gcr.io/$PROJECT_ID/dynasty-tracker-frontend:latest \
  --region us-central1
```

### Step 5: Get your URLs

```bash
cd terraform
terraform output
```

## Terraform Configuration Files

### `main.tf`
- Defines GCP provider
- Enables required APIs
- Creates Cloud Run services for backend and frontend
- Sets up IAM permissions

### `variables.tf`
- Defines configurable variables
- Project ID, region, image tags, scaling settings

### `outputs.tf`
- Exports URLs and service information
- Use `terraform output` to view

### `terraform.tfvars`
- Your actual configuration values
- **Never commit to git** (in .gitignore)

## Viewing Resources

```bash
cd terraform

# View all outputs
terraform output

# View specific output
terraform output backend_url
terraform output frontend_url

# View current state
terraform show
```

## Updating the Deployment

When you make code changes:

```bash
# Option 1: Use the script
./deploy-terraform.sh

# Option 2: Manual update
docker build -t gcr.io/$PROJECT_ID/dynasty-tracker-backend:latest ./backend
docker push gcr.io/$PROJECT_ID/dynasty-tracker-backend:latest

cd terraform
terraform apply
```

## Managing Infrastructure

### View Terraform state
```bash
cd terraform
terraform show
```

### Plan changes without applying
```bash
cd terraform
terraform plan
```

### Import existing resources
```bash
cd terraform
terraform import google_cloud_run_service.backend projects/PROJECT_ID/locations/REGION/services/SERVICE_NAME
```

### Refresh state
```bash
cd terraform
terraform refresh
```

## Destroying Infrastructure

To tear down all resources:

```bash
cd terraform
terraform destroy
```

**Warning:** This will delete:
- Both Cloud Run services
- Any data in the ephemeral database
- IAM permissions

Docker images in GCR will remain and need to be deleted manually if desired.

## Cost Optimization

### Terraform Configuration
The `terraform/variables.tf` file allows you to control:

```hcl
min_instances  = "0"    # Scale to zero (no cost when idle)
max_instances  = "10"   # Prevent runaway costs
```

### Monitoring Costs
```bash
# View Cloud Run service details
gcloud run services describe dynasty-tracker-backend --region us-central1
gcloud run services describe dynasty-tracker-frontend --region us-central1
```

Monitor usage in GCP Console:
- https://console.cloud.google.com/run
- https://console.cloud.google.com/billing

## Troubleshooting

### Terraform Init Issues
```bash
cd terraform
rm -rf .terraform .terraform.lock.hcl
terraform init
```

### Docker Push Fails
```bash
gcloud auth configure-docker
docker push gcr.io/$PROJECT_ID/dynasty-tracker-backend:latest
```

### Service Won't Deploy
```bash
# Check logs
gcloud run logs read dynasty-tracker-backend --region us-central1 --limit 50

# View service details
gcloud run services describe dynasty-tracker-backend --region us-central1
```

### Terraform State Issues
```bash
cd terraform

# Unlock state (if locked)
terraform force-unlock LOCK_ID

# Recreate state
terraform import google_cloud_run_service.backend SERVICE_ID
```

### API Not Enabled
```bash
# Enable manually
gcloud services enable run.googleapis.com
gcloud services enable containerregistry.googleapis.com
gcloud services enable cloudbuild.googleapis.com
```

## Advanced: Remote State Management

For team collaboration, use remote state:

```hcl
# Add to terraform/main.tf
terraform {
  backend "gcs" {
    bucket = "your-terraform-state-bucket"
    prefix = "dynasty-tracker"
  }
}
```

Create the bucket:
```bash
gsutil mb gs://your-terraform-state-bucket
gsutil versioning set on gs://your-terraform-state-bucket
```

## CI/CD Integration

Example GitHub Actions workflow:

```yaml
name: Deploy
on:
  push:
    branches: [main]

jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - uses: google-github-actions/setup-gcloud@v1
      - uses: hashicorp/setup-terraform@v2

      - name: Deploy
        run: ./deploy-terraform.sh
        env:
          GOOGLE_CREDENTIALS: ${{ secrets.GCP_CREDENTIALS }}
```

## Database Persistence

**Important:** SQLite database is ephemeral on Cloud Run.

### Options for Production:

1. **Cloud SQL (Recommended)**
   - Add Cloud SQL instance to `terraform/main.tf`
   - Update backend code to use PostgreSQL
   - Connect via Unix socket

2. **Cloud Storage**
   - Mount bucket for database file
   - Slower but persistent

3. **Firestore/Datastore**
   - NoSQL alternative
   - Fully managed

Example Cloud SQL addition:
```hcl
resource "google_sql_database_instance" "main" {
  name             = "dynasty-tracker-db"
  database_version = "POSTGRES_15"
  region           = var.region

  settings {
    tier = "db-f1-micro"
  }
}
```

## Security Best Practices

1. **Never commit** `terraform.tfvars` or `*.tfstate`
2. **Enable Cloud Armor** for DDoS protection
3. **Add rate limiting** to backend
4. **Use Secret Manager** for sensitive values
5. **Enable audit logging**
6. **Set up budget alerts**

## Support

- Terraform Docs: https://registry.terraform.io/providers/hashicorp/google/latest/docs
- Cloud Run Docs: https://cloud.google.com/run/docs
- Issues: Report in your project repository
