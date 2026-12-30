export type SectionId =
  | 'voice'
  | 'chat'
  | 'research'
  | 'phone'
  | 'contacts'
  | 'camera'
  | 'apps'
  | 'voiceSettings'
  | 'aiConfig'
  | 'system';

export interface SourceLink {
  url: string;
  title?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  provider?: 'groq' | 'gemini' | 'system' | 'device';
  model?: string;
  sources?: SourceLink[];
  imagePreview?: string;
}

export interface ResearchItem {
  id: string;
  query: string;
  summary: string;
  sources: SourceLink[];
  depth: 'quick' | 'deep';
  timestamp: string;
}

export interface ContactEntry {
  id: string;
  name: string;
  phone: string;
  label?: string;
  whatsapp?: boolean;
}

export interface AppShortcut {
  id: string;
  name: string;
  category: string;
  androidIntent: string;
  fallbackUrl: string;
  iconKey: string;
}

export interface VoiceSettings {
  voiceURI: string;
  accentFilter: string;
  genderPreference: 'male' | 'female' | 'all';
  downloadedOnly: boolean;
  rate: number;
  pitch: number;
  volume: number;
  autoSpeakReplies: boolean;
  autoGreeting: boolean;
  greetingText: string;
  wakePhrase: string;
  useCustomTts: boolean;
  customTtsEndpoint: string;
  customTtsApiKey: string;
  customTtsModel: string;
  customTtsVoice: string;
}

export interface AiSettings {
  provider: 'groq' | 'gemini';
  groqApiKey: string;
  groqModel: string;
  customSystemPrompt: string;
  autoWebSearchInChat: boolean;
}

export interface PendingConfirmation {
  id: string;
  type: 'call' | 'whatsapp' | 'sms' | 'open_app';
  title: string;
  description: string;
  confirmLabel: string;
  recipientName?: string;
  phoneNumber?: string;
  messageBody?: string;
  actionUrl: string;
  fallbackUrl?: string;
}

export interface GroqModelOption {
  id: string;
  ownedBy: string;
}

export const DEFAULT_STARTUP_GREETING =
  'Hello Sir. JARVIS is online. How may I assist you today?';

export const DEFAULT_GROQ_MODELS: GroqModelOption[] = [
  { id: 'llama-3.3-70b-versatile', ownedBy: 'Meta' },
  { id: 'llama-3.1-8b-instant', ownedBy: 'Meta' },
  { id: 'openai/gpt-oss-120b', ownedBy: 'OpenAI' },
  { id: 'openai/gpt-oss-20b', ownedBy: 'OpenAI' },
  { id: 'qwen/qwen3-32b', ownedBy: 'Qwen' },
];

export const DEFAULT_VOICE_SETTINGS: VoiceSettings = {
  voiceURI: '',
  accentFilter: 'en-GB',
  genderPreference: 'male',
  downloadedOnly: false,
  rate: 0.96,
  pitch: 0.86,
  volume: 1.0,
  autoSpeakReplies: true,
  autoGreeting: true,
  greetingText: DEFAULT_STARTUP_GREETING,
  wakePhrase: 'hey jarvis',
  useCustomTts: false,
  customTtsEndpoint: '',
  customTtsApiKey: '',
  customTtsModel: 'tts-1',
  customTtsVoice: 'onyx',
};

export const DEFAULT_AI_SETTINGS: AiSettings = {
  provider: 'gemini',
  groqApiKey: '',
  groqModel: 'llama-3.3-70b-versatile',
  customSystemPrompt: '',
  autoWebSearchInChat: false,
};

export const DEFAULT_APP_SHORTCUTS: AppShortcut[] = [
  {
    id: 'youtube',
    name: 'YouTube',
    category: 'Media',
    androidIntent: 'intent://www.youtube.com/#Intent;scheme=https;package=com.google.android.youtube;end',
    fallbackUrl: 'https://www.youtube.com',
    iconKey: 'youtube',
  },
  {
    id: 'whatsapp',
    name: 'WhatsApp',
    category: 'Messaging',
    androidIntent: 'intent://send#Intent;scheme=whatsapp;package=com.whatsapp;end',
    fallbackUrl: 'https://web.whatsapp.com',
    iconKey: 'message',
  },
  {
    id: 'settings',
    name: 'Settings',
    category: 'System',
    androidIntent: 'intent:#Intent;action=android.settings.SETTINGS;end',
    fallbackUrl: '#settings-panel',
    iconKey: 'settings',
  },
  {
    id: 'chrome',
    name: 'Chrome',
    category: 'Browser',
    androidIntent: 'intent://www.google.com#Intent;scheme=https;package=com.android.chrome;end',
    fallbackUrl: 'https://www.google.com',
    iconKey: 'globe',
  },
  {
    id: 'maps',
    name: 'Google Maps',
    category: 'Navigation',
    androidIntent: 'intent://maps.google.com/#Intent;scheme=https;package=com.google.android.apps.maps;end',
    fallbackUrl: 'https://maps.google.com',
    iconKey: 'map',
  },
  {
    id: 'gmail',
    name: 'Gmail',
    category: 'Email',
    androidIntent: 'intent://#Intent;package=com.google.android.gm;end',
    fallbackUrl: 'https://mail.google.com',
    iconKey: 'mail',
  },
  {
    id: 'spotify',
    name: 'Spotify',
    category: 'Media',
    androidIntent: 'intent://open.spotify.com/#Intent;scheme=https;package=com.spotify.music;end',
    fallbackUrl: 'https://open.spotify.com',
    iconKey: 'music',
  },
  {
    id: 'phone',
    name: 'Phone',
    category: 'Calling',
    androidIntent: 'tel:',
    fallbackUrl: 'tel:',
    iconKey: 'phone',
  },
  {
    id: 'messages',
    name: 'Messages',
    category: 'Messaging',
    androidIntent: 'sms:',
    fallbackUrl: 'sms:',
    iconKey: 'sms',
  },
  {
    id: 'calendar',
    name: 'Calendar',
    category: 'Productivity',
    androidIntent: 'intent://#Intent;package=com.google.android.calendar;end',
    fallbackUrl: 'https://calendar.google.com',
    iconKey: 'calendar',
  },
];

export interface AndroidSettingPanel {
  id: string;
  label: string;
  description: string;
  intentUrl: string;
  iconKey: 'wifi' | 'bluetooth' | 'display' | 'sound' | 'battery' | 'location' | 'apps' | 'security';
}

export const ANDROID_SETTINGS_PANELS: AndroidSettingPanel[] = [
  {
    id: 'wifi',
    label: 'Wi-Fi Settings',
    description: 'Manage wireless networks and saved hotspots',
    intentUrl: 'intent:#Intent;action=android.settings.WIFI_SETTINGS;end',
    iconKey: 'wifi',
  },
  {
    id: 'bluetooth',
    label: 'Bluetooth Settings',
    description: 'Pair headphones, watches, and audio devices',
    intentUrl: 'intent:#Intent;action=android.settings.BLUETOOTH_SETTINGS;end',
    iconKey: 'bluetooth',
  },
  {
    id: 'display',
    label: 'Display Settings',
    description: 'System brightness, refresh rate, and dark theme',
    intentUrl: 'intent:#Intent;action=android.settings.DISPLAY_SETTINGS;end',
    iconKey: 'display',
  },
  {
    id: 'sound',
    label: 'Sound & Vibration',
    description: 'Media volume, ringtones, and notification sounds',
    intentUrl: 'intent:#Intent;action=android.settings.SOUND_SETTINGS;end',
    iconKey: 'sound',
  },
  {
    id: 'battery',
    label: 'Battery Settings',
    description: 'Power usage, battery saver, and background limits',
    intentUrl: 'intent:#Intent;action=android.settings.BATTERY_SAVER_SETTINGS;end',
    iconKey: 'battery',
  },
  {
    id: 'location',
    label: 'Location Settings',
    description: 'GPS access and app location permissions',
    intentUrl: 'intent:#Intent;action=android.settings.LOCATION_SOURCE_SETTINGS;end',
    iconKey: 'location',
  },
  {
    id: 'apps',
    label: 'App Permissions',
    description: 'Review microphone, camera, and contact access',
    intentUrl: 'intent:#Intent;action=android.settings.APPLICATION_SETTINGS;end',
    iconKey: 'apps',
  },
  {
    id: 'accessibility',
    label: 'Accessibility',
    description: 'Optional Android accessibility controls',
    intentUrl: 'intent:#Intent;action=android.settings.ACCESSIBILITY_SETTINGS;end',
    iconKey: 'security',
  },
];
