# Metadusk Identity standalone repository extraction

**Status:** engineering preparation only; repository creation, transfer and publishing require explicit owner approval.

The verification platform is implemented in a nested directory inside TradeMate for development. It is not yet a separately governed repository. The intended split must preserve the product boundary and history where possible.

## Extraction inventory

- `apps/verification`: service, HTTP API, authorization, coverage gate, native orchestration, local OCR and tests.
- `packages/verification-cli`: CLI, catalogue and tests.
- `packages/verification-sdk`: server-side TypeScript SDK and tests.
- `packages/verification-assets`: attribution asset proposal and asset docs.
- `docs/verification-platform`: architecture, API, threat model, issuer runbooks, country research, customer qualification and provider contracts.
- `apps/verification`: service-specific deployment/security checklist, integration contract, engine qualification and parser isolation notes.
- `.github/workflows/verification-platform.yml`: verification CI. Recreate any future lockfile-validation workflow only after it exists and is reviewed in the standalone repository. Workflow secrets and deployment permissions must not be copied by default.

## Approved extraction sequence

1. Confirm final repository name, owner, visibility, organization policy, license and whether history preservation is required.
2. Create the empty destination repository only after owner authorization.
3. Transfer the nested directory with history (prefer `git filter-repo` or a reviewed subtree split) and verify paths, tags and author history.
4. Remove any accidental TradeMate coupling; verify no TradeMate auth/session/database imports, references, secrets, config, or customer artifacts.
5. Establish independent branch protection, CODEOWNERS, review policy, secret scanning, dependency scanning, CI, signed commits/releases and release permissions.
6. Review the dependency/license inventory, generate SBOMs and pin service, CLI and SDK release artifacts.
7. Keep provider adapters as contracts/mocks until the jointly planned third-party integration and route approvals.
8. Keep production verification disabled until issuer, distributed abuse-control backend, engine qualification, provider/country approvals, privacy/legal review and security review are complete.
9. Publish SDK/CLI packages only after explicit package names, versioning, provenance, maintainer access and publishing permissions are approved.
10. Update TradeMate to consume the separately versioned service SDK/client only after both repositories have green CI and an agreed compatibility plan.

## Post-extraction acceptance

- Independent repository exists with verified history and ownership.
- All workflows run from the new root and require no TradeMate paths.
- Service, CLI and SDK builds/tests pass on the same release commit.
- Docker build and read-only/non-root smoke test pass.
- No secrets or real identity data were copied.
- Package publication and infrastructure activation remain disabled absent explicit authorization.
