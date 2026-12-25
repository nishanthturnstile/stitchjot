FROM postgres:18-bookworm@sha256:d010eedf02d9fddccef1645e12d6ea4154b2b412606e130bc2149740613fcbc0
RUN apt-get update && apt-get install -y --no-install-recommends age curl && rm -rf /var/lib/apt/lists/*
COPY archive.sh /archive.sh
COPY objects.sh /objects.sh
ENTRYPOINT ["bash","/archive.sh"]
