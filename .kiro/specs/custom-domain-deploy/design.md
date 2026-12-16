# Design: Custom Domain Deploy
← [Requirements](requirements.md) · [Tasks](tasks.md)

## Overview

```
git push main ──► GitHub Actions (deploy.yml)
                    1. test app + infra
                    2. OIDC → CDK role ──► cdk deploy --all ──► cdk-outputs.json
                    3. write environment.generated.ts, ng build (base href /)
                    4. OIDC → site deploy role ──► s3 sync ──► CloudFront invalidation
                    5. curl the site

browser ──► chinese.anthonyjamespearson.com ──► CloudFront ──(OAC)──► private S3 bucket
              Route 53 A/AAAA alias                response headers policy
              ACM cert (us-east-1)
```

## Stacks

| Stack | Region | Contents |
|---|---|---|
| `ChineseWordsStatefulStack` | `AWS_REGION` | Unchanged (DynamoDB, Cognito) |
| `ChineseWordsApiStack` | `AWS_REGION` | CORS origin changes (below) |
| `ChineseWordsSiteStack` (new) | `us-east-1` | Bucket, certificate, distribution, headers policy, DNS records, site deploy role |

CloudFront certificates must be in `us-east-1`, so the site stack is pinned there. It does not reference the other stacks, so there is no cross-region reference. If `AWS_REGION` is not `us-east-1`, `us-east-1` also needs `cdk bootstrap`.

`lib/site-stack.ts` is adapted from `pill-and-cap/infra/lib/site-stack.ts`:

- S3 bucket: block all public access, S3-managed encryption, `enforceSSL`, versioned, `RETAIN`, noncurrent versions expire after 30 days.
- Distribution: Origin Access Control to the bucket, `REDIRECT_TO_HTTPS`, `CACHING_OPTIMIZED`, HTTP/2 and 3, TLS 1.2 minimum, `PRICE_CLASS_100`, default root object `index.html`. A 403 or 404 from S3 returns `/index.html` with status 404 and a 10 second TTL. The app uses hash routes, so every real URL is `/`.
- Stack has `terminationProtection: true`. Construct IDs are never renamed (a rename replaces the resource).

The bucket and distribution can be rebuilt from the repo, so they live in the site stack, not in the stateful stack. `RETAIN` and termination protection are still set so a mistaken delete does not take the site down.

## Configuration values

| Value | Where it lives | Notes |
|---|---|---|
| AWS account ID | Not stored anywhere in the repo | CDK reads `CDK_DEFAULT_ACCOUNT` from the credentials in use. Never write it as a literal |
| `HOSTED_ZONE_ID` | GitHub variable, `infra/.env.local` locally | Required. `bin/app.ts` throws `Missing HOSTED_ZONE_ID. See infra/.env.example.` if unset |
| `OIDC_PROVIDER_ARN` | GitHub variable, `infra/.env.local` locally | Optional override. If unset, the stack builds `arn:aws:iam::<deploying account>:oidc-provider/token.actions.githubusercontent.com` from the stack's own account |
| `AWS_ROLE_ARN` | GitHub variable | Role that CDK deploys with. Already used by the current workflow |
| `AWS_REGION` | GitHub variable | Already used. Region of the stateful and API stacks |

Values that are not account-specific stay in code: the domain `chinese.anthonyjamespearson.com`, the zone name `anthonyjamespearson.com`, `githubOwner`, and `githubRepo`.

`infra/.env.example` lists the variable names with empty values and is committed. `infra/.env.local` holds real values and is git-ignored. `cdk.json` starts the app with `tsx --env-file-if-exists=.env.local`, so local commands pick it up and CI (where the file is absent) uses the environment.

**Limit of this approach.** GitHub variables keep values out of the repository, but they are not secrets. If the repository is public, `cdk deploy` output in the Actions log shows ARNs that contain the account ID. A variable only prevents the value from being committed. If the log must be private too, use secrets for the values (they are masked in logs) at the cost of not seeing them in the settings UI. This design uses variables to match `pill-and-cap`.

## Deploy role

`SiteStack` creates `DeployRole`, as in `pill-and-cap`, instead of widening the CDK role.

- Trust: the existing GitHub OIDC provider (referenced, not created), `aud = sts.amazonaws.com`, and `sub` equal to `repo:<owner>/<repo>:ref:refs/heads/main`. If the repo uses immutable subjects, the `repo:<owner>@<ownerId>/<repo>@<repoId>:ref:refs/heads/main` form is added too. The two numeric IDs are read from `GH_OWNER_ID` and `GH_REPO_ID` if set.
- Permissions: `s3:ListBucket` on the bucket, `s3:PutObject`, `s3:DeleteObject`, `s3:GetObject` on its objects, and `cloudfront:CreateInvalidation` and `GetInvalidation` on the one distribution.
- Output `DeployRoleArn`. The workflow reads it from `cdk-outputs.json`, so no extra GitHub variable is needed for it.

The CDK role (`AWS_ROLE_ARN`) still only assumes the CDK bootstrap roles. The first run creates `DeployRole`, and the upload step in the same run assumes it. No chicken-and-egg: the upload step runs after `cdk deploy`.

**OIDC subject change.** The current workflow runs in the `github-pages` environment, so its token subject is `repo:<owner>/<repo>:environment:github-pages`. Once Pages is removed, the job has no environment and the subject is `repo:<owner>/<repo>:ref:refs/heads/main`. The trust policy of the existing `AWS_ROLE_ARN` role must allow the new subject before the workflow change merges. Allow both during the cutover, then remove the old one.

## API CORS

`api-stack.ts` currently allows `https://<githubUser>.github.io`. It changes to a `siteOrigin` prop (default `https://chinese.anthonyjamespearson.com`) plus `http://localhost:4200`. The `githubUser` prop, the `-c githubUser=...` argument, and the placeholder fallback are removed. Tests change with it.

## Content Security Policy

The headers policy uses:

```
default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:;
font-src 'self'; media-src 'self'; worker-src 'self'; manifest-src 'self';
connect-src 'self' https://*.execute-api.<AWS_REGION>.amazonaws.com https://cognito-idp.<AWS_REGION>.amazonaws.com;
object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'
```

The API and Cognito hosts use wildcards and the region so the site stack does not depend on the API stack.

Risk to check in the browser: Angular's production build can inline critical CSS with an `onload` attribute, which `script-src 'self'` blocks. If so, set `optimization.styles.inlineCritical: false` in `angular.json`. The task list includes a check of the live site for CSP violations.

## Build and upload

- The build is `ng build --configuration production,cloud --base-href /`. Asset URLs stay relative, so they resolve against `/`.
- The upload has three steps against the bucket named in the `BucketName` output:
  1. Hashed build files (`main-*.js`, `chunk-*.js`, `polyfills-*.js`, `styles-*.css`) with `Cache-Control: public,max-age=31536000,immutable`. No delete, so a user who has not updated yet can still fetch the old chunks.
  2. Everything else with `Cache-Control: no-cache` and `--delete`, excluding the hashed patterns so step 1's files are kept. This covers `index.html`, `ngsw.json`, `ngsw-worker.js`, `manifest.webmanifest`, and `assets/` audio and images, which are not hashed.
  3. `aws cloudfront create-invalidation --paths "/*"`, then `aws cloudfront wait invalidation-completed`.
- `curl --fail --retry` on the site URL ends the job.
- Old hashed files stay in the bucket. They are small, and cleaning them is not worth the risk of breaking a user mid-update.

`no-cache` is not "do not store". Browsers and CloudFront keep a copy and revalidate with an ETag, so the unhashed audio and images are not re-downloaded when they have not changed.

## Workflows

`ci.yml` (new): runs on `pull_request` and on pushes to branches other than `main`, and is callable with `workflow_call`. Jobs: `npm ci` at the root and in `infra/`, `ng test --no-watch`, `npm test` in `infra/`, `ng build --configuration production`, `npx cdk synth --strict` with `HOSTED_ZONE_ID` and `AWS_REGION` from variables. Synth needs no account: the site stack uses `fromHostedZoneAttributes` (no lookup) and builds the OIDC ARN with the `AWS::AccountId` pseudo parameter. Permissions: `contents: read` only.

`deploy.yml` (rewritten): runs on `push` to `main` and `workflow_dispatch`. Two jobs:

- `ci`: `uses: ./.github/workflows/ci.yml`, so a deploy runs the same checks as a PR.
- `deploy` (`needs: ci`, `permissions: contents: read, id-token: write`, `concurrency: deploy`, `cancel-in-progress: false`):
  1. Checkout, setup Node 22, `npm ci` (root and `infra/`).
  2. `configure-aws-credentials` with `vars.AWS_ROLE_ARN`, region `vars.AWS_REGION`.
  3. `cdk deploy --all --require-approval never --outputs-file ../cdk-outputs.json`.
  4. `node scripts/write-environment.mjs cdk-outputs.json "$AWS_REGION"` with `BUILD_NUMBER=github.run_number`.
  5. `ng build --configuration production,cloud --base-href /`.
  6. `configure-aws-credentials` again with the `DeployRoleArn` output (read with `jq`) and `us-east-1`.
  7. The upload steps above, and the curl check.

Re-building in `deploy` (rather than passing the PR artifact) is needed because the build depends on the CDK outputs from step 3.

`infra-check.yml` from `pill-and-cap` is not copied. `ci.yml` already runs the infra tests and `cdk synth` on every PR, and the change to `infra/` is covered by that.

## Documents to update

- `chinese-words-i-know/cloud/ci-cd.md`: new pipeline, no Pages job or environment, new prerequisites and variables.
- `chinese-words-i-know/platforms/web.md`: domain root instead of the GitHub Pages subpath, base href `/`.
- `chinese-words-i-know/content/asset-hosting.md` and the `design.md` Deployment row: hosting is S3 and CloudFront.
- `chinese-words-i-know/cloud/infrastructure.md`: site stack, CORS origin.
- `.kiro/steering/tech.md`: the asset URL rule mentions the GitHub Pages subpath and `--base-href /<repo>/`. Reword it to say asset URLs stay relative.
- `README.md`: live URL and the list of repository variables.

## One-time manual setup

1. Confirm the GitHub OIDC provider exists in the AWS account (it does for `pill-and-cap`).
2. `cdk bootstrap` in `us-east-1` if it is not already.
3. Add the new subject to the trust policy of the `AWS_ROLE_ARN` role.
4. Add repository variables `HOSTED_ZONE_ID`, `OIDC_PROVIDER_ARN` (optional), plus the existing `AWS_ROLE_ARN` and `AWS_REGION`. Optionally `GH_OWNER_ID` and `GH_REPO_ID`.
5. The `AWS_ROLE_ARN` role needs permission to deploy the new stack through the bootstrap roles in `us-east-1`. Its permissions already allow assuming the CDK roles. Check that the policy is not limited to one region.
6. After the first successful deploy and a check of the live site, set GitHub Pages source to none (or delete the Pages site).
