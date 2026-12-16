#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib/core';
import { ChineseWordsApiStack } from '../lib/api-stack';
import { optional, required } from '../lib/config';
import { ChineseWordsSiteStack } from '../lib/site-stack';
import { ChineseWordsStatefulStack } from '../lib/stateful-stack';

const app = new cdk.App();

const env = {
  account: process.env.CDK_DEFAULT_ACCOUNT,
  region: process.env.CDK_DEFAULT_REGION,
};

export const stateful = new ChineseWordsStatefulStack(app, 'ChineseWordsStatefulStack', { env });

// Resources are passed as props, not through Fn::ImportValue.
new ChineseWordsApiStack(app, 'ChineseWordsApiStack', {
  env,
  table: stateful.table,
  userPool: stateful.userPool,
  userPoolClient: stateful.userPoolClient,
});

// CloudFront certificates must be in us-east-1. The account comes from the AWS credentials in use
// (CDK_DEFAULT_ACCOUNT, set by the CDK CLI), so it is not stored in the repo.
new ChineseWordsSiteStack(app, 'ChineseWordsSiteStack', {
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: 'us-east-1' },
  terminationProtection: true,
  domainName: 'chinese.anthonyjamespearson.com',
  hostedZoneId: required('HOSTED_ZONE_ID'),
  hostedZoneName: 'anthonyjamespearson.com',
  apiRegion: required('AWS_REGION', process.env.AWS_REGION || process.env.CDK_DEFAULT_REGION),
  githubOwner: 'ajgoldenwings',
  githubRepo: 'Chinese-Words-I-Know',
  githubOwnerId: optional('GH_OWNER_ID'),
  githubRepoId: optional('GH_REPO_ID'),
  oidcProviderArn: optional('OIDC_PROVIDER_ARN'),
});
