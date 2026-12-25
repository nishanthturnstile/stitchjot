#!/bin/sh
set -eu
file=/run/secrets/media
grep -Eq '^\{"identities":\[\{"name":"stitch","credentials":\[\{"accessKey":"[a-f0-9]{20}","secretKey":"[a-f0-9]{48}"\}\],"actions":\["Read:stitch-private","Write:stitch-private","List:stitch-private"\]\}\]\}$' "$file" && test "$(wc -l < "$file")" -eq 1 || exit 1
exec weed mini -dir=/data -bucket=stitch-private,stitch-denied -s3.config="$file" -webdav=false -admin.ui=false -s3.autoCreateBucket=false -ip.bind=0.0.0.0
