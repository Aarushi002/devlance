## What and why

## Pre-merge review checklist

**Security**

- [ ] Every new route declares an access rule; resource ownership is checked in the service
- [ ] New tables or columns are added to `docs/security/access-control-matrix.md` (and RLS if sensitive)
- [ ] Inputs validated with strict Zod schemas; no raw HTML rendering; no `$queryRawUnsafe`
- [ ] No secrets, tokens or personal data in code, logs, fixtures or screenshots
- [ ] Negative authorization tests added for any new resource
- [ ] Changes to `.github/`, tooling configuration or migrations reviewed line by line

**Accessibility**

- [ ] Keyboard-only walkthrough done; focus visible; labels and errors announced
- [ ] Status is never conveyed by colour alone

**Performance**

- [ ] No unbounded queries; lists paginated; no N+1 queries

**Functionality**

- [ ] `npm run lint`, `npm run typecheck` and `npm test` pass locally
- [ ] Documentation and `docs/IMPLEMENTATION_STATUS.md` updated
