import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const app = await fs.readFile('src/App.tsx', 'utf8');
const vercel = JSON.parse(await fs.readFile('vercel.json', 'utf8'));

// Every tab and modal that is not needed to render the login screen belongs in its
// own chunk; importing one of these eagerly puts the whole app back in the entry
// bundle (it grew to ~856 kB once, see PR history).
const SPLIT_COMPONENTS = [
  'DashboardView',
  'TransactionsView',
  'SalaryMatrixView',
  'EmployeesView',
  'MembersView',
  'LoansView',
  'FiscalYearsView',
  'UsersView',
  'BankAccountsView',
  'AiAssistantView',
  'VatReportsView',
  'JournalView',
  'GeneralLedgerView',
  'ExportExcelModal',
  'TransactionModal',
  'BackupModal',
  'ChangePasswordModal',
];

test('tab views and modals are code-split through lazyWithRetry', () => {
  for (const name of SPLIT_COMPONENTS) {
    assert.match(
      app,
      new RegExp(`const ${name} = lazyWithRetry\\(\\(\\) => import\\('\\./components/${name}'\\)`),
      `${name} must be lazy-loaded`,
    );
    assert.doesNotMatch(
      app,
      new RegExp(`import \\{ ${name} \\} from`),
      `${name} must not be imported eagerly`,
    );
  }
  // The login screen stays in the entry chunk so the first paint needs no extra fetch.
  assert.match(app, /import \{ AuthScreen \} from '\.\/components\/AuthScreen';/);
});

test('hashed assets are cached immutably', () => {
  const rule = (vercel.headers || []).find((entry) => entry.source === '/assets/(.*)');
  assert.ok(rule, 'vercel.json must set a Cache-Control header for /assets/*');
  const cacheControl = rule.headers.find((header) => header.key.toLowerCase() === 'cache-control');
  assert.ok(cacheControl, 'missing Cache-Control header');
  assert.match(cacheControl.value, /max-age=31536000/);
  assert.match(cacheControl.value, /immutable/);
});
