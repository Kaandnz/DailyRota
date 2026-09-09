import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { demoState } from '../lib/core/demo';
import { emptyState, kinds } from '../lib/core/types';
import { validateImport } from '../lib/core/validation';
import { Dashboard } from '../components/dashboard';
import { FinanceView } from '../components/finance-view';
import { PlanView } from '../components/plan-view';
import { HouseView } from '../components/house-view';
import { ProfileView } from '../components/profile-view';
import type { Rota } from '../hooks/use-rota';
import { RecordForm } from '../components/record-form';
const noop = () => {};
function props(state = demoState()) {
  return {
    state,
    busy: false,
    act: async () => true,
    edit: noop,
    navigate: noop,
    ask: noop,
  };
}
void test('demo data satisfies the same import validation as real records', () =>
  assert.doesNotThrow(() => validateImport(demoState())));
for (const state of [demoState(), emptyState()]) {
  void test(`dashboard renders ${state.demo ? 'demo' : 'empty'} working surface`, () => {
    const html = renderToString(createElement(Dashboard, props(state)));
    assert.match(html, /Günün akışı/);
    assert.match(html, /Aylık harcamaların/);
    assert.doesNotMatch(html, /NaN/);
  });
  for (const tab of [
    'overview',
    'transactions',
    'payments',
    'accounts',
    'budgets',
    'debts',
  ])
    void test(`finance ${tab} renders ${state.demo ? 'demo' : 'empty'}`, () => {
      const html = renderToString(
        createElement(FinanceView, { ...props(state), tab, onTab: noop }),
      );
      assert.match(html, /data-slot="tabs"/);
      assert.doesNotMatch(html, /NaN/);
    });
  for (const tab of ['tasks', 'calendar', 'goals', 'habits', 'notes'])
    void test(`plan ${tab} renders ${state.demo ? 'demo' : 'empty'}`, () => {
      const html = renderToString(
        createElement(PlanView, { ...props(state), tab, onTab: noop }),
      );
      assert.match(html, /data-slot="tabs"/);
      assert.doesNotMatch(html, /NaN/);
    });
  for (const tab of [
    'shopping',
    'stock',
    'maintenance',
    'inventory',
    'vehicles',
  ])
    void test(`house ${tab} renders ${state.demo ? 'demo' : 'empty'}`, () => {
      const html = renderToString(
        createElement(HouseView, { ...props(state), tab, onTab: noop }),
      );
      assert.match(html, /data-slot="tabs"/);
      assert.doesNotMatch(html, /NaN/);
    });
}
for (const kind of kinds)
  void test(`form ${kind} initializes`, () => {
    assert.doesNotThrow(() =>
      renderToString(
        createElement(RecordForm, {
          editor: { kind },
          state: demoState(),
          onClose: noop,
          onSave: async () => true,
          busy: false,
        }),
      ),
    );
  });

for (const state of [demoState(), emptyState()])
  for (const tab of ['settings', 'assistant', 'history', 'data'])
    void test(`profile ${tab} renders ${state.demo ? 'demo' : 'empty'}`, () => {
      const rota: Rota = {
        state,
        loading: false,
        error: '',
        busy: false,
        pending: null,
        setPending: noop,
        updatePendingLine: noop,
        reply: '',
        setReply: noop,
        user: { id: 'test', name: '', email: '', anonymous: true },
        refresh: async () => {},
        act: async () => true,
        run: async () => true,
        confirm: async () => {},
        ask: async () => {},
        lastCommand: '',
        account: async () => true,
        logout: async () => {},
      };
      const html = renderToString(
        createElement(ProfileView, { rota, tab, onTab: noop }),
      );
      assert.doesNotMatch(html, /NaN/);
      if (tab === 'settings') {
        assert.match(html, /Hesap oluştur/);
        assert.match(html, /Misafir erişimi/);
      }
    });
