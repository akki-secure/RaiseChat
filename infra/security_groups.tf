# ===== ALB（ロードバランサー）用 =====
resource "aws_security_group" "alb" {
  name_prefix = "${local.name}-alb-"
  description = "ALB: 許可した IP（allowed_cidrs）から 80/443 を受ける"
  vpc_id      = aws_vpc.main.id

  tags = { Name = "${local.name}-alb-sg" }

  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_vpc_security_group_ingress_rule" "alb_http" {
  for_each          = toset(var.allowed_cidrs)
  security_group_id = aws_security_group.alb.id
  description       = "HTTP"
  ip_protocol       = "tcp"
  from_port         = 80
  to_port           = 80
  cidr_ipv4         = each.value
}

resource "aws_vpc_security_group_ingress_rule" "alb_https" {
  for_each          = toset(var.allowed_cidrs)
  security_group_id = aws_security_group.alb.id
  description       = "HTTPS"
  ip_protocol       = "tcp"
  from_port         = 443
  to_port           = 443
  cidr_ipv4         = each.value
}

resource "aws_vpc_security_group_egress_rule" "alb_to_app" {
  security_group_id            = aws_security_group.alb.id
  description                  = "アプリ（server 4000）へ転送する"
  ip_protocol                  = "tcp"
  from_port                    = 4000
  to_port                      = 4000
  referenced_security_group_id = aws_security_group.app.id
}

resource "aws_vpc_security_group_egress_rule" "alb_to_app_web" {
  security_group_id            = aws_security_group.alb.id
  description                  = "アプリ（web 3000）へ転送する"
  ip_protocol                  = "tcp"
  from_port                    = 3000
  to_port                      = 3000
  referenced_security_group_id = aws_security_group.app.id
}

# ===== アプリ（サーバー）用 =====
resource "aws_security_group" "app" {
  name_prefix = "${local.name}-app-"
  description = "アプリ: ALB からだけ 4000 と 3000 を受ける"
  vpc_id      = aws_vpc.main.id

  tags = { Name = "${local.name}-app-sg" }

  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_vpc_security_group_ingress_rule" "app_from_alb" {
  security_group_id            = aws_security_group.app.id
  description                  = "ALB からのみ"
  ip_protocol                  = "tcp"
  from_port                    = 4000
  to_port                      = 4000
  referenced_security_group_id = aws_security_group.alb.id
}

resource "aws_vpc_security_group_ingress_rule" "app_from_alb_web" {
  security_group_id            = aws_security_group.app.id
  description                  = "ALB からのみ（web 3000）"
  ip_protocol                  = "tcp"
  from_port                    = 3000
  to_port                      = 3000
  referenced_security_group_id = aws_security_group.alb.id
}

resource "aws_vpc_security_group_egress_rule" "app_all_out" {
  security_group_id = aws_security_group.app.id
  description       = "S3・パッケージ取得・DB などへ出る"
  ip_protocol       = "-1"
  cidr_ipv4         = "0.0.0.0/0"
}

# ===== DB（RDS）用 =====
resource "aws_security_group" "db" {
  name_prefix = "${local.name}-db-"
  description = "DB: アプリからだけ 5432 を受ける"
  vpc_id      = aws_vpc.main.id

  tags = { Name = "${local.name}-db-sg" }

  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_vpc_security_group_ingress_rule" "db_from_app" {
  security_group_id            = aws_security_group.db.id
  description                  = "アプリからのみ"
  ip_protocol                  = "tcp"
  from_port                    = 5432
  to_port                      = 5432
  referenced_security_group_id = aws_security_group.app.id
}
