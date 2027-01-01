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
# - release- で始まるタグ（本番で使うイメージ）は、1000個まで残す
# - それ以外（タグなし・試し用など）は、直近10個だけ残す
# ※ tagStatus が any のルールは、いちばん後ろ（番号が最大）に置く決まり
resource "aws_ecr_lifecycle_policy" "app" {
  for_each = aws_ecr_repository.app

  repository = each.value.name

  policy = jsonencode({
    rules = [
      {
        rulePriority = 1
        description  = "release- タグは1000個まで残す"
        selection = {
          tagStatus     = "tagged"
          tagPrefixList = ["release-"]
          countType     = "imageCountMoreThan"
          countNumber   = 1000
        }
        action = { type = "expire" }
      },
      {
        rulePriority = 2
        description  = "それ以外は直近10個だけ残す"
        selection = {
          tagStatus   = "any"
          countType   = "imageCountMoreThan"
          countNumber = 10
        }
        action = { type = "expire" }
      },
    ]
  })
}

output "ecr_repository_urls" {
  description = "イメージを push する先の URL（server と web）"
  value       = { for k, r in aws_ecr_repository.app : k => r.repository_url }
}
