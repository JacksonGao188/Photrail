# Security Policy

## Supported Versions

The project is under active development. Security fixes are applied to the latest
code on the default branch.

| Version | Supported          |
| ------- | ------------------ |
| latest  | :white_check_mark: |

## Reporting a Vulnerability

Please **do not** report security vulnerabilities through public GitHub issues,
pull requests, or discussions.

Instead, use GitHub's private vulnerability reporting:

1. Go to the repository's **Security** tab.
2. Click **Report a vulnerability**.
3. Describe the issue, including reproduction steps, affected versions, and any
   proof-of-concept you have.

If private reporting is unavailable, contact the maintainer directly through
their GitHub profile.

## What to expect

- We will acknowledge receipt as soon as possible.
- We will investigate and keep you informed of progress.
- We will credit you in the fix/release notes unless you prefer to remain anonymous.

## Scope

In scope includes, but is not limited to:

- Authentication and authorization flaws (JWT, session, permissions)
- SQL injection, XSS, SSRF, path traversal, or file upload bypasses
- Leakage of secrets, tokens, or personal data
- Dependency vulnerabilities that are exploitable in this project

When running the project locally or in your own deployment, always replace the
default demo credentials and `JWT_SECRET` in `.env.example` with strong secrets.
