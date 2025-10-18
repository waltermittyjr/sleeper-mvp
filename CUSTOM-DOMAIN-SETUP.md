# Custom Domain Setup for Dynasty Trade Tracker

This guide walks you through connecting your custom domain to your GCP deployment.

## Prerequisites

- ✅ Domain purchased (from Namecheap, GoDaddy, Google Domains, etc.)
- ✅ GCP deployment completed (via Terraform)
- ✅ Access to your domain's DNS settings

## Overview

You'll need to:
1. Get the static IP address from GCP
2. Add DNS records at your domain registrar
3. Configure SSL certificate in GCP
4. Update Terraform to use HTTPS

---

## Step 1: Get Your Static IP Address

After deploying with Terraform, get your frontend IP:

```bash
cd terraform
terraform output frontend_ip
```

You'll see something like: `34.120.45.67`

**Save this IP address** - you'll need it for DNS configuration.

---

## Step 2: Configure DNS Records

Go to your domain registrar's DNS management page and add these records:

### For Root Domain (example.com)

Add an **A Record**:
- **Type**: A
- **Name**: @ (or leave blank for root domain)
- **Value**: `YOUR_STATIC_IP` (from Step 1)
- **TTL**: 3600 (or auto)

### For Subdomain (www.example.com)

Add an **A Record**:
- **Type**: A
- **Name**: www
- **Value**: `YOUR_STATIC_IP` (same IP)
- **TTL**: 3600 (or auto)

### Example DNS Configuration

If your domain is `dynastytrades.com` and IP is `34.120.45.67`:

```
Type    Name    Value           TTL
A       @       34.120.45.67    3600
A       www     34.120.45.67    3600
```

### DNS Propagation

- Changes can take 5 minutes to 48 hours to propagate
- Usually takes 15-30 minutes
- Check status: https://www.whatsmydns.net/

---

## Step 3: Add SSL Certificate (HTTPS)

### Option A: Google-Managed SSL Certificate (Recommended)

Update your Terraform configuration to add SSL:

#### 1. Add to `terraform/variables.tf`:

```hcl
variable "domain_name" {
  description = "Your custom domain name"
  type        = string
  default     = "dynastytrades.com"  # Replace with your domain
}
```

#### 2. Add to `terraform/terraform.tfvars`:

```hcl
domain_name = "dynastytrades.com"  # Your actual domain
```

#### 3. Add SSL certificate resource to `terraform/main.tf`:

Add this AFTER the frontend_ip resource (around line 197):

```hcl
# SSL Certificate for custom domain
resource "google_compute_managed_ssl_certificate" "frontend_ssl" {
  name = "dynasty-tracker-ssl-cert"

  managed {
    domains = [
      var.domain_name,
      "www.${var.domain_name}"
    ]
  }
}
```

#### 4. Update the HTTPS target proxy

Replace the HTTP proxy section (around line 235) with HTTPS:

```hcl
# HTTPS target proxy (replaces HTTP proxy)
resource "google_compute_target_https_proxy" "frontend_https_proxy" {
  name             = "dynasty-tracker-frontend-https-proxy"
  url_map          = google_compute_url_map.frontend_url_map.id
  ssl_certificates = [google_compute_managed_ssl_certificate.frontend_ssl.id]
}

# HTTP to HTTPS redirect
resource "google_compute_url_map" "https_redirect" {
  name = "dynasty-tracker-https-redirect"

  default_url_redirect {
    https_redirect         = true
    redirect_response_code = "MOVED_PERMANENTLY_DEFAULT"
    strip_query            = false
  }
}

resource "google_compute_target_http_proxy" "http_redirect" {
  name    = "dynasty-tracker-http-redirect"
  url_map = google_compute_url_map.https_redirect.id
}
```

#### 5. Update forwarding rules

Replace the HTTP forwarding rule (around line 242) with both HTTP and HTTPS:

```hcl
# HTTPS forwarding rule
resource "google_compute_global_forwarding_rule" "frontend_https_forwarding_rule" {
  name                  = "dynasty-tracker-frontend-https-rule"
  ip_protocol           = "TCP"
  load_balancing_scheme = "EXTERNAL"
  port_range            = "443"
  target                = google_compute_target_https_proxy.frontend_https_proxy.id
  ip_address            = google_compute_global_address.frontend_ip.id
}

# HTTP forwarding rule (redirect to HTTPS)
resource "google_compute_global_forwarding_rule" "frontend_http_forwarding_rule" {
  name                  = "dynasty-tracker-frontend-http-rule"
  ip_protocol           = "TCP"
  load_balancing_scheme = "EXTERNAL"
  port_range            = "80"
  target                = google_compute_target_http_proxy.http_redirect.id
  ip_address            = google_compute_global_address.frontend_ip.id
}
```

#### 6. Apply Terraform changes

```bash
cd terraform
terraform plan
terraform apply
```

**Important**: SSL certificate provisioning takes 15-60 minutes after DNS is configured.

### Option B: Manual SSL Certificate Setup

If you prefer manual setup:

```bash
# Create managed SSL certificate
gcloud compute ssl-certificates create dynasty-tracker-ssl \
  --domains=dynastytrades.com,www.dynastytrades.com \
  --global

# Check certificate status
gcloud compute ssl-certificates list
```

---

## Step 4: Update Backend URL in Frontend

After SSL is configured, update the frontend to use your custom domain:

### Edit `terraform/terraform.tfvars`:

```hcl
domain_name = "dynastytrades.com"
```

### Update frontend build

The backend URL needs to point to your backend load balancer or Cloud Run URL. You have two options:

#### Option 1: Use Cloud Run backend URL (simpler)

```bash
cd terraform
BACKEND_URL=$(terraform output -raw backend_url)
cd ..
echo "VITE_API_URL=$BACKEND_URL" > frontend/.env.production

# Rebuild and redeploy frontend
docker build -t gcr.io/$PROJECT_ID/dynasty-tracker-frontend:latest ./frontend
docker push gcr.io/$PROJECT_ID/dynasty-tracker-frontend:latest
```

#### Option 2: Use custom subdomain for backend (e.g., api.dynastytrades.com)

1. Add DNS A record for `api` subdomain pointing to backend IP
2. Configure SSL for backend (similar to frontend)
3. Update frontend env:

```bash
echo "VITE_API_URL=https://api.dynastytrades.com" > frontend/.env.production
```

---

## Step 5: Verify Domain Setup

### Check DNS Resolution

```bash
# Check if domain resolves to your IP
dig dynastytrades.com +short
dig www.dynastytrades.com +short

# Should show your static IP
```

### Check SSL Certificate Status

```bash
gcloud compute ssl-certificates describe dynasty-tracker-ssl --global

# Status should be "ACTIVE"
# Provisioning can take 15-60 minutes
```

### Test Your Site

1. Visit `http://dynastytrades.com` - should redirect to HTTPS
2. Visit `https://dynastytrades.com` - should show your app with valid SSL
3. Visit `https://www.dynastytrades.com` - should also work

---

## Complete Terraform Configuration Example

Here's what your updated `main.tf` should include for custom domain with SSL:

```hcl
# After frontend Cloud Run service...

# SSL Certificate
resource "google_compute_managed_ssl_certificate" "frontend_ssl" {
  name = "dynasty-tracker-ssl-cert"

  managed {
    domains = [
      var.domain_name,
      "www.${var.domain_name}"
    ]
  }
}

# URL Map
resource "google_compute_url_map" "frontend_url_map" {
  name            = "dynasty-tracker-frontend-url-map"
  default_service = google_compute_backend_service.frontend_backend.id
}

# HTTPS Redirect URL Map
resource "google_compute_url_map" "https_redirect" {
  name = "dynasty-tracker-https-redirect"

  default_url_redirect {
    https_redirect         = true
    redirect_response_code = "MOVED_PERMANENTLY_DEFAULT"
    strip_query            = false
  }
}

# HTTPS Proxy
resource "google_compute_target_https_proxy" "frontend_https_proxy" {
  name             = "dynasty-tracker-frontend-https-proxy"
  url_map          = google_compute_url_map.frontend_url_map.id
  ssl_certificates = [google_compute_managed_ssl_certificate.frontend_ssl.id]
}

# HTTP Proxy (for redirect)
resource "google_compute_target_http_proxy" "http_redirect" {
  name    = "dynasty-tracker-http-redirect"
  url_map = google_compute_url_map.https_redirect.id
}

# HTTPS Forwarding Rule
resource "google_compute_global_forwarding_rule" "frontend_https_forwarding_rule" {
  name                  = "dynasty-tracker-frontend-https-rule"
  ip_protocol           = "TCP"
  load_balancing_scheme = "EXTERNAL"
  port_range            = "443"
  target                = google_compute_target_https_proxy.frontend_https_proxy.id
  ip_address            = google_compute_global_address.frontend_ip.id
}

# HTTP Forwarding Rule (redirects to HTTPS)
resource "google_compute_global_forwarding_rule" "frontend_http_forwarding_rule" {
  name                  = "dynasty-tracker-frontend-http-rule"
  ip_protocol           = "TCP"
  load_balancing_scheme = "EXTERNAL"
  port_range            = "80"
  target                = google_compute_target_http_proxy.http_redirect.id
  ip_address            = google_compute_global_address.frontend_ip.id
}
```

---

## Troubleshooting

### SSL Certificate Not Provisioning

**Issue**: Certificate stays in "PROVISIONING" state

**Solutions**:
1. Verify DNS is correctly configured (A records point to static IP)
2. Wait 15-60 minutes for DNS propagation
3. Check certificate status:
   ```bash
   gcloud compute ssl-certificates describe dynasty-tracker-ssl-cert --global
   ```

### Domain Not Resolving

**Issue**: Domain doesn't load or shows "site can't be reached"

**Solutions**:
1. Check DNS propagation: https://www.whatsmydns.net/
2. Verify A records are correct
3. Try flushing DNS cache:
   ```bash
   # macOS
   sudo dscacheutil -flushcache; sudo killall -HUP mDNSResponder

   # Windows
   ipconfig /flushdns
   ```

### Mixed Content Warnings

**Issue**: Page loads but shows "not secure" or mixed content errors

**Solutions**:
1. Ensure all API calls use HTTPS
2. Check frontend env uses HTTPS backend URL
3. Verify SSL certificate is active

### Certificate Error in Browser

**Issue**: "Your connection is not private" error

**Solutions**:
1. Wait for SSL certificate to provision (can take up to 60 minutes)
2. Check certificate includes both root and www domains
3. Verify forwarding rules point to HTTPS proxy

---

## Quick Setup Checklist

- [ ] Deploy infrastructure with Terraform
- [ ] Get static IP address from `terraform output`
- [ ] Add A records at domain registrar
- [ ] Add domain variable to `terraform/terraform.tfvars`
- [ ] Add SSL certificate resource to `terraform/main.tf`
- [ ] Update forwarding rules for HTTPS
- [ ] Run `terraform apply`
- [ ] Wait 15-60 minutes for SSL provisioning
- [ ] Update frontend with backend URL
- [ ] Rebuild and redeploy frontend
- [ ] Test domain with HTTPS

---

## Cost Implications

**Adding a custom domain with SSL adds:**
- SSL Certificate: **FREE** (Google-managed certificates)
- Load Balancer: **~$18/month** (you already have this)
- No additional cost for custom domain!

---

## Additional Resources

- [Google Cloud Load Balancing](https://cloud.google.com/load-balancing/docs)
- [Managed SSL Certificates](https://cloud.google.com/load-balancing/docs/ssl-certificates/google-managed-certs)
- [Cloud Run Custom Domains](https://cloud.google.com/run/docs/mapping-custom-domains)
- [DNS Propagation Checker](https://www.whatsmydns.net/)

---

## What's Your Domain?

Please provide your domain name so I can create a customized Terraform configuration for you!
