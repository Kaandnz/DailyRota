import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { demoState } from '../lib/core/demo';
import { emptyState, kinds } from '../lib/core/types';
import { validateImport } from '../lib/core/validation';
import { Home } from '../components/home';
import { Finance } from '../components/finance';
import { Plan } from '../components/plan';
import { House } from '../components/house';
import { Profile } from '../components/profile';
import { RecordFields } from '../components/record-sheet';
import { createDraft } from '../lib/core/draft';
import { pageTabs } from '../hooks/use-route';
import type { Rota } from '../hooks/use-rota';

const noop = () => {};
const props = (state = demoState()) => ({
  state,
  act: () => true,
  edit: noop,
  navigate: noop,
});
const clean = (html: string) => {
  assert.doesNotMatch(html, /NaN|undefined|\[object|Infinity|Invalid Date/);
  return html;
};
void test('örnek veri gerçek kayıtlarla aynı doğrulamadan geçer', () =>
  assert.doesNotThrow(() => validateImport(demoState())));

for (const state of [demoState(), emptyState()]) {
  const name = state.demo ? 'örnek' : 'boş';
  void test(`ana ekran (${name})`, () => {
    const html = clean(
      renderToString(
        createElement(Home, {
          ...props(state),
          now: new Date(),
          avatar: null,
          onSearch: noop,
        }),
      ),
    );
    assert.match(html, /Bugünün rotası/);
  });
  for (const [page, View] of [
    ['finance', Finance],
    ['plan', Plan],
    ['house', House],
  ] as const)
    for (const [tab] of pageTabs[page])
      void test(`${page}/${tab} (${name})`, () => {
        const html = clean(
          renderToString(createElement(View, { ...props(state), tab })),
        );
        assert.ok(html.length > 40, 'ekran boş kalmasın');
      });
  for (const [tab] of pageTabs.profile)
    void test(`profile/${tab} (${name})`, () => {
      const rota: Rota = {
        state,
        ready: true,
        user: { id: 'cihaz', name: '', email: '', anonymous: true },
        sync: 'local',
        syncError: '',
        signedOut: false,
        busy: false,
        pending: null,
        messages: [],
        act: () => true,
        undo: () => true,
        replaceAll: () => true,
        ask: async () => {},
        post: noop,
        confirm: () => true,
        cancelPending: noop,
        correctLine: noop,
        account: async () => {},
        logout: async () => true,
        retrySync: noop,
        clearMessages: noop,
      };
      const html = clean(renderToString(createElement(Profile, { rota, tab })));
      if (tab === 'settings') assert.match(html, /Hesap aç/);
    });
}
for (const kind of kinds)
  void test(`form ${kind}: yeni ve düzenleme`, () => {
    const state = demoState();
    const existing = state.items.find((i) => i.kind === kind);
    for (const [item, editing] of [
      [{}, false],
      [existing || {}, !!existing],
    ] as const)
      clean(
        renderToString(
          createElement(RecordFields, {
            draft: createDraft(kind, item, editing),
            set: noop,
            state,
            editing,
          }),
        ),
      );
  });
