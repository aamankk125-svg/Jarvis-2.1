import {
  ANDROID_SETTINGS_PANELS,
  type AppShortcut,
  type ContactEntry,
  type PendingConfirmation,
  type SectionId,
} from '../types';

export function isAndroidDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /android/i.test(navigator.userAgent);
}

export function sanitizeExternalUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('tel:') ||
    trimmed.startsWith('sms:') ||
    trimmed.startsWith('intent:') ||
    trimmed.startsWith('mailto:')
  ) {
    return trimmed;
  }
  return null;
}

export function sanitizePhoneForHref(phone: string): string {
  return phone.replace(/[^\d+]/g, '');
}

export function buildWhatsAppUrl(phone: string, text?: string): string {
  const digits = phone.replace(/[^\d]/g, '');
  const query = text ? `?text=${encodeURIComponent(text)}` : '';
  return digits ? `https://wa.me/${digits}${query}` : `https://wa.me/${query}`;
}

export function buildSmsUrl(phone: string, text?: string): string {
  const clean = sanitizePhoneForHref(phone);
  const query = text ? `?body=${encodeURIComponent(text)}` : '';
  return `sms:${clean}${query}`;
}

export function launchIntentOrUrl(intentUrl: string, fallbackUrl?: string): void {
  const safeIntent = sanitizeExternalUrl(intentUrl);
  const safeFallback = fallbackUrl ? sanitizeExternalUrl(fallbackUrl) : null;
  const target = isAndroidDevice() && safeIntent ? safeIntent : safeFallback || safeIntent;
  if (!target) return;

  const anchor = document.createElement('a');
  anchor.href = target;
  if (target.startsWith('http://') || target.startsWith('https://')) {
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
  }
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

export interface ParsedVoiceCommand {
  kind:
    | 'confirm'
    | 'navigate'
    | 'research'
    | 'open_setting'
    | 'chat'
    | 'contact_not_found'
    | 'draft_message';
  spokenReply: string;
  section?: SectionId;
  query?: string;
  confirmation?: PendingConfirmation;
  draftContact?: ContactEntry;
  draftText?: string;
  draftChannel?: 'whatsapp' | 'sms';
}

export function parseJarvisCommand(
  rawText: string,
  apps: AppShortcut[],
  contacts: ContactEntry[],
): ParsedVoiceCommand {
  const text = rawText.trim();
  const lower = text.toLowerCase().replace(/^hey\s+jarvis[,.\s]*/i, '').replace(/^jarvis[,.\s]*/i, '').trim();

  if (!lower) {
    return {
      kind: 'chat',
      spokenReply: 'Yes, Sir?',
    };
  }

  // Open camera
  if (/^(open|launch|start)\s+(the\s+)?camera\b/i.test(lower) || /take a (photo|picture|selfie)/i.test(lower)) {
    return {
      kind: 'navigate',
      section: 'camera',
      spokenReply: 'Opening the camera interface now, Sir.',
    };
  }

  // Open voice settings
  if (/^(open|go to|show)\s+(voice\s+settings?|voice\s+config)/i.test(lower)) {
    return {
      kind: 'navigate',
      section: 'voiceSettings',
      spokenReply: 'Opening Voice Settings, Sir.',
    };
  }

  // Open AI configuration
  if (/^(open|go to|show)\s+(ai\s+config|groq|api\s+settings?)/i.test(lower)) {
    return {
      kind: 'navigate',
      section: 'aiConfig',
      spokenReply: 'Opening AI Configuration, Sir.',
    };
  }

  // Open system status
  if (/^(open|go to|show)\s+(system\s+status|diagnostics|battery\s+status)/i.test(lower)) {
    return {
      kind: 'navigate',
      section: 'system',
      spokenReply: 'Displaying System Status, Sir.',
    };
  }

  // Open Android settings panels (Wi-Fi, Bluetooth, Display, Sound, Battery, Location)
  const settingsMatch = lower.match(/^(?:open|show|go to)\s+(wi-?fi|bluetooth|display|brightness|sound|audio|battery|location|gps|accessibility|app permissions?)(?:\s+settings?)?$/i);
  if (settingsMatch) {
    const keyword = settingsMatch[1].toLowerCase();
    const mapKey =
      keyword.includes('wi')
        ? 'wifi'
        : keyword.includes('blue')
          ? 'bluetooth'
          : keyword.includes('disp') || keyword.includes('bright')
            ? 'display'
            : keyword.includes('sound') || keyword.includes('audio')
              ? 'sound'
              : keyword.includes('batt')
                ? 'battery'
                : keyword.includes('loc') || keyword.includes('gps')
                  ? 'location'
                  : keyword.includes('access')
                    ? 'accessibility'
                    : 'apps';
    const panel = ANDROID_SETTINGS_PANELS.find((p) => p.id === mapKey);
    if (panel) {
      return {
        kind: 'open_setting',
        section: 'phone',
        spokenReply: `Preparing to open ${panel.label}, Sir. Please confirm.`,
        confirmation: {
          id: crypto.randomUUID(),
          type: 'open_app',
          title: `Open ${panel.label}`,
          description: panel.description,
          confirmLabel: 'Open Settings Panel',
          actionUrl: panel.intentUrl,
          fallbackUrl: undefined,
        },
      };
    }
  }

  // Generic "open settings"
  if (/^(open|launch|go to)\s+(phone\s+)?settings?$/i.test(lower)) {
    return {
      kind: 'navigate',
      section: 'phone',
      spokenReply: 'Opening Phone Control, Sir.',
    };
  }

  // Call a contact ("call Rahul")
  const callMatch = lower.match(/^(?:please\s+)?(?:call|dial|phone)\s+(.+)$/i);
  if (callMatch) {
    const target = callMatch[1].replace(/[.!?]+$/, '').trim();
    const contact = contacts.find((c) =>
      c.name.toLowerCase().includes(target.toLowerCase()),
    );
    if (contact) {
      return {
        kind: 'confirm',
        spokenReply: `I found ${contact.name}. Please confirm before I open the dialer.`,
        confirmation: {
          id: crypto.randomUUID(),
          type: 'call',
          title: `Call ${contact.name}?`,
          description: `This will open your phone dialer with ${contact.phone}. No call is placed until you confirm on the dialer.`,
          confirmLabel: 'Open Dialer',
          recipientName: contact.name,
          phoneNumber: contact.phone,
          actionUrl: `tel:${sanitizePhoneForHref(contact.phone)}`,
        },
      };
    }
    return {
      kind: 'contact_not_found',
      section: 'contacts',
      spokenReply: `I could not find ${target} in your saved contacts, Sir. Opening Contacts so you can add or pick them.`,
    };
  }

  // Find a contact ("find Rahul")
  const findMatch = lower.match(/^(?:find|search\s+contacts?\s+for|look\s+up\s+contact)\s+(.+)$/i);
  if (findMatch) {
    const target = findMatch[1].replace(/[.!?]+$/, '').trim();
    const contact = contacts.find((c) =>
      c.name.toLowerCase().includes(target.toLowerCase()),
    );
    if (contact) {
      return {
        kind: 'navigate',
        section: 'contacts',
        query: contact.name,
        spokenReply: `Found ${contact.name} at ${contact.phone}, Sir. Opening Contacts.`,
      };
    }
    return {
      kind: 'navigate',
      section: 'contacts',
      query: target,
      spokenReply: `I didn't find a saved contact named ${target}, Sir. Showing Contacts.`,
    };
  }

  // Message a contact ("message Rahul on WhatsApp saying I will arrive soon")
  const msgMatch = lower.match(
    /^(?:message|text|send\s+a?\s*message\s+to)\s+(.+?)(?:\s+on\s+(whatsapp|sms|messages?))?(?:\s+(?:saying|that|:)\s+(.+))?$/i,
  );
  if (msgMatch) {
    const targetName = msgMatch[1].replace(/[.!?]+$/, '').trim();
    const channel: 'whatsapp' | 'sms' = msgMatch[2]?.toLowerCase().includes('whatsapp')
      ? 'whatsapp'
      : 'sms';
    const messageBody = msgMatch[3]?.trim() || '';
    const contact = contacts.find((c) =>
      c.name.toLowerCase().includes(targetName.toLowerCase()),
    );
    if (contact) {
      const actionUrl =
        channel === 'whatsapp'
          ? buildWhatsAppUrl(contact.phone, messageBody)
          : buildSmsUrl(contact.phone, messageBody);
      return {
        kind: 'confirm',
        spokenReply: `I have prepared a ${channel === 'whatsapp' ? 'WhatsApp' : 'SMS'} draft for ${contact.name}. Please review and confirm before opening.`,
        confirmation: {
          id: crypto.randomUUID(),
          type: channel,
          title: `Message ${contact.name} on ${channel === 'whatsapp' ? 'WhatsApp' : 'SMS'}`,
          description: 'Review your draft before opening the messaging app. Messages are never sent automatically.',
          confirmLabel: channel === 'whatsapp' ? 'Open WhatsApp Draft' : 'Open SMS Draft',
          recipientName: contact.name,
          phoneNumber: contact.phone,
          messageBody,
          actionUrl,
        },
      };
    }
    return {
      kind: 'draft_message',
      section: 'contacts',
      query: targetName,
      draftText: messageBody,
      draftChannel: channel,
      spokenReply: `I couldn't find ${targetName} in saved contacts. Opening Contacts so you can select or add them first.`,
    };
  }

  // Open installed app ("open YouTube", "open WhatsApp")
  const openMatch = lower.match(/^(?:open|launch|start)\s+(.+)$/i);
  if (openMatch) {
    const targetApp = openMatch[1].replace(/[.!?]+$/, '').trim().toLowerCase();
    const matched = apps.find(
      (a) =>
        a.name.toLowerCase() === targetApp ||
        a.id.toLowerCase() === targetApp ||
        a.name.toLowerCase().includes(targetApp),
    );
    if (matched) {
      return {
        kind: 'confirm',
        spokenReply: `Ready to open ${matched.name}, Sir.`,
        confirmation: {
          id: crypto.randomUUID(),
          type: 'open_app',
          title: `Open ${matched.name}?`,
          description: isAndroidDevice()
            ? `Uses Android intent to launch ${matched.name} if installed.`
            : `Opens ${matched.name} in a new tab on desktop browsers.`,
          confirmLabel: `Launch ${matched.name}`,
          actionUrl: matched.androidIntent,
          fallbackUrl: matched.fallbackUrl,
        },
      };
    }
  }

  // Research command ("research ...", "search the web for ...")
  const researchMatch = lower.match(/^(?:research|search\s+(?:the\s+)?(?:web|internet)\s+for|look\s+up\s+online)\s+(.+)$/i);
  if (researchMatch) {
    return {
      kind: 'research',
      section: 'research',
      query: researchMatch[1].trim(),
      spokenReply: `Initiating live web research on ${researchMatch[1].trim()}, Sir.`,
    };
  }

  return {
    kind: 'chat',
    spokenReply: '',
  };
}
