# Domain Setup Guide for dynastytradevaluetracker.com

Quick guide to connect your domain to the GCP deployment.

## Step 1: Deploy to GCP

First, deploy your application:

```bash
cd /Users/joshgarner/git/sleeper-claude/sleeper-claude
./deploy-terraform.sh
```

After deployment completes, get your static IP address:

```bash
cd terraform
terraform output frontend_ip
```

**Save this IP address!** You'll need it for DNS configuration.

You can also see full DNS instructions:

```bash
terraform output dns_instructions
```

---

## Step 2: Configure DNS at Your Domain Registrar

Go to where you purchased `dynastytradevaluetracker.com` (Namecheap, GoDaddy, etc.) and add these DNS records:

### DNS Records to Add:

| Type | Name | Value | TTL |
|------|------|-------|-----|
| A | @ | `YOUR_STATIC_IP` | 3600 |
| A | www | `YOUR_STATIC_IP` | 3600 |

**Example** (if your IP is `34.120.45.67`):

| Type | Name | Value | TTL |
|------|------|-------|-----|
| A | @ | 34.120.45.67 | 3600 |
| A | www | 34.120.45.67 | 3600 |

### Common Domain Registrars:

**Namecheap:**
1. Login → Dashboard
2. Click "Manage" next to your domain
3. Click "Advanced DNS"
4. Add the A records above

**GoDaddy:**
1. Login → My Products
2. Click DNS next to your domain
3. Add the A records above

**Google Domains:**
1. Login → My domains
2. Click your domain → DNS
3. Add custom resource records with the values above

---

## Step 3: Wait for DNS Propagation

DNS changes take time to propagate:
- **Typical**: 15-30 minutes
- **Maximum**: 48 hours (rare)

Check propagation status at: https://www.whatsmydns.net/

Enter `dynastytradevaluetracker.com` and check if it resolves to your IP.

---

## Step 4: SSL Certificate Provisioning

After DNS is configured, Google will automatically provision your SSL certificate.

**This takes 15-60 minutes.**

Check SSL certificate status:

```bash
cd terraform
terraform output ssl_certificate_status
```

Or with gcloud:

```bash
gcloud compute ssl-certificates describe dynasty-tracker-ssl-cert --global
```

When status shows `ACTIVE`, your site is ready!

---

## Step 5: Access Your Site

Once SSL is active, your site will be available at:

- ✅ **https://dynastytradevaluetracker.com**
- ✅ **https://www.dynastytradevaluetracker.com**
- ✅ **http://dynastytradevaluetracker.com** (redirects to HTTPS)

The load balancer includes:
- ✅ Automatic HTTP → HTTPS redirect
- ✅ SSL/TLS encryption
- ✅ USA-only geo-restriction (via Cloud Armor)
- ✅ Auto-scaling
- ✅ DDoS protection

---

## Troubleshooting

### DNS Not Resolving

```bash
# Check DNS
dig dynastytradevaluetracker.com +short
dig www.dynastytradevaluetracker.com +short

# Should show your static IP
```

If not showing your IP:
1. Verify A records are correct at your registrar
2. Wait longer for DNS propagation
3. Clear your DNS cache:
   ```bash
   # macOS
   sudo dscacheutil -flushcache; sudo killall -HUP mDNSResponder
   ```

### SSL Certificate Stuck in "PROVISIONING"

1. **Verify DNS is working** (see above)
2. **Wait 15-60 minutes** - SSL provisioning takes time
3. **Check certificate logs:**
   ```bash
   gcloud compute ssl-certificates describe dynasty-tracker-ssl-cert --global
   ```

Common issues:
- DNS not yet propagated → wait longer
- A records pointing to wrong IP → fix DNS records
- DNS has old cached value → wait for TTL to expire

### Site Shows "Not Secure" Warning

This means SSL certificate isn't active yet. Solutions:
1. Wait for SSL provisioning to complete
2. Check certificate status (see above)
3. Verify DNS A records point to correct IP

### Can't Access Site After SSL is Active

1. **Clear browser cache** (Cmd+Shift+R on Mac, Ctrl+F5 on Windows)
2. **Try incognito/private window**
3. **Check firewall/VPN** - Cloud Armor blocks non-USA traffic
4. **Verify SSL status:**
   ```bash
   curl -I https://dynastytradevaluetracker.com
   ```

---

## Monitoring & Management

### Check Deployment Status

```bash
cd terraform

# View all outputs
terraform output

# Check specific values
terraform output frontend_ip
terraform output ssl_certificate_status
terraform output domain_name
```

### View Application Logs

```bash
# Frontend logs
gcloud run logs read dynasty-tracker-frontend --region us-central1 --limit 50

# Backend logs
gcloud run logs read dynasty-tracker-backend --region us-central1 --limit 50
```

### Check SSL Certificate Details

```bash
gcloud compute ssl-certificates describe dynasty-tracker-ssl-cert --global
```

### Monitor Traffic

View in GCP Console:
- **Load Balancer**: https://console.cloud.google.com/net-services/loadbalancing
- **Cloud Run**: https://console.cloud.google.com/run
- **SSL Certificates**: https://console.cloud.google.com/net-services/loadbalancing/advanced/sslCertificates

---

## Quick Reference

### Your URLs

- **Production**: https://dynastytradevaluetracker.com
- **WWW**: https://www.dynastytradevaluetracker.com
- **Load Balancer IP**: Run `terraform output frontend_ip`
- **Backend API**: Run `terraform output backend_url`

### Key Commands

```bash
# Deploy/update
./deploy-terraform.sh

# Check outputs
cd terraform && terraform output

# Check SSL status
terraform output ssl_certificate_status

# View logs
gcloud run logs read dynasty-tracker-frontend --region us-central1

# Destroy everything
cd terraform && terraform destroy
```

---

## Timeline Summary

1. **Deploy with Terraform**: 5-10 minutes
2. **Configure DNS**: 5 minutes (actual setup time)
3. **DNS Propagation**: 15-30 minutes (waiting)
4. **SSL Provisioning**: 15-60 minutes (waiting)
5. **Total Time**: ~30-90 minutes from start to fully working HTTPS site

---

## What's Included

Your deployment at `dynastytradevaluetracker.com` includes:

- ✅ Cloud Run frontend (auto-scaling)
- ✅ Cloud Run backend (auto-scaling)
- ✅ Global Load Balancer
- ✅ SSL/TLS Certificate (auto-renewing)
- ✅ HTTP → HTTPS redirect
- ✅ Cloud Armor security (USA-only access)
- ✅ SQLite database (ephemeral)
- ✅ Static IP address
- ✅ Custom domain with www support

---

## Cost Estimate

With the current setup:
- **Cloud Run**: ~$0 when idle (scales to zero)
- **Load Balancer**: ~$18/month
- **SSL Certificate**: $0 (Google-managed)
- **Network Egress**: Pay-as-you-go (~$0.12/GB)

**Estimated Total**: ~$18-25/month for low-to-moderate traffic

---

## Next Steps After Domain is Live

1. ✅ Test the application thoroughly
2. ✅ Monitor logs for any errors
3. ✅ Set up billing alerts in GCP
4. ✅ Consider adding Cloud SQL for persistent database
5. ✅ Set up monitoring/uptime checks
6. ✅ Configure backup strategy

---

Need help? Check the main deployment guide or Terraform documentation!
