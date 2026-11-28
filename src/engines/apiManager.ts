export type ApiMode = 'openai' | 'gemini-native';
export type HealthState = 'idle' | 'testing' | 'healthy' | 'error';

export interface ProviderProfile {
  id: string;
  name: string;
  baseUrl: string;
  apiKey: string;
  mode: ApiMode;
  enabled: boolean;
  priority: number;
  models: string[];
  selectedModel: string;
  health: HealthState;
  latencyMs?: number;
  lastError?: string;
  lastTestedAt?: string;
}

const STORAGE_KEY = 'frameforge.api-profiles.v1';
const DEFAULT_PROFILES: ProviderProfile[] = [
  { id: 'openrouter', name: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', apiKey: '', mode: 'openai', enabled: false, priority: 1, models: [], selectedModel: '' , health: 'idle' },
  { id: 'groq', name: 'Groq', baseUrl: 'https://api.groq.com/openai/v1', apiKey: '', mode: 'openai', enabled: false, priority: 2, models: [], selectedModel: '', health: 'idle' },
  { id: 'gemini', name: 'Google Gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', apiKey: '', mode: 'openai', enabled: false, priority: 3, models: [], selectedModel: '', health: 'idle' },
  { id: 'apiqik', name: 'Apiqik', baseUrl: 'https://api.apiqik.com/v1', apiKey: '', mode: 'openai', enabled: false, priority: 4, models: [], selectedModel: '', health: 'idle' },
  { id: 'tokenharbor', name: 'TokenHarbor', baseUrl: 'https://tokenharbor.ai/v1', apiKey: '', mode: 'openai', enabled: false, priority: 5, models: [], selectedModel: '', health: 'idle' },
];

export class ApiRequestError extends Error {
  status?: number;
  retryable: boolean;
  constructor(message: string, status?: number, retryable = false) {
    super(message); this.name = 'ApiRequestError'; this.status = status; this.retryable = retryable;
  }
}

export function loadProfiles(): ProviderProfile[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PROFILES.map(p => ({ ...p }));
    const saved = JSON.parse(raw) as ProviderProfile[];
    const merged = DEFAULT_PROFILES.map(seed => saved.find(p => p.id === seed.id) ?? { ...seed });
    return [...merged, ...saved.filter(p => !DEFAULT_PROFILES.some(seed => seed.id === p.id))];
  } catch {
    return DEFAULT_PROFILES.map(p => ({ ...p }));
  }
}

export function saveProfiles(profiles: ProviderProfile[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(profiles));
}

export function createCustomProfile(name: string, baseUrl: string): ProviderProfile {
  return { id: `custom-${crypto.randomUUID()}`, name, baseUrl: baseUrl.replace(/\/$/, ''), apiKey: '', mode: 'openai', enabled: false, priority: 20, models: [], selectedModel: '', health: 'idle' };
}

function normalizedBase(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

function parseError(body: unknown, fallback: string): string {
  if (typeof body === 'string') return body.slice(0, 280) || fallback;
  if (body && typeof body === 'object') {
    const obj = body as { error?: { message?: string } | string; message?: string; detail?: string };
    if (typeof obj.error === 'string') return obj.error.slice(0, 280);
    if (obj.error?.message) return obj.error.message.slice(0, 280);
    if (obj.message) return obj.message.slice(0, 280);
    if (obj.detail) return obj.detail.slice(0, 280);
  }
  return fallback;
}

async function fetchJson(url: string, init: RequestInit, timeoutMs = 12000): Promise<{ response: Response; data: any }> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    let data: any = null;
    const text = await response.text();
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    if (!response.ok) {
      const retryable = [408, 409, 425, 429, 500, 502, 503, 504].includes(response.status);
      throw new ApiRequestError(parseError(data, `HTTP ${response.status}`), response.status, retryable);
    }
    return { response, data };
  } catch (error) {
    if (error instanceof ApiRequestError) throw error;
    const isAbort = error instanceof DOMException && error.name === 'AbortError';
    throw new ApiRequestError(isAbort ? 'Request timed out. Check provider latency or retry.' : `Network/CORS error: ${error instanceof Error ? error.message : 'Unable to reach provider'}`, undefined, true);
  } finally { window.clearTimeout(timer); }
}

function authHeaders(profile: ProviderProfile): HeadersInit {
  return profile.mode === 'gemini-native'
    ? { 'Content-Type': 'application/json', 'x-goog-api-key': profile.apiKey }
    : { 'Content-Type': 'application/json', Authorization: `Bearer ${profile.apiKey}`, 'HTTP-Referer': window.location.origin, 'X-Title': 'FrameForge AI Studio' };
}

export async function fetchProviderModels(profile: ProviderProfile): Promise<string[]> {
  if (!profile.apiKey.trim()) throw new ApiRequestError('Add an API key before fetching models.');
  const base = normalizedBase(profile.mode === 'gemini-native' ? profile.baseUrl.replace(/\/openai$/i, '') : profile.baseUrl);
  const url = profile.mode === 'gemini-native'
    ? `${base}/models?key=${encodeURIComponent(profile.apiKey)}`
    : `${base}/models`;
  const { data } = await fetchJson(url, { method: 'GET', headers: authHeaders(profile) });
  const rows = profile.mode === 'gemini-native' ? data?.models : data?.data;
  const models = (Array.isArray(rows) ? rows : []).map((row: any) => String(row.id ?? row.name ?? '').replace(/^models\//, '')).filter(Boolean);
  if (!models.length) throw new ApiRequestError('The provider returned no model IDs. Enter a model ID manually or check the endpoint.');
  return [...new Set(models)].sort((a, b) => a.localeCompare(b));
}

export async function pingModel(profile: ProviderProfile, model = profile.selectedModel): Promise<number> {
  if (!profile.apiKey.trim()) throw new ApiRequestError('API key is empty.');
  if (!model.trim()) throw new ApiRequestError('Select or enter a model ID first.');
  const start = performance.now();
  const base = normalizedBase(profile.mode === 'gemini-native' ? profile.baseUrl.replace(/\/openai$/i, '') : profile.baseUrl);
  if (profile.mode === 'gemini-native') {
    const url = `${base}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(profile.apiKey)}`;
    await fetchJson(url, { method: 'POST', headers: authHeaders(profile), body: JSON.stringify({ contents: [{ parts: [{ text: 'Reply with OK.' }] }], generationConfig: { maxOutputTokens: 5, temperature: 0 } }) });
  } else {
    await fetchJson(`${base}/chat/completions`, { method: 'POST', headers: authHeaders(profile), body: JSON.stringify({ model, messages: [{ role: 'user', content: 'Reply with OK.' }], max_tokens: 5, temperature: 0 }) });
  }
  return Math.round(performance.now() - start);
}

export async function completeWithProfile(profile: ProviderProfile, prompt: string, systemPrompt?: string): Promise<string> {
  const base = normalizedBase(profile.mode === 'gemini-native' ? profile.baseUrl.replace(/\/openai$/i, '') : profile.baseUrl);
  if (profile.mode === 'gemini-native') {
    const url = `${base}/models/${encodeURIComponent(profile.selectedModel)}:generateContent?key=${encodeURIComponent(profile.apiKey)}`;
    const { data } = await fetchJson(url, { method: 'POST', headers: authHeaders(profile), body: JSON.stringify({ contents: [{ parts: [{ text: `${systemPrompt ? `${systemPrompt}\n\n` : ''}${prompt}` }] }], generationConfig: { maxOutputTokens: 1800, temperature: 0.65 } }) }, timeoutMsForGeneration());
    const text = data?.candidates?.[0]?.content?.parts?.map((p: any) => p.text ?? '').join('') ?? '';
    if (!text) throw new ApiRequestError('Gemini returned an empty response.');
    return text;
  }
  const messages = [ ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []), { role: 'user', content: prompt } ];
  const { data } = await fetchJson(`${base}/chat/completions`, { method: 'POST', headers: authHeaders(profile), body: JSON.stringify({ model: profile.selectedModel, messages, max_tokens: 1800, temperature: 0.65 }) }, timeoutMsForGeneration());
  const text = data?.choices?.[0]?.message?.content;
  if (typeof text !== 'string' || !text.trim()) throw new ApiRequestError('Provider returned an empty chat completion.');
  return text;
}

function timeoutMsForGeneration(): number { return 45000; }
export const defaultProviderProfiles = DEFAULT_PROFILES;
