'use strict';

const billingEngineTests = require('./billing-engine.test');
const apiSmokeTests = require('./api-smoke.test');

async function main() {
  const tests = {
    ...billingEngineTests,
    ...apiSmokeTests,
  };
  let passed = 0;

  for (const [name, run] of Object.entries(tests)) {
    try {
      await run();
      passed += 1;
      console.log(`PASS ${name}`);
    } catch (error) {
      console.error(`FAIL ${name}`);
      console.error(error);
      process.exitCode = 1;
    }
  }

  if (process.exitCode !== 1) {
    console.log(`${passed} tests passed`);
  }
}

main();
