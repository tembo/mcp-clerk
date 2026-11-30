# mcp-clerk

An [MCP](https://modelcontextprotocol.io) server for the [Clerk](https://clerk.com) Backend API: find, update, ban, lock and sign out users from any MCP client.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Ftembo%2Fmcp-clerk&project-name=mcp-clerk&repository-name=mcp-clerk)
[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/tembo/mcp-clerk)

Not affiliated with Clerk. The npm package isn't published yet.

## Use it

Get your secret key from the Clerk Dashboard → **API keys**.

**Locally:**

```sh
claude mcp add clerk -e CLERK_SECRET_KEY=sk_live_... -- npx -y @tembo/mcp-clerk
```

**Remote**, after deploying your own copy with a button above or `docker build -t mcp-clerk https://github.com/tembo/mcp-clerk.git`:

```sh
claude mcp add --transport http clerk https://your-deployment/mcp \
  --header "Authorization: Bearer sk_live_..."
```

The remote server stores no secrets: each request sends its own key, which is never logged.

## Tools

- **users:** `search_users`, `get_user`, `create_user`, `update_user`, `update_user_metadata`, `delete_user` (needs `--allow-delete`)
- **moderation:** `ban_user`, `unban_user`, `lock_user`, `unlock_user`, `revoke_user_sessions`

## Options

| Flag | Env var / header | |
|---|---|---|
| `--toolsets <list>` | `CLERK_MCP_TOOLSETS` / `X-Clerk-MCP-Toolsets` | `users`, `moderation` or `all` (default: both) |
| `--read-only` | `CLERK_MCP_READ_ONLY` / `X-Clerk-MCP-Read-Only` | Only read tools |
| `--allow-delete` | `CLERK_MCP_ALLOW_DELETE` / `X-Clerk-MCP-Allow-Delete` | Enable `delete_user` |
| `--protected-org-ids <list>` | `CLERK_MCP_PROTECTED_ORG_IDS` / `X-Clerk-MCP-Protected-Org-Ids` | Members can't be banned, locked, signed out or deleted |
| `--protected-user-ids <list>` | `CLERK_MCP_PROTECTED_USER_IDS` / `X-Clerk-MCP-Protected-User-Ids` | Same, for specific users |

Ban, lock, sign-out and delete require a reason, and every change is logged to stderr.

## Development

```sh
bun install
bun run test
bun run dev:http   # http://localhost:3000/mcp
```

## License

[MIT](LICENSE)
