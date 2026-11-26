# GitHub Automator

GitHub Automator is a small Node.js script that uses GitHub's device OAuth flow to authenticate with Octokit, fork a repository, and update a file in the fork through the GitHub API.

The current automation:

1. Authenticates the GitHub account.
2. Forks `RivoLink/leaf`.
3. Waits five seconds for the fork to be provisioned.
4. Creates or updates `config.yml` in the fork.

## Requirements

- Node.js 18 or newer
- npm
- A GitHub account
- A GitHub OAuth application with **device flow** enabled

## 1. Create a GitHub OAuth application

1. Open **GitHub → Settings → Developer settings → OAuth Apps**.
2. Select **New OAuth App**.
3. Fill in the application details and homepage URL.
4. Enable OAuth device flow for the application.
5. Copy the **Client ID**.

The callback URL is not used by this script because authentication uses GitHub's OAuth device flow.

## 2. Install the project

```bash
git clone https://github.com/febr3s/github-automator.git
cd github-automator
npm install
```

## 3. Configure authentication

Create a local `.env` file:

```bash
cp env.example .env
```

Set the OAuth application's client ID:

```dotenv
GITHUB_CLIENT_ID=your_github_oauth_client_id
```

Keep `.env` private. It is included in `.gitignore` and should not be committed to Git.

## 4. Customize the automation

Open `automate.js` and change the source repository:

```javascript
const ORIGINAL_OWNER = "RivoLink";
const ORIGINAL_REPO = "leaf";
```

You can also change the file and content written to the fork:

```javascript
const newConfigContent = "version: 2\n# ... your new config data ...";

await updateFile(
  octokit,
  forkOwner,
  forkRepo,
  "config.yml",
  newConfigContent,
  "Update config.yml via API"
);
```

`updateFile()` creates the file when it does not exist or updates it using the file's current SHA when it does exist.

## 5. Run the automation

```bash
node automate.js
```

The script prints a verification URL and a one-time code. Open the URL in a browser, enter the code, and approve the requested permissions.

After authentication, the script forks the configured repository. It then creates or updates `config.yml` in the newly forked repository.

Example output:

```text
Requesting device code from GitHub...

--- ACTION REQUIRED ---
1. Open this URL in your browser: https://github.com/login/device
2. Enter this code: ABCD-EFGH
-----------------------

✅ Authentication successful!
Forking RivoLink/leaf...
✅ Fork created: your-user/leaf
```

## Verify authentication

To test the OAuth setup without forking or modifying a repository:

```bash
node test-auth.js
```

A successful test prints the authenticated GitHub username.

To check that the JavaScript dependencies load:

```bash
node test.js
```

## Requested permissions

The script requests these OAuth scopes:

- `public_repo` — fork and modify public repositories
- `workflow` — manage workflow files

Private repository access and organization restrictions depend on the OAuth application's permissions and your GitHub account settings.

## Project files

- `auth.js` — loads `.env` and creates an authenticated Octokit instance using GitHub device OAuth.
- `automate.js` — forks the configured repository and updates `config.yml` in the fork.
- `test-auth.js` — verifies authentication and prints the logged-in username.
- `test.js` — checks that Octokit and OAuth device authentication imports work.
- `env.example` — example environment configuration.

## Troubleshooting

### `GITHUB_CLIENT_ID is not set`

Make sure `.env` exists in the repository root and contains:

```dotenv
GITHUB_CLIENT_ID=your_github_ooauth_client_id
```

### Device verification expires

Run `node automate.js` again and complete the browser verification promptly.

### Repository fork already exists

Creating a fork for a repository that has already been forked may return the existing fork or require choosing a fork destination.

### Fork is not ready immediately

Although the script waits five seconds, larger or newly created repositories may take longer to become available through the API. Increase the delay or add a readiness check if necessary.

### Permission denied when updating a file

Confirm that:

- the OAuth device flow approval granted the required scopes;
- you can write to the fork;
- organization policies allow the OAuth application;
- the target fork is not restricted by branch protections or repository rules.

<!-- add to readme -->

Adding a field to `form.js` means touching **three places in the same file**. Nothing in `automate.js` needs to change for a simple string field, because the transform iterates over whatever keys are in `site-config.json`. Here's the mental model, then a worked example.

### The three touch points

Every field has a lifecycle:

```
HTML <input name="x">  →  req.body.x  →  config.x  →  site-config.json
    ①input               ②destructure    ③object literal
```

Miss any one and the field either doesn't appear, or appears as `undefined` in the JSON.

---

### Worked example: adding an `author` field

**① The HTML input** — inside the `<form>`, alongside the existing fields:

```html
<label>Author
  <input name="author" maxlength="120" placeholder="Your name">
</label>
```

Note the `name="author"` — that's the contract. It becomes the key in `req.body`.

**② Destructure in the POST handler:**

```javascript
app.post("/save", async (req, res) => {
  const { title, tagline, description, author } = req.body;   // ← add author
  // ...
```

**③ Add it to the config object:**

```javascript
const config = {
  title: title.trim(),
  ...(tagline && { tagline: tagline.trim() }),
  ...(description && { description: description.trim() }),
  ...(author && { author: author.trim() }),                   // ← add this
};
```

That's the whole change. Run `node form.js`, submit, and `site-config.json` will contain `"author": "..."` if you filled it in. Then `node automate.js` will write `author: "..."` (quoted, since it contains a space) into `_config.yml`.

---

### The pattern, generically

For **any new optional string field** named `foo`:

```javascript
// ② destructure
const { title, tagline, description, foo } = req.body;

// ③ conditional spread
...(foo && { foo: foo.trim() }),
```

The `...(foo && { foo: foo.trim() })` idiom means: *if `foo` is non-empty, include it; otherwise omit the key entirely.* Omitting is better than writing `"foo": ""`, because an empty key in `_config.yml` can override a template default. `setYamlKey` in `automate.js` will then only touch keys that are actually present in the JSON.

For a **required field** (like `title` already is), add validation in step ②-ish:

```javascript
if (!foo || !foo.trim()) {
  return res.status(400).send("Foo is required. <a href='/'>Go back</a>");
}
```

And include it unconditionally in the object:

```javascript
foo: foo.trim(),
```

---

### What about non-string fields?

Three cases come up, each with a small tweak:

**Numbers** — HTML inputs are always strings, so convert on save:

```html
<input name="port" type="number" min="1" max="65535" value="4000">
```

```javascript
const port = Number(req.body.port);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  return res.status(400).send("Port must be 1–65535. <a href='/'>Go back</a>");
}
// ...
...(req.body.port && { port }),
```

**Booleans** — use a checkbox:

```html
<label>
  <input type="checkbox" name="show_drafts" value="true"> Show drafts
</label>
```

An unchecked checkbox **is not sent at all** in `req.body`, so:

```javascript
show_drafts: req.body.show_drafts === "true",
```

**Fields that shouldn't go straight to `_config.yml`** — for example, you might want a "theme" dropdown whose value you transform (e.g. `minima` → `jekyll-theme-minima`). Keep the raw value in `site-config.json` and do the transformation in `automate.js`'s transform:

```javascript
// site-config.json contains: { "theme": "minima" }
// transform in automate.js:
if (siteConfig.theme) {
  out = setYamlKey(out, "theme", `jekyll-theme-${siteConfig.theme}`);
}
```

That way `form.js` stays dumb (it just collects and saves), and `automate.js` stays the only place that knows how Jekyll wants its values formatted.

---

### How quoting is handled in `automate.js`

You don't need to worry about it in `form.js`. The transform has this line:

```javascript
const rendered = /^[a-zA-Z0-9_\-\/\.]+$/.test(value) && !value.startsWith("/")
  ? value
  : `"${value.replace(/"/g, '\\"')}"`;
```

It quotes anything with a space, colon, comma, or other non-trivial character — so `author: "Jane Doe"` comes out correct, and `baseurl: "/repo"` stays quoted as expected. Plain single-word values like `theme: minima` are left unquoted. Escaped quotes inside values are handled. You never touch this logic when adding fields.

---

### Checklist for each new field

- [ ] `<input name="…">` in the HTML (or `<select>`, `<textarea>`, `<input type="checkbox">`)
- [ ] Destructure from `req.body`
- [ ] Add to the `config` object (with `...(x && …)` if optional, plain if required)
- [ ] Validation message if required or has constraints
- [ ] No change needed in `automate.js` for a simple string field

### One gotcha to keep in mind

The **`name` attribute** in HTML and the **key you destructure** in JS must match exactly. `name="twitter_handle"` in HTML requires `const { twitter_handle } = req.body;` — a mismatch (`twitterHandle`) silently produces `undefined`, which then falls out of the conditional spread, so the field simply doesn't appear in `site-config.json` with no error. If a field "isn't saving," check that first.

Want me to hand you a full `form.js` with a couple of extra example fields (an `author` text field, an `email` field with basic validation, and a `theme` dropdown) so you have a template to trim from?