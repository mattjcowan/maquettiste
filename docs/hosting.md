# Hosting Maquettiste for a team

One Maquettiste server can hold your company's model. People sign in with their own accounts, see each other's changes
at once, and developers pull the model into their repositories to generate code. This guide shows how to run that server.

Local use is unchanged. If one person works on one repository, you do not need any of this.

## The compose file

`docker/compose.hosted.yaml` is the whole setup: one service and one volume.

```yaml
services:
  maquettiste:
    image: ${MAQUETTISTE_IMAGE:-mattjcowan/maquettiste:latest}
    ports: ["127.0.0.1:${MAQUETTISTE_PORT:-8080}:8080"]
    volumes:
      - maquettiste-data:/data
    environment:
      MAQUETTISTE_MODE: hosted
      MAQUETTISTE_REPO_ROOT: ""
      MAQUETTISTE_ADMIN_PASSWORD: ${MAQUETTISTE_ADMIN_PASSWORD:-}
      MAQUETTISTE_EDITOR_HOST: ${MAQUETTISTE_EDITOR_HOST:-localhost,127.0.0.1}
      MAQUETTISTE_TRUST_PROXY: ${MAQUETTISTE_TRUST_PROXY:-false}
volumes:
  maquettiste-data:
```

(The real file also sets the host's admin name and a health check. `MAQUETTISTE_REPO_ROOT` is empty, so generated files, when allowed, go to the volume's `output/` folder.)

The volume holds everything: the model, the accounts, the backups and the host's own state. Nothing else needs saving.

### First start and first sign-in

```bash
MAQUETTISTE_ADMIN_PASSWORD='a long password of your own' docker compose -f docker/compose.hosted.yaml up -d
```

Open `http://localhost:8080` and sign in as `admin` with that password.

- If you leave `MAQUETTISTE_ADMIN_PASSWORD` empty, the server makes a password and writes it to the log once
  (`docker compose -f docker/compose.hosted.yaml logs maquettiste`). It asks for a new one at your first sign-in.
- The variable only matters on the first start. After that, change the password in the account menu.
- A new server has no model. The first screen asks an admin to upload one (see "Move a local model up") or to start an empty model.

### Host names and the reverse proxy

The server answers only to the names you list. By default that is `localhost` and `127.0.0.1`, and the port is open on
this machine only.

To let people reach it by a name, put a reverse proxy (nginx, Caddy or Traefik) in front. The proxy ends HTTPS and
forwards to the container's port. Then set:

```bash
MAQUETTISTE_EDITOR_HOST=localhost,models.example.com
MAQUETTISTE_TRUST_PROXY=true
```

- `MAQUETTISTE_EDITOR_HOST` lists the names people type, separated by commas.
- `MAQUETTISTE_TRUST_PROXY=true` makes the server believe the `X-Forwarded-*` headers the proxy sends. Turn it on only
  when the proxy is the only way in. Anyone who can reach the port directly could send those headers too.
- Publish the container's port to the proxy only, not to the whole network.

## Two different admins

There are two admin accounts. They are not the same thing.

| | What it is | What it is for |
| --- | --- | --- |
| Maquettiste's `admin` | The first account in the editor. Its password is `MAQUETTISTE_ADMIN_PASSWORD`. | Your people and your model: users, roles, backups, settings. |
| The host's own admin | A separate sign-in on the host that runs the editor, at `MAQUETTISTE_ADMIN_HOST` (default `maquettiste-admin.localhost`). Its password is made on the first start and kept in `/data/config/bootstrap-password.txt` in the container. It asks for a new one at the first sign-in. | The assistant's AI provider and key. Maquettiste never holds that key. |

You only need the host's admin if you want the assistant. The two passwords do not unlock each other.

## Accounts and roles

Admins add people in **Settings › Users**. Give each person a one-time link or a temporary password; they set their own
password the first time.

| Role | Can |
| --- | --- |
| Viewer | Read the model, browse it, preview, and use the assistant (an admin can turn that off for viewers). |
| Editor | Everything a viewer can, plus change the model, packs and templates, and run generation settings. |
| Admin | Everything an editor can, plus users, backups and server settings. |

Each person can change their password and make personal API keys in the account menu. A key acts with its owner's
current role. Block an account or delete a key to cut someone off at once.

An admin can also let people ask for an account on the sign-in page, and approve them in Settings › Users.

## Move a local model up

On the machine with the repository:

```bash
maquettiste snapshot export --current --packs --out model.zip
```

This writes the working model and its template packs as one zip. It does not save a snapshot in your project.

On the new server's first screen, an admin chooses **Set up this server's model** and uploads `model.zip`. The model
and packs are then the server's. The zip also stays in the Snapshots list.

From then on, the server's model is the one that counts. Change it in the browser or through Claude, and pull it into
repositories.

## Backups

Admins set them up in **Settings › Backups**.

- Choose daily at a time, or off. Keep the last 30 (or another number). **Back up now** takes one at once.
- Each backup is a snapshot with its packs. It is kept on the server and shows in Snapshots as **Backup**.
- **Download** saves one as a zip. **Restore** puts it back, after a safety snapshot of what is there now.
- Optional bucket: any S3-compatible store (address, region, bucket, access key and secret key). Each backup is also
  copied there. **Test connection** checks it. The secret key is stored encrypted and is never shown again.

**After losing the volume.** Start the server again with the same settings. On the empty server's first screen, choose
**Restore from a bucket backup**, enter the bucket, list its backups, and restore one. Without a bucket, restore the
volume from your own copy (next paragraph) or upload a downloaded backup zip.

**Back up the volume too.** Backups only cover the model and its packs. The volume also holds accounts, API keys and the
saved bucket secret. Copy the volume with your usual tool (a volume snapshot, or `docker run --rm -v
maquettiste-data:/data -v "$PWD":/out alpine tar czf /out/maquettiste-data.tgz -C /data .`). Stop the server first if
you want a copy that is certain to be consistent. Never delete or rename the site `maquettiste.localhost` in the host's admin app.

## An optional git export job

Maquettiste never runs git, and a team does not need to keep the model in git. If you want a history in a repository,
run a small scheduled job that pulls the model and commits it. This example runs on any machine with `maquettiste`, `git`
and cron:

```bash
#!/bin/sh
# model-export.sh: every night, pull the hosted model into a repository and commit what changed.
set -e
cd /srv/model-export                        # a clone of your repository
export MAQUETTISTE_URL=https://models.example.com
export MAQUETTISTE_KEY="$(cat /etc/maquettiste.key)"   # a viewer's API key is enough
maquettiste pull
git add -A -- .maquettiste ':!.maquettiste/.cache'   # the model and packs, not local working files
git diff --cached --quiet || git commit -m "Model export $(date -u +%F)"
git push
```

```
0 2 * * *  /srv/model-export.sh
```

A viewer key is enough, because `pull` only reads. If something was changed on the clone that the server does not have,
`pull` stops and names the files, so it never loses work.

## Claude Desktop

Claude Desktop can read and change the hosted model in plain words, with your role's limits.

Open the account menu and choose **Use with Claude Desktop**. It shows the server's address with `/mcp` on the end and makes
an API key (shown once). Then pick one:

- **The server is on the internet.** In Claude Desktop, go to Settings › Connectors › Add custom connector, paste the
  address, choose API key and paste the key.
- **The server is only on your company network.** Claude's connectors call from Anthropic's cloud and cannot reach it.
  Your own computer can. Copy the config entry the dialog shows into Claude Desktop's config file (Settings › Developer
  › Edit Config) and restart. It runs `maquettiste mcp --url <address>` on your computer, with the key in
  `MAQUETTISTE_KEY`.

What Claude saves shows in open editors at once, under your name. Revoke the key under **API keys** to cut Claude off.
More in [Agents and MCP](mcp.md).

## For developers: pull, generate, push

Generated code stays in your own repositories. Each repository pulls the model first.

```bash
export MAQUETTISTE_URL=https://models.example.com
export MAQUETTISTE_KEY=mq_...          # from the account menu, API keys
maquettiste pull
maquettiste generate
```

- `pull` replaces the model and packs under `.maquettiste/` with the server's and says what changed. It keeps what
  `generate` recorded, so generation carries on as before.
- To change a pack's templates in your editor: pull, edit the files under `.maquettiste/templates/`, then
  `maquettiste push --packs`. It sends only the pack files you changed, and needs the editor role. If someone changed the
  same file on the server since your pull, nothing is sent and the file is named.
- The model itself is never pushed. Change it in the browser or through Claude, then pull again.
- In CI, use the two lines `maquettiste pull && maquettiste generate --check` (or `generate`) with `MAQUETTISTE_URL` and
  `MAQUETTISTE_KEY` set as secrets. Whether you commit the pulled model is up to your team.
- `pull` refuses to overwrite your own unpushed changes. `--force` takes a safety snapshot first and names it.

By default the server does not write generated files itself. An admin can turn that on in Settings.

## Load test

The team's target: **50 people browsing and 10 editing at once, with saves under 300 ms.** A small program checks it
against a running server. Run it by hand, and before a release. It is not part of CI.

```bash
dotnet run -c Release --project bench/Maquettiste.Bench -- load-test \
    --url http://localhost:8080 --admin-password '<the admin password>'
```

It signs in as the admin, creates real accounts (50 viewers and 10 editors, named `load-...`), runs for two minutes,
and deletes the accounts again. Viewers load the project and the model index and read elements. Editors read an element
and save a small change to it with `If-Match`, each on their own elements, and each keeps a realtime connection open.
Options: `--viewers`, `--editors`, `--duration` (seconds), `--target-ms`, `--no-realtime`, `--admin-user`.
It exits 0 when the saves' 95th percentile is within the target and no save failed, 1 when not, and 4 when it could not run
(wrong address or password, a model too small). The server needs a model with at least as many entities as there are editors.

The changes it saves are a short note on an entity's description, added and removed again. Use a test server, not the one
your team works on.

### Measured numbers

One run of 120 seconds, against the image built from this release's code, started with `compose.hosted.yaml`, on one
machine that also ran the load program (so the network is the loopback and there is no proxy or TLS):

- Machine: AMD Ryzen 9 7950X3D (16 cores, 24 threads), 98 GB of memory, Docker on WSL2.
- Model: the `samples/reference-app` model, 1,369 elements (203 entities, 210 tables, 439 relations, 439 mappings, and more).
- Users: 50 viewers and 10 editors, each with a pause of 0.3 to 1.5 seconds between actions.

| What | Count | p50 | p95 | Max | Errors |
| --- | --- | --- | --- | --- | --- |
| Page loads (project, index) | 461 | 7 ms | 45 ms | 88 ms | 0 |
| Element reads | 7,784 | 1 ms | 1 ms | 28 ms | 0 |
| Saves | 1,153 | 21 ms | 44 ms | 76 ms | 0 |

All 10 realtime connections opened and received 11,610 messages. The target (saves p95 under 300 ms) was met by a wide
margin. The server container held about 940 MB of memory right after the run. Nothing slow showed up at this size.
A run on a slower or shared machine, or through a proxy, will be slower: run the test on yours.
