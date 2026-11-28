# Security Policy

## Local-Only Security Model

Tracklist is designed strictly as a single-user local application:

- Binds exclusively to `127.0.0.1` (never exposed to LAN or the public internet).
- Rejects non-local `Host` headers with `HTTP 421` to mitigate DNS rebinding attacks.
- Rejects cross-origin state-mutating requests (`POST`, `PATCH`, `PUT`, `DELETE`) with `HTTP 403`.
- Enforces path traversal protection on static asset delivery.
- Escapes all rendered user text via `esc()` to prevent XSS.
- Uses parameterized SQLite queries across every API route.

## Reporting a Vulnerability

Please do not open a public GitHub issue for security vulnerabilities. Report them privately via **GitHub Security Advisories** under the **Security** tab of this repository, including reproduction steps and impact.
