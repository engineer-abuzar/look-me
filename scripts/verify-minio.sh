#!/usr/bin/env sh
set -eu

curl -fsS "${S3_ENDPOINT:-http://localhost:9000}/minio/health/live" >/dev/null

if command -v aws >/dev/null 2>&1; then
  export AWS_ACCESS_KEY_ID="${S3_ACCESS_KEY:-minioadmin}"
  export AWS_SECRET_ACCESS_KEY="${S3_SECRET_KEY:-minioadmin}"
  export AWS_DEFAULT_REGION="${S3_REGION:-us-east-1}"
  aws --endpoint-url "${S3_ENDPOINT:-http://localhost:9000}" s3 mb "s3://${S3_BUCKET:-creator-media}" >/dev/null 2>&1 || true
  printf 'minio verification\n' >/tmp/minio-verification.txt
  aws --endpoint-url "${S3_ENDPOINT:-http://localhost:9000}" s3 cp /tmp/minio-verification.txt "s3://${S3_BUCKET:-creator-media}/minio-verification.txt" >/dev/null
  aws --endpoint-url "${S3_ENDPOINT:-http://localhost:9000}" s3 ls "s3://${S3_BUCKET:-creator-media}/"
fi

echo "MinIO health check passed"
