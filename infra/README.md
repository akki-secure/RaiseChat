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

## 基本操作

```sh
cd infra
terraform init      # プラグインの取得（AWS には何も作らない）
terraform plan      # 何が作られるかの確認（変更しない）
terraform apply     # 実際に作る（料金がかかる。plan を確認してから）
terraform destroy   # 作ったものを削除する
```
