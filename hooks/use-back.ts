'use client';
import { useEffect, useRef } from 'react';
import { onPopState } from './history';

/**
 * Android geri tuşu ve tarayıcının geri düğmesi önce en üstteki paneli kapatır.
 * Açık panel olduğu sürece geçmişte tek bir "bekçi" kaydı durur.
 */
const stack: { close: () => void }[] = [];
let guarded = false;
let skip = false;
let listening = false;

function guard() {
  if (guarded) return;
  guarded = true;
  window.history.pushState(
    { ...(window.history.state as object | null), rotaPanel: true },
    '',
  );
}
function listen() {
  if (listening) return;
  listening = true;
  onPopState(() => {
    if (skip) {
      skip = false;
      return;
    }
    if (!guarded) return;
    guarded = false;
    stack.at(-1)?.close();
    // Altta başka panel varsa o da geri tuşunu beklesin.
    if (stack.length > 1) guard();
  });
}
function release() {
  // Panel kapanırken hemen yenisi açılabilir; bir tur bekleyip karar ver.
  setTimeout(() => {
    if (stack.length || !guarded) return;
    guarded = false;
    skip = true;
    window.history.back();
  }, 0);
}
/** Panel açıkken gezinme yapılacaksa bekçi kaydını yeni adrese çevir. */
export function takeGuard(): boolean {
  if (!guarded) return false;
  guarded = false;
  return true;
}
export function useBack(open: boolean, onClose: () => void) {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);
  useEffect(() => {
    if (!open) return;
    listen();
    const entry = { close: () => close.current() };
    stack.push(entry);
    guard();
    return () => {
      stack.splice(stack.indexOf(entry), 1);
      release();
    };
  }, [open]);
}
