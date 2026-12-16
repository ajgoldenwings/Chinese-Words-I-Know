# CI/CD Pipeline
← [Design](../design.md)

The web app is hosted at `https://chinese.anthonyjamespearson.com` (S3 + CloudFront). The hosting design, the roles, and the one-time setup are in [Custom Domain Deploy](../../custom-domain-deploy/design.md). This page describes the pipeline.

## Workflows

- **`.github/workflows/ci.yml`** runs on every pull request and every push to a branch other than `main`. It installs dependencies, runs the app tests (Vitest) and infra tests (Jest), builds the app, and runs `cdk synth --strict`. It never deploys and uses no AWS credentials.
- **`.github/workflows/deploy.yml`** runs on a push to `main`, or by hand (`workflow_dispatch`) to re-run a deploy without a new commit. It first calls `ci.yml`, then deploys.

A `concurrency` group keeps two deploys from running at once.

## Deploy steps

```
push to main
     │
     ▼
ci.yml: tests, build, cdk synth
     │
     ▼
1. Authenticate to AWS (OIDC, AWS_ROLE_ARN)
2. cdk deploy --all  ──► cdk-outputs.json
3. Write environment.generated.ts from the outputs (BUILD_NUMBER = github.run_number)
4. ng build --configuration production,cloud --base-href /
5. Authenticate again with the DeployRoleArn output (OIDC, site deploy role)
6. s3 sync hashed files (immutable), then everything else (no-cache, --delete)
7. CloudFront invalidation /*, wait for completion
8. curl the site
```

The CDK deploy runs before the Angular build because the app needs the API URL and Cognito IDs from the stack outputs.

## Failure behavior

- If a test, the build, or `cdk synth` fails, nothing is deployed
- If the CDK deploy fails, the app is not built or uploaded
- Each step's output is in the GitHub Actions log. Re-run a failed deploy from the Actions tab

## Repository variables

Set in **Settings → Secrets and variables → Actions → Variables**. None of them is written in the repository.

| Variable | Required | Purpose |
|---|---|---|
| `AWS_ROLE_ARN` | yes | Role the workflow assumes to run `cdk deploy` (it assumes the CDK bootstrap roles) |
| `AWS_REGION` | yes | Region of the stateful and API stacks |
| `HOSTED_ZONE_ID` | yes | Route 53 hosted zone of `anthonyjamespearson.com` |
| `OIDC_PROVIDER_ARN` | no | Only if the account's GitHub OIDC provider is not the standard one |
| `GH_OWNER_ID`, `GH_REPO_ID` | no | Numeric ids, for repositories that use immutable OIDC subjects (names cannot start with `GITHUB_`) |

The AWS account ID is not a variable: the CDK reads it from the credentials in use. Variables are not secrets, so a public repository's Actions log can still show them.

Locally, copy `infra/.env.example` to `infra/.env.local` (git-ignored).

## AWS authentication (OIDC)

No long-lived AWS keys are stored in GitHub.

- Workflow permissions: `contents: read` and `id-token: write` on the deploy job only
- `AWS_ROLE_ARN` is limited to this repository's `main` branch (subject `repo:<owner>/<repo>:ref:refs/heads/main`) and only allows assuming the CDK bootstrap roles
- The site deploy role is created by `ChineseWordsSiteStack`. It trusts the same subject and can only write to the site bucket and invalidate the site distribution

## Future evolution

- Add a staging environment that deploys on pull request and tears down on merge
- Add `cdk diff` as a PR check before merge to main
- Add path filters so documentation-only changes skip the CDK deploy
