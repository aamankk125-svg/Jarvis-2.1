import {
  DEFAULT_AI_SETTINGS,
  DEFAULT_APP_SHORTCUTS,
  DEFAULT_VOICE_SETTINGS,
  type AiSettings,
  type AppShortcut,
  type ChatMessage,
  type ContactEntry,
  type ResearchItem,
  type VoiceSettings,
} from '../types';

const KEYS = {
  chat: 'jarvis_chat_history_v1',
  research: 'jarvis_research_history_v1',
  contacts: 'jarvis_contacts_v1',
  apps: 'jarvis_apps_v1',
  voice: 'jarvis_voice_settings_v1',
  ai: 'jarvis_ai_settings_v1',
  brightness: 'jarvis_screen_dim_v1',
} as const;

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage full or unavailable
  }
}

export function loadChatHistory(): ChatMessage[] {
  return safeRead<ChatMessage[]>(KEYS.chat, []);
}

export function saveChatHistory(messages: ChatMessage[]): void {
  safeWrite(KEYS.chat, messages.slice(-80));
}

export function loadResearchHistory(): ResearchItem[] {
  return safeRead<ResearchItem[]>(KEYS.research, []);
}

export function saveResearchHistory(items: ResearchItem[]): void {
  safeWrite(KEYS.research, items.slice(-40));
}

export function loadContacts(): ContactEntry[] {
  return safeRead<ContactEntry[]>(KEYS.contacts, []);
}

export function saveContacts(contacts: ContactEntry[]): void {
  safeWrite(KEYS.contacts, contacts);
}

export function loadAppShortcuts(): AppShortcut[] {
  const saved = safeRead<AppShortcut[] | null>(KEYS.apps, null);
  return saved && Array.isArray(saved) && saved.length > 0
    ? saved
    : DEFAULT_APP_SHORTCUTS;
}

export function saveAppShortcuts(apps: AppShortcut[]): void {
  safeWrite(KEYS.apps, apps);
}

export function loadVoiceSettings(): VoiceSettings {
  const saved = safeRead<Partial<VoiceSettings>>(KEYS.voice, {});
  return { ...DEFAULT_VOICE_SETTINGS, ...saved };
}

export function saveVoiceSettings(settings: VoiceSettings): void {
  safeWrite(KEYS.voice, settings);
}

export function loadAiSettings(): AiSettings {
  const saved = safeRead<Partial<AiSettings>>(KEYS.ai, {});
  return { ...DEFAULT_AI_SETTINGS, ...saved };
}

export function saveAiSettings(settings: AiSettings): void {
  safeWrite(KEYS.ai, settings);
}

export function loadBrightnessOverlay(): number {
  return safeRead<number>(KEYS.brightness, 100);
}

export function saveBrightnessOverlay(level: number): void {
  safeWrite(KEYS.brightness, Math.max(20, Math.min(100, level)));
}

export function clearAllJarvisData(): void {
  Object.values(KEYS).forEach((k) => {
    try {
      localStorage.removeItem(k);
    } catch {
      // ignore
    }
  });
}
