# ===== アプリを動かすサーバー群（起動テンプレート + ASG）=====

variable "image_tag" {
  description = "起動するイメージのタグ。ECR に先に push しておく（例: release-abc1234）"
  type        = string

  validation {
    condition     = startswith(var.image_tag, "release-")
    error_message = "image_tag は release- で始まる必要があります（ECR の保存ルールで消されないタグ）。"
  }
}

variable "instance_type" {
  description = "EC2 の種類。ARM（Graviton）用イメージを使うので、末尾が g の種類だけ"
  type        = string
  default     = "t4g.small"

  validation {
    condition     = can(regex("^[a-z]+[0-9]+g[a-z]*\\.", var.instance_type))
    error_message = "ARM（Graviton）の種類（t4g.* など）を指定してください。"
  }
}

variable "ami_id" {
  description = "起動に使う AMI の ID（Amazon Linux 2023 の ARM 版）。固定するので、変えたいときだけ更新する"
  type        = string

  validation {
    condition     = startswith(var.ami_id, "ami-")
    error_message = "ami_id は ami- で始まる ID を指定してください。"
  }
}

variable "app_domain" {
  description = "アプリを公開するドメイン名（https:// なし）。パスキーの RP ID になる。リポジトリには書かず -var で渡す"
  type        = string

  validation {
    condition     = can(regex("^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$", var.app_domain))
    error_message = "ドメイン名（小文字の英数字・ハイフン・ドット）で指定してください。https:// は付けません。"
  }
}

data "aws_caller_identity" "current" {}

locals {
  ecr_registry = split("/", aws_ecr_repository.app["server"].repository_url)[0]
  server_image = "${aws_ecr_repository.app["server"].repository_url}:${var.image_tag}"
  web_image    = "${aws_ecr_repository.app["web"].repository_url}:${var.image_tag}"
}

# ----- アプリの秘密（JWT_SECRET）-----
# ephemeral = 「この実行の間だけ存在し、tfstate に保存されない値」
ephemeral "random_password" "jwt" {
  length  = 64
  special = false
}

resource "aws_secretsmanager_secret" "app" {
  name_prefix = "${local.name}-app-"

  # 学習用: destroy で即削除する（既定だと7日間名前が残り、作り直しで衝突する）
  recovery_window_in_days = 0

  tags = { Name = "${local.name}-app-secret" }
}

resource "aws_secretsmanager_secret_version" "app" {
  secret_id = aws_secretsmanager_secret.app.id

  # _wo = write-only（書き込み専用）。値は tfstate に残らない
  # 鍵の名前を引用符で囲むのは、gitleaks の jwt-secret ルールに誤検知されないため
  secret_string_wo         = jsonencode({ "JWT_SECRET" = ephemeral.random_password.jwt.result })
  secret_string_wo_version = 1
}

# ----- EC2 に与える権限（IAM ロール）-----
data "aws_iam_policy_document" "app_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["ec2.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "app" {
  name_prefix        = "${local.name}-app-"
  assume_role_policy = data.aws_iam_policy_document.app_assume.json
}

# SSH を開けずに、AWS の画面やコマンドから入るための権限（Session Manager）
resource "aws_iam_role_policy_attachment" "app_ssm" {
  role       = aws_iam_role.app.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore"
}

data "aws_iam_policy_document" "app" {
  statement {
    sid       = "EcrLogin"
    actions   = ["ecr:GetAuthorizationToken"]
    resources = ["*"] # この操作はリソースを絞れない
  }

  statement {
    sid = "EcrPull"
    actions = [
      "ecr:BatchGetImage",
      "ecr:GetDownloadUrlForLayer",
      "ecr:BatchCheckLayerAvailability",
    ]
    resources = values(aws_ecr_repository.app)[*].arn
  }

  statement {
    sid       = "ReadSecrets"
    actions   = ["secretsmanager:GetSecretValue"]
    resources = [aws_db_instance.main.master_user_secret[0].secret_arn, aws_secretsmanager_secret.app.arn]
  }

  # 起動スクリプトが失敗したとき、自分で「この台は不健康」と申告するための権限。
  # ASG の ARN を直接書くと、ASG より先に起動した台に権限が間に合わない
  # （循環参照にもなる）ので、名前の前方一致で指定する
  statement {
    sid       = "ReportUnhealthy"
    actions   = ["autoscaling:SetInstanceHealth"]
    resources = ["arn:aws:autoscaling:ap-northeast-1:${data.aws_caller_identity.current.account_id}:autoScalingGroup:*:autoScalingGroupName/${local.name}-app-*"]
  }
}

resource "aws_iam_role_policy" "app" {
  name_prefix = "${local.name}-app-"
  role        = aws_iam_role.app.id
  policy      = data.aws_iam_policy_document.app.json
}

resource "aws_iam_instance_profile" "app" {
  name_prefix = "${local.name}-app-"
  role        = aws_iam_role.app.name
}

# ----- 起動テンプレート（どんなサーバーを起こすかの設計図）-----
resource "aws_launch_template" "app" {
  name_prefix            = "${local.name}-app-"
  image_id               = var.ami_id
  instance_type          = var.instance_type
  update_default_version = true

  # t4g は既定だと CPU クレジットが尽きたとき追加料金で動き続ける（unlimited）。
  # standard にすると、尽きたら速度が落ちるだけで、課金は増えない
  credit_specification {
    cpu_credits = "standard"
  }

  iam_instance_profile {
    arn = aws_iam_instance_profile.app.arn
  }

  # 公開 IP は公開サブネットの設定で自動的に付く（NAT が無いので ECR へ出る唯一の道）
  vpc_security_group_ids = [aws_security_group.app.id]

  # IMDSv2 必須（メタデータの盗用を防ぐ）。ホップ数 1 = コンテナからは見えない
  metadata_options {
    http_endpoint               = "enabled"
    http_tokens                 = "required"
    http_put_response_hop_limit = 1
  }

  block_device_mappings {
    device_name = "/dev/xvda"
    ebs {
      volume_size           = 20
      volume_type           = "gp3"
      encrypted             = true
      delete_on_termination = true
    }
  }

  user_data = base64encode(templatefile("${path.module}/user_data.sh.tftpl", {
    ecr_registry   = local.ecr_registry
    server_image   = local.server_image
    web_image      = local.web_image
    db_secret_arn  = aws_db_instance.main.master_user_secret[0].secret_arn
    app_secret_arn = aws_secretsmanager_secret.app.arn
    db_host        = aws_db_instance.main.address
    db_name        = aws_db_instance.main.db_name
    app_domain     = var.app_domain
  }))

  tag_specifications {
    resource_type = "instance"
    tags          = { Name = "${local.name}-app" }
  }

  tag_specifications {
    resource_type = "volume"
    tags          = { Name = "${local.name}-app" }
  }
}

# ----- ASG（台数を保ち、増減させる仕組み）-----
resource "aws_autoscaling_group" "app" {
  name_prefix         = "${local.name}-app-"
  min_size            = 1
  max_size            = 1 # Redis 未対応のため1台固定。対応したら 2 に戻す
  desired_capacity    = 1
  vpc_zone_identifier = aws_subnet.public[*].id # 1a と 1c の2ゾーンに分けて置く
  target_group_arns   = [aws_lb_target_group.server.arn, aws_lb_target_group.web.arn]

  # EC2 = 台そのものが壊れたときだけ入れ替える。
  # DB の不調で /health/ready が落ちても、全台が入れ替わり続ける連鎖を起こさない
  # （振り分けを止めるのは ALB の役目）
  health_check_type         = "EC2"
  health_check_grace_period = 300

  launch_template {
    id      = aws_launch_template.app.id
    version = aws_launch_template.app.latest_version
  }

  # 起動テンプレートが変わったら、新しい台を先に立ててから古い台を外す
  instance_refresh {
    strategy = "Rolling"
    preferences {
      min_healthy_percentage = 100
      max_healthy_percentage = 200
    }
  }

  # 台数は下のスケーリング方針が決めるので、Terraform は元に戻さない
  lifecycle {
    ignore_changes = [desired_capacity]
  }

  tag {
    key                 = "Name"
    value               = "${local.name}-app"
    propagate_at_launch = true
  }
}

# CPU 使用率が約 50% になるように台数を増減する
resource "aws_autoscaling_policy" "cpu" {
  name                   = "${local.name}-cpu-target"
  autoscaling_group_name = aws_autoscaling_group.app.name
  policy_type            = "TargetTrackingScaling"

  target_tracking_configuration {
    predefined_metric_specification {
      predefined_metric_type = "ASGAverageCPUUtilization"
    }
    target_value = 50
  }
}

output "asg_name" {
  value = aws_autoscaling_group.app.name
}
