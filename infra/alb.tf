variable "certificate_arn" {
  description = "ACM の証明書 ARN。null の間は HTTP のみ。入れると HTTPS を有効にする"
  type        = string
  default     = null

  validation {
    condition     = var.certificate_arn == null || startswith(var.certificate_arn, "arn:aws:acm:")
    error_message = "ACM の証明書 ARN（arn:aws:acm:...）を指定してください。"
  }
}

variable "allowed_cidrs" {
  description = "ALB（80/443）に入れる IP の範囲。自分だけなら [\"203.0.113.5/32\"]、誰でもなら [\"0.0.0.0/0\"]。既定値は付けない（渡し忘れで全世界に開くのを防ぐ）"
  type        = list(string)

  validation {
    condition     = length(var.allowed_cidrs) > 0 && alltrue([for c in var.allowed_cidrs : can(cidrnetmask(c)) ? cidrsubnet(c, 0, 0) == c : false])
    error_message = "IPv4 の CIDR で、ホスト部が 0 の形（例: 203.0.113.5/32、203.0.113.0/24）を、1つ以上指定してください。"
  }
}

locals {
  https_enabled = var.certificate_arn != null
  # パスごとの振り分けルールを付ける先（HTTPS があればそちら、なければ HTTP）
  app_listener_arn = local.https_enabled ? aws_lb_listener.https[0].arn : aws_lb_listener.http.arn
}

resource "aws_lb" "main" {
  name                       = "${local.name}-alb"
  load_balancer_type         = "application"
  internal                   = false
  security_groups            = [aws_security_group.alb.id]
  subnets                    = aws_subnet.public[*].id
  drop_invalid_header_fields = true
  enable_deletion_protection = false # 学習用。本番では true

  tags = { Name = "${local.name}-alb" }
}

resource "aws_lb_target_group" "server" {
  name                 = "${local.name}-server"
  port                 = 4000
  protocol             = "HTTP"
  vpc_id               = aws_vpc.main.id
  target_type          = "instance"
  deregistration_delay = 30 # サーバーの停止待ち（25秒）より少し長く

  health_check {
    path                = "/health/ready"
    port                = "traffic-port"
    matcher             = "200"
    interval            = 15
    timeout             = 5
    healthy_threshold   = 2
    unhealthy_threshold = 3
  }

  # Socket.io の polling 通信は、同じ台に繋ぎ続ける必要がある
  stickiness {
    type            = "lb_cookie"
    cookie_duration = 86400
  }
}

resource "aws_lb_target_group" "web" {
  name                 = "${local.name}-web"
  port                 = 3000
  protocol             = "HTTP"
  vpc_id               = aws_vpc.main.id
  target_type          = "instance"
  deregistration_delay = 30

  health_check {
    path                = "/"
    port                = "traffic-port"
    matcher             = "200-399"
    interval            = 15
    timeout             = 5
    healthy_threshold   = 2
    unhealthy_threshold = 3
  }
}

# HTTP(80): 証明書があれば HTTPS へ転送、なければ web へ（動作確認用）
resource "aws_lb_listener" "http" {
  load_balancer_arn = aws_lb.main.arn
  port              = 80
  protocol          = "HTTP"

  default_action {
    type             = local.https_enabled ? "redirect" : "forward"
    target_group_arn = local.https_enabled ? null : aws_lb_target_group.web.arn

    dynamic "redirect" {
      for_each = local.https_enabled ? [1] : []
      content {
        port        = "443"
        protocol    = "HTTPS"
        status_code = "HTTP_301"
      }
    }
  }
}

# HTTPS(443): 証明書 ARN があるときだけ作る
resource "aws_lb_listener" "https" {
  count             = local.https_enabled ? 1 : 0
  load_balancer_arn = aws_lb.main.arn
  port              = 443
  protocol          = "HTTPS"
  ssl_policy        = "ELBSecurityPolicy-TLS13-1-2-2021-06"
  certificate_arn   = var.certificate_arn

  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.web.arn
  }
}

# /api と /socket.io は server へ（それ以外は web）
resource "aws_lb_listener_rule" "server" {
  listener_arn = local.app_listener_arn
  priority     = 10

  action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.server.arn
  }

  condition {
    path_pattern {
      values = ["/api", "/api/*", "/socket.io", "/socket.io/*"]
    }
  }
}

output "alb_dns_name" {
  description = "ALB の名前（DuckDNS に入れる IP を調べるのに使う）"
  value       = aws_lb.main.dns_name
}

output "target_group_arns" {
  description = "ASG を紐づける先（server と web）"
  value = {
    server = aws_lb_target_group.server.arn
    web    = aws_lb_target_group.web.arn
  }
}
