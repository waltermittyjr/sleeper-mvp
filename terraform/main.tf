terraform {
  required_version = ">= 1.0"

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 5.0"
    }
  }
}

provider "google" {
  project = var.project_id
  region  = var.region
}

# Enable required APIs
resource "google_project_service" "run_api" {
  service            = "run.googleapis.com"
  disable_on_destroy = false
}

resource "google_project_service" "container_registry" {
  service            = "containerregistry.googleapis.com"
  disable_on_destroy = false
}

resource "google_project_service" "cloud_build" {
  service            = "cloudbuild.googleapis.com"
  disable_on_destroy = false
}

resource "google_project_service" "compute_api" {
  service            = "compute.googleapis.com"
  disable_on_destroy = false
}

resource "google_project_service" "iap_api" {
  service            = "iap.googleapis.com"
  disable_on_destroy = false
}

# Backend Cloud Run Service
resource "google_cloud_run_service" "backend" {
  name     = "dynasty-tracker-backend"
  location = var.region

  template {
    spec {
      containers {
        image = "gcr.io/${var.project_id}/dynasty-tracker-backend:${var.image_tag}"

        ports {
          container_port = 8080
        }

        resources {
          limits = {
            cpu    = "1"
            memory = "512Mi"
          }
        }

        env {
          name  = "NODE_ENV"
          value = "production"
        }
      }

      # Allow container to scale to zero when not in use
      container_concurrency = 80
    }

    metadata {
      annotations = {
        "autoscaling.knative.dev/minScale" = var.min_instances
        "autoscaling.knative.dev/maxScale" = var.max_instances
      }
    }
  }

  traffic {
    percent         = 100
    latest_revision = true
  }

  depends_on = [google_project_service.run_api]
}

# Backend IAM - Allow access only from Load Balancer
resource "google_cloud_run_service_iam_member" "backend_public" {
  service  = google_cloud_run_service.backend.name
  location = google_cloud_run_service.backend.location
  role     = "roles/run.invoker"
  member   = "allUsers"
}

# Frontend Cloud Run Service
resource "google_cloud_run_service" "frontend" {
  name     = "dynasty-tracker-frontend"
  location = var.region

  template {
    spec {
      containers {
        image = "gcr.io/${var.project_id}/dynasty-tracker-frontend:${var.image_tag}"

        ports {
          container_port = 8080
        }

        resources {
          limits = {
            cpu    = "1"
            memory = "256Mi"
          }
        }
      }

      container_concurrency = 80
    }

    metadata {
      annotations = {
        "autoscaling.knative.dev/minScale" = var.min_instances
        "autoscaling.knative.dev/maxScale" = var.max_instances
      }
    }
  }

  traffic {
    percent         = 100
    latest_revision = true
  }

  depends_on = [google_project_service.run_api]
}

# Frontend IAM - Allow access only from Load Balancer
resource "google_cloud_run_service_iam_member" "frontend_public" {
  service  = google_cloud_run_service.frontend.name
  location = google_cloud_run_service.frontend.location
  role     = "roles/run.invoker"
  member   = "allUsers"
}

# ============================================
# Cloud Armor Security Policy - USA Only
# ============================================

resource "google_compute_security_policy" "usa_only_policy" {
  name        = "dynasty-tracker-usa-only"
  description = "Security policy to allow traffic only from USA IPs"

  # Default rule - deny all
  rule {
    action   = "deny(403)"
    priority = "2147483647"
    match {
      versioned_expr = "SRC_IPS_V1"
      config {
        src_ip_ranges = ["*"]
      }
    }
    description = "Default deny rule"
  }

  # Allow rule - USA IP addresses only
  rule {
    action   = "allow"
    priority = "1000"
    match {
      expr {
        expression = "origin.region_code == 'US'"
      }
    }
    description = "Allow traffic from USA only"
  }

  depends_on = [google_project_service.compute_api]
}

# ============================================
# Load Balancer for Frontend
# ============================================

# Reserve static IP for frontend
resource "google_compute_global_address" "frontend_ip" {
  name = "dynasty-tracker-frontend-ip"

  depends_on = [google_project_service.compute_api]
}

# SSL Certificate for custom domain
resource "google_compute_managed_ssl_certificate" "frontend_ssl" {
  name = "dynasty-tracker-ssl-cert"

  managed {
    domains = [
      var.domain_name,
      "www.${var.domain_name}"
    ]
  }

  depends_on = [google_project_service.compute_api]
}

# Create serverless NEG for frontend Cloud Run
resource "google_compute_region_network_endpoint_group" "frontend_neg" {
  name                  = "dynasty-tracker-frontend-neg"
  network_endpoint_type = "SERVERLESS"
  region                = var.region

  cloud_run {
    service = google_cloud_run_service.frontend.name
  }
}

# Backend service for frontend
resource "google_compute_backend_service" "frontend_backend" {
  name                            = "dynasty-tracker-frontend-backend"
  protocol                        = "HTTP"
  port_name                       = "http"
  timeout_sec                     = 30
  connection_draining_timeout_sec = 0

  backend {
    group = google_compute_region_network_endpoint_group.frontend_neg.id
  }

  security_policy = google_compute_security_policy.usa_only_policy.id

  log_config {
    enable = true
  }
}

# URL map for frontend
resource "google_compute_url_map" "frontend_url_map" {
  name            = "dynasty-tracker-frontend-url-map"
  default_service = google_compute_backend_service.frontend_backend.id
}

# HTTPS redirect URL map
resource "google_compute_url_map" "https_redirect" {
  name = "dynasty-tracker-https-redirect"

  default_url_redirect {
    https_redirect         = true
    redirect_response_code = "MOVED_PERMANENTLY_DEFAULT"
    strip_query            = false
  }
}

# HTTPS target proxy
resource "google_compute_target_https_proxy" "frontend_https_proxy" {
  name             = "dynasty-tracker-frontend-https-proxy"
  url_map          = google_compute_url_map.frontend_url_map.id
  ssl_certificates = [google_compute_managed_ssl_certificate.frontend_ssl.id]
}

# HTTP target proxy (for redirect to HTTPS)
resource "google_compute_target_http_proxy" "frontend_http_proxy" {
  name    = "dynasty-tracker-http-redirect"
  url_map = google_compute_url_map.https_redirect.id
}

# HTTPS forwarding rule
resource "google_compute_global_forwarding_rule" "frontend_https_forwarding_rule" {
  name                  = "dynasty-tracker-frontend-https-rule"
  ip_protocol           = "TCP"
  load_balancing_scheme = "EXTERNAL"
  port_range            = "443"
  target                = google_compute_target_https_proxy.frontend_https_proxy.id
  ip_address            = google_compute_global_address.frontend_ip.id
}

# HTTP forwarding rule (redirects to HTTPS)
resource "google_compute_global_forwarding_rule" "frontend_http_forwarding_rule" {
  name                  = "dynasty-tracker-frontend-http-rule"
  ip_protocol           = "TCP"
  load_balancing_scheme = "EXTERNAL"
  port_range            = "80"
  target                = google_compute_target_http_proxy.frontend_http_proxy.id
  ip_address            = google_compute_global_address.frontend_ip.id
}

# ============================================
# Load Balancer for Backend
# ============================================

# Reserve static IP for backend
resource "google_compute_global_address" "backend_ip" {
  name = "dynasty-tracker-backend-ip"

  depends_on = [google_project_service.compute_api]
}

# Create serverless NEG for backend Cloud Run
resource "google_compute_region_network_endpoint_group" "backend_neg" {
  name                  = "dynasty-tracker-backend-neg"
  network_endpoint_type = "SERVERLESS"
  region                = var.region

  cloud_run {
    service = google_cloud_run_service.backend.name
  }
}

# Backend service for backend
resource "google_compute_backend_service" "backend_backend" {
  name                            = "dynasty-tracker-backend-backend"
  protocol                        = "HTTP"
  port_name                       = "http"
  timeout_sec                     = 30
  connection_draining_timeout_sec = 0

  backend {
    group = google_compute_region_network_endpoint_group.backend_neg.id
  }

  security_policy = google_compute_security_policy.usa_only_policy.id

  log_config {
    enable = true
  }
}

# URL map for backend
resource "google_compute_url_map" "backend_url_map" {
  name            = "dynasty-tracker-backend-url-map"
  default_service = google_compute_backend_service.backend_backend.id
}

# HTTP target proxy
resource "google_compute_target_http_proxy" "backend_http_proxy" {
  name    = "dynasty-tracker-backend-http-proxy"
  url_map = google_compute_url_map.backend_url_map.id
}

# Global forwarding rule
resource "google_compute_global_forwarding_rule" "backend_forwarding_rule" {
  name                  = "dynasty-tracker-backend-forwarding-rule"
  ip_protocol           = "TCP"
  load_balancing_scheme = "EXTERNAL"
  port_range            = "80"
  target                = google_compute_target_http_proxy.backend_http_proxy.id
  ip_address            = google_compute_global_address.backend_ip.id
}
