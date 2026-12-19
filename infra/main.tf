terraform {
  required_version = ">= 1.11" # ephemeral（一時的な値）を使うため

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
    # JWT_SECRET を作るために使う
    random = {
      source  = "hashicorp/random"
      version = "~> 3.7"
    }
  }
}

provider "aws" {
  region = "ap-northeast-1"
}
