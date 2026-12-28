import { invoke } from "@tauri-apps/api/core";

export type Phase =
  | "idle"
  | "wake"
  | "recording"
  | "connecting"
  | "listening"
  | "thinking"
  | "speaking";

export interface VoiceAccount {
  id: string;
  provider: string;
  hint: string;
}

export interface AuthStatus {
  hasKey: boolean;
  keyHint: string | null;
  securityLevel: string | null;
  accounts: VoiceAccount[];
}

export interface PermissionStatus {
  microphone: string;
  notifications: string;
  calendar?: string;
  contacts?: string;
}

export type PreferredChannel = "" | "call" | "sms" | "whatsapp" | "signal" | "email";

export interface PersonHandles {
  phone: string;
  email: string;
  whatsapp: string;
  signal: string;
}

export interface PersonReminder {
  id: string;
  label: "birthday" | "anniversary" | "custom" | string;
  title: string;
  /** MM-DD, or YYYY-MM-DD when it happens once. */
  date: string;
  recurrence: "yearly" | "once" | string;
  leadDays: number;
  time: string;
  enabled: boolean;
}

export interface Person {
  id: string;
  androidContactId: string | null;
  displayName: string;
  nickname: string;
  aliases: string[];
  preferredChannel: PreferredChannel;
  handles: PersonHandles;
  favorite: boolean;
  note: string;
  reminders: PersonReminder[];
  reachOutDays: number;
  lastContactedMs: number | null;
}

export interface PersonDraft {
  id?: string;
  androidContactId: string | null;
  displayName: string;
  nickname: string;
  aliases: string[];
  preferredChannel: PreferredChannel;
  handles: PersonHandles;
  favorite: boolean;
  note: string;
  reminders: PersonReminder[];
  reachOutDays?: number;
  lastContactedMs?: number | null;
}

export interface PhoneContact {
  id: string;
  name: string;
  phone: string;
  email: string;
}

export interface Note {
  id: string;
  title?: string;
  text: string;
  createdMs: number;
}

export interface ScheduledItem {
  id: number;
  kind: string;
  title: string;
  note: string;
  atMs: number;
  recurrence?: string;
  weekdays?: number[];
  time?: string;
  date?: string;
  leadDays?: number;
  personId?: string;
  personReminderId?: string;
  untilMs?: number;
  /** 1 repeats every unit. Larger values are every N. */
  interval?: number;
  /** Fires left, including the next one. 0 means it does not count down. */
  endCount?: number;
  /** First fire of an every-N series. */
  anchorMs?: number;
  /** `spoken`, `normal`, or empty to follow Settings. */
  delivery?: string;
  /** `file`, `youtube`, or empty for the phone's alarm sound. */
  soundKind?: string;
  /** Private file path or a YouTube video id. */
  soundRef?: string;
  /** File name or watch URL shown on the alarm. */
  soundLabel?: string;
}

export interface CalEvent {
  id: string;
  title: string;
  startMs: number;
  endMs: number;
  location: string;
  allDay: boolean;
  source?: string;
  recurrence?: string;
  weekdays?: number[];
  untilMs?: number;
}

export interface Agenda {
  notes: Note[];
  reminders: ScheduledItem[];
  events: CalEvent[];
  calendar: string;
}

export interface WakewordStatus {
  trained: boolean;
  samples: boolean[];
}

export interface SampleInfo {
  index: number;
  durationMs: number;
  peak: number;
}

export interface LocalPack {
  id: string;
  label: string;
  detail: string;
  downloadBytes: number;
  installedBytes: number;
  ready: boolean;
  /** Set when an older pack is installed and this one still needs a download. */
  note?: string;
  /** `speech`, `llm`, or `custom`. */
  kind?: string;
  /** The language model Talk will load. */
  selected?: boolean;
  license?: string;
  minRamGb?: number;
  strength?: number;
  /** `fits`, `tight`, `unknown`, or `no`. */
  fit?: string;
  recommended?: boolean;
  /** `allow`, `warn`, or `block`. */
  gate?: string;
}

export interface OneMinModel {
  id: string;
  ownedBy: string;
  tools: boolean;
}

export interface VoiceLangStatus {
  id: string;
  choice: string;
  resolved: string;
  modelId: string;
  voiceId: string;
  piperReady: boolean;
  phononReady: boolean;
  note: string;
  piperName: string;
}

export interface PhononModelStatus {
  id: string;
  label: string;
  detail: string;
  license: string;
  gated: boolean;
  langs: string[];
  downloadBytes: number;
  installedBytes: number;
  ready: boolean;
}

export interface VoiceSetupStatus {
  langs: VoiceLangStatus[];
  models: PhononModelStatus[];
  voicesReady: string[];
  hfHasToken: boolean;
  hfHint: string;
}

export interface VoicePreviewAudio {
  engine: string;
  sampleRate: number;
  wavBase64: string;
}

export interface PackProgress {
  id: string;
  received: number;
  total: number;
}

export interface ListenHealth {
  /** off, ok, battery, mic, starting, or needs-app. */
  health: string;
  batteryUnrestricted: boolean;
  armed: boolean;
  serviceRunning: boolean;
  micOpen: boolean;
}

export interface Settings {
  model: string;
  voice: string;
  /** OpenAI Realtime voice. A Grok voice is never stored here. */
  openaiVoice?: string;
  /** OpenAI Realtime model. Empty stays on gpt-realtime. */
  openaiModel?: string;
  /** 1min.ai chat model. Empty stays on gpt-4.1-mini. */
  oneminModel?: string;
  instructions: string;
  echoGuard: boolean;
  wakeThreshold: number;
  idleTimeoutSecs: number;
  onboarded: boolean;
  /** Soft daily voice budget in minutes. 0 is off. */
  dailyBudgetMinutes: number;
  /** End the session at the budget. Off unless the user opts in. */
  dailyBudgetHardStop: boolean;
  /** Talk tries a saved on-device account first when packs are ready. */
  preferLocalOnWake: boolean;
  /** Soft monthly voice budget in minutes. 0 is off. */
  monthlyBudgetMinutes: number;
  monthlyBudgetHardStop: boolean;
  /** `en`, `es`, or `de` for on-device listening. */
  localSpeech: string;
  /** Per-language engine: `en=auto,es=phonon`. */
  speechEngines?: string;
  /** Per-language Phonon model id. */
  phononModels?: string;
  /** Per-language Phonon voice id. Empty uses the model default. */
  phononVoices?: string;
  /** Empty follows the phone. */
  locale: string;
  /** Hands-free Listen. Saved on the phone and restored after the app is cleared. */
  listenArmed?: boolean;
  /** `normal` shows the notification. `spoken` also reads it out loud. */
  notificationDelivery?: string;
  /** Optional name spoken alerts may say. Empty keeps a plain hey. */
  spokenName?: string;
  /** `local`, `musify`, `youtube`, `youtube_music`, or `system`. */
  musicPlayer?: string;
  /** Preset id, `system`, or `custom`. Empty stays on Graphite. */
  appearance?: string;
  /** Seven hex colors: canvas, panel, border, text, accent, income, expense. */
  customTheme?: string;
  /** `language`, `packs`, `packs-run`, `preview`, `cloud`, `done`, or `skipped`. */
  setupStep?: string;
  /** Read messaging notifications. Off until the user turns it on. */
  messageTriage?: boolean;
  /** Speak a new direct message while Listen is on. Off by default. */
  announceMessages?: boolean;
  /** Speak who is calling while Listen is on. Off by default. */
  announceCalls?: boolean;
  /** Hide message text while the lock screen is up. */
  redactLocked?: boolean;
  /** Comma-separated packages when `messageAppsCustom` is set. */
  messageApps?: string;
  /** False keeps the built-in messaging apps. */
  messageAppsCustom?: boolean;
}

export interface PlanPiece {
  id: string;
  kind: string;
  bytes: number;
  label: string;
}

export interface OfflinePlan {
  lang: string;
  uiLocale: string;
  hearing: string;
  brain: string;
  voice: string;
  engine: string;
  phononModel: string;
  offerHf: boolean;
  hfModel: string;
  pieces: PlanPiece[];
  bytes: number;
  note: string;
  optional?: PlanPiece | null;
}

export interface MusicPlayerChoice {
  id: string;
  installed: boolean;
  package?: string;
}

export interface UsageStatus {
  day: string;
  minutes: number;
  sessions: number;
  budgetMinutes: number;
  hardStop: boolean;
  xaiMinutes: number;
  openaiMinutes: number;
  localMinutes: number;
  oneminMinutes?: number;
  month: string;
  monthMinutes: number;
  monthXaiMinutes: number;
  monthOpenaiMinutes: number;
  monthLocalMinutes: number;
  monthlyBudgetMinutes: number;
  monthlyHardStop: boolean;
  openSinceMs: number | null;
  openProvider: string;
  message: string | null;
}

export interface BackupPreview {
  notes: number;
  people: number;
  reminders: number;
  keys: number;
  facts: number;
  sessions: number;
  hasMemory: boolean;
  accounts?: number;
  transactions?: number;
  rules?: number;
  budgets?: number;
  hasFinance?: boolean;
  version?: number;
  encrypted?: boolean;
  events?: number;
  alarms?: number;
  countdowns?: number;
  hasSettings?: boolean;
  talkTurns?: number;
  hasTalk?: boolean;
  hasUsage?: boolean;
  hasAgenda?: boolean;
  webKeys?: number;
  hasWeb?: boolean;
  hasPacks?: boolean;
  wakeFiles?: number;
  alarmFiles?: number;
  referenced?: string[];
  models?: string[];
}

export interface RestoreReport extends BackupPreview {
  restored: string[];
  errors: string[];
  web: Record<string, string>;
  appearance: string;
  customTheme: string;
  locale: string;
}

export interface FinanceAccount {
  id: string;
  name: string;
  kind: string;
  institution: string;
  balanceMinor: number | null;
  currency: string;
  balanceAsOf: string;
  balanceUpdatedMs: number;
  dueDate: string;
  paymentMinor: number | null;
  cadence: string;
  /** First payment. Empty means the due date is the start. */
  paymentStart?: string;
  /** `none`, `after_count`, or `on_date`. Empty means open-ended. */
  paymentEndKind?: string;
  paymentEndCount?: number | null;
  paymentEndDate?: string;
  notes: string;
  updatedMs: number;
  ticker: string;
  contributionMinor: number | null;
  contributionCadence: string;
  contributionDate: string;
  calendarEventId: string;
  color: string;
  investmentType: string;
  units: string;
  measureUnit?: string;
  priceMinor: number | null;
  priceOverride?: boolean;
  marketWorthMinor?: number | null;
  marketWorthCurrency?: string;
  marketPrice?: number | null;
  marketPriceCurrency?: string;
  marketSource?: string;
  marketFetchedMs?: number;
  marketStale?: boolean;
  marketEstimated?: boolean;
  marketUnit?: string;
  marketSymbol?: string;
  providerCoingeckoId?: string;
  providerPaprikaId?: string;
  leadDays: number | null;
  shownBalanceMinor: number | null;
  creditLimitMinor: number | null;
  dueDay: number | null;
  statementDay: number | null;
  lastFour: string;
  /** What you paid, in `purchaseCurrency`. Optional. */
  purchaseMinor?: number | null;
  purchaseCurrency?: string;
  purchaseDate?: string;
  /** Your estimates over time. The latest is the current value when there is no live price. */
  valuations?: { asOf: string; amountMinor: number; currency: string }[];
  isin?: string;
}

export interface FinanceTransaction {
  id: string;
  amountMinor: number;
  currency: string;
  direction: string;
  category: string;
  subcategory?: string;
  accountId: string;
  fromAccountId: string;
  date: string;
  notes: string;
  recurrence: string;
  ruleId: string;
  createdMs: number;
  updatedMs: number;
  occurrenceDate?: string;
}

export interface FinanceRule {
  id: string;
  name: string;
  amountMinor: number | null;
  currency: string;
  direction: string;
  cadence: string;
  weekdays: number[];
  nextDate: string;
  category: string;
  accountId: string;
  notes: string;
  calendarEventId: string;
  updatedMs: number;
  fromAccount: boolean;
  leadDays: number | null;
  reminderId: number;
  purpose?: string;
  status?: string;
  startDate?: string;
  endKind?: string;
  endCount?: number;
  endDate?: string;
  intervalDays?: number;
  amountMode?: string;
  payoutCurrency?: string;
  skippedDates?: string[];
  confirmedUnpaidDates?: string[];
}

export interface FinanceTotal {
  currency: string;
  incomeMinor: number;
  expenseMinor: number;
  paymentMinor: number;
}

export interface FinanceUpcoming {
  id: string;
  source: string;
  title: string;
  date: string;
  amountMinor: number | null;
  currency: string;
  direction: string;
  calendarEventId: string;
  daysUntil: number;
  leadDays: number;
}

export interface FinanceBudgetLine {
  id: string;
  role: string;
  category: string;
  subcategory: string;
  label: string;
  amountMinor: number;
  currency: string;
}

export interface FinanceBudget {
  id: string;
  period: string;
  currency: string;
  lines: FinanceBudgetLine[];
  copyForward: boolean;
  notify: boolean;
  warned: string[];
  updatedMs: number;
}

export interface FinanceSnapshot {
  accounts: FinanceAccount[];
  transactions: FinanceTransaction[];
  rules: FinanceRule[];
  totals: FinanceTotal[];
  upcoming: FinanceUpcoming[];
  period: string;
  defaultCurrency: string;
  categories: FinanceCategory[];
  flowColors?: { id: string; color: string }[];
  flowLayout?: string;
  entityColors?: { kind: string; id: string; color: string }[];
  fx?: FinanceFx;
  prices?: FinancePrices;
  history?: import("@/lib/portfolio").ValuePoint[];
  budgets?: FinanceBudget[];
}

export interface FinancePriceQuote {
  symbol: string;
  kind: string;
  price: number;
  currency: string;
  source: string;
  fetchedMs: number;
  estimated?: boolean;
}

export interface PriceAttempt {
  symbol: string;
  source: string;
  id: string;
  status: string;
  detail: string;
}

export interface FinancePrices {
  quotes: FinancePriceQuote[];
  manual: { symbol: string; price: number; currency: string; asOf?: string; overrideLive?: boolean }[];
  disabled: string[];
  lastError?: string;
  lastUpdated?: number;
  lastFailed?: number;
  attempts?: PriceAttempt[];
}

export interface FinanceFxLeg {
  currency: string;
  perEur: number;
}

export interface FinanceManualRate {
  base: string;
  quote: string;
  rate: number;
  asOf: string;
  overrideLive?: boolean;
}

export interface FinanceFx {
  asOf: string;
  fetchedMs: number;
  stale: boolean;
  perEur: FinanceFxLeg[];
  manual: FinanceManualRate[];
}

export interface FinanceCategory {
  name: string;
  color: string;
  kind?: string;
  icon?: string;
  order?: number;
  parent?: string;
}

export interface FinanceAccountDraft {
  id?: string;
  name: string;
  kind: string;
  institution?: string;
  balance?: string;
  currency?: string;
  dueDate?: string;
  payment?: string;
  cadence?: string;
  paymentStart?: string;
  paymentEndKind?: string;
  paymentEndCount?: number | null;
  paymentEndDate?: string;
  notes?: string;
  ticker?: string;
  contribution?: string;
  contributionCadence?: string;
  contributionDate?: string;
  color?: string;
  investmentType?: string;
  units?: string;
  unit?: string;
  unitPrice?: string;
  priceOverride?: boolean;
  touchOverride?: boolean;
  valueMode?: string;
  leadDays?: number | null;
  changeKind?: boolean;
  creditLimit?: string;
  dueDay?: number | null;
  statementDay?: number | null;
  lastFour?: string;
  editLimit?: boolean;
  editDueDay?: boolean;
  editStatementDay?: boolean;
  editLastFour?: boolean;
}

export interface FinanceTransactionDraft {
  id?: string;
  amount: string;
  currency?: string;
  direction: string;
  category?: string;
  subcategory?: string;
  accountId?: string;
  accountName?: string;
  accountKind?: string;
  fromAccountId?: string;
  fromAccountName?: string;
  fromAccountKind?: string;
  date?: string;
  notes?: string;
  recurrence?: string;
  cadence?: string;
}

export interface FinanceRuleDraft {
  id?: string;
  name: string;
  amount?: string;
  currency?: string;
  direction?: string;
  cadence?: string;
  nextDate?: string;
  category?: string;
  accountId?: string;
  accountName?: string;
  notes?: string;
  weekdays?: number[];
  leadDays?: number | null;
  purpose?: string;
  status?: string;
  startDate?: string;
  endKind?: string;
  endCount?: number;
  endDate?: string;
  intervalDays?: number;
  amountMode?: string;
  payoutCurrency?: string;
  accountKind?: string;
}

export interface FinancePdfRequest {
  period?: string;
  account?: string;
  category?: string;
  currency?: string;
  direction?: string;
  from?: string;
  to?: string;
  locale?: string;
}

export interface ExportedFinancePdf {
  fileName: string;
  dataB64: string;
  shared: boolean;
  pages: number;
}

export interface LocalFact {
  id: string;
  text: string;
  updatedMs: number;
}

export interface LocalSessionNote {
  id: string;
  atMs: number;
  text: string;
}

export interface LocalMemoryBundle {
  facts: LocalFact[];
  sessions: LocalSessionNote[];
}

export interface HandoffDraft {
  id: string;
  summary: string;
  kind: string;
  phone: string;
  text: string;
}

export interface AccessStatus {
  notificationListener: string;
  dnd: string;
  callLog: string;
  sms: string;
  audio?: string;
  placeCall?: string;
  answerCall?: string;
}

export interface InboxApp {
  packageName: string;
  label: string;
  installed: boolean;
  messaging: boolean;
}

export interface ExportedBackup {
  fileName: string;
  dataB64: string;
  shared: boolean;
  warnings?: string[];
  encrypted?: boolean;
  keysIncluded?: boolean;
}

export interface SpendCue {
  message: string;
  minutes: number;
  budgetMinutes: number;
  blocked: boolean;
}

export interface DebugInfo {
  phase: Phase;
  wakeEnabled: boolean;
  wakewordTrained: boolean;
  wsState: string;
  model: string | null;
  tokenMintedAtMs: number | null;
  tokenExpiresAt: number | null;
  framesSent: number;
  bytesSent: number;
  framesDropped: number;
  audioDeltas: number;
  bytesReceived: number;
  eventsReceived: number;
  lastEvent: string | null;
  lastError: string | null;
  micRate: number | null;
  speakerRate: number | null;
  lastWakeScore: number | null;
  sessions: number;
  provider?: string | null;
  foregroundService?: boolean;
  micSource?: string;
  activityResumed?: boolean;
  screenInteractive?: boolean;
  lastStopReason?: string | null;
  listenPreference?: boolean;
  serviceArmed?: boolean;
  listenerHistory?: string[];
  vaultSecurityLevel: string | null;
  keyHint: string | null;
  platform: string;
}

export interface LogLine {
  tsMs: number;
  level: "info" | "warn" | "error";
  msg: string;
}

export interface TranscriptEvent {
  id: string;
  role: "user" | "assistant";
  text: string | null;
  delta: string | null;
  isFinal: boolean;
}

export interface Level {
  mic: number;
  out: number;
}

export interface UpdateStatus {
  installed: string;
  version: string;
  tag: string;
  url: string;
}

export interface TextReply {
  /** True when the message entered the Talk transcript, even if the answer failed later. */
  accepted: boolean;
  answer: string;
  error?: string | null;
}

export const api = {
  saveUserToken: (token: string) => invoke<AuthStatus>("save_user_token", { token }),
  addVoiceAccount: (provider: string, secret: string) =>
    invoke<AuthStatus>("add_voice_account", { provider, secret }),
  probeVoiceAccount: (provider: string, secret: string) =>
    invoke<void>("probe_voice_account", { provider, secret }),
  commitVoiceAccount: (provider: string, secret: string) =>
    invoke<AuthStatus>("commit_voice_account", { provider, secret }),
  updateVoiceAccount: (id: string, provider: string, secret: string) =>
    invoke<AuthStatus>("update_voice_account", { id, provider, secret }),
  removeVoiceAccount: (id: string) => invoke<AuthStatus>("remove_voice_account", { id }),
  reorderVoiceAccounts: (ids: string[]) => invoke<AuthStatus>("reorder_voice_accounts", { ids }),
  moveVoiceAccount: (id: string, up: boolean) => invoke<AuthStatus>("move_voice_account", { id, up }),
  clearUserToken: () => invoke<AuthStatus>("clear_user_token"),
  authStatus: () => invoke<AuthStatus>("auth_status"),
  permissionsStatus: () => invoke<PermissionStatus>("permissions_status"),
  requestPermissions: () => invoke<PermissionStatus>("request_permissions"),
  openAppSettings: () => invoke<void>("open_app_settings"),
  setWakeEnabled: (enabled: boolean) => invoke<boolean>("set_wake_enabled", { enabled }),
  startSession: () => invoke<void>("start_session"),
  askText: (text: string) => invoke<TextReply>("ask_text", { text }),
  endSession: () => invoke<void>("end_session"),
  recordWakeSample: (index: number, seconds?: number) =>
    invoke<SampleInfo>("record_wake_sample", { index, seconds }),
  trainWakeword: () => invoke<WakewordStatus>("train_wakeword"),
  wakewordStatus: () => invoke<WakewordStatus>("wakeword_status"),
  deleteWakeword: () => invoke<WakewordStatus>("delete_wakeword"),
  listenHealth: () => invoke<ListenHealth>("listen_health"),
  requestBatteryExemption: () => invoke<ListenHealth>("request_battery_exemption"),
  getSettings: () => invoke<Settings>("get_settings"),
  saveSettings: (settings: Settings) => invoke<Settings>("save_settings", { settings }),
  offlinePlan: () => invoke<OfflinePlan>("offline_plan", { lang: "en" }),
  saveSetup: (lang: string | null, step: string) => invoke<Settings>("save_setup", { lang, step }),
  musicPlayers: () => invoke<{ ok?: boolean; players?: MusicPlayerChoice[] }>("music_players"),
  debugSnapshot: () => invoke<DebugInfo>("debug_snapshot"),
  debugLogs: () => invoke<LogLine[]>("debug_logs"),
  agendaSnapshot: () => invoke<Agenda>("agenda_snapshot"),
  monthEvents: (startMs: number, endMs: number) =>
    invoke<{ events: CalEvent[]; calendar: string }>("month_events", { startMs, endMs }),
  saveNote: (text: string, id?: string, title?: string) =>
    invoke<Agenda>("save_note", { text, id: id ?? null, title: title ?? null }),
  deleteNote: (id: string) => invoke<Agenda>("delete_note", { id }),
  saveScheduled: (args: {
    title: string;
    atMs: number;
    note?: string;
    kind?: string;
    id?: number;
    recurrence?: string;
    weekdays?: number[];
    time?: string;
    date?: string;
    leadDays?: number;
    untilMs?: number;
    interval?: number;
    endCount?: number;
    delivery?: string;
    soundKind?: string;
    soundRef?: string;
    soundLabel?: string;
  }) =>
    invoke<Agenda>("save_scheduled", {
      title: args.title,
      atMs: args.atMs,
      note: args.note ?? null,
      kind: args.kind ?? null,
      id: args.id ?? null,
      recurrence: args.recurrence ?? null,
      weekdays: args.weekdays ?? null,
      time: args.time ?? null,
      date: args.date ?? null,
      leadDays: args.leadDays ?? null,
      untilMs: args.untilMs ?? null,
      interval: args.interval ?? null,
      endCount: args.endCount ?? null,
      delivery: args.delivery ?? null,
      soundKind: args.soundKind ?? null,
      soundRef: args.soundRef ?? null,
      soundLabel: args.soundLabel ?? null,
    }),
  pickAlarmSound: () => invoke<{ relativePath: string; name: string }>("pick_alarm_sound"),
  previewAlarmSound: (relativePath: string) => invoke<void>("preview_alarm_sound", { relativePath }),
  cancelScheduled: (id: number) => invoke<Agenda>("cancel_scheduled", { id }),
  completeScheduled: (id: number) => invoke<Agenda>("complete_scheduled", { id }),
  usageStatus: () => invoke<UsageStatus>("usage_status"),
  saveWebPrefs: (web: Record<string, string>) => invoke<void>("save_web_prefs", { web }),
  exportBackup: (passphrase: string, web: Record<string, string>) =>
    invoke<ExportedBackup>("export_backup", { passphrase, web }),
  previewBackup: (dataB64: string, passphrase: string) =>
    invoke<BackupPreview>("preview_backup", { dataB64, passphrase }),
  restoreBackup: (dataB64: string, passphrase: string, confirm: boolean) =>
    invoke<RestoreReport>("restore_backup", { dataB64, passphrase, confirm }),
  saveEvent: (args: {
    title: string;
    startMs: number;
    endMs: number;
    location?: string;
    id?: string;
    recurrence?: string;
    weekdays?: number[];
    untilMs?: number;
  }) =>
    invoke<Agenda>("save_event", {
      title: args.title,
      startMs: args.startMs,
      endMs: args.endMs,
      location: args.location ?? null,
      id: args.id ?? null,
      recurrence: args.recurrence ?? null,
      weekdays: args.weekdays ?? null,
      untilMs: args.untilMs ?? null,
    }),
  deleteEvent: (id: string) => invoke<Agenda>("delete_event", { id }),
  requestCalendar: () => invoke<PermissionStatus>("request_calendar"),
  listPeople: () => invoke<Person[]>("list_people"),
  savePerson: (person: PersonDraft) => invoke<Person>("save_person", { person }),
  deletePerson: (id: string) => invoke<Person[]>("delete_person", { id }),
  requestContacts: () => invoke<PermissionStatus>("request_contacts"),
  listPhoneContacts: (query?: string) => invoke<PhoneContact[]>("list_phone_contacts", { query: query ?? null }),
  phoneContact: (id: string) => invoke<PhoneContact>("phone_contact", { id }),
  openPhoneContact: (id: string) => invoke<void>("open_phone_contact", { id }),
  recentMemory: () => invoke<Array<{ atMs: number; role: "user" | "assistant"; text: string }>>("recent_memory"),
  clearMemory: () => invoke<void>("clear_memory"),
  localMemory: () => invoke<LocalMemoryBundle>("local_memory"),
  pinLocalFact: (text: string, id?: string) =>
    invoke<LocalMemoryBundle>("pin_local_fact", { text, id: id ?? null }),
  forgetLocalFact: (id?: string, text?: string) =>
    invoke<LocalMemoryBundle>("forget_local_fact", { id: id ?? null, text: text ?? null }),
  wipeLocalMemory: () => invoke<LocalMemoryBundle>("wipe_local_memory"),
  confirmHandoff: () => invoke<unknown>("confirm_handoff"),
  dismissHandoff: () => invoke<void>("dismiss_handoff"),
  accessStatus: () => invoke<AccessStatus>("access_status"),
  inboxApps: () => invoke<{ ok?: boolean; apps?: InboxApp[] }>("inbox_apps"),
  requestCallAccess: (kind: "place" | "answer") => invoke<AccessStatus>("request_call_access", { kind }),
  openAccessSettings: (kind: "notifications" | "dnd") => invoke<unknown>("open_access_settings", { kind }),
  requestHistoryAccess: () => invoke<PermissionStatus>("request_history_access"),
  requestAudioAccess: () => invoke<{ audio?: string; openedSettings?: boolean }>("request_audio_access"),
  refreshLastContact: (id: string) => invoke<Person>("refresh_last_contact", { id }),
  importContactBirthday: (id: string) => invoke<Person>("import_contact_birthday", { id }),
  importContactDates: (id: string) => invoke<Person>("import_contact_dates", { id }),
  localPacks: () => invoke<LocalPack[]>("local_pack_status"),
  downloadLocalPack: (id: string, confirm = false) => invoke<LocalPack[]>("download_local_pack", { id, confirm }),
  oneminModels: (refresh = false) => invoke<OneMinModel[]>("onemin_models", { refresh }),
  deleteLocalPack: (id: string) => invoke<LocalPack[]>("delete_local_pack", { id }),
  selectLocalModel: (id: string) => invoke<LocalPack[]>("select_local_model", { id }),
  importLocalModel: (name: string, family: string) => invoke<LocalPack[]>("import_local_model", { name, family }),
  downloadCustomModel: (url: string, sha256: string, name: string, family: string) =>
    invoke<LocalPack[]>("download_custom_local_model", { url, sha256, name, family }),
  onDeviceVoice: () => invoke<VoiceSetupStatus>("on_device_voice_status"),
  downloadPhononModel: (id: string) => invoke<VoiceSetupStatus>("download_phonon_model", { id }),
  deletePhononModel: (id: string) => invoke<VoiceSetupStatus>("delete_phonon_model", { id }),
  downloadPhononVoice: (id: string) => invoke<VoiceSetupStatus>("download_phonon_voice", { id }),
  deletePhononVoice: (id: string) => invoke<VoiceSetupStatus>("delete_phonon_voice", { id }),
  previewOnDeviceVoice: (lang: string) => invoke<VoicePreviewAudio>("preview_on_device_voice", { lang }),
  saveHfToken: (token: string) => invoke<VoiceSetupStatus>("save_hf_token", { token }),
  clearHfToken: () => invoke<VoiceSetupStatus>("clear_hf_token"),
  updateStatus: () => invoke<UpdateStatus>("update_status"),
  dismissUpdate: () => invoke<UpdateStatus>("dismiss_update"),
  financeSnapshot: (locale?: string) => invoke<FinanceSnapshot>("finance_snapshot", { locale: locale ?? null }),
  saveFinanceAccount: (account: FinanceAccountDraft) => invoke<FinanceSnapshot>("save_finance_account", { account }),
  saveFinanceTransaction: (transaction: FinanceTransactionDraft) =>
    invoke<FinanceSnapshot>("save_finance_transaction", { transaction }),
  saveFinanceRule: (rule: FinanceRuleDraft) => invoke<FinanceSnapshot>("save_finance_rule", { rule }),
  saveFinanceBudget: (budget: Record<string, unknown>) => invoke<FinanceSnapshot>("save_finance_budget", { budget }),
  notifyBudget: (title: string, body: string) => invoke<void>("notify_budget_warning", { title, body }),
  deleteFinanceAccount: (id: string) => invoke<FinanceSnapshot>("delete_finance_account", { id }),
  deleteFinanceTransaction: (id: string) => invoke<FinanceSnapshot>("delete_finance_transaction", { id }),
  deleteFinanceRule: (id: string) => invoke<FinanceSnapshot>("delete_finance_rule", { id }),
  setFinanceDefaultCurrency: (currency: string) => invoke<FinanceSnapshot>("set_finance_default_currency", { currency }),
  renameFinanceCategory: (from: string, to: string) => invoke<FinanceSnapshot>("rename_finance_category", { from, to }),
  editFinanceCategory: (draft: { action: string; name: string; to?: string; color?: string; kind?: string; icon?: string; order?: number; parent?: string }) =>
    invoke<FinanceSnapshot>("edit_finance_category", draft),
  setFinanceColor: (kind: string, id: string, color: string) => invoke<FinanceSnapshot>("set_finance_color", { kind, id, color }),
  markFinancePaid: (id: string, date?: string) => invoke<FinanceSnapshot>("mark_finance_paid", { id, date: date ?? null }),
  confirmFinanceUnpaid: (id: string, date: string) => invoke<FinanceSnapshot>("confirm_finance_unpaid", { id, date }),
  exportFinancePdf: (filter: FinancePdfRequest) => invoke<ExportedFinancePdf>("export_finance_pdf", { filter }),
  refreshFinanceRates: (force = false) => invoke<FinanceSnapshot>("refresh_finance_rates", { force }),
  refreshHoldingPrice: (id: string) => invoke<FinanceSnapshot>("refresh_holding_price", { id }),
  setHoldingProvider: (id: string, coingeckoId: string, paprikaId: string) =>
    invoke<FinanceSnapshot>("set_holding_provider_id", { id, coingeckoId, paprikaId }),
  setFinanceManualRate: (base: string, quote: string, rate: string, overrideLive = false) =>
    invoke<FinanceSnapshot>("set_finance_manual_rate", { base, quote, rate, overrideLive }),
  setFinanceManualPrice: (symbol: string, price: string, currency: string, overrideLive = false) =>
    invoke<FinanceSnapshot>("set_finance_manual_price", { symbol, price, currency, overrideLive }),
  setFinancePriceProvider: (id: string, enabled: boolean) =>
    invoke<FinanceSnapshot>("set_finance_price_provider", { id, enabled }),
  financeScheduleAction: (id: string, action: string, date?: string) =>
    invoke<FinanceSnapshot>("finance_schedule_action", { id, action, date: date ?? null }),
};

export function errorText(e: unknown): string {
  if (typeof e === "string") return e;
  if (e instanceof Error) return e.message;
  return JSON.stringify(e);
}
