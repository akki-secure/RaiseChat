# infra（Terraform）

AWS 構成を Terraform で管理する**唯一の場所**です。`terraform/` フォルダは使いません。

## 認証情報の渡し方

コードやファイルには**書きません**（このリポジトリは PUBLIC です）。

- 手元: AWS CLI のプロファイル（`AWS_PROFILE`）、または環境変数
  （`AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY`）を使う
- 将来 CI から使う場合: 長期キーではなく OIDC（一時的な認証）を使う

## Git に入れないもの

`*.tfstate*`（構成の記録。秘密が入ることがある）、`*.tfvars` / `*.tfvars.json`（設定値）、
plan の出力（`*.tfplan`）、`.terraform/`。場所を問わず `.gitignore` で除外しています。

## Git に入れるもの

`.terraform.lock.hcl`。全員が同じバージョンのプラグインを使うために必要です。

## AMI（OS イメージ）の固定

`ami_id` は Amazon Linux 2023（ARM 版）の ID を**自分で渡して固定**します
（「最新」を自動で追うと、何も変えていないのに全台が入れ替わるため）。
現在の ID は、次のコマンドで調べられます（読み取りだけで、課金なし）。

```sh
aws ssm get-parameter --region ap-northeast-1 \
  --name /aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-arm64 \
  --query Parameter.Value --output text
```

渡す前に、公式（Amazon）の AMI であることを確認します。`amazon` と表示されれば公式です。
`amazon` 以外（`None`、空欄、`aws-marketplace` など）は使わないでください。

```sh
aws ec2 describe-images --region ap-northeast-1 --image-ids ami-xxxx \
  --query 'Images[0].[ImageOwnerAlias,Name]' --output text
```

渡し方は `terraform plan -var ami_id=ami-xxxx -var image_tag=release-xxxx`
（または Git に入れない `*.tfvars`）。OS を新しくしたいときだけ、ID を変えます。

## 秘密（JWT_SECRET）の入れ替え

漏れた疑いがあるときや、定期的に変えたいときの手順です。**全員がログインし直しになります。**
（実際に AWS に作ってからの動作確認は未実施です）

1. `compute.tf` の `secret_string_wo_version` を 1 つ増やす（1 → 2）。
   値が変わるのは、この数字を変えたときだけです（tfstate に値が残らない仕組みのため）
2. `terraform apply`。Secrets Manager に新しい値が書かれる
3. 台を入れ替えて、新しい値を読ませる（サーバーは起動時に1回だけ読むため）。
   `aws autoscaling start-instance-refresh --auto-scaling-group-name <asg_name>`
4. 入れ替わりの間は、ログイン証明書（JWT）が、古い台と新しい台で通らないことがある（鍵が違うため）。メンテナンス時間に行う

## 実行のときに渡す変数

次の4つは、**既定値がありません**（コードや Git に書かないため）。`-var` で渡すか、Git に入れない `*.tfvars` に書きます。

| 変数 | 意味 | 例 |
|---|---|---|
| `ami_id` | OS イメージ（上の節） | `ami-xxxx` |
| `image_tag` | 起動するイメージのタグ | `release-abc1234` |
| `app_domain` | 公開するドメイン名（`https://` なし）。パスキーの RP ID になる | `example.duckdns.org` |
| `allowed_cidrs` | ALB に入れる IP の範囲（リスト）。自分だけなら `["自分のIP/32"]`。渡し忘れで全世界に開くのを防ぐため、既定値なし | `["203.0.113.5/32"]` |

`certificate_arn`（ACM の証明書）は、渡すと HTTPS が有効になります。HTTPS がないと、パスキーだけでなく**ログインも動きません**（`NODE_ENV=production` で、Cookie が HTTPS 限定になるため）。

```sh
terraform plan \
  -var ami_id=ami-xxxx -var image_tag=release-xxxx \
  -var app_domain=example.duckdns.org \
  -var 'allowed_cidrs=["203.0.113.5/32"]' \
  -var certificate_arn=arn:aws:acm:...
```

自宅などの IP は変わることがあります。変わったら `allowed_cidrs` を直して apply し直します。

## 基本操作

```sh
cd infra
terraform init      # プラグインの取得（AWS には何も作らない）
terraform plan      # 何が作られるかの確認（変更しない）
terraform apply     # 実際に作る（料金がかかる。plan を確認してから）
terraform destroy   # 作ったものを削除する
```
