import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { backScript } from '../hooks/history';

void test('geri tuşu çatıya ulaşmaz, uygulamanın kendi olayına döner', () => {
  // Tarayıcıdaki pencere gibi: dinleyiciler kayıt sırasıyla çalışır.
  const page = new EventTarget();
  const seen: string[] = [];
  runInNewContext(backScript, {
    addEventListener: page.addEventListener.bind(page),
    dispatchEvent: page.dispatchEvent.bind(page),
    Event,
  });
  page.addEventListener('popstate', () => seen.push('çatı'));
  page.addEventListener('rota-geri', () => seen.push('uygulama'));
  page.dispatchEvent(new Event('popstate'));
  assert.deepEqual(seen, ['uygulama']);
});

void test('geri tuşu betiği sayfanın başında durur', () => {
  const layout = readFileSync('app/layout.tsx', 'utf8');
  const head = layout.slice(
    layout.indexOf('<head>'),
    layout.indexOf('</head>'),
  );
  assert.match(head, /__html: backScript/);
});
