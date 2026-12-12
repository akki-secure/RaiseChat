resource "aws_db_subnet_group" "main" {
  name       = "${local.name}-db"
  subnet_ids = aws_subnet.public[*].id

  tags = { Name = "${local.name}-db-subnet-group" }
}

# DB の設定（パラメータグループ）。SSL 接続を必須にする
# PostgreSQL 16 の既定でも必須だが、アプリの DB_SSL=true の前提を明示して固定する
resource "aws_db_parameter_group" "main" {
  name_prefix = "${local.name}-pg16-"
  family      = "postgres16"
  description = "RaiseChat: SSL 接続を必須にする"

  parameter {
    name  = "rds.force_ssl"
    value = "1"
  }

  tags = { Name = "${local.name}-pg16" }

  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_db_instance" "main" {
  identifier     = "${local.name}-db"
  engine         = "postgres"
  engine_version = "16"
  instance_class = "db.t4g.micro"

  allocated_storage = 20
  storage_type      = "gp3"
  storage_encrypted = true

  db_name  = "raisechat"
  username = "raisechat_admin"

  # パスワードは AWS が自動生成して Secrets Manager に保存する
  # （コードにも Terraform の記録（tfstate）にも残らない）
  manage_master_user_password = true

  multi_az               = true
  publicly_accessible    = false
  db_subnet_group_name   = aws_db_subnet_group.main.name
  parameter_group_name   = aws_db_parameter_group.main.name
  vpc_security_group_ids = [aws_security_group.db.id]

  # 学習用: destroy ですぐ消せるようにする（本番では逆にする）。
  # apply_immediately も同様: true だと設定変更が即時に走り、再起動やフェイルオーバーで
  # 瞬断しうる。本番では false にして、メンテナンスウィンドウで適用する
  skip_final_snapshot     = true
  deletion_protection     = false
  backup_retention_period = 1
  apply_immediately       = true

  tags = { Name = "${local.name}-db" }
}

output "db_endpoint" {
  value = aws_db_instance.main.address
}

output "db_secret_arn" {
  description = "DB パスワードが入った Secrets Manager の ARN（値そのものではない）"
  value       = aws_db_instance.main.master_user_secret[0].secret_arn
}
