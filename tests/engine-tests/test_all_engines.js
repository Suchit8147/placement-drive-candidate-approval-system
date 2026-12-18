const osppTests = require('../unit/engine1_ospp.test');
const dsaTests = require('../unit/engine2_dsa.test');
const webTechTests = require('../unit/engine3_webtech.test');
const dbmsSimTests = require('../unit/engine4_dbms_inmem.test');
const dbmsMysqlTests = require('../integration/engine4_dbms_mysql.test');

async function testEverything() {
  const start = Date.now();
  console.log('=====================================================================');
  console.log('  RUNNING COMPREHENSIVE 4-ENGINE TEST SUITE');
  console.log('=====================================================================');

  const allResults = [
    ...osppTests.runTests(),
    ...dsaTests.runTests(),
    ...(await webTechTests.runTests()),
    ...(await dbmsSimTests.runTests()),
    ...(await dbmsMysqlTests.runIntegrationTests())
  ];

  const grouped = {};
  for (const r of allResults) {
    if (!grouped[r.engine]) grouped[r.engine] = [];
    grouped[r.engine].push(r);
  }

  for (const [engine, items] of Object.entries(grouped)) {
    console.log(`\n--- ${engine} ---`);
    for (const item of items) {
      const icon = item.status === 'PASS' ? '✓' : item.status === 'SKIPPED' ? '○' : '✗';
      console.log(`${icon} [${item.id}] ${item.scenario} -> ${item.status} (${item.detail})`);
    }
  }

  const passed = allResults.filter(r => r.status === 'PASS').length;
  const failed = allResults.filter(r => r.status === 'FAIL').length;
  const skipped = allResults.filter(r => r.status === 'SKIPPED').length;
  const elapsed = Date.now() - start;

  console.log('\n=====================================================================');
  console.log(`  SUMMARY: ${passed} PASSED, ${failed} FAILED, ${skipped} SKIPPED (${elapsed}ms)`);
  console.log('=====================================================================');

  if (failed > 0) {
    process.exit(1);
  }
  process.exit(0);
}

testEverything();
