import { normalize } from './date';

const rules: [string, string][] = [
  [
    'Abonelik',
    'spotify|netflix|youtube premium|disney|blutv|exxen|gain|icloud|google one|amazon prime|abonelik|abonman',
  ],
  [
    'Faturalar',
    'fatura|elektrik|doğalgaz|doğal gaz|su parası|internet|turkcell|vodafone|türk telekom|superonline|igdaş|iski|kontör|vergi|mtv',
  ],
  [
    'Yakıt',
    'yakıt|akaryakıt|benzin|motorin|mazot|lpg|shell|opet|petrol ofisi|depo doldur',
  ],
  [
    'Ulaşım',
    'ulaşım|taksi|otobüs|metro|dolmuş|minibüs|istanbulkart|akbil|uçak bileti|uçak|tren|marmaray|vapur|otopark|hgs|ogs|köprü|uber|bitaksi|araba bakımı|araç bakımı|lastik|araç muayenesi|kasko|trafik sigortası|servis',
  ],
  [
    'Sağlık',
    'sağlık|eczane|ilaç|doktor|hastane|dişçi|diş hekimi|muayene|tahlil|gözlük|lens|vitamin|psikolog',
  ],
  [
    'Yemek',
    'öğle yemeği|akşam yemeği|yemeksepeti|getir yemek|yemek|restoran|lokanta|kahvaltı|kahve|cafe|kafe|starbucks|döner|kebap|pizza|hamburger|burger|lahmacun|pide|çorba|tatlı|mcdonalds|yedim|yedik',
  ],
  [
    'Ev',
    'kira|aidat|sünger|deterjan|temizlik|mobilya|koltuk|perde|nevresim|tamir|tesisat|boya|ampul|ikea|koçtaş|bauhaus|çamaşır suyu',
  ],
  [
    'Market',
    'market|migros|bim|a101|şok|carrefour|macrocenter|file|bakkal|manav|kasap|pazar|getir|meyve|sebze|elma|domates|patates|süt|ekmek|peynir|yumurta|yoğurt|kıyma|tavuk|bebek bezi',
  ],
  [
    'Eğlence',
    'eğlence|sinema|konser|tiyatro|oyun|steam|playstation|bilet|tatil|otel|müze|bar|parti',
  ],
  [
    'Giyim',
    'giyim|ayakkabı|pantolon|gömlek|tişört|elbise|mont|kazak|ceket|çorap|kıyafet|zara|lcw|lc waikiki|defacto|koton',
  ],
  ['Eğitim', 'eğitim|kitap|kurs|okul|udemy|defter|kırtasiye|üniversite|ders'],
  ['Spor', 'spor|gym|fitness|pilates|yoga|halı saha'],
];
// Ek alınca yumuşayan son harfler: yemek → yemeğe, kitap → kitaba.
const soften = (word: string) =>
  word.replace(/k$/, '[kg]').replace(/p$/, '[pb]').replace(/ /g, '\\s*');
const patterns = rules.flatMap(([category, words], order) =>
  words.split('|').map((word) => ({
    category,
    word,
    order,
    // Kısa adlar ("bim", "bar", "file") yalnızca tek başına veya ekli geçer.
    pattern: new RegExp(
      `(?<![a-z0-9])${soften(normalize(word))}${
        word.length < 5
          ? '(?=$|[^a-z]|[dt][ae]n?(?![a-z])|y?[aeiu](?![a-z]))'
          : ''
      }`,
    ),
  })),
);

export interface SpendingMatch {
  category: string;
  /** Eşleşen sözün yalın hâli: "markete" → "market". */
  word: string;
}
export function spendingMatch(text: string): SpendingMatch | undefined {
  const plain = normalize(text);
  const found = patterns.find(({ pattern }) => pattern.test(plain));
  return found && { category: found.category, word: found.word };
}
/** Gider adından kategori; tanınmayan metinde `undefined`. */
export const spendingCategory = (text: string): string | undefined =>
  spendingMatch(text)?.category;

const plans: [string, RegExp][] = [
  [
    'Sağlık',
    /\b(?:disci|dis hekim|doktor|hastane|muayene|tahlil|ilac|asi|mr\b|kontrol)/,
  ],
  ['Ulaşım', /\b(?:araba|arac|servis|lastik|kasko|ucus|ucak|bilet)/],
  [
    'Ev',
    /\b(?:temizl|temizle|supur|camasir|bulasik|utu|cop|evi?\b|eve\b|musluk|tesisat|boya)/,
  ],
  [
    'Aile',
    /\b(?:anne|baba|kardes|abla|abi|dede|nine|anneanne|babaanne|kizim|oglum)/,
  ],
  [
    'İş',
    /\b(?:toplanti|rapor|sunum|ofis|musteri|mudur|proje|mulakat|is gorusmesi)/,
  ],
];
/** Görev ve randevular için kategori. */
export const planCategory = (text: string): string =>
  plans.find(([, pattern]) => pattern.test(normalize(text)))?.[0] || 'Kişisel';
