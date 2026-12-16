# Requirements: Custom Domain Deploy
← [Design](design.md) · [Tasks](tasks.md)

Move the web app from GitHub Pages to `https://chinese.anthonyjamespearson.com`, served from S3 and CloudFront, and deploy it from GitHub Actions. The pattern is the `infra/` folder and workflows of the `pill-and-cap` repo. This spec extends the main spec in `../chinese-words-i-know/` and changes its hosting decision (GitHub Pages) and its CI/CD pipeline.

## Requirements

1. **Site hosting.** The app is served over HTTPS at `https://chinese.anthonyjamespearson.com` from a private S3 bucket behind CloudFront. The bucket is not publicly readable, and HTTP requests redirect to HTTPS.
2. **DNS and certificate.** An ACM certificate (DNS-validated) and Route 53 A and AAAA alias records for the domain are created by CDK in the existing `anthonyjamespearson.com` hosted zone.
3. **Deploy on merge.** A push to `main` tests, builds, deploys infrastructure, uploads the site, invalidates CloudFront, and checks the site responds. A failed test or build deploys nothing.
4. **Checks on pull requests.** A pull request, and a push to any other branch, runs the app tests, the infra tests, the production build, and `cdk synth`. It never deploys and never needs AWS credentials.
5. **Manual re-run.** The deploy workflow can be started by hand without a new commit.
6. **No long-lived AWS keys.** GitHub authenticates to AWS with OIDC. The role that uploads the site can only write to the site bucket and invalidate the site distribution, and only for runs on `main` of this repository.
7. **Account details kept out of the repository.** The AWS account ID, hosted zone ID, and OIDC provider ARN are not written in source, config, workflow, or doc files. They come from GitHub repository variables in CI and from a git-ignored `infra/.env.local` locally. A missing required value fails with a message naming the variable.
8. **Works at the domain root.** The build uses base href `/`, and the asset, routing, and service worker rules of the main spec still hold (relative `assets/...` URLs, hash routing, offline support).
9. **Sync keeps working.** The progress API accepts requests from the new origin. Sign-in and sync work on the live site.
10. **Safe caching.** Hashed build files are cached for a year. `index.html`, the service worker files, `ngsw.json`, and the manifest are revalidated on every load, so a deploy reaches users on their next visit.
11. **Security headers.** CloudFront adds HSTS, `X-Content-Type-Options`, `X-Frame-Options: DENY`, a referrer policy, and a Content Security Policy that still lets the app load its audio, images, service worker, and call the API and Cognito.
12. **Pages retired.** The GitHub Pages deploy steps, the `github-pages` environment, and the Pages CORS origin are removed, and the main spec docs are updated to match.

## Out of scope

- Preview deploys per pull request.
- A staging environment.
- Moving audio and images to a separate bucket (see [Asset Hosting](../chinese-words-i-know/content/asset-hosting.md)).
- Redirecting the old `github.io` URL. GitHub Pages cannot redirect to another domain, so disable it after the cutover.
