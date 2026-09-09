export const kinds = [
  'expense',
  'income',
  'transfer',
  'account',
  'budget',
  'task',
  'event',
  'shopping',
  'stock',
  'bill',
  'subscription',
  'debt',
  'goal',
  'habit',
  'inventory',
  'vehicle',
  'note',
] as const;
export type Kind = (typeof kinds)[number];
export type Repeat = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly';
export type Priority = 'low' | 'normal' | 'high';
export interface PurchaseLine {
  id?: string;
  title: string;
  amount: number;
  category?: string;
  quantity?: number;
  unit?: string;
}
export interface Item {
  id: string;
  kind: Kind;
  title: string;
  createdAt: string;
  notes?: string;
  category?: string;
  date?: string;
  time?: string;
  amount?: number;
  accountId?: string;
  toAccountId?: string;
  referenceId?: string;
  balance?: number;
  priority?: Priority;
  repeat?: Repeat;
  done?: boolean;
  completedAt?: string;
  quantity?: number;
  unit?: string;
  price?: number;
  status?: string;
  target?: number;
  current?: number;
  paidDates?: string[];
  completedDates?: string[];
  subtasks?: { id: string; title: string; done: boolean }[];
  reminder?: number;
  mileage?: number;
  vehicleId?: string;
  endDate?: string;
  url?: string;
  installmentCount?: number;
  paidCount?: number;
  anchorDay?: number;
  purchaseLines?: PurchaseLine[];
}
export interface CustomApiEntry {
  id: string;
  name: string;
  endpoint: string;
  apiKey: string;
  model: string;
  enabled?: boolean;
}
export interface Settings {
  name: string;
  monthlyBudget: number;
  voiceReply: boolean;
  morningBriefing: boolean;
  notifications: boolean;
  aiProvider: 'rules' | 'ollama' | 'gemini' | 'custom_chain' | 'cloud_proxy';
  customApiChain: CustomApiEntry[];
  model: string;
  endpoint: string;
  sttProvider: 'browser' | 'whisper';
  sttEndpoint: string;
}
export type ItemChanges = { [K in keyof Item]?: Item[K] | null };
export type Operation =
  | { type: 'create'; item: Partial<Item> & { kind: Kind; title: string } }
  | { type: 'update'; id: string; changes: ItemChanges }
  | { type: 'delete'; id: string }
  | { type: 'complete'; id: string }
  | { type: 'pay'; id: string; accountId?: string }
  | { type: 'contribute'; id: string; amount: number }
  | { type: 'settings'; changes: Partial<Settings> };
export interface UndoPatch {
  id: string;
  before: Item | null;
}
export interface Activity {
  id: string;
  at: string;
  source: 'manual' | 'assistant';
  summary: string;
  patches: UndoPatch[];
  settingsBefore?: Settings;
  undone?: boolean;
}
export interface State {
  schemaVersion: 1;
  version: number;
  items: Item[];
  settings: Settings;
  history: Activity[];
  demo: boolean;
}
export interface Context {
  lastId?: string;
  lastProduct?: string;
  topic?: string;
}
export interface DraftDetails {
  kind: 'purchase' | 'generic' | 'financial_setup';
  status?: 'ready' | 'needs_clarification';
  totalAmount?: number;
  lines?: PurchaseLine[];
  unallocatedAmount?: number;
  unallocatedCategory?: string;
  shoppingItems?: { title: string; action: 'complete' | 'create'; matchedId?: string }[];
  stockItems?: { title: string; action: 'update' | 'create'; quantity?: number; note?: string; matchedId?: string }[];
  accounts?: { title: string; balance: number; action: 'create' | 'update' }[];
  debts?: { title: string; amount: number; action: 'create' | 'update' }[];
  bills?: { title: string; amount: number; action: 'create' | 'update' }[];
  incomes?: { title: string; amount?: number; date?: string }[];
}
export interface Plan {
  reply: string;
  operations: Operation[];
  context: Context;
  recognized: boolean;
  draftDetails?: DraftDetails;
}
export const labels: Record<Kind, string> = {
  expense: 'Gider',
  income: 'Gelir',
  transfer: 'Transfer',
  account: 'Hesap',
  budget: 'Kategori bütçesi',
  task: 'Görev',
  event: 'Randevu / özel gün',
  shopping: 'Alışveriş ürünü',
  stock: 'Ev stoğu',
  bill: 'Fatura / taksit',
  subscription: 'Abonelik',
  debt: 'Borç / alacak',
  goal: 'Hedef',
  habit: 'Alışkanlık',
  inventory: 'Envanter / garanti',
  vehicle: 'Araç',
  note: 'Not',
};
export const categories = [
  'Market',
  'Yemek',
  'Ulaşım',
  'Yakıt',
  'Ev',
  'Faturalar',
  'Abonelik',
  'Sağlık',
  'Eğlence',
  'Giyim',
  'Eğitim',
  'Spor',
  'Maaş',
  'Diğer',
];
export function emptyState(): State {
  return {
    schemaVersion: 1,
    version: 0,
    items: [],
    settings: {
      name: '',
      monthlyBudget: 0,
      voiceReply: false,
      morningBriefing: true,
      notifications: false,
      aiProvider: 'rules',
      customApiChain: [],
      model: 'qwen3:8b',
      endpoint: 'http://localhost:11434',
      sttProvider: 'browser',
      sttEndpoint: 'http://localhost:8080/inference',
    },
    history: [],
    demo: false,
  };
}
