import * as cdk from 'aws-cdk-lib/core';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { optional, required } from '../lib/config';
import { ChineseWordsSiteStack, contentSecurityPolicy } from '../lib/site-stack';

function build(extra: Partial<ConstructorParameters<typeof ChineseWordsSiteStack>[2]> = {}) {
  const app = new cdk.App();
  const stack = new ChineseWordsSiteStack(app, 'Site', {
    env: { account: '111111111111', region: 'us-east-1' },
    domainName: 'chinese.example.test',
    hostedZoneId: 'ZTESTZONE',
    hostedZoneName: 'example.test',
    apiRegion: 'us-west-2',
    githubOwner: 'owner',
    githubRepo: 'repo',
    ...extra,
  });
  return Template.fromStack(stack);
}

describe('ChineseWordsSiteStack', () => {
  const template = build();

  test('bucket is private, encrypted, SSL-only and retained', () => {
    template.hasResource('AWS::S3::Bucket', {
      DeletionPolicy: 'Retain',
      Properties: {
        PublicAccessBlockConfiguration: {
          BlockPublicAcls: true,
          BlockPublicPolicy: true,
          IgnorePublicAcls: true,
          RestrictPublicBuckets: true,
        },
        VersioningConfiguration: { Status: 'Enabled' },
      },
    });
    template.hasResourceProperties('AWS::S3::BucketPolicy', {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({ Effect: 'Deny', Condition: { Bool: { 'aws:SecureTransport': 'false' } } }),
        ]),
      },
    });
  });

  test('distribution serves the domain over HTTPS and falls back to index.html', () => {
    template.hasResourceProperties('AWS::CloudFront::Distribution', {
      DistributionConfig: Match.objectLike({
        Aliases: ['chinese.example.test'],
        DefaultRootObject: 'index.html',
        DefaultCacheBehavior: Match.objectLike({ ViewerProtocolPolicy: 'redirect-to-https' }),
        CustomErrorResponses: [
          Match.objectLike({ ErrorCode: 403, ResponseCode: 404, ResponsePagePath: '/index.html' }),
          Match.objectLike({ ErrorCode: 404, ResponseCode: 404, ResponsePagePath: '/index.html' }),
        ],
      }),
    });
  });

  test('DNS has A and AAAA alias records for the domain', () => {
    for (const Type of ['A', 'AAAA']) {
      template.hasResourceProperties('AWS::Route53::RecordSet', { Type, Name: 'chinese.example.test.' });
    }
  });

  test('security headers include HSTS, frame deny and the CSP', () => {
    template.hasResourceProperties('AWS::CloudFront::ResponseHeadersPolicy', {
      ResponseHeadersPolicyConfig: Match.objectLike({
        SecurityHeadersConfig: Match.objectLike({
          StrictTransportSecurity: Match.objectLike({ Override: true }),
          FrameOptions: { FrameOption: 'DENY', Override: true },
          ContentSecurityPolicy: { ContentSecurityPolicy: contentSecurityPolicy('us-west-2'), Override: true },
        }),
      }),
    });
  });

  test('CSP allows the API and Cognito hosts of the API region', () => {
    const csp = contentSecurityPolicy('us-west-2');
    expect(csp).toContain('https://*.execute-api.us-west-2.amazonaws.com');
    expect(csp).toContain('https://cognito-idp.us-west-2.amazonaws.com');
    expect(csp).toContain("media-src 'self'");
  });

  test('deploy role trusts only the main branch of this repo', () => {
    template.hasResourceProperties('AWS::IAM::Role', {
      AssumeRolePolicyDocument: {
        Statement: [
          Match.objectLike({
            Action: 'sts:AssumeRoleWithWebIdentity',
            Condition: {
              StringEquals: {
                'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
                'token.actions.githubusercontent.com:sub': ['repo:owner/repo:ref:refs/heads/main'],
              },
            },
          }),
        ],
      },
    });
  });

  test('immutable-subject ids add a second trusted subject', () => {
    const t = build({ githubOwnerId: '1', githubRepoId: '2' });
    t.hasResourceProperties('AWS::IAM::Role', {
      AssumeRolePolicyDocument: {
        Statement: [
          Match.objectLike({
            Condition: {
              StringEquals: Match.objectLike({
                'token.actions.githubusercontent.com:sub': [
                  'repo:owner/repo:ref:refs/heads/main',
                  'repo:owner@1/repo@2:ref:refs/heads/main',
                ],
              }),
            },
          }),
        ],
      },
    });
  });

  test('OIDC provider ARN defaults to the deploying account and can be overridden', () => {
    const json = JSON.stringify(template.toJSON());
    expect(json).toContain(':iam::111111111111:oidc-provider/token.actions.githubusercontent.com');
    const override = 'arn:aws:iam::222222222222:oidc-provider/example';
    expect(JSON.stringify(build({ oidcProviderArn: override }).toJSON())).toContain(override);
  });

  test('deploy role policy covers only the bucket and the one distribution', () => {
    const policies = template.findResources('AWS::IAM::Policy');
    const statements = Object.values(policies).flatMap(
      (p: any) => p.Properties.PolicyDocument.Statement as { Action: string | string[]; Resource: unknown }[],
    );
    const actions = statements.flatMap((s) => (Array.isArray(s.Action) ? s.Action : [s.Action]));
    expect(actions).toEqual(
      expect.arrayContaining([
        's3:ListBucket',
        's3:PutObject',
        's3:DeleteObject',
        's3:GetObject',
        'cloudfront:CreateInvalidation',
        'cloudfront:GetInvalidation',
      ]),
    );
    expect(JSON.stringify(statements)).not.toContain('"*"');
  });

  test('exports the outputs the deploy workflow reads', () => {
    expect(Object.keys(template.toJSON().Outputs)).toEqual(
      expect.arrayContaining(['SiteUrl', 'BucketName', 'DistributionId', 'DeployRoleArn']),
    );
  });

  test('contains no literal account id or hosted zone id from the real account', () => {
    expect(JSON.stringify(build({ env: undefined, hostedZoneId: 'ZTESTZONE' }).toJSON())).not.toMatch(/\b\d{12}\b/);
  });
});

describe('configuration helpers', () => {
  test('required throws a message that names the variable', () => {
    expect(() => required('HOSTED_ZONE_ID', undefined)).toThrow('Missing HOSTED_ZONE_ID. See infra/.env.example.');
    expect(() => required('HOSTED_ZONE_ID', '')).toThrow('Missing HOSTED_ZONE_ID');
    expect(required('HOSTED_ZONE_ID', 'Z1')).toBe('Z1');
  });

  test('optional treats an empty variable as unset', () => {
    process.env.TEST_OPTIONAL = '';
    expect(optional('TEST_OPTIONAL')).toBeUndefined();
    process.env.TEST_OPTIONAL = 'x';
    expect(optional('TEST_OPTIONAL')).toBe('x');
    delete process.env.TEST_OPTIONAL;
  });
});
