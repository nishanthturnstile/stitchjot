#!/bin/bash
# stdin is COPY output from the dump snapshot (backup) or uncommitted load
# (restore). Never infer the recovery set from a bucket listing.
set -euo pipefail
umask 077
mode=$1
trap 'echo "Object verification failed at line $LINENO" >&2' ERR
tmp=$(mktemp -d /dev/shm/photos.XXXXXXXX)
trap 'rm -rf -- "$tmp"' EXIT
s3() {
 printf 'user = "%s"\n' "$(cat "/run/secrets/media-$mode")" |
 curl --config - --aws-sigv4 aws:amz:us-east-1:s3 --fail --silent --max-time 30 "$@"
}
bucket=http://media:8333/stitch-private
check() {
 test "$(stat -c %s "$tmp/photo")" = "$size"
 test "$(sha256sum <"$tmp/photo" | cut -d' ' -f1)" = "$hash"
}
if [[ $mode == backup ]]; then
 cd "$work"
 mkdir objects
else
 cd /archive
 # The isolated target must be empty, including unreferenced keys.
 s3 "$bucket/?list-type=2&max-keys=1" | grep -q '<KeyCount>0</KeyCount>'
fi
version=stitch-v23
if [[ $mode == restore ]]; then
 age -d -i /run/secrets/identity manifest.age >"$tmp/actual"
 read -r version <"$tmp/actual"
 [[ $version == stitch-v22 || $version == stitch-v23 ]]
fi
{ echo "$version"; sha256sum studio.age counts.age; cat; } >"$tmp/expected"
if [[ $mode == restore ]]; then
 cmp "$tmp/actual" "$tmp/expected" >/dev/null
fi
count=0
while read -r key size hash subject attachment; do
 [[ $key =~ ^[a-f0-9-]{36}$ && $size =~ ^[0-9]+$ && $hash =~ ^[a-f0-9]{64}$ ]]
 ((size>0 && size<=2097152))
 file="objects/$key.age"
 if [[ $mode == backup ]]; then
  s3 --max-filesize 2097152 "$bucket/$key" >"$tmp/photo"
  check
  age -R /run/secrets/recipient <"$tmp/photo" >"$file"
 else
  age -d -i /run/secrets/identity "$file" >"$tmp/photo"
  check
  s3 -H "x-amz-content-sha256: $hash" -H 'Content-Type: image/webp' -T "$tmp/photo" "$bucket/$key" >/dev/null
  s3 --max-filesize 2097152 "$bucket/$key" >"$tmp/photo"
  check
 fi
 count=$((count+1))
done < <(tail -n +4 "$tmp/expected")
test "$count" = "${EXPECTED_COUNTS##*,}"
test "$(find objects -type f | wc -l)" -eq "$count"
if [[ $mode == backup ]]; then
 age -R /run/secrets/recipient <"$tmp/expected" >manifest.age
fi
