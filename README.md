# GitHub Automator

GitHub Automator is a Node.js tool that uses GitHub's OAuth device flow and Octokit to automate creation of a configured Jekyll site:

1. Collect site settings and an optional CSV through a local web form.
2. Authenticate with GitHub.
3. Find or create a fork of `morelrep/morel-no-code-generator-dev`.
4. Enable GitHub Actions and configure GitHub Pages to use Actions.
5. Update `_config.yml` in the fork.
6. Upload an optional CSV to `assets/data/books_zotero.csv`.
7. Return the generated GitHub Pages URL.

## Requirements

- Node.js 18 or newer
- npm
- A GitHub account
- A GitHub OAuth App with the OAuth device flow enabled
- Permission to create forks and modify repositories and workflows

## Create a GitHub OAuth App

1. Open **GitHub → Settings → Developer settings → OAuth Apps**.
2. Select **New OAuth App**.
3. Enter an application name and homepage URL.
4. Enable **OAuth device flow**.
5. Copy the generated Client ID.

The callback URL is not used because authentication uses GitHub's device flow.

## Install

```bash
git clone https://github.com/febr3s/github-automator.git
cd github-automator
npm install
```

## Configure authentication

Create a local `.env` file:

```bash
cp env.example .env
```

Add the OAuth application's Client ID:

```dotenv
GITHUB_CLIENT_ID=your_github_oauth_client_id
```

`.env` is ignored by Git and must not be committed.

## Run the web form

Start the local form:

```bash
node form.js
```

Open the displayed `http://localhost:<port>` address. The server binds to `127.0.0.1`, so it is available only through the local machine.

### 1. Enter site settings

The form collects:

- Required site title
- Optional tagline
- Optional description
- Optional Zotero-style CSV

The configuration is saved to `site-config.json`.

### 2. Run the automation

Select **Save & run automation**. The browser:

1. Saves `site-config.json`.
2. Optionally saves the uploaded CSV as `uploaded-books.csv`.
3. Starts `node automate.js`.
4. Displays the GitHub verification URL and device code.
5. Streams automation progress through Server-Sent Events.

Complete GitHub authorization before the device code expires.

## Automation details

`automate.js`:

- Loads `site-config.json`.
- Authenticates through the OAuth device flow.
- Checks whether the authenticated account already has a fork of `morelrep/morel-no-code-generator-dev`.
- Creates the fork if needed.
- Enables repository-level GitHub Actions permissions.
- Enables any workflows disabled by fork restrictions or manually.
- Creates or updates the repository's GitHub Pages configuration using the GitHub Actions build type.
- Patches `_config.yml` with values from `site-config.json`.
- Sets `baseurl` to `/<fork-repository>`.
- Optionally uploads `uploaded-books.csv` to `assets/data/books_zotero.csv`.
- Prints the resulting GitHub Pages URL.

If no existing fork is detected, the script waits briefly before continuing.

## CSV upload

The form accepts `.csv` files and files with the `text/csv` MIME type.

The following limits apply:

- Maximum uploaded file size: 1 MB
- GitHub API files larger than approximately 1 MB may be rejected
- CSV content is written to `uploaded-books.csv` and then uploaded through GitHub's Contents API
- If no CSV is selected, the automation skips the upload
- If `uploaded-books.csv` already exists locally and no new file is selected, it may still be uploaded

Remove `uploaded-books.csv` before running if an old CSV must not be reused.

## YAML configuration

The automation iterates over the keys in `site-config.json` and patches matching keys in `_config.yml`.

Values are rendered according to these rules:

- Simple alphanumeric values containing only letters, numbers, `_`, `-`, `/`, or `.` are left unquoted.
- Values containing spaces, punctuation, or quotes are safely quoted for YAML.
- `baseurl` is always set to `"/<fork-repository>"`.

For example:

```json
{
  "title": "My Site",
  "tagline": "A short description"
}
```

Produces YAML similar to:

```yaml
title: "My Site"
tagline: "A short description"
baseurl: "/morel-no-code-generator-dev"
```

For simple string fields, adding a field generally requires updating `form.js`:

1. Add an HTML input with a `name`.
2. Destructure the field from `req.body`.
3. Add it to the `config` object.
4. Optionally trim and validate it.

A simple optional field follows this pattern:

```javascript
const { title, tagline, description, author } = req.body;

const config = {
  title: title.trim(),
  ...(tagline && { tagline: tagline.trim() }),
  ...(description && { description: description.trim() }),
  ...(author && { author: author.trim() }),
};
```

The HTML name and JavaScript key must match exactly.

## Verify authentication

Test the OAuth configuration without running the automation:

```bash
node test-auth.js
```

A successful test prints the authenticated GitHub username.

Test whether the JavaScript dependencies load:

```bash
node test.js
```

## Requested OAuth scopes

The automation requests:

- `public_repo` — create or access public forks and modify repository contents
- `workflow` — enable and manage workflows

The OAuth application, GitHub account, organization policies, repository rules, and branch protections determine which operations are ultimately allowed.

## Project files

- `auth.js` — loads `.env` and creates an Octokit instance with GitHub device OAuth.
- `automate.js` — manages the fork, Actions, Pages, `_config.yml`, and CSV upload.
- `form.js` — provides the local web form and executes the automation as a child process.
- `test-auth.js` — verifies that GitHub authentication works.
- `test.js` — verifies that Octokit dependencies import successfully.
- `env.example` — example environment configuration.
- `site-config.json` — generated site configuration.
- `uploaded-books.csv` — optional locally saved CSV.
- `.gitignore` — excludes local secrets and generated files.

## Troubleshooting

### `GITHUB_CLIENT_ID is not set`

Ensure `.env` exists and contains:

```dotenv
GITHUB_CLIENT_ID=your_github_oauth_client_id
```

### The device verification code expires

Run `node form.js` again or rerun `node automate.js`, then complete authorization promptly.

### The fork already exists

The script checks for an existing fork in the authenticated account and reuses it instead of creating a duplicate.

### The fork is not ready

Fork propagation can take longer than the short built-in wait. Wait and rerun the automation if GitHub reports that the repository or files are not available yet.

### Actions or Pages permission errors

Confirm that:

- The OAuth approval granted `public_repo` and `workflow`.
- Your account can create forks and modify repository settings.
- Organization policies allow OAuth application access.
- GitHub Actions is permitted for the repository.
- Repository rules or branch protections do not block file updates.

### `_config.yml` was not changed

Verify that the file exists in the fork and that `site-config.json` contains the expected keys.

### The CSV was rejected

Confirm that:

- The file is 1 MB or smaller.
- `assets/data/books_zotero.csv` is writable.
- GitHub Pages and the target repository remain accessible.
- The OAuth account has repository write permission.

## Security considerations

- Keep `.env`, the OAuth Client ID, and any resulting GitHub credentials private.
- Never log or commit OAuth tokens.
- The automation currently has no persistent token store or refresh-token mechanism; the OAuth token is used only for the running process.
- The form process keeps the OAuth device code in memory while authorization is in progress.
- The local form binds to `127.0.0.1`, but `/save` and `/api/run` are intended for trusted local use and do not implement end-user authentication.
- The `/api/run` origin check and in-process run lock are limited protections, not authentication.
- Do not expose the form or automation endpoints directly to the public internet.
- Concurrent runs are prevented only within the same Node.js process.
- The automation uses OAuth scopes that can read and modify public repositories and manage workflows. Run it only from a trusted machine and with an account you control.
- CSV uploads are currently subject mainly to a size limit and MIME/file selection checks. Treat uploaded content as untrusted data and add strict CSV parsing, type validation, and escaping before accepting files from untrusted users.
- Before deploying outside localhost, add authenticated user sessions, CSRF protection, stronger upload validation, rate limiting, secure secret storage, and appropriate network isolation.