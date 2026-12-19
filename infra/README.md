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

渡す前に、公式（Amazon）の AMI であることを確認します。`amazon` と表示されれば公式です
（他の文字や空欄なら、使わないでください）。

```sh
aws ec2 describe-images --region ap-northeast-1 --image-ids ami-xxxx \
  --query 'Images[0].[ImageOwnerAlias,Name]' --output text
```

渡し方は `terraform plan -var ami_id=ami-xxxx -var image_tag=release-xxxx`
（または Git に入れない `*.tfvars`）。OS を新しくしたいときだけ、ID を変えます。

## 基本操作

```sh
cd infra
terraform init      # プラグインの取得（AWS には何も作らない）
terraform plan      # 何が作られるかの確認（変更しない）
terraform apply     # 実際に作る（料金がかかる。plan を確認してから）
terraform destroy   # 作ったものを削除する
```
