# Implementation Plan: Custom Domain Deploy
← [Requirements](requirements.md) · [Design](design.md)

Each `_Requirements: N_` refers to a numbered item in [Requirements](requirements.md). Tasks are in build order. Task 1 is done by a person and must finish before task 6 merges.

## Tasks

- [ ] 1. Manual AWS and GitHub setup
  - Do the steps in [Design](design.md#one-time-manual-setup): confirm the OIDC provider, bootstrap `us-east-1`, add the `ref:refs/heads/main` subject to the `AWS_ROLE_ARN` trust policy (keep the `github-pages` one for now), and add the repository variables `HOSTED_ZONE_ID` and optionally `OIDC_PROVIDER_ARN`, `GH_OWNER_ID`, `GH_REPO_ID`
  - Demo: `aws sts get-caller-identity` works with the CDK role locally, and the variables are listed in the repo's Actions settings
  - _Requirements: 6, 7_

- [x] 2. Site stack
  - [x] 2.1 Add `infra/lib/site-stack.ts`
    - Adapt `pill-and-cap/infra/lib/site-stack.ts`: bucket, certificate, headers policy with the CSP from the design, distribution, A and AAAA records, `DeployRole`, and the four outputs (`SiteUrl`, `BucketName`, `DistributionId`, `DeployRoleArn`)
    - Take the zone, domain, and OIDC values from props. Build the OIDC ARN from the stack account when none is given
    - _Requirements: 1, 2, 6, 10, 11_
  - [x] 2.2 Wire it into `infra/bin/app.ts`
    - Add `ChineseWordsSiteStack` with `env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: 'us-east-1' }`, `terminationProtection: true`, and a `required()` helper that throws `Missing <NAME>. See infra/.env.example.`
    - Read `HOSTED_ZONE_ID` (required) and `OIDC_PROVIDER_ARN`, `GH_OWNER_ID`, `GH_REPO_ID` (optional) from the environment
    - Keep the existing stack IDs unchanged
    - _Requirements: 1, 7_
  - [x] 2.3 Local configuration files
    - Add `infra/.env.example` (names only) and ignore `infra/.env.local` in `.gitignore`
    - Change `infra/cdk.json` `app` to `npx tsc && npx tsx --env-file-if-exists=.env.local bin/app.ts`
    - Confirm no account ID, hosted zone ID, or ARN appears in the repo: `git grep -nE '[0-9]{12}|Z[0-9A-Z]{10,}'`
    - _Requirements: 7_
  - [x] 2.4 Site stack tests
    - In `infra/test/site-stack.test.ts` assert: bucket blocks public access, enforces SSL, and is retained; the distribution has the domain alias, redirects to HTTPS, and maps 403 and 404 to `/index.html`; both DNS records exist; the role trusts only the `main` subject; the role policy covers only the bucket and the distribution; the CSP string contains the API and Cognito hosts
    - Add a test that `bin/app.ts` throws when `HOSTED_ZONE_ID` is missing
    - Demo: `npm test` in `infra/` passes
    - _Requirements: 1, 2, 6, 7, 11_

- [x] 3. API CORS origin
  - Replace the `githubUser` prop and context in `infra/lib/api-stack.ts` with `siteOrigin` (default `https://chinese.anthonyjamespearson.com`). Update the tests in `api-stack.test.ts`, `app-synth.test.ts`, and `nag.test.ts`
  - Demo: `npm test` in `infra/` passes and the synthesized template allows the new origin and `http://localhost:4200`, and no `github.io`
  - _Requirements: 9_

- [ ] 4. CI workflow for pull requests
  - Add `.github/workflows/ci.yml` as in [Design](design.md#workflows): `pull_request`, pushes to non-`main` branches, and `workflow_call`; app tests, infra tests, production build, and `cdk synth --strict`; `contents: read` only; a cancelling `concurrency` group per ref
  - Demo: open a pull request. The `ci` check runs and passes, and no AWS credentials are used
  - _Requirements: 4_

- [x] 5. Production build at the domain root
  - Check `ng build --configuration production,cloud --base-href /` output and the `ngsw-config.json` paths
  - Serve `dist/chinese-words-i-know/browser` with a static server and confirm that audio, images, the service worker, and hash routes load with no console errors
  - If CSP breaks the page (inline critical CSS), set `optimization.styles.inlineCritical: false` in `angular.json`
  - Demo: the built app runs at `http://localhost:<port>/` with the CSP header applied by the static server
  - _Requirements: 8, 11_

- [ ] 6. Deploy workflow
  - [x] 6.1 Rewrite `.github/workflows/deploy.yml`
    - Jobs `ci` (calls `ci.yml`) and `deploy` as in [Design](design.md#workflows). Remove `pages: write`, the `github-pages` environment, `configure-pages`, `upload-pages-artifact`, and `deploy-pages`
    - Pass `HOSTED_ZONE_ID`, `OIDC_PROVIDER_ARN`, `GH_OWNER_ID`, `GH_REPO_ID` from `vars.*` as step `env`
    - Remove the `-c githubUser=...` argument
    - _Requirements: 3, 5, 6, 7, 12_
  - [x] 6.2 Upload, invalidate, verify
    - Add the two `aws s3 sync` steps with their cache headers, the invalidation with wait, and the `curl --fail --retry` check, reading `BucketName`, `DistributionId`, and `DeployRoleArn` from `cdk-outputs.json`
    - Assume `DeployRoleArn` before the upload
    - _Requirements: 3, 6, 10_
  - Demo: merge to `main`. The workflow passes, `https://chinese.anthonyjamespearson.com` loads the app, and `curl -I` shows the security headers and `cache-control: no-cache` on `/index.html`
  - _Requirements: 3_

- [ ] 7. Verify the live site
  - Sign in and sync from the live URL: the browser shows no CORS or CSP errors
  - Reload the site after a second deploy and confirm the new build number shows (service worker update path)
  - Go offline and confirm the session still loads
  - Demo: the settings panel shows the new build number after two deploys, and sync works at the new origin
  - _Requirements: 8, 9, 10_

- [ ] 8. Retire GitHub Pages and update the docs
  - Remove the `github-pages` subject from the `AWS_ROLE_ARN` trust policy, and disable GitHub Pages for the repo
  - Update the documents listed in [Design](design.md#documents-to-update)
  - Add a note in `tasks.md` of the main spec next to task 2 that hosting moved to this spec
  - Demo: `git grep -n "github.io\|github-pages"` returns only intentional historical mentions
  - _Requirements: 12_
