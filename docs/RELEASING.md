# Releasing the game

`main` keeps moving through pull requests. The crew server runs a **published release**, and changes only when its host updates it. Release when there is something worth playing, at most about once a week. By agreement, the server's host (@a1ex-w) publishes the releases.

## Publish a release

1. **Pick a commit** on `main` with green CI. `main` doesn't need to freeze: others can keep merging while you test that commit.
2. **Playtest that commit** with `npm run crew`, ideally with a friend, for about 15 minutes. Join, drive, do a job, drop some loot and reload.
3. **Publish it.** The notes are written from the merged pull requests.

   ```bash
   gh release create v0.1.0 --target <full commit SHA> --generate-notes
   ```

4. **Wait for the image:** the "Release image" workflow on the Actions tab has to finish.

## Update the server

Do this when nobody is playing, in the folder with `docker-compose.yml`:

1. **Back up the town:** `docker cp harbor-heat-86:/app/data ./town-backup-$(date +%F-%H%M)`
2. **Set the version** in `.env`: `GAME_VERSION=v0.1.0`
3. **Update:** `docker compose pull && docker compose up -d`

To go back, set the old version and run step 3 again. An older version may not read a town saved by a newer one. If so, put the backup back. **This replaces the current town**, so anything done since that backup is lost:

```bash
docker compose stop
docker cp ./town-backup-<date>/. harbor-heat-86:/app/data
docker compose run --rm --user root --entrypoint chown harbor-heat-86 -R node:node /app/data
docker compose up -d
```

## Version numbers

- `v0.2.0`, `v0.3.0`: normal releases.
- `v0.2.1`: a quick fix to `v0.2.0`.

Never move or reuse a published tag. Publish a new number instead.

## Urgent fixes

If `main` already has work that isn't ready, branch from the release tag, add only the fix, run the four checks from `AGENTS.md` rule 2, and publish that branch's commit as `v0.2.1`. Bring the same fix to `main` through a pull request.

## Keep `main` releasable

- Unfinished features stay in draft pull requests or switched off.
- A pull request that changes the save format says so in its description and still loads older saves.
