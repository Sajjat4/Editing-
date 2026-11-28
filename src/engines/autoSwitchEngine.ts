import { ApiRequestError, completeWithProfile, type ProviderProfile } from './apiManager';

export interface RouteAttempt { profileId: string; profileName: string; model: string; ok: boolean; message: string; }
export interface RoutedResult { text: string; profile: ProviderProfile; attempts: RouteAttempt[]; switched: boolean; }

const isDeepSeekFlash = (model: string) => /(?:deepseek\/)?deepseek-v?4[._-]1[-_/]flash|deepseek[-/]v?4[._-]1[-_/]flash/i.test(model);
const isAnyDeepSeekFlash = (model: string) => /deepseek.*flash|flash.*deepseek/i.test(model);

export function orderRoutes(profiles: ProviderProfile[], activeProfileId?: string): ProviderProfile[] {
  const available = profiles.filter(p => p.enabled && p.apiKey.trim() && (p.selectedModel.trim() || p.models.length));
  const chooseModel = (profile: ProviderProfile, matcher: (model: string) => boolean): ProviderProfile | undefined => {
    const model = [profile.selectedModel, ...profile.models].find(id => id && matcher(id));
    return model ? { ...profile, selectedModel: model } : undefined;
  };
  const exact = available.map(p => chooseModel(p, isDeepSeekFlash)).find(Boolean);
  const closest = available.map(p => chooseModel(p, isAnyDeepSeekFlash)).find(p => p && p.id !== exact?.id);
  const active = available.find(p => p.id === activeProfileId);
  const rest = available.filter(p => p.id !== active?.id && p.id !== exact?.id && p.id !== closest?.id).sort((a, b) => {
    const healthRank = (p: ProviderProfile) => p.health === 'healthy' ? 0 : p.health === 'error' ? 2 : 1;
    return healthRank(a) - healthRank(b) || a.priority - b.priority;
  });
  const routes = [exact, closest, active, ...rest].filter(Boolean) as ProviderProfile[];
  return routes.filter((p, i) => routes.findIndex(q => q.id === p.id) === i);
}

export async function generateWithFailover(
  profiles: ProviderProfile[], activeProfileId: string | undefined, prompt: string, systemPrompt: string | undefined,
  onSwitch: (profile: ProviderProfile, reason: string) => void,
): Promise<RoutedResult> {
  const routes = orderRoutes(profiles, activeProfileId);
  if (!routes.length) throw new ApiRequestError('No active API route. Add a key, choose a model and enable the profile.');
  const attempts: RouteAttempt[] = [];
  let lastError: unknown;
  for (const profile of routes) {
    try {
      const text = await completeWithProfile(profile, prompt, systemPrompt);
      attempts.push({ profileId: profile.id, profileName: profile.name, model: profile.selectedModel, ok: true, message: 'Connected' });
      return { text, profile, attempts, switched: profile.id !== activeProfileId };
    } catch (error) {
      lastError = error;
      const message = error instanceof Error ? error.message : 'Unknown provider error';
      attempts.push({ profileId: profile.id, profileName: profile.name, model: profile.selectedModel, ok: false, message });
      const retryable = error instanceof ApiRequestError ? error.retryable || [400, 401, 402, 403, 404].includes(error.status ?? 0) : true;
      if (!retryable) break;
      const next = routes[routes.indexOf(profile) + 1];
      if (next) onSwitch(next, message);
    }
  }
  throw new ApiRequestError(`All configured AI routes failed. ${lastError instanceof Error ? lastError.message : ''}`);
}
