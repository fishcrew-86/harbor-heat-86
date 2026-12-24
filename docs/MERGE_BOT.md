# Merge Bot

A GitHub Action (`.github/workflows/merge-bot.yml`, `scripts/merge-bot.mjs`) that keeps approved PRs moving. The **merge queue** still tests every PR with the latest `main` and lands it.

| When | The bot |
|---|---|
| A PR into `main` is approved | Turns on auto-merge (squash) |
| A PR lands on `main` | Points ready PRs stacked on its branch at `main`, and turns on auto-merge for approved PRs that were waiting for it |

- **To hold a PR back:** write "Lands after #12" in its description (`#12, #13 and #14` works too). The bot waits until all of them are on `main`. If it can't read a PR number there, it leaves the PR alone.
- **To opt out:** turn auto-merge off after the approval. The bot only turns it on again at the next approval.
- **It skips** drafts, PRs from forks and PRs with changes requested. If a draft is stacked on a PR that lands, retarget it by hand.
- **It never** merges, pushes, approves, resolves conflicts or comments. A PR with a conflict or failing checks stays open for its author. The bot's reasons are in the Actions log.
- **A retargeted PR may need a new approval**, because GitHub can dismiss approvals when the base branch changes.

## One-time setup (org owner)

The bot does nothing until this is done.

1. In the organization's **Settings → Developer settings → GitHub Apps**, choose **New GitHub App**. Give it any free name and homepage URL, and untick **Webhook → Active**.
2. Under **Repository permissions**, set **Contents** and **Pull requests** to **Read and write**. Allow installing on this account only, then create it.
3. Note the **App ID**, then choose **Generate a private key**. A `.pem` file downloads.
4. Choose **Install App** and install it on this repository only.
5. In the repository's **Settings → Secrets and variables → Actions**, add:
   - a **variable** `MERGE_BOT_APP_ID` with the App ID
   - a **secret** `MERGE_BOT_PRIVATE_KEY` with the whole contents of the `.pem` file
6. Delete the `.pem` file. Never commit it.

To switch the bot off, delete the `MERGE_BOT_APP_ID` variable.

PRs that change `.github/workflows/` may be refused, because the app has no permission to change workflows. Their author turns on auto-merge instead (`npm run work:ready` does this).
