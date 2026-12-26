/**
 * Voice typing for the concierge, with the browser's own speech recognition (the Web Speech API).
 *
 * Where the words are made matters, so the app says so: where the browser can transcribe on the device
 * (Chrome's on-device recognition, asked for with processLocally) it does, and says so; otherwise the
 * browser sends the audio to its maker's speech service while you speak. The app itself never receives
 * or stores audio, only the text the person chooses to send. Browsers without the API (Firefox) simply
 * get no microphone button.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

const Recognition = () => (typeof window === 'undefined' ? null : window.SpeechRecognition || window.webkitSpeechRecognition || null);

export const voiceTypingSupported = () => Boolean(Recognition()) && window.isSecureContext !== false;

export const VOICE_LANGS = Object.freeze([
  { code: 'en-US', label: 'English', lang: 'en' },
  { code: 'ur-PK', label: 'اردو', lang: 'ur' },
]);

/** Can this browser transcribe `lang` on the device? Only a definite yes counts. */
export async function onDeviceAvailable(lang) {
  const C = Recognition();
  try {
    if (!C || typeof C.available !== 'function') return false;
    return (await C.available({ langs: [lang], processLocally: true })) === 'available';
  } catch {
    return false;
  }
}

const CONSENT_KEY = 'ep:voice-consent';
export const voiceConsent = {
  given() { try { return window.localStorage.getItem(CONSENT_KEY) === '1'; } catch { return false; } },
  give() { try { window.localStorage.setItem(CONSENT_KEY, '1'); } catch { /* private mode: asked again next time */ } },
};

const MESSAGES = {
  'not-allowed': 'Microphone access is blocked. Allow it from the address bar to type by voice.',
  'service-not-allowed': 'This browser does not allow voice typing here.',
  'no-speech': 'Nothing was heard. Tap the microphone and try again.',
  'audio-capture': 'No microphone was found.',
  network: 'Voice typing needs an internet connection in this browser.',
  'language-not-supported': 'This browser cannot transcribe that language yet.',
};

/**
 * `onText(text, done)` receives the words heard so far in this session (interim words included) as they
 * arrive, and once more with `done` when listening ends.
 */
export function useVoiceTyping({ onText }) {
  const [status, setStatus] = useState('idle'); // idle | listening
  const [error, setError] = useState('');
  const [onDevice, setOnDevice] = useState(false);
  const recRef = useRef(null);
  const textRef = useRef(onText);
  textRef.current = onText;

  useEffect(() => () => { try { recRef.current?.abort(); } catch { /* already stopped */ } }, []);

  const stop = useCallback(() => { try { recRef.current?.stop(); } catch { /* already stopped */ } }, []);

  const start = useCallback(async (lang) => {
    const C = Recognition();
    if (!C) return;
    const prev = recRef.current;
    recRef.current = null;
    if (prev) { prev.onend = null; prev.onresult = null; prev.onerror = null; try { prev.abort(); } catch { /* already stopped */ } }
    setError('');
    const rec = new C();
    rec.lang = lang;
    rec.interimResults = true;
    rec.continuous = true;
    rec.maxAlternatives = 1;
    const local = (await onDeviceAvailable(lang)) && 'processLocally' in rec;
    if (local) rec.processLocally = true;
    setOnDevice(local);
    let heard = '';
    rec.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i += 1) {
        const r = e.results[i];
        if (r.isFinal) heard += r[0].transcript; else interim += r[0].transcript;
      }
      textRef.current?.(heard + interim, false);
    };
    rec.onerror = (e) => { if (e.error !== 'aborted') setError(MESSAGES[e.error] || 'Voice typing stopped unexpectedly. Try again.'); };
    rec.onend = () => {
      if (recRef.current !== rec) return;
      recRef.current = null;
      setStatus('idle');
      textRef.current?.(heard, true);
    };
    recRef.current = rec;
    try {
      rec.start();
      setStatus('listening');
    } catch {
      recRef.current = null;
      setStatus('idle');
      setError('Voice typing could not start. Try again.');
    }
  }, []);

  return { supported: voiceTypingSupported(), status, error, onDevice, start, stop, clearError: useCallback(() => setError(''), []) };
}
