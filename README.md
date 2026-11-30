# mcp-clerk

An [MCP](https://modelcontextprotocol.io) server for the [Clerk](https://clerk.com) Backend API. Ask your AI assistant to find users, check their status, update profiles and metadata, and **ban, lock or sign out** abusive accounts.

Run it [locally](#run-it-locally) with `npx`, or [deploy your own remote server](#run-your-own-remote-server) for hosted agents and teams.

> **Status: pre-release.** The npm package isn't published yet. Until it is, [run it from source](#development) or deploy your own remote server.

Clerk's own MCP server (`mcp.clerk.com`) helps you set up and configure Clerk apps. This one is for operating them: support and moderation work on the users you already have.

Not affiliated with or endorsed by Clerk.

## Tools

| Toolset | Tool | What it does |
|---|---|---|
| `users` | `search_users` | Find users by email, phone, username, name or ID, or list an organization's members |
| | `get_user` | Full profile: banned/locked status, emails, connected accounts, metadata, organizations |
| | `create_user` | Create a user |
| | `update_user` | Change name, username, external ID, primary email, locale or timezone |
| | `update_user_metadata` | Merge keys into public, private or unsafe metadata |
| | `delete_user` | Permanently delete a user (only with `--allow-delete`) |
| `moderation` | `ban_user` / `unban_user` | Ban signs the user out everywhere and blocks sign-in until unbanned |
| | `lock_user` / `unlock_user` | Block sign-in until the lock expires or is lifted |
| | `revoke_user_sessions` | Sign the user out on every device |

Both toolsets are on by default. More (sessions, organizations, invitations, allow/blocklists) are coming.

## Run it locally

You need your instance's **secret key** from the Clerk Dashboard → **API keys**. Use a development instance's `sk_test_` key while you try it out.

**Claude Code**

```sh
claude mcp add clerk -e CLERK_SECRET_KEY=sk_live_... -- npx -y @tembo/mcp-clerk
```

**Cursor, Claude Desktop, Windsurf and other JSON-configured clients**

```json
{
  "mcpServers": {
    "clerk": {
      "command": "npx",
      "args": ["-y", "@tembo/mcp-clerk"],
      "env": { "CLERK_SECRET_KEY": "sk_live_..." }
    }
  }
}
```

**VS Code** (`.vscode/mcp.json`)

```json
{
  "inputs": [
    { "id": "clerk-secret-key", "type": "promptString", "description": "Clerk secret key", "password": true }
  ],
  "servers": {
    "clerk": {
      "command": "npx",
      "args": ["-y", "@tembo/mcp-clerk"],
      "env": { "CLERK_SECRET_KEY": "${input:clerk-secret-key}" }
    }
  }
}
```

**Codex** (`~/.codex/config.toml`)

```toml
[mcp_servers.clerk]
command = "npx"
args = ["-y", "@tembo/mcp-clerk"]
env = { CLERK_SECRET_KEY = "sk_live_..." }
```

Using Bun? Replace `npx -y` with `bunx`.

## Run your own remote server

Some MCP clients, like hosted agents and cloud tools, can only connect to servers over HTTP. For those, deploy your own copy. It serves MCP at `/mcp`.

The server keeps no secrets. Each request brings the Clerk secret key in its `Authorization` header, and the server uses it for that request only. It never stores or logs the key. Your copy can only reach your Clerk instance through requests that carry your key.

**Deploy it**

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Ftembo%2Fmcp-clerk&project-name=mcp-clerk&repository-name=mcp-clerk)
[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/tembo/mcp-clerk)

Neither needs any settings. Or run the Docker image on any container host:

```sh
docker build -t mcp-clerk https://github.com/tembo/mcp-clerk.git
docker run -p 3000:3000 mcp-clerk
```

**Connect to it**

Send your key as a bearer token, plus any [settings](#options) as headers. In Claude Code:

```sh
claude mcp add --transport http clerk https://your-deployment.example.com/mcp \
  --header "Authorization: Bearer sk_live_..." \
  --header "X-Clerk-MCP-Protected-Org-Ids: org_..."
```

In Cursor and other clients that take a URL and headers:

```json
{
  "mcpServers": {
    "clerk": {
      "url": "https://your-deployment.example.com/mcp",
      "headers": { "Authorization": "Bearer sk_live_..." }
    }
  }
}
```

Only send your key to a server you run, over HTTPS.

## Options

Locally, pass options as flags after the package name or set the environment variable. On a remote server, send the header with each request (most clients let you set headers once, when you add the server).

| Flag | Environment variable | Header | Default | |
|---|---|---|---|---|
| `--toolsets <list>` | `CLERK_MCP_TOOLSETS` | `X-Clerk-MCP-Toolsets` | `users,moderation` | Comma-separated toolsets, or `all` |
| `--read-only` | `CLERK_MCP_READ_ONLY` | `X-Clerk-MCP-Read-Only` | off | Only expose tools that read |
| `--allow-delete` | `CLERK_MCP_ALLOW_DELETE` | `X-Clerk-MCP-Allow-Delete` | off | Expose tools that permanently delete data |
| `--protected-user-ids <list>` | `CLERK_MCP_PROTECTED_USER_IDS` | `X-Clerk-MCP-Protected-User-Ids` | none | Users that can't be banned, locked, signed out or deleted |
| `--protected-org-ids <list>` | `CLERK_MCP_PROTECTED_ORG_IDS` | `X-Clerk-MCP-Protected-Org-Ids` | none | Same, for every member of these organizations |

On/off settings take `true` or `false`.

For example, to give a support teammate lookup-only access:

```sh
claude mcp add clerk -e CLERK_SECRET_KEY=sk_live_... -- npx -y @tembo/mcp-clerk --read-only
```

## Safety

A Clerk secret key has full control of your instance, and this server can act on any user. It has guardrails:

- **Your client asks first.** Every tool that changes something is marked as such, so MCP clients ask you to approve it.
- **Reasons are required** for ban, lock, sign-out and delete.
- **Protect your own team.** Set `--protected-org-ids` to your company's Clerk organization so nobody on it can be banned, locked, signed out or deleted by mistake.
- **Deletes are off** unless you pass `--allow-delete`. Banning is reversible; deleting isn't.
- **Audit log.** Each write prints one JSON line to stderr with the tool, target user, reason and outcome. Locally, most MCP clients keep server stderr in their logs; a remote server's lines go to your platform's logs.
- **Read-only mode** for people who only need to look things up.

Keep the secret key out of shared config files and source control. A remote server never stores or logs it.

## Development

```sh
bun install
bun run test        # builds the npm and Vercel bundles, then runs the tests
bun run typecheck
bun run lint
bun run dev:http    # the remote server on http://localhost:3000/mcp
```

Try it from source with the [MCP Inspector](https://github.com/modelcontextprotocol/inspector):

```sh
bun run build
CLERK_SECRET_KEY=sk_test_... npx @modelcontextprotocol/inspector node dist/stdio.js
```

Or point a client at your checkout: `claude mcp add clerk -e CLERK_SECRET_KEY=sk_test_... -- node /path/to/mcp-clerk/dist/stdio.js`.

The package is built with Bun into a single Node-compatible file, so `npx` users don't need Bun.

The remote server is one web-standard `fetch` handler (`src/http.ts`):
- **Vercel:** `scripts/build-vercel.ts` bundles it as a single function.
- **Cloudflare:** Workers load it through `wrangler.jsonc`.
- **Docker:** the image runs it with Bun.

## License

[MIT](LICENSE)
