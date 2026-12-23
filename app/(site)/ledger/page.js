'use client';

import AppShell from '../../components/AppShell.js';
import LedgerScreen from '../../components/ledger/LedgerScreen.js';

export default function LedgerPage() {
  return (
    <AppShell>
      <LedgerScreen />
    </AppShell>
  );
}
