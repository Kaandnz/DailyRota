import type {
  Context,
  DraftDetails,
  Item,
  Operation,
  Plan,
  State,
} from '../core/types';
import type { Phrase } from '../core/phrase';
import { relativeDay } from '../core/insights';

/** Tek bir komutun yorumlanması için gereken her şey. */
export interface Scene {
  /** Yazıldığı gibi. */
  raw: string;
  /** Tutarları rakama çevrilmiş metin; kurallar kopyasını tüketir. */
  phrase: Phrase;
  /** `phrase.plain`: küçük harf, Türkçe işaretsiz. */
  s: string;
  state: State;
  items: Item[];
  context: Context;
  base: string;
  now?: Date;
}
export type Rule = (scene: Scene) => Plan | undefined;

export const reply = (
  scene: Scene,
  text: string,
  operations: Operation[] = [],
  context: Context = {},
  draftDetails?: DraftDetails,
): Plan => ({
  reply: text,
  operations,
  context: { ...scene.context, ...context },
  recognized: true,
  ...(draftDetails ? { draftDetails } : {}),
});
/** Anlaşıldı ama eksik bilgi var ya da hiç anlaşılmadı. */
export const unsure = (scene: Scene, text: string): Plan => ({
  ...reply(scene, text),
  recognized: false,
});

/** Cümle içinde: "bugün", "yarın 15:00", "14 Mart". */
export const dayText = (date: string | undefined, base: string, time = '') => {
  const day = relativeDay(date, base);
  return (
    (/\d/.test(day) ? day : day.toLocaleLowerCase('tr-TR')) +
    (time ? ` ${time}` : '')
  );
};
