#!/bin/sh
set -eu
file=/run/secrets/media
grep -Eq '^\{"identities":\[\{"name":"stitch","credentials":\[\{"accessKey":"[a-f0-9]{20}","secretKey":"[a-f0-9]{48}"\}\],"actions":\["Read:stitch-private","Write:stitch-private","List:stitch-private"\]\}\]\}$' "$file" && test "$(wc -l < "$file")" -eq 1 || exit 1
umask 077
identity() {
 pair=$(cat "/run/secrets/media-$1")
 printf '%s\n' "$pair" | grep -Eq '^[a-f0-9]{20}:[a-f0-9]{48}$' || exit 1
 printf ',{"name":"%s","credentials":[{"accessKey":"%s","secretKey":"%s"}],"actions":[%s]}' "$1" "${pair%:*}" "${pair#*:}" "$2"
}
{
 sed 's/]}$//' "$file"
 identity backup '"Read:stitch-private"'
 identity restore '"Read:stitch-private","Write:stitch-private","List:stitch-private"'
 echo ']}'
} >/dev/shm/stitch-s3.json
exec weed mini -dir=/data -bucket=stitch-private,stitch-denied -s3.config=/dev/shm/stitch-s3.json -webdav=false -admin.ui=false -s3.autoCreateBucket=false -ip.bind=0.0.0.0
