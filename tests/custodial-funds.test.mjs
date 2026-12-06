import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {build} from 'esbuild';
import {pathToFileURL} from 'node:url';

let metrics,categories,initialData,cashFlow,accounting;
const files=['tests/.tmp-custodial-metrics.mjs','tests/.tmp-custodial-categories.mjs','tests/.tmp-custodial-data.mjs','tests/.tmp-custodial-cash.mjs','tests/.tmp-custodial-accounting.mjs'];

before(async()=>{
  const entries=['src/utils/financialMetrics.ts','src/utils/transactionCategories.ts','src/data/initialData.ts','src/utils/cashFlow.ts','src/utils/accounting.ts'];
  for(const[i,p]of entries.entries()){
    const r=await build({entryPoints:[p],bundle:true,format:'esm',platform:'node',packages:'external',write:false});
    await fs.writeFile(files[i],r.outputFiles[0].text);
  }
  [metrics,categories,initialData,cashFlow,accounting]=await Promise.all(files.map(p=>import(pathToFileURL(process.cwd()+'/'+p))));
});
after(async()=>{for(const p of files)await fs.unlink(p).catch(()=>{});});

const tx=(id,type,category,amount,extra={})=>({id,type,category,amount,year:1405,month:1,day:1,dateString:'1405/01/01',title:id,...extra});

test('built-in custodial categories are flagged and merged into saved lists',()=>{
  for(const id of ['custodial_receipt','custodial_settlement','staff_loan_grant','staff_loan_repayment']){
    const found=initialData.INITIAL_CUSTOM_CATEGORIES.find(c=>c.id===id);
    assert.ok(found,`missing built-in ${id}`);
    assert.equal(found.excludeFromTotals,true);
    assert.ok(metrics.isPassThroughCategoryId(id));
  }
  const saved=[{id:'my_custom',type:'expense',label:'دسته من',isCustom:true}];
  const merged=categories.resolveTransactionCategories(saved);
  assert.equal(merged[0].id,'my_custom','saved categories keep priority');
  for(const id of ['custodial_receipt','custodial_settlement','staff_loan_grant','staff_loan_repayment'])
    assert.ok(merged.some(c=>c.id===id),`${id} must be appended to an old saved list`);
});

test('pass-through money never enters income, expense, net or operating totals',()=>{
  const rows=[
    tx('sale','income','sale_basina',1000),
    tx('salary','expense','salary',400),
    tx('patient','income','custodial_receipt',5000),
    tx('doctor','expense','custodial_settlement',4500),
    tx('loan','expense','staff_loan_grant',2000),
    tx('repay','income','staff_loan_repayment',500),
  ];
  const s=metrics.financialSummary(rows);
  assert.equal(s.cashIncome,1000);
  assert.equal(s.cashExpense,400);
  assert.equal(s.cashNet,600);
  assert.equal(s.operatingIncome,1000);
  assert.equal(s.operatingExpense,400);
  assert.equal(s.operatingResult,600);
  assert.equal(s.passThroughIncome,5500);
  assert.equal(s.passThroughExpense,6500);
  assert.equal(s.passThroughNet,-1000);
});

test('operating detection treats custodial rows as non-operating',()=>{
  assert.equal(metrics.isOperatingTransaction(tx('a','income','sale_basina',1)),true);
  assert.equal(metrics.isOperatingTransaction(tx('b','income','custodial_receipt',1)),false);
  assert.equal(metrics.isOperatingTransaction(tx('c','expense','custodial_settlement',1)),false);
  assert.equal(metrics.isOperatingTransaction(tx('d','expense','staff_loan_grant',1)),false);
  assert.equal(metrics.isOperatingTransaction(tx('e','income','staff_loan_repayment',1)),false);
});

test('cash-flow baseline ignores custodial money instead of turning it into recurring income',()=>{
  const rows=[
    tx('op1','income','sale_basina',300,{month:1}),
    tx('op2','income','sale_basina',300,{month:2}),
    tx('op3','income','sale_basina',300,{month:3}),
    tx('cust1','income','custodial_receipt',9000,{month:1}),
    tx('cust2','expense','custodial_settlement',8000,{month:2}),
  ];
  const baseline=cashFlow.completedMonthBaseline(rows,1405,{year:1405,month:4});
  assert.equal(baseline.months,3);
  assert.equal(baseline.income,300,'only the 900 operating income should be averaged');
  assert.equal(baseline.other,0,'custodial settlement must not become a recurring expense');
});

test('journal entries route custodial money to liability or receivable accounts, never revenue or expense',()=>{
  const receipt=accounting.generateJournalEntries([tx('r','income','custodial_receipt',5000)],1405)[0];
  assert.deepEqual(receipt.lines.map(l=>[l.accountCode,l.debit,l.credit]),[['1102',5000,0],['2101',0,5000]]);
  const settlement=accounting.generateJournalEntries([tx('s','expense','custodial_settlement',4500)],1405)[0];
  assert.deepEqual(settlement.lines.map(l=>[l.accountCode,l.debit,l.credit]),[['2101',4500,0],['1102',0,4500]]);
  const grant=accounting.generateJournalEntries([tx('g','expense','staff_loan_grant',2000)],1405)[0];
  assert.deepEqual(grant.lines.map(l=>[l.accountCode,l.debit,l.credit]),[['1103',2000,0],['1102',0,2000]]);
  const repayment=accounting.generateJournalEntries([tx('p','income','staff_loan_repayment',500)],1405)[0];
  assert.deepEqual(repayment.lines.map(l=>[l.accountCode,l.debit,l.credit]),[['1102',500,0],['1103',0,500]]);
  for(const entry of [receipt,settlement,grant,repayment]){
    for(const line of entry.lines){
      assert.ok(!line.accountCode.startsWith('4')&&!line.accountCode.startsWith('5'),'custodial money must not hit revenue/expense accounts');
    }
  }
});
