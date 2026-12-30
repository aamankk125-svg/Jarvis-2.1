import { useCallback, useEffect, useRef, useState } from 'react';
import type { VoiceSettings } from '../types';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
}

interface SpeechRecognitionLike extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onstart: ((ev: Event) => void) | null;
  onend: ((ev: Event) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function selectPreferredVoice(
  voices: SpeechSynthesisVoice[],
  settings: VoiceSettings,
): SpeechSynthesisVoice | null {
  if (voices.length === 0) return null;
  if (settings.voiceURI) {
    const exact = voices.find((v) => v.voiceURI === settings.voiceURI);
    if (exact) return exact;
  }

  let pool = voices;
  if (settings.downloadedOnly) {
    const locals = pool.filter((v) => v.localService);
    if (locals.length > 0) pool = locals;
  }

  const britishMaleHints = [
    /google uk english male/i,
    /daniel/i,
    /george/i,
    /arthur/i,
    /oliver/i,
    /ryan/i,
    /malcolm/i,
    /alfie/i,
    /thomas/i,
    /libby|serena|martha/i,
  ];
  const maleHints = /male|daniel|george|arthur|oliver|ryan|james|david|mark|alex|guy|christopher|rishi|prabhat|fred/i;
  const femaleHints = /female|kate|serena|susan|hazel|libby|sonia|samantha|victoria|karen|moira|zira|tessa|neerja/i;

  const isEnGb = (v: SpeechSynthesisVoice) =>
    /en[-_]gb/i.test(v.lang) || /british|uk\b/i.test(v.name);

  if (settings.genderPreference === 'male') {
    const gbMale = pool.find(
      (v) =>
        isEnGb(v) &&
        (maleHints.test(v.name) ||
          britishMaleHints.slice(0, 9).some((rx) => rx.test(v.name))) &&
        !femaleHints.test(v.name),
    );
    if (gbMale) return gbMale;
  } else if (settings.genderPreference === 'female') {
    const gbFemale = pool.find((v) => isEnGb(v) && femaleHints.test(v.name));
    if (gbFemale) return gbFemale;
  }

  if (settings.accentFilter && settings.accentFilter !== 'all') {
    const accentPrefix = settings.accentFilter.toLowerCase();
    const byAccent = pool.find((v) =>
      v.lang.toLowerCase().startsWith(accentPrefix),
    );
    if (byAccent) return byAccent;
  }

  const anyGb = pool.find(isEnGb);
  if (anyGb) return anyGb;

  const anyEn = pool.find((v) => /^en/i.test(v.lang));
  return anyEn ?? pool[0] ?? null;
}

interface UseJarvisVoiceOptions {
  settings: VoiceSettings;
  onFinalTranscript: (text: string) => void;
}

export function useJarvisVoice({
  settings,
  onFinalTranscript,
}: UseJarvisVoiceOptions) {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isWakeMode, setIsWakeMode] = useState(false);
  const [isWakePaused, setIsWakePaused] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [audioLevel, setAudioLevel] = useState(0);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [ttsAvailable, setTtsAvailable] = useState(
    typeof window !== 'undefined' && 'speechSynthesis' in window,
  );
  const recognitionSupported = Boolean(getSpeechRecognitionCtor());

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const customAudioRef = useRef<HTMLAudioElement | null>(null);
  const wakeActiveRef = useRef(false);
  const wakePausedRef = useRef(false);
  const isSpeakingRef = useRef(false);
  const settingsRef = useRef(settings);
  const onTranscriptRef = useRef(onFinalTranscript);
  const wakeAwaitingCommandRef = useRef(false);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    onTranscriptRef.current = onFinalTranscript;
  }, [onFinalTranscript]);

  useEffect(() => {
    isSpeakingRef.current = isSpeaking;
  }, [isSpeaking]);

  useEffect(() => {
    wakeActiveRef.current = isWakeMode;
  }, [isWakeMode]);

  useEffect(() => {
    wakePausedRef.current = isWakePaused;
  }, [isWakePaused]);

  // Load SpeechSynthesis voices
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setTtsAvailable(false);
      return;
    }
    setTtsAvailable(true);
    const updateVoices = () => {
      const list = window.speechSynthesis.getVoices();
      if (list.length > 0) setVoices(list);
    };
    updateVoices();
    window.speechSynthesis.addEventListener('voiceschanged', updateVoices);
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', updateVoices);
    };
  }, []);

  const stopMeter = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setAudioLevel(0);
  }, []);

  const startMeter = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i];
        const avg = sum / data.length / 255;
        setAudioLevel(Math.min(1, avg * 1.9));
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch {
      // SpeechRecognition can still operate without the meter
    }
  }, []);

  const stopSpeaking = useCallback(() => {
    if (customAudioRef.current) {
      customAudioRef.current.pause();
      customAudioRef.current.currentTime = 0;
      customAudioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  }, []);

  const speak = useCallback(
    async (text: string, options?: { isGreeting?: boolean }): Promise<boolean> => {
      const cleanText = text
        .replace(/[*_`#]+/g, '')
        .replace(/https?:\/\/\S+/g, '')
        .trim();
      if (!cleanText) return false;

      stopSpeaking();
      const cfg = settingsRef.current;

      // Custom HTTPS TTS provider if configured
      if (cfg.useCustomTts && cfg.customTtsEndpoint.trim()) {
        try {
          setIsSpeaking(true);
          const response = await fetch('/api/tts/custom', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(cfg.customTtsApiKey.trim()
                ? { 'x-tts-api-key': cfg.customTtsApiKey.trim() }
                : {}),
            },
            body: JSON.stringify({
              endpointUrl: cfg.customTtsEndpoint.trim(),
              model: cfg.customTtsModel || 'tts-1',
              voice: cfg.customTtsVoice || 'onyx',
              text: cleanText,
              speed: cfg.rate,
            }),
          });
          if (!response.ok) throw new Error('Custom TTS failed');
          const blob = await response.blob();
          const url = URL.createObjectURL(blob);
          const audio = new Audio(url);
          audio.volume = Math.max(0, Math.min(1, cfg.volume));
          customAudioRef.current = audio;
          audio.onended = () => {
            URL.revokeObjectURL(url);
            setIsSpeaking(false);
            customAudioRef.current = null;
          };
          audio.onerror = () => {
            URL.revokeObjectURL(url);
            setIsSpeaking(false);
            customAudioRef.current = null;
          };
          await audio.play();
          setAutoplayBlocked(false);
          return true;
        } catch {
          setIsSpeaking(false);
          // Fall through to browser SpeechSynthesis
        }
      }

      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        setTtsAvailable(false);
        return false;
      }

      return new Promise<boolean>((resolve) => {
        try {
          const synth = window.speechSynthesis;
          const utterance = new SpeechSynthesisUtterance(cleanText);
          const available = synth.getVoices();
          const chosen = selectPreferredVoice(available, cfg);
          if (chosen) {
            utterance.voice = chosen;
            utterance.lang = chosen.lang;
          } else {
            utterance.lang = cfg.accentFilter && cfg.accentFilter !== 'all' ? cfg.accentFilter : 'en-GB';
          }
          utterance.rate = Math.max(0.5, Math.min(2, cfg.rate));
          utterance.pitch = Math.max(0.5, Math.min(1.6, cfg.pitch));
          utterance.volume = Math.max(0, Math.min(1, cfg.volume));

          let settled = false;
          const finish = (ok: boolean) => {
            if (!settled) {
              settled = true;
              resolve(ok);
            }
          };

          utterance.onstart = () => {
            setIsSpeaking(true);
            setAutoplayBlocked(false);
            finish(true);
          };
          utterance.onend = () => {
            setIsSpeaking(false);
            finish(true);
          };
          utterance.onerror = (ev) => {
            setIsSpeaking(false);
            if (options?.isGreeting && (ev.error === 'not-allowed' || ev.error === 'audio-busy')) {
              setAutoplayBlocked(true);
            }
            finish(false);
          };

          synth.speak(utterance);

          // If greeting did not start quickly on mobile Chrome due to autoplay policy
          if (options?.isGreeting) {
            setTimeout(() => {
              if (!synth.speaking && !settled) {
                setAutoplayBlocked(true);
                finish(false);
              }
            }, 650);
          }
        } catch {
          setIsSpeaking(false);
          resolve(false);
        }
      });
    },
    [stopSpeaking],
  );

  const stopListening = useCallback(() => {
    wakeActiveRef.current = false;
    setIsWakeMode(false);
    setIsWakePaused(false);
    wakeAwaitingCommandRef.current = false;
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    stopMeter();
    setIsListening(false);
    setInterimTranscript('');
  }, [stopMeter]);

  const startRecognitionSession = useCallback(
    (continuousWake: boolean) => {
      const Ctor = getSpeechRecognitionCtor();
      if (!Ctor) {
        setVoiceError(
          'Speech recognition is not supported in this browser. Use Chrome on Android or type your request.',
        );
        return;
      }

      // Allow interruption: stop speaking when user starts listening
      if (isSpeakingRef.current) {
        stopSpeaking();
      }

      if (recognitionRef.current) {
        try {
          recognitionRef.current.onend = null;
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
      }

      setVoiceError(null);
      const recognition = new Ctor();
      recognition.lang =
        settingsRef.current.accentFilter &&
        settingsRef.current.accentFilter !== 'all'
          ? settingsRef.current.accentFilter
          : 'en-GB';
      recognition.continuous = continuousWake;
      recognition.interimResults = true;
      recognitionRef.current = recognition;

      recognition.onstart = () => {
        setIsListening(true);
        void startMeter();
      };

      recognition.onresult = (event) => {
        let interim = '';
        let finalText = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          const text = result[0]?.transcript ?? '';
          if (result.isFinal) finalText += `${text} `;
          else interim += text;
        }
        setInterimTranscript(interim.trim());

        const cleanFinal = finalText.trim();
        if (!cleanFinal) return;

        // Interrupt TTS if user speaks during wake mode
        if (isSpeakingRef.current) stopSpeaking();

        if (continuousWake) {
          const wake = settingsRef.current.wakePhrase.trim().toLowerCase() || 'hey jarvis';
          const lower = cleanFinal.toLowerCase();
          if (lower.includes(wake)) {
            const afterWake = lower.split(wake).slice(1).join(wake).replace(/^[,.\s]+/, '').trim();
            if (afterWake.length > 1) {
              setInterimTranscript('');
              onTranscriptRef.current(cleanFinal);
            } else {
              wakeAwaitingCommandRef.current = true;
              void speak('Yes, Sir?');
            }
            return;
          }
          if (wakeAwaitingCommandRef.current) {
            wakeAwaitingCommandRef.current = false;
            setInterimTranscript('');
            onTranscriptRef.current(cleanFinal);
          }
        } else {
          setInterimTranscript('');
          onTranscriptRef.current(cleanFinal);
        }
      };

      recognition.onerror = (ev) => {
        if (ev.error === 'no-speech' && continuousWake) return;
        if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
          setVoiceError('Microphone permission denied. Enable microphone access in browser/device settings.');
          stopListening();
          return;
        }
        if (ev.error !== 'aborted') {
          setVoiceError(`Voice recognition issue: ${ev.error}`);
        }
      };

      recognition.onend = () => {
        stopMeter();
        setIsListening(false);
        setInterimTranscript('');
        if (wakeActiveRef.current && !wakePausedRef.current) {
          setTimeout(() => {
            if (wakeActiveRef.current && !wakePausedRef.current) {
              startRecognitionSession(true);
            }
          }, 300);
        }
      };

      try {
        recognition.start();
      } catch {
        setVoiceError('Could not start microphone listening. Please tap again.');
        setIsListening(false);
      }
    },
    [speak, startMeter, stopListening, stopMeter, stopSpeaking],
  );

  const startSingleListen = useCallback(() => {
    wakeActiveRef.current = false;
    setIsWakeMode(false);
    setIsWakePaused(false);
    startRecognitionSession(false);
  }, [startRecognitionSession]);

  const toggleWakeMode = useCallback(() => {
    if (isWakeMode) {
      stopListening();
    } else {
      wakeActiveRef.current = true;
      wakePausedRef.current = false;
      setIsWakeMode(true);
      setIsWakePaused(false);
      startRecognitionSession(true);
    }
  }, [isWakeMode, startRecognitionSession, stopListening]);

  const togglePauseWake = useCallback(() => {
    if (!isWakeMode) return;
    if (isWakePaused) {
      wakePausedRef.current = false;
      setIsWakePaused(false);
      startRecognitionSession(true);
    } else {
      wakePausedRef.current = true;
      setIsWakePaused(true);
      if (recognitionRef.current) {
        try {
          recognitionRef.current.onend = null;
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
      stopMeter();
      setIsListening(false);
    }
  }, [isWakeMode, isWakePaused, startRecognitionSession, stopMeter]);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.onend = null;
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
      }
      stopMeter();
      stopSpeaking();
    };
  }, [stopMeter, stopSpeaking]);

  const activeVoice = selectPreferredVoice(voices, settings);

  return {
    voices,
    activeVoice,
    isSpeaking,
    isListening,
    isWakeMode,
    isWakePaused,
    interimTranscript,
    voiceError,
    audioLevel,
    autoplayBlocked,
    ttsAvailable,
    recognitionSupported,
    speak,
    stopSpeaking,
    startSingleListen,
    stopListening,
    toggleWakeMode,
    togglePauseWake,
    clearVoiceError: () => setVoiceError(null),
  };
}
