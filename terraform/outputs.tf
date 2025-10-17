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
