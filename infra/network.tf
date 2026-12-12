locals {
  name = "raisechat"
}

# 利用できるアベイラビリティゾーン（データセンター）の一覧を AWS に問い合わせる
data "aws_availability_zones" "available" {
  state = "available"

  # 申し込みが必要なローカルゾーンなどを除く（通常のゾーンだけにする）
  filter {
    name   = "opt-in-status"
    values = ["opt-in-not-required"]
  }

  # 2ゾーン未満のリージョンでは、分かりやすいエラーで止める
  lifecycle {
    postcondition {
      condition     = length(self.names) >= 2
      error_message = "公開サブネットを2つ作るには、利用できるゾーンが2つ以上必要です。"
    }
  }
}

resource "aws_vpc" "main" {
  cidr_block           = "10.0.0.0/16"
  enable_dns_support   = true
  enable_dns_hostnames = true

  tags = { Name = "${local.name}-vpc" }
}

resource "aws_internet_gateway" "main" {
  vpc_id = aws_vpc.main.id

  tags = { Name = "${local.name}-igw" }
}

# 公開サブネット2つ（別々のゾーン。RDS Multi-AZ・ALB は2ゾーン必須）
resource "aws_subnet" "public" {
  count = 2

  vpc_id                  = aws_vpc.main.id
  cidr_block              = cidrsubnet(aws_vpc.main.cidr_block, 8, count.index) # 10.0.0.0/24, 10.0.1.0/24
  availability_zone       = data.aws_availability_zones.available.names[count.index]
  map_public_ip_on_launch = true

  tags = { Name = "${local.name}-public-${count.index + 1}" }
}

resource "aws_route_table" "public" {
  vpc_id = aws_vpc.main.id

  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.main.id
  }

  tags = { Name = "${local.name}-public-rt" }
}

resource "aws_route_table_association" "public" {
  count = 2

  subnet_id      = aws_subnet.public[count.index].id
  route_table_id = aws_route_table.public.id
}

# VPC を作ると自動でできる「デフォルトのセキュリティグループ」を管理下に置き、
# 通信ルールをすべて空にして使えなくする（同じグループ内の全通信許可を防ぐ）。
# ルールを書かないことで「何も許可しない」状態になる
resource "aws_default_security_group" "default" {
  vpc_id = aws_vpc.main.id

  tags = { Name = "${local.name}-default-sg-unused" }
}
