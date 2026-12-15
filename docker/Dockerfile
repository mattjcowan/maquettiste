# syntax=docker/dockerfile:1
#
# The Maquettiste editor image (phase2-design.md section 6): static-site-hosting 0.10.2 with the editor site zip, the engine package
# and its dependency closure in a local NuGet feed (offline first build), and an entrypoint that deploys the zip on first boot.
# Build from the repository root with BuildKit (the default builder since Docker 23; the legacy builder drops the /data ownership
# fix below, because /data is a declared volume of the base image):
#
#   docker build -f docker/Dockerfile -t mattjcowan/maquettiste:dev .
#
# Build arguments (all optional; the labels at the end): MAQUETTISTE_VERSION, MAQUETTISTE_REVISION, MAQUETTISTE_CREATED.

# ---------------------------------------------------------------- engine: the packages, their closure and the NuGet config
# global.json pins SDK 10.0.109 with rollForward disabled. Microsoft publishes no image tag for that SDK (the 10.0.1xx tags stop at
# 10.0.103), so the stage installs it beside the image's SDK with dotnet-install.
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS engine
ENV DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_NOLOGO=1
RUN curl -fsSL https://dot.net/v1/dotnet-install.sh -o /tmp/dotnet-install.sh \
 && bash /tmp/dotnet-install.sh --version 10.0.109 --install-dir /usr/share/dotnet --no-path \
 && rm /tmp/dotnet-install.sh
WORKDIR /src
COPY global.json Directory.Build.props Directory.Packages.props .editorconfig ./
COPY schemas/v1 schemas/v1
COPY src/Maquettiste.Engine src/Maquettiste.Engine
# The MCP tools the CLI and the hosted server's /mcp share: packed beside the engine at the same version (Directives.cs names both).
COPY src/Maquettiste.Mcp src/Maquettiste.Mcp
# The modeling skill is embedded in the engine (the MCP conventions resource and the assistant's system prompt share it).
COPY skills/maquettiste-modeling/SKILL.md skills/maquettiste-modeling/SKILL.md
# The resolved-model reference is embedded too (written into each project's .schema/v1/ beside resolved-model.json).
COPY docs/resolved-model.md docs/resolved-model.md
COPY docker/closure docker/closure
# PD24: one package version per engine build, <Directory.Build.props version> plus b<12 hex of the engine's inputs> (as a further
# prerelease segment, or as the prerelease label when the version has none), so an upgraded image
# never compiles the functions against an engine the persistent NuGet cache (/data/nuget) already holds under the same version.
RUN base=$(dotnet msbuild src/Maquettiste.Engine -getProperty:PackageVersion) \
 && sum=$(find src/Maquettiste.Engine src/Maquettiste.Mcp schemas/v1 skills/maquettiste-modeling/SKILL.md docs/resolved-model.md Directory.Build.props Directory.Packages.props -type f \
          -not -path '*/bin/*' -not -path '*/obj/*' | LC_ALL=C sort | xargs sha256sum | sha256sum | cut -c1-12) \
 && case "$base" in *-*) echo "$base.b$sum" ;; *) echo "$base-b$sum" ;; esac > /engine.version \
 && dotnet pack src/Maquettiste.Engine -c Release -o /feed -p:Version="$(cat /engine.version)" \
 && dotnet pack src/Maquettiste.Mcp -c Release -o /feed -p:Version="$(cat /engine.version)" \
 && dotnet restore docker/closure/closure.csproj -p:EngineVersion="$(cat /engine.version)" \
      --packages /tmp/pkgs --source /feed --source https://api.nuget.org/v3/index.json \
 && find /tmp/pkgs -name '*.nupkg' -not -path '/tmp/pkgs/maquettiste.engine/*' -not -path '/tmp/pkgs/maquettiste.mcp/*' -exec cp {} /feed/ \; \
 && sh docker/closure/nuget-config.sh /tmp/pkgs /opt/maquettiste/nuget > /feed.NuGet.Config \
 && echo "maquettiste: engine $(cat /engine.version), $(ls /feed/*.nupkg | wc -l) packages in the local feed"

# ---------------------------------------------------------------- cli: the maquettiste command line
# Framework-dependent and portable (no runtime identifier): the runtime image has the .NET 10 runtime, so one managed build serves
# linux/amd64 and linux/arm64 alike. Its own stage, so a CLI change does not touch the editor's layers, and the editor's `COPY . .`
# does not rebuild the CLI. Only what the CLI's project graph reads is copied (the bench is a library of `maquettiste bench`).
FROM engine AS cli
COPY bench/Maquettiste.Bench bench/Maquettiste.Bench
COPY bench/packs bench/packs
COPY packs/sql-ddl packs/sql-ddl
COPY packs/csharp-dapper packs/csharp-dapper
COPY skills/maquettiste-modeling skills/maquettiste-modeling
COPY src/Maquettiste.Cli src/Maquettiste.Cli
# The CLI compiles the editor host's workspace detection through a linked Compile item (one copy of it, next-phase-1-design.md 3.1).
COPY src/Maquettiste.Functions/_functions/WorkspaceDetection.cs src/Maquettiste.Functions/_functions/WorkspaceDetection.cs
# The image's engine version (PD24), so `maquettiste --version` and the MCP server's get_project name the same build as the editor.
RUN dotnet publish src/Maquettiste.Cli -c Release -o /cli -p:UseAppHost=false -p:Version="$(cat /engine.version)" \
 && rm -f /cli/*.pdb \
 && echo "maquettiste: cli $(du -sh /cli | cut -f1)"

# ---------------------------------------------------------------- editor: the site zip
# The SPA's build (src/editor) plus _functions/ and _variables.json, packed by its pack-site.mjs (zipped in node, so the stage installs
# no system package), which stamps the image's engine version into the zip's Directives.cs.
FROM node:22-bookworm-slim AS editor
WORKDIR /src
COPY . .
COPY --from=engine /engine.version /engine.version
RUN mkdir -p /out && cd src/editor && npm ci && npm run build \
 && node scripts/pack-site.mjs --out /out/site.zip --engine-version "$(cat /engine.version)"

# ---------------------------------------------------------------- runtime
# The runtime-functions image of static-site-hosting 0.10.2 (Ubuntu 24.04, .NET SDK 10, git, curl and setpriv; runs as app,
# UID 1654; NUGET_PACKAGES=/data/nuget; VOLUME /data). 0.10 brings site aliases, management hosts, forwarded-header trust and
# Bootstrap:ApiKey, which the entrypoint uses.
FROM mattjcowan/static-site-hosting:0.10.2
USER root
# jq reads the host's JSON in docker/smoke.sh: the release's static binary for the target architecture, checked against
# its published SHA-256, so the build installs no system package (an apt-get update fails whenever Ubuntu's servers cannot be
# reached). The mkdir/chown makes the model mount's parents app-owned: Docker creates missing parents of a mount point as root, and
# without this the host cannot write .staging/, releases/ or site.json on a new volume (phase2-design.md section 6.1).
# safe.directory lets git read a bind-mounted repo owned by another UID.
ARG TARGETARCH
ARG JQ_VERSION=1.8.2
RUN case "${TARGETARCH:-amd64}" in \
      amd64) sum=b1c22172dd303f3be49e935aa56aa48a8b7a46e0bc838b4997d3bb451495870f ;; \
      arm64) sum=8b85c817833814ddca00a144c33705546355afccf0cf39b188f3cdb48b852309 ;; \
      *) echo "maquettiste: no jq binary for $TARGETARCH" >&2; exit 1 ;; \
    esac \
 && curl -fsSL --retry 5 -o /usr/local/bin/jq "https://github.com/jqlang/jq/releases/download/jq-${JQ_VERSION}/jq-linux-${TARGETARCH:-amd64}" \
 && echo "$sum  /usr/local/bin/jq" | sha256sum -c - && chmod 755 /usr/local/bin/jq \
 && git config --system --add safe.directory '*' \
 && mkdir -p /data/sites/maquettiste.localhost/data /data/maquettiste/cache && chown -R app:app /data
COPY --from=engine /feed /opt/maquettiste/nuget
COPY --from=engine /engine.version /opt/maquettiste/engine.version
COPY --from=engine --chown=app:app /feed.NuGet.Config /home/app/.nuget/NuGet/NuGet.Config
COPY --from=editor /out/site.zip /opt/maquettiste/site.zip
COPY docker/entrypoint.sh /opt/maquettiste/entrypoint.sh
RUN sha256sum /opt/maquettiste/site.zip | cut -c1-64 > /opt/maquettiste/site.sha256 && chmod 755 /opt/maquettiste/entrypoint.sh
# The CLI, last so a CLI change leaves the layers above cached. `docker run <image> maquettiste ...` runs it instead of the editor
# (the entrypoint execs a given command, as the owner of the mounted folder when started with --user 0:0); docker/maquettiste.sh
# makes it work under any --user.
COPY --from=cli /cli /opt/maquettiste/cli
COPY --chmod=755 docker/maquettiste.sh /usr/local/bin/maquettiste
# Server GC with dynamic adaptation and tiered PGO off: the settings the incremental generation budget was measured under (PD23).
ENV MAQUETTISTE_MODE=local MAQUETTISTE_REPO_ROOT=/repo MAQUETTISTE_CACHE_DIR=/data/maquettiste/cache \
    DOTNET_gcServer=1 DOTNET_GCDynamicAdaptationMode=0 DOTNET_TieredPGO=0
# Runs as app by default. Started as root (compose does), the entrypoint picks the user (MAQUETTISTE_UID/MAQUETTISTE_GID, else the
# owner of the bind mount), hands /data and /home/app to it, repairs the files another user owns in the model and the output
# roots, and drops to it with the base image's setpriv (util-linux), so a bind-mounted model is written as the host user.
USER app
ENTRYPOINT ["/opt/maquettiste/entrypoint.sh"]
# The image's own OCI labels, replacing the base image's (last, so a new revision leaves every layer above cached). The version is
# the release: the VersionPrefix of Directory.Build.props by default (BundleTests keeps the two in step), the tag's version when
# publish-image.yml builds it; the revision is the commit and the creation time the commit's, passed by the workflows (empty here).
ARG MAQUETTISTE_VERSION=0.33.0
ARG MAQUETTISTE_REVISION=
ARG MAQUETTISTE_CREATED=
LABEL org.opencontainers.image.title="Maquettiste" \
      org.opencontainers.image.description="A visual designer for entities, relations, processes and databases that generates code through template packs, with an editor, a command line and an agent server over one model kept as JSON files in the repository." \
      org.opencontainers.image.version="${MAQUETTISTE_VERSION}" \
      org.opencontainers.image.revision="${MAQUETTISTE_REVISION}" \
      org.opencontainers.image.created="${MAQUETTISTE_CREATED}" \
      org.opencontainers.image.source="https://github.com/mattjcowan/maquettiste" \
      org.opencontainers.image.url="https://github.com/mattjcowan/maquettiste" \
      org.opencontainers.image.licenses="MIT"
