output "backend_url" {
  description = "URL of the backend via Load Balancer (USA IP restriction applied)"
  value       = "http://${google_compute_global_address.backend_ip.address}"
}

output "frontend_url" {
  description = "URL of the frontend via Load Balancer (USA IP restriction applied)"
  value       = "http://${google_compute_global_address.frontend_ip.address}"
}

output "backend_ip" {
  description = "Static IP address for backend"
  value       = google_compute_global_address.backend_ip.address
}

output "frontend_ip" {
  description = "Static IP address for frontend"
  value       = google_compute_global_address.frontend_ip.address
}

output "backend_cloudrun_url" {
  description = "Direct Cloud Run URL for backend (bypasses geo-restriction, for debugging)"
  value       = google_cloud_run_service.backend.status[0].url
}

output "frontend_cloudrun_url" {
  description = "Direct Cloud Run URL for frontend (bypasses geo-restriction, for debugging)"
  value       = google_cloud_run_service.frontend.status[0].url
}

output "project_id" {
  description = "GCP Project ID"
  value       = var.project_id
}

output "region" {
  description = "GCP Region"
  value       = var.region
}

output "backend_service_name" {
  description = "Name of the backend Cloud Run service"
  value       = google_cloud_run_service.backend.name
}

output "frontend_service_name" {
  description = "Name of the frontend Cloud Run service"
  value       = google_cloud_run_service.frontend.name
}

output "domain_name" {
  description = "Custom domain name"
  value       = var.domain_name
}

output "ssl_certificate_id" {
  description = "SSL certificate ID"
  value       = google_compute_managed_ssl_certificate.frontend_ssl.id
}

output "dns_instructions" {
  description = "DNS configuration instructions"
  value = <<-EOT

  Configure these DNS records at your domain registrar:

  Type: A
  Name: @
  Value: ${google_compute_global_address.frontend_ip.address}
  TTL: 3600

  Type: A
  Name: www
  Value: ${google_compute_global_address.frontend_ip.address}
  TTL: 3600

  After DNS is configured, your site will be available at:
  - https://${var.domain_name}
  - https://www.${var.domain_name}

  SSL certificate provisioning can take 15-60 minutes after DNS propagation.
  EOT
}
