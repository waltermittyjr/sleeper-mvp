# Geographic IP Restriction - USA Only

This deployment includes Cloud Armor security policies that restrict access to USA IP addresses only.

## How It Works

### Architecture
```
Internet → Load Balancer → Cloud Armor (USA IP Check) → Cloud Run Services
```

1. **Global Load Balancers** - Two load balancers (frontend & backend) with static IPs
2. **Cloud Armor Security Policy** - Blocks all non-USA IP addresses
3. **Cloud Run Services** - Backend services remain accessible via load balancer only

### Security Policy Rules

The `dynasty-tracker-usa-only` policy has two rules:

1. **Priority 1000 (Allow)**: `origin.region_code == 'US'`
   - Allows all traffic originating from USA IPs
   - Returns 200 OK

2. **Priority 2147483647 (Default Deny)**: `*`
   - Blocks all other traffic
   - Returns 403 Forbidden

## Access URLs

### Production URLs (USA Only)
- **Frontend**: `http://<frontend-ip>` (from `terraform output frontend_url`)
- **Backend**: `http://<backend-ip>` (from `terraform output backend_url`)

These URLs are protected by Cloud Armor and will only work from USA IPs.

### Debug URLs (No Restrictions)
- **Frontend**: `https://dynasty-tracker-frontend-xxxxx.run.app`
- **Backend**: `https://dynasty-tracker-backend-xxxxx.run.app`

Direct Cloud Run URLs bypass the load balancer and geo-restrictions. Use for debugging only.

## Testing Geographic Restrictions

### From USA
```bash
# Should work (200 OK)
curl -v http://<frontend-ip>
```

### From Outside USA
```bash
# Should fail (403 Forbidden)
curl -v http://<frontend-ip>

# Response:
# < HTTP/1.1 403 Forbidden
# < content-type: text/html; charset=UTF-8
# <html><head>
# <title>Error 403 (Forbidden)</title>
```

### Using a VPN
To test blocking:
1. Connect to a VPN in another country (e.g., UK, Canada, Germany)
2. Try to access the frontend URL
3. You should receive a 403 Forbidden error

## Modifying Allowed Countries

To allow additional countries, edit `terraform/main.tf`:

```hcl
resource "google_compute_security_policy" "usa_only_policy" {
  # ...

  rule {
    action   = "allow"
    priority = "1000"
    match {
      expr {
        # Allow USA, Canada, and UK
        expression = "origin.region_code == 'US' || origin.region_code == 'CA' || origin.region_code == 'GB'"
      }
    }
    description = "Allow traffic from USA, Canada, and UK"
  }
}
```

Then redeploy:
```bash
cd terraform
terraform apply
```

## Allowing Specific IP Ranges

To allow specific IP addresses or ranges (e.g., your office):

```hcl
resource "google_compute_security_policy" "usa_only_policy" {
  # ...

  # Allow specific IPs (higher priority = evaluated first)
  rule {
    action   = "allow"
    priority = "500"
    match {
      versioned_expr = "SRC_IPS_V1"
      config {
        src_ip_ranges = [
          "203.0.113.0/24",     # Your office
          "198.51.100.50/32"    # Your home
        ]
      }
    }
    description = "Allow specific IP addresses"
  }

  # Then USA rule at priority 1000
  # ...
}
```

## Monitoring Blocked Requests

### View Cloud Armor Logs

```bash
# View blocked requests
gcloud logging read "resource.type=http_load_balancer AND jsonPayload.enforcedSecurityPolicy.name=dynasty-tracker-usa-only" \
  --limit 50 \
  --format json

# Count blocked requests by country
gcloud logging read "resource.type=http_load_balancer AND jsonPayload.enforcedSecurityPolicy.outcome=DENY" \
  --limit 1000 \
  --format json | jq -r '.[] | .httpRequest.remoteIp' | sort | uniq -c
```

### View in Console
1. Go to https://console.cloud.google.com/net-security/securitypolicies
2. Click on `dynasty-tracker-usa-only`
3. View the **Monitoring** tab for graphs and logs

## Cost Impact

Adding Load Balancer + Cloud Armor:
- **Load Balancer forwarding rules**: ~$18/month per rule (2 rules = ~$36/month)
- **Cloud Armor policy**: ~$5/month
- **Data processing**: $0.008-0.016 per GB

**Total additional cost**: ~$40-50/month

Without geo-restrictions (direct Cloud Run): ~$8-15/month

## Disabling Geographic Restrictions

To remove the USA-only restriction:

### Option 1: Remove Security Policy
```bash
cd terraform
terraform destroy -target=google_compute_security_policy.usa_only_policy
```

### Option 2: Allow All Traffic
Edit `terraform/main.tf` and change the policy:

```hcl
resource "google_compute_security_policy" "usa_only_policy" {
  name = "dynasty-tracker-allow-all"

  rule {
    action   = "allow"
    priority = "2147483647"
    match {
      versioned_expr = "SRC_IPS_V1"
      config {
        src_ip_ranges = ["*"]
      }
    }
    description = "Allow all traffic"
  }
}
```

### Option 3: Use Direct Cloud Run URLs
Access the services directly via Cloud Run URLs (bypasses load balancer):
- Frontend: `https://dynasty-tracker-frontend-xxxxx.run.app`
- Backend: `https://dynasty-tracker-backend-xxxxx.run.app`

## Troubleshooting

### Getting 403 from USA
1. Check your IP geolocation: https://www.iplocation.net/
2. Some VPN/proxy services may show as foreign IPs
3. Check Cloud Armor logs to see how your IP is classified

### Load Balancer Not Working
```bash
# Check backend health
gcloud compute backend-services get-health dynasty-tracker-frontend-backend --global

# Check security policy
gcloud compute security-policies describe dynasty-tracker-usa-only
```

### Frontend Can't Connect to Backend
Update the frontend .env.production with the load balancer IP:
```bash
BACKEND_URL=$(cd terraform && terraform output -raw backend_url)
echo "VITE_API_URL=$BACKEND_URL" > frontend/.env.production
```

## Additional Security Options

### Rate Limiting
Add to security policy:

```hcl
rule {
  action   = "rate_based_ban"
  priority = "100"
  match {
    versioned_expr = "SRC_IPS_V1"
    config {
      src_ip_ranges = ["*"]
    }
  }
  rate_limit_options {
    conform_action = "allow"
    exceed_action  = "deny(429)"
    enforce_on_key = "IP"

    rate_limit_threshold {
      count        = 100
      interval_sec = 60
    }

    ban_duration_sec = 600
  }
  description = "Rate limit: 100 requests per minute per IP"
}
```

### Bot Protection
```hcl
rule {
  action   = "deny(403)"
  priority = "200"
  match {
    expr {
      expression = "request.headers['user-agent'].contains('bot')"
    }
  }
  description = "Block known bots"
}
```

## References

- [Cloud Armor Overview](https://cloud.google.com/armor/docs/security-policy-overview)
- [Geographic Expressions](https://cloud.google.com/armor/docs/rules-language-reference#origin-attributes)
- [Load Balancer with Cloud Run](https://cloud.google.com/load-balancing/docs/https/setting-up-https-serverless)
