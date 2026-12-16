import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { App } from 'aws-cdk-lib/core';
import { ChineseWordsApiStack } from '../lib/api-stack';
import { ChineseWordsSiteStack } from '../lib/site-stack';
import { ChineseWordsStatefulStack } from '../lib/stateful-stack';

test('cdk synth succeeds for all stacks', () => {
  const outdir = fs.mkdtempSync(path.join(os.tmpdir(), 'cdk-synth-'));
  const app = new App({ outdir });
  const stateful = new ChineseWordsStatefulStack(app, 'ChineseWordsStatefulStack');
  new ChineseWordsApiStack(app, 'ChineseWordsApiStack', {
    table: stateful.table,
    userPool: stateful.userPool,
    userPoolClient: stateful.userPoolClient,
  });
  new ChineseWordsSiteStack(app, 'ChineseWordsSiteStack', {
    env: { region: 'us-east-1' },
    domainName: 'chinese.example.test',
    hostedZoneId: 'ZTESTZONE',
    hostedZoneName: 'example.test',
    apiRegion: 'us-west-2',
    githubOwner: 'owner',
    githubRepo: 'repo',
  });
  const assembly = app.synth();
  expect(assembly.stacks.map((s) => s.stackName).sort()).toEqual([
    'ChineseWordsApiStack',
    'ChineseWordsSiteStack',
    'ChineseWordsStatefulStack',
  ]);
  for (const stack of assembly.stacks) {
    expect(Object.keys(stack.template.Resources).length).toBeGreaterThan(0);
  }
});
