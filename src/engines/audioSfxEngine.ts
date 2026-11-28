export type SfxType = 'whoosh' | 'bass-drop' | 'hit' | 'riser' | 'shutter' | 'pop' | 'glitch-zap';
let audioContext: AudioContext | null = null;
function getContext(): AudioContext {
  audioContext ??= new AudioContext();
  if (audioContext.state === 'suspended') void audioContext.resume();
  return audioContext;
}

export function playSfx(type: SfxType, volume = 0.35): void {
  const ctx = getContext(); const now = ctx.currentTime; const gain = ctx.createGain();
  gain.gain.setValueAtTime(Math.max(0.001, volume), now); gain.connect(ctx.destination);
  const osc = ctx.createOscillator(); const filter = ctx.createBiquadFilter(); filter.connect(gain); osc.connect(filter);
  const duration = type === 'riser' ? 0.9 : type === 'whoosh' ? 0.45 : 0.22;
  if (type === 'whoosh') { osc.type = 'sawtooth'; osc.frequency.setValueAtTime(900, now); osc.frequency.exponentialRampToValueAtTime(90, now + duration); filter.type = 'lowpass'; filter.frequency.setValueAtTime(2800, now); filter.frequency.exponentialRampToValueAtTime(250, now + duration); }
  else if (type === 'bass-drop' || type === 'hit') { osc.type = 'sine'; osc.frequency.setValueAtTime(type === 'hit' ? 180 : 100, now); osc.frequency.exponentialRampToValueAtTime(36, now + duration); }
  else if (type === 'riser') { osc.type = 'triangle'; osc.frequency.setValueAtTime(100, now); osc.frequency.exponentialRampToValueAtTime(1000, now + duration); }
  else if (type === 'shutter') { osc.type = 'square'; osc.frequency.setValueAtTime(1500, now); osc.frequency.exponentialRampToValueAtTime(650, now + 0.06); }
  else if (type === 'pop') { osc.type = 'sine'; osc.frequency.setValueAtTime(500, now); osc.frequency.exponentialRampToValueAtTime(1100, now + 0.06); }
  else { osc.type = 'square'; osc.frequency.setValueAtTime(1400, now); osc.frequency.exponentialRampToValueAtTime(180, now + duration); }
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration); osc.start(now); osc.stop(now + duration + 0.02);
}

export async function createExportAudioTrack(
  sfxEvents: Array<{ time: number; type: SfxType }>,
  audioClips: Array<{ time: number; duration: number; url: string }>,
): Promise<MediaStreamTrack | null> {
  try {
    const ctx = getContext(); const destination = ctx.createMediaStreamDestination();
    const decoded: Array<{ clip: typeof audioClips[number]; buffer: AudioBuffer }> = [];
    for (const clip of audioClips) {
      try {
        const response = await fetch(clip.url);
        if (!response.ok) continue;
        const buffer = await ctx.decodeAudioData(await response.arrayBuffer());
        decoded.push({ clip, buffer });
      } catch { /* a source file may no longer be available after a page refresh */ }
    }
    const startAt = ctx.currentTime + 0.2;
    for (const event of sfxEvents) {
      const now = startAt + Math.max(0, event.time);
      const osc = ctx.createOscillator(); const gain = ctx.createGain(); const filter = ctx.createBiquadFilter();
      osc.connect(filter); filter.connect(gain); gain.connect(destination);
      const duration = event.type === 'riser' ? 0.9 : 0.3;
      osc.type = event.type === 'glitch-zap' ? 'square' : 'sine';
      const startFreq = event.type === 'bass-drop' ? 100 : event.type === 'riser' ? 120 : 500;
      osc.frequency.setValueAtTime(startFreq, now); osc.frequency.exponentialRampToValueAtTime(event.type === 'riser' ? 1200 : 45, now + duration);
      gain.gain.setValueAtTime(0.22, now); gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      filter.type = 'lowpass'; filter.frequency.value = 3200; osc.start(now); osc.stop(now + duration + 0.05);
    }
    for (const { clip, buffer } of decoded) {
      const source = ctx.createBufferSource(); const gain = ctx.createGain();
      source.buffer = buffer; gain.gain.value = 0.72; source.connect(gain); gain.connect(destination);
      const duration = Math.min(buffer.duration, Math.max(0.1, clip.duration));
      source.start(startAt + Math.max(0, clip.time), 0, duration);
    }
    return destination.stream.getAudioTracks()[0] ?? null;
  } catch { return null; }
}
