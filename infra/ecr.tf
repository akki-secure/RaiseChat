# コンテナイメージの置き場（ECR）。server と web の2つ
locals {
  ecr_repositories = toset(["server", "web"])
}

resource "aws_ecr_repository" "app" {
  for_each = local.ecr_repositories

  name                 = "${local.name}-${each.key}"
  image_tag_mutability = "IMMUTABLE"

  image_scanning_configuration {
    scan_on_push = true
  }

  # 学習用: イメージが入っていても destroy で消せるようにする（本番では false にする）
  force_delete = true

  tags = { Name = "${local.name}-${each.key}" }
}

# 古いイメージを自動で消す（保存料金を小さく保つ）
resource "aws_ecr_lifecycle_policy" "app" {
  for_each = aws_ecr_repository.app

  repository = each.value.name

  policy = jsonencode({
    rules = [{
      rulePriority = 1
      description  = "直近10個だけ残す"
      selection = {
        tagStatus   = "any"
        countType   = "imageCountMoreThan"
        countNumber = 10
      }
      action = { type = "expire" }
    }]
  })
}

output "ecr_repository_urls" {
  description = "イメージを push する先の URL（server と web）"
  value       = { for k, r in aws_ecr_repository.app : k => r.repository_url }
}
