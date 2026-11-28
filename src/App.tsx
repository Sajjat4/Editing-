import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Dispatch, RefObject, SetStateAction } from 'react';
import {
  Aperture, AudioLines, Bot, ChevronDown, Clapperboard, Cloud, Download, FileJson, Film,
  FolderOpen, Gauge, Layers, Maximize2, MessageSquare, Mic2, MonitorPlay, MoreHorizontal,
  Music2, Pause, Play, Plus, Replace, Settings2, Sparkles, Square, Type, Upload, WandSparkles,
  X, Zap, SlidersHorizontal, CheckCircle2, AlertCircle, LoaderCircle, KeyRound, Eye, EyeOff,
  Link2, Send, FilmIcon, Smartphone, CircleHelp, Volume2, RotateCcw, Repeat2,
} from 'lucide-react';
import { CanvasPreview, type CanvasPreviewHandle } from './components/CanvasPreview';
import { Timeline } from './components/Timeline';
import { starterProject } from './data/sampleProject';
import { createCustomProfile, fetchProviderModels, loadProfiles, pingModel, saveProfiles, type ProviderProfile } from './engines/apiManager';
import { generateWithFailover } from './engines/autoSwitchEngine';
import { motionPresets, loadOpusMotionRuntime } from './engines/motionRegistry';
import { createMotionCanvasHandoff } from './engines/motionCanvasAdapter';
import { playSfx, type SfxType } from './engines/audioSfxEngine';
import { downloadProjectJson, downloadBlob, exportVideo, type ExportFormat } from './engines/videoExporter';
import type { Clip, ReferenceLink, SceneTransition, ToastMessage, TrackKind, TransitionKind, VideoProject, VfxKind } from './types';
import './styles.css';

const TOOL_ITEMS = [
  { id: 'chat', label: 'AI Director', icon: Bot }, { id: 'edit', label: 'Edit', icon: SlidersHorizontal },
  { id: 'transitions', label: 'Transitions', icon: Repeat2 }, { id: 'speed', label: 'Speed', icon: Gauge },
  { id: 'vfx', label: 'VFX', icon: Aperture }, { id: 'motion', label: 'Motion Lib', icon: WandSparkles },
  { id: 'text', label: 'Text', icon: Type }, { id: 'audio', label: 'Audio', icon: AudioLines },
  { id: 'replace', label: 'Replace', icon: Replace }, { id: 'api', label: 'API Hub', icon: KeyRound },
] as const;
type ToolId = typeof TOOL_ITEMS[number]['id'];

function uid(prefix = 'item'): string { return `${prefix}-${crypto.randomUUID()}`; }
function projectFromStorage(): VideoProject {
  try {
    const raw = localStorage.getItem('frameforge.project.v1');
    if (!raw) return starterProject;
    const parsed = JSON.parse(raw) as VideoProject;
    if (!Array.isArray(parsed.clips) || !parsed.aspect) return starterProject;
    return { ...starterProject, ...parsed, clips: parsed.clips.map(c => ({ ...c, assetUrl: undefined })), transitions: Array.isArray(parsed.transitions) ? parsed.transitions : [], references: Array.isArray(parsed.references) ? parsed.references : [] };
  } catch { return starterProject; }
}
function durationLabel(n: number): string { return `${Math.floor(n / 60).toString().padStart(2, '0')}:${(n % 60).toFixed(1).padStart(4, '0')}`; }
function clipDefaults(partial: Partial<Clip> & Pick<Clip, 'name' | 'track' | 'kind' | 'start' | 'duration'>): Clip {
  return { id: uid('clip'), color: '#7758ff', speed: 1, opacity: 1, x: 0, y: 0, scale: 1, rotation: 0, vfx: 'none', vfxIntensity: 0.45, keyframes: [], ...partial };
}
function toastMessage(message: string, tone: ToastMessage['tone'] = 'info'): ToastMessage { return { id: uid('toast'), message, tone }; }
function localStoryboard(prompt: string, current: VideoProject, refs: ReferenceLink[]): VideoProject {
  const durationMatch = prompt.match(/(\d+(?:\.\d+)?)\s*(?:sec|secs|seconds|s\b)/i);
  const total = Math.max(5, Math.min(60, durationMatch ? Number(durationMatch[1]) : 12));
  const title = prompt.trim().replace(/\s+/g, ' ').slice(0, 48) || 'YOUR IDEA IN MOTION';
  const sceneDuration = total / 3;
  const colors = ['#241251', '#092c3b', '#22102e'];
  const sceneTitles = [title.toUpperCase(), 'MAKE IT MOVE', 'THE NEXT CHAPTER'];
  const ids = [uid('scene'), uid('scene'), uid('scene')];
  const clips: Clip[] = [];
  for (let i = 0; i < 3; i++) {
    const start = i * sceneDuration;
    clips.push(clipDefaults({ id: ids[i], name: `Scene ${i + 1}`, track: 'video', kind: 'motion', start, duration: sceneDuration, color: colors[i], text: sceneTitles[i] }));
    clips.push(clipDefaults({ name: `Title ${i + 1}`, track: 'text', kind: 'text', start: start + 0.35, duration: Math.max(1, sceneDuration - 0.6), color: i === 1 ? '#25d9df' : '#ffffff', text: i === 0 ? 'CREATE\nWITHOUT LIMITS' : i === 1 ? 'DESIGNED TO MOVE' : 'YOUR STORY, ELEVATED', y: 0.18, scale: 0.86 }));
  }
  clips.push(clipDefaults({ name: 'Neon bloom', track: 'vfx', kind: 'effect', start: 0, duration: total, color: '#8663ff', vfx: prompt.toLowerCase().includes('glitch') ? 'glitch' : 'glow', vfxIntensity: 0.48 }));
  const transitions: SceneTransition[] = [
    { id: uid('transition'), leftClipId: ids[0], rightClipId: ids[1], type: prompt.toLowerCase().includes('glitch') ? 'glitch' : 'zoom', duration: 0.55 },
    { id: uid('transition'), leftClipId: ids[1], rightClipId: ids[2], type: 'cross-dissolve', duration: 0.7 },
  ];
  return { ...current, id: uid('project'), name: prompt.trim().slice(0, 36) || 'AI Generated Project', duration: total, clips, transitions, references: refs, updatedAt: new Date().toISOString() };
}
function projectFromAiReply(reply: string, prompt: string, current: VideoProject, refs: ReferenceLink[]): VideoProject | null {
  try {
    const clean = reply.replace(/```(?:json)?/gi, '').replace(/```/g, '').trim();
    const start = clean.indexOf('{'); const end = clean.lastIndexOf('}');
    if (start < 0 || end <= start) return null;
    const data = JSON.parse(clean.slice(start, end + 1));
    const scenes = Array.isArray(data.scenes) ? data.scenes : Array.isArray(data.clips) ? data.clips : null;
    if (!scenes?.length) return null;
    let cursor = 0;
    const clips: Clip[] = []; const sceneIds: string[] = [];
    for (const [index, scene] of scenes.slice(0, 20).entries()) {
      const duration = Math.max(0.5, Math.min(20, Number(scene.duration) || 3));
      const id = uid('scene'); sceneIds.push(id);
      const title = String(scene.title ?? scene.text ?? `Scene ${index + 1}`).slice(0, 100);
      clips.push(clipDefaults({ id, name: String(scene.name ?? `Scene ${index + 1}`), track: 'video', kind: 'motion', start: cursor, duration, color: String(scene.color ?? ['#26134b', '#0b3540', '#301431'][index % 3]), text: title }));
      if (scene.subtitle || scene.caption) clips.push(clipDefaults({ name: `Caption ${index + 1}`, track: 'text', kind: 'text', start: cursor + 0.3, duration: Math.max(0.5, duration - 0.4), text: String(scene.subtitle ?? scene.caption).slice(0, 100), color: '#ffffff', y: 0.2, scale: 0.65 }));
      cursor += duration;
    }
    const transitionTypes: TransitionKind[] = ['cross-dissolve', 'zoom', 'glitch', 'directional-wipe', 'spin', 'flash', 'light-leak', 'whip-pan'];
    const transitions: SceneTransition[] = sceneIds.slice(0, -1).map((id, index) => ({ id: uid('transition'), leftClipId: id, rightClipId: sceneIds[index + 1], type: transitionTypes[index % transitionTypes.length], duration: 0.5 }));
    clips.push(clipDefaults({ name: 'AI VFX layer', track: 'vfx', kind: 'effect', start: 0, duration: cursor, color: '#815aff', vfx: 'glow', vfxIntensity: 0.35 }));
    return { ...current, id: uid('project'), name: String(data.title ?? prompt.slice(0, 36)).slice(0, 48), duration: Math.max(1, cursor), clips, transitions, references: refs, updatedAt: new Date().toISOString() };
  } catch { return null; }
}

function App() {
  const [project, setProject] = useState<VideoProject>(projectFromStorage);
  const [profiles, setProfiles] = useState<ProviderProfile[]>(loadProfiles);
  const [activeProfileId, setActiveProfileId] = useState('openrouter');
  const [selectedId, setSelectedId] = useState<string | null>('c2');
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [activeTool, setActiveTool] = useState<ToolId | null>(null);
  const [messages, setMessages] = useState<Array<{ role: 'user' | 'assistant'; text: string }>>([{ role: 'assistant', text: 'Tell me the story, product, or style you want to create. I can turn it into a scene-based motion project.' }]);
  const [prompt, setPrompt] = useState('');
  const [refUrl, setRefUrl] = useState('');
  const [refNote, setRefNote] = useState('');
  const [referenceDraft, setReferenceDraft] = useState<ReferenceLink[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [showApi, setShowApi] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportFormat, setExportFormat] = useState<ExportFormat>('webm');
  const [exportSize, setExportSize] = useState<'1080p' | '720p'>('720p');
  const [exportFps, setExportFps] = useState<30 | 60>(30);
  const [showKey, setShowKey] = useState(false);
  const [showManualModel, setShowManualModel] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customUrl, setCustomUrl] = useState('');
  const [mobilePanel, setMobilePanel] = useState(false);
  const [showAllTools, setShowAllTools] = useState(false);
  const [opusStatus, setOpusStatus] = useState<'idle' | 'available' | 'catalogue'>('idle');
  const canvasRef = useRef<CanvasPreviewHandle>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const projectInputRef = useRef<HTMLInputElement>(null);

  const selectedClip = useMemo(() => project.clips.find(c => c.id === selectedId) ?? null, [project.clips, selectedId]);
  const activeProfile = profiles.find(p => p.id === activeProfileId);
  const modelReady = !!activeProfile?.enabled && !!activeProfile.apiKey && !!activeProfile.selectedModel;

  const addToast = useCallback((message: string, tone: ToastMessage['tone'] = 'info') => {
    const toast = toastMessage(message, tone); setToasts(prev => [...prev.slice(-2), toast]);
    window.setTimeout(() => setToasts(prev => prev.filter(t => t.id !== toast.id)), 4200);
  }, []);

  useEffect(() => { try { saveProfiles(profiles); } catch { addToast('Browser storage is unavailable; API profiles will not persist.', 'error'); } }, [profiles]);
  useEffect(() => {
    const { clips, ...meta } = project;
    try { localStorage.setItem('frameforge.project.v1', JSON.stringify({ ...meta, clips: clips.map(({ assetUrl: _url, ...clip }) => clip) })); } catch { /* project remains editable in memory */ }
  }, [project]);
  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => setTime(current => {
      if (current + 1 / project.fps >= project.duration) { setPlaying(false); return project.duration; }
      return Math.min(project.duration, current + 1 / project.fps);
    }), 1000 / project.fps);
    return () => window.clearInterval(timer);
  }, [playing, project.duration, project.fps]);
  useEffect(() => { canvasRef.current?.renderAt(time); }, [time]);
  const playedAudioRef = useRef(new Set<string>());
  const activeAudioRef = useRef(new Map<string, HTMLAudioElement>());
  useEffect(() => {
    if (!playing) { playedAudioRef.current.clear(); return; }
    const frameWindow = 1 / project.fps + 0.015;
    for (const clip of project.clips.filter(c => c.track === 'audio' && c.kind === 'audio')) {
      if (time + 0.001 < clip.start || time >= clip.start + frameWindow || playedAudioRef.current.has(clip.id)) continue;
      playedAudioRef.current.add(clip.id);
      if (clip.assetUrl && clip.assetType?.startsWith('audio/')) {
        const audio = new Audio(clip.assetUrl); audio.volume = 0.75; activeAudioRef.current.set(clip.id, audio);
        void audio.play().catch(() => addToast('Tap the play button again to allow audio playback in this browser.', 'info'));
        window.setTimeout(() => { audio.pause(); activeAudioRef.current.delete(clip.id); }, Math.max(300, clip.duration * 1000));
      } else if (['whoosh', 'bass-drop', 'hit', 'riser', 'shutter', 'pop', 'glitch-zap'].includes(clip.text ?? '')) playSfx(clip.text as SfxType);
    }
  }, [time, playing, project.clips, project.fps, addToast]);

  const updateProject = (update: (old: VideoProject) => VideoProject) => setProject(old => ({ ...update(old), updatedAt: new Date().toISOString() }));
  const updateClip = (id: string, patch: Partial<Clip>) => updateProject(old => ({ ...old, clips: old.clips.map(c => c.id === id ? { ...c, ...patch } : c) }));
  const updateProfile = (id: string, patch: Partial<ProviderProfile>) => setProfiles(old => old.map(p => p.id === id ? { ...p, ...patch } : p));

  const runModelPing = async (profile: ProviderProfile, model: string) => {
    updateProfile(profile.id, { selectedModel: model, health: 'testing', lastError: undefined }); setActiveProfileId(profile.id);
    try {
      const latencyMs = await pingModel({ ...profile, selectedModel: model }, model);
      updateProfile(profile.id, { selectedModel: model, health: 'healthy', latencyMs, lastTestedAt: new Date().toISOString(), enabled: true, lastError: undefined });
      addToast(`${profile.name} connected · ${latencyMs}ms`, 'success');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Model test failed';
      updateProfile(profile.id, { selectedModel: model, health: 'error', lastError: message }); addToast(`${profile.name}: ${message}`, 'error');
    }
  };

  const handleFetchModels = async (profile: ProviderProfile) => {
    updateProfile(profile.id, { health: 'testing', lastError: undefined }); setActiveProfileId(profile.id);
    try {
      const models = await fetchProviderModels(profile);
      const preferred = models.find(m => /deepseek[-/]deepseek-v?4[._-]?1[-_/]flash|deepseek[-/]v?4[._-]?1[-_/]flash/i.test(m))
        ?? models.find(m => /deepseek.*flash|flash.*deepseek/i.test(m)) ?? models[0];
      updateProfile(profile.id, { models, selectedModel: preferred, health: 'idle', enabled: true });
      addToast(`Found ${models.length} models from ${profile.name}. Testing ${preferred}…`, 'success');
      await runModelPing({ ...profile, models }, preferred);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not fetch models';
      updateProfile(profile.id, { health: 'error', lastError: message }); addToast(message, 'error');
    }
  };

  const handleAddCustom = () => {
    if (!customName.trim() || !customUrl.trim()) { addToast('Enter a provider name and base URL.', 'error'); return; }
    const profile = createCustomProfile(customName.trim(), customUrl.trim());
    setProfiles(old => [...old, profile]); setActiveProfileId(profile.id); setCustomName(''); setCustomUrl('');
  };

  const addReference = () => {
    if (!/^https?:\/\//i.test(refUrl.trim())) { addToast('Enter a complete http(s) reference URL.', 'error'); return; }
    setReferenceDraft(old => [...old, { id: uid('ref'), url: refUrl.trim(), note: refNote.trim() }]); setRefUrl(''); setRefNote('');
  };

  const handleGenerate = async () => {
    if (!prompt.trim() || isGenerating) return;
    const userPrompt = prompt.trim(); setPrompt(''); setIsGenerating(true); setMessages(old => [...old, { role: 'user', text: userPrompt }]);
    const references = [...project.references, ...referenceDraft];
    const context = `User brief: ${userPrompt}\nReference links and user notes (store only; do not claim to have watched them):\n${references.map(r => `${r.url} — ${r.note}`).join('\n') || 'None'}\nReturn JSON only with shape: {"title":"...","scenes":[{"title":"scene background/title","subtitle":"optional caption","duration":3,"color":"#241251"}]}. Make 3-6 scenes. Do not add media URLs.`;
    const system = 'You are an expert motion-graphics art director. Design a coherent short-form video storyboard. Return valid JSON only. Each scene needs a concise title, duration in seconds and optional subtitle and hex background color. Total duration should be practical for the requested brief. Do not claim to inspect remote videos; only use the user notes.';
    try {
      let generated: VideoProject | null = null; let resultText = '';
      const routes = profiles.filter(p => p.enabled && p.apiKey.trim() && p.selectedModel.trim());
      if (routes.length) {
        const result = await generateWithFailover(profiles, activeProfileId, context, system, (next, reason) => addToast(`Switching to ${next.name} (${next.selectedModel}) · ${reason.slice(0, 70)}`, 'info'));
        resultText = result.text; generated = projectFromAiReply(result.text, userPrompt, project, references);
        if (result.switched) { setActiveProfileId(result.profile.id); updateProfile(result.profile.id, { selectedModel: result.profile.selectedModel, health: 'healthy' }); addToast(`Auto-switched to ${result.profile.name} · ${result.profile.selectedModel}`, 'success'); }
      }
      if (!generated) {
        generated = localStoryboard(userPrompt, project, references);
        if (routes.length) addToast('AI reply was not valid scene JSON; used the local storyboard builder.', 'info');
        else addToast('No AI model is connected. Built a local editable storyboard; connect a model for AI direction.', 'info');
      }
      setProject(generated); setSelectedId(generated.clips.find(c => c.track === 'text')?.id ?? generated.clips[0]?.id ?? null); setTime(0); setPlaying(true);
      const response = resultText ? 'Storyboard generated and loaded into the canvas. Preview is playing from 00:00.' : 'Editable storyboard created locally. Connect an AI model in API Hub to use remote AI direction.';
      setMessages(old => [...old, { role: 'assistant', text: response }]); setReferenceDraft([]);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'AI generation failed';
      const fallback = localStoryboard(userPrompt, project, references);
      setProject(fallback); setSelectedId(fallback.clips[0]?.id ?? null); setTime(0); setPlaying(true);
      setMessages(old => [...old, { role: 'assistant', text: `All AI routes failed. I created a local starter storyboard instead. Details: ${message}` }]);
      addToast('AI routes unavailable. Local storyboard created and auto-playing.', 'error');
    } finally { setIsGenerating(false); }
  };

  const addText = () => {
    const clip = clipDefaults({ name: 'New text layer', track: 'text', kind: 'text', start: Math.min(time, Math.max(0, project.duration - 1)), duration: Math.max(1, Math.min(4, project.duration - time)), color: '#ffffff', text: 'YOUR TEXT HERE', scale: 0.72, y: 0.18 });
    updateProject(old => ({ ...old, clips: [...old.clips, clip] })); setSelectedId(clip.id); setActiveTool('edit');
  };
  const addMotion = (motionId: string) => {
    const preset = motionPresets.find(m => m.id === motionId); if (!preset) return;
    const clip = clipDefaults({ name: preset.name, track: 'video', kind: 'motion', start: Math.min(time, Math.max(0, project.duration - 0.5)), duration: Math.min(preset.duration, Math.max(1, project.duration - time)), color: preset.colors[0], text: preset.name.toUpperCase() });
    updateProject(old => ({ ...old, clips: [...old.clips, clip], duration: Math.max(old.duration, clip.start + clip.duration) })); setSelectedId(clip.id); setActiveTool('edit');
    const handoff = createMotionCanvasHandoff(preset.description, project.aspect, project.fps);
    void handoff;
  };
  const addSfx = (kind: SfxType) => {
    playSfx(kind); const clip = clipDefaults({ name: `SFX · ${kind}`, track: 'audio', kind: 'audio', start: time, duration: kind === 'riser' ? 0.9 : 0.3, color: '#22d3ee', text: kind });
    updateProject(old => ({ ...old, clips: [...old.clips, clip], duration: Math.max(old.duration, clip.start + clip.duration) })); setSelectedId(clip.id);
  };

  const handleImportFile = (file?: File) => {
    if (!file) return;
    const url = URL.createObjectURL(file); const isImage = file.type.startsWith('image/'); const isVideo = file.type.startsWith('video/'); const isAudio = file.type.startsWith('audio/');
    if (!isImage && !isVideo && !isAudio) { URL.revokeObjectURL(url); addToast('Choose an image, video or audio file.', 'error'); return; }
    const mediaKind: Clip['kind'] = isAudio ? 'audio' : isImage ? 'image' : 'video';
    if (activeTool === 'replace' && selectedClip) {
      const previousAssetUrl = selectedClip.assetUrl;
      const nextTrack: TrackKind = isAudio ? 'audio' : isImage ? (selectedClip.track === 'video' ? 'video' : 'overlay') : (selectedClip.track === 'overlay' ? 'overlay' : 'video');
      updateClip(selectedClip.id, { name: file.name, track: nextTrack, kind: mediaKind, assetUrl: url, assetType: file.type, text: isAudio ? file.name : undefined });
      if (previousAssetUrl?.startsWith('blob:') && !project.clips.some(c => c.id !== selectedClip.id && c.assetUrl === previousAssetUrl)) URL.revokeObjectURL(previousAssetUrl);
      setActiveTool('edit'); setMobilePanel(false); addToast('Selected clip source replaced. Timing, transitions and transform settings were preserved.', 'success'); return;
    }
    const track: TrackKind = isAudio ? 'audio' : isImage ? 'overlay' : 'video';
    const clip = clipDefaults({ name: file.name, track, kind: mediaKind, start: time, duration: isAudio ? 8 : isVideo ? 5 : 4, color: isAudio ? '#22d3ee' : '#8b5cf6', assetUrl: url, assetType: file.type, text: isAudio ? file.name : undefined });
    updateProject(old => ({ ...old, clips: [...old.clips, clip], duration: Math.max(old.duration, clip.start + clip.duration) })); setSelectedId(clip.id); setActiveTool('edit');
    addToast(`${isVideo ? 'Video' : isImage ? 'Image' : 'Audio'} added to ${track} track.`, 'success');
  };

  const splitSelected = () => {
    if (!selectedClip || time <= selectedClip.start + 0.12 || time >= selectedClip.start + selectedClip.duration - 0.12) { addToast('Move the playhead inside the selected clip to split it.', 'info'); return; }
    const leftDuration = time - selectedClip.start; const right = { ...selectedClip, id: uid('clip'), name: `${selectedClip.name} (split)`, start: time, duration: selectedClip.duration - leftDuration, keyframes: selectedClip.keyframes.filter(k => k.time >= leftDuration).map(k => ({ ...k, id: uid('keyframe'), time: k.time - leftDuration })) };
    updateProject(old => ({ ...old, clips: [...old.clips.map(c => c.id === selectedClip.id ? { ...c, duration: leftDuration, keyframes: c.keyframes.filter(k => k.time <= leftDuration) } : c), right] })); setSelectedId(right.id);
  };
  const duplicateSelected = () => {
    if (!selectedClip) return; const copy = { ...selectedClip, id: uid('clip'), name: `${selectedClip.name} copy`, start: selectedClip.start + selectedClip.duration, keyframes: selectedClip.keyframes.map(k => ({ ...k, id: uid('keyframe') })) };
    updateProject(old => ({ ...old, clips: [...old.clips, copy], duration: Math.max(old.duration, copy.start + copy.duration) })); setSelectedId(copy.id);
  };
  const deleteSelected = () => {
    if (!selectedClip) return;
    const removedUrl = selectedClip.assetUrl;
    updateProject(old => ({ ...old, clips: old.clips.filter(c => c.id !== selectedClip.id), transitions: old.transitions.filter(t => t.leftClipId !== selectedClip.id && t.rightClipId !== selectedClip.id) }));
    if (removedUrl?.startsWith('blob:') && !project.clips.some(c => c.id !== selectedClip.id && c.assetUrl === removedUrl)) URL.revokeObjectURL(removedUrl);
    setSelectedId(null);
  };
  const addOrCycleTransition = (left: Clip, right: Clip) => {
    const types: TransitionKind[] = ['cross-dissolve', 'zoom', 'glitch', 'directional-wipe', 'spin', 'flash', 'light-leak', 'whip-pan'];
    updateProject(old => {
      const existing = old.transitions.find(t => t.leftClipId === left.id && t.rightClipId === right.id);
      if (existing) return { ...old, transitions: old.transitions.map(t => t.id === existing.id ? { ...t, type: types[(types.indexOf(t.type) + 1) % types.length] } : t) };
      return { ...old, transitions: [...old.transitions, { id: uid('transition'), leftClipId: left.id, rightClipId: right.id, type: 'cross-dissolve', duration: 0.5 }] };
    });
    setActiveTool('transitions'); addToast('Transition node updated. Tap it again to cycle the preset.', 'success');
  };
  const changeAspect = (aspect: VideoProject['aspect']) => updateProject(old => ({ ...old, aspect, width: aspect === '9:16' ? 1080 : aspect === '16:9' ? 1920 : 1080, height: aspect === '9:16' ? 1920 : aspect === '16:9' ? 1080 : 1080 }));

  const startExport = async () => {
    const canvas = canvasRef.current?.getCanvas(); if (!canvas) { addToast('Canvas is not ready.', 'error'); return; }
    setPlaying(false); setExporting(true); setExportProgress(0);
    const width = exportSize === '1080p' ? (project.aspect === '16:9' ? 1920 : 1080) : (project.aspect === '16:9' ? 1280 : 720);
    const height = exportSize === '1080p' ? (project.aspect === '16:9' ? 1080 : 1920) : (project.aspect === '16:9' ? 720 : 1280);
    const original = { width: canvas.width, height: canvas.height }; canvas.width = width; canvas.height = height;
    try {
      const blob = await exportVideo(canvas, project, at => canvasRef.current?.renderAt(at), { format: exportFormat, fps: exportFps, width, height }, setExportProgress);
      downloadBlob(blob, `${project.name.replace(/[^a-z0-9-_]+/gi, '-').toLowerCase()}.${exportFormat}`); addToast(`${exportFormat.toUpperCase()} export complete.`, 'success'); setExportOpen(false);
    } catch (error) { addToast(error instanceof Error ? error.message : 'Export failed.', 'error'); }
    finally { canvas.width = original.width; canvas.height = original.height; canvasRef.current?.renderAt(time); setExporting(false); }
  };

  const importProject = (file?: File) => {
    if (!file) return;
    const reader = new FileReader(); reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as VideoProject;
        if (!Array.isArray(parsed.clips) || !parsed.aspect) throw new Error('Not a FrameForge project file.');
        const restored = { ...starterProject, ...parsed, clips: parsed.clips.map(c => ({ ...c, assetUrl: undefined })), transitions: Array.isArray(parsed.transitions) ? parsed.transitions : [], references: Array.isArray(parsed.references) ? parsed.references : [] };
        setProject(restored); setTime(0); setPlaying(false); setSelectedId(restored.clips[0]?.id ?? null); addToast('Project JSON imported. Re-add source media files to restore media clips.', 'success');
      } catch (error) { addToast(error instanceof Error ? error.message : 'Project import failed.', 'error'); }
    }; reader.readAsText(file);
  };

  const openTool = (id: ToolId) => {
    setActiveTool(id); setMobilePanel(true);
    if (id === 'api') setShowApi(true);
    if (id === 'chat') setTimeout(() => document.getElementById('director-prompt')?.focus(), 120);
  };

  const toggleFullscreen = async () => {
    const frame = document.querySelector('.preview-stage') as HTMLElement | null;
    try { if (!document.fullscreenElement) await frame?.requestFullscreen(); else await document.exitFullscreen(); } catch { addToast('Fullscreen is not available in this browser.', 'error'); }
  };

  const topStatus = activeProfile?.health === 'healthy' ? 'connected' : activeProfile?.health === 'testing' ? 'testing' : 'offline';
  const availableTools = showAllTools ? TOOL_ITEMS : TOOL_ITEMS.slice(0, 7);

  return (
    <div className="app-shell">
      <header className="topbar glass-panel">
        <div className="brand-lockup"><div className="brand-mark"><Clapperboard size={18} /></div><div><strong>FRAMEFORGE</strong><span>AI MOTION STUDIO</span></div></div>
        <div className="project-name-wrap"><input className="project-title-input" value={project.name} onChange={e => updateProject(old => ({ ...old, name: e.target.value }))} aria-label="Project title" /><span className="saved-indicator"><span /> Saved locally</span></div>
        <div className="topbar-actions">
          <label className="aspect-select"><MonitorPlay size={14} /><select value={project.aspect} onChange={e => changeAspect(e.target.value as VideoProject['aspect'])}><option value="9:16">9:16</option><option value="16:9">16:9</option><option value="1:1">1:1</option></select><ChevronDown size={12} /></label>
          <button className={`api-status-pill ${topStatus}`} onClick={() => setShowApi(true)} title="Open API Hub"><span className="status-dot" /> <span>{activeProfile?.selectedModel || 'No model'}</span><ChevronDown size={12} /></button>
          <button className="button-primary export-top" onClick={() => setExportOpen(true)}><Download size={15} /> Export</button>
          <button className="icon-button mobile-only" onClick={() => setShowApi(true)} aria-label="Open API settings"><KeyRound size={17} /></button>
        </div>
      </header>

      <main className="studio-grid">
        <aside className="left-rail glass-panel">
          <div className="rail-heading"><span className="panel-kicker">CREATIVE COPILOT</span><span className="live-pill"><span /> READY</span></div>
          <div className="assistant-intro"><div className="assistant-orb"><Sparkles size={18} /></div><div><strong>AI Director</strong><span>Storyboard · Motion · Edit</span></div></div>
          <div className="chat-messages">
            {messages.map((message, index) => <div key={index} className={`chat-message ${message.role}`}><div className="chat-avatar">{message.role === 'assistant' ? <Sparkles size={13} /> : 'Y'}</div><p>{message.text}</p></div>)}
            {isGenerating && <div className="chat-loading"><LoaderCircle size={14} className="spin" /> Director is shaping your scenes…</div>}
          </div>
          <div className="reference-box">
            <div className="section-label"><Link2 size={13} /> REFERENCE LINKS</div>
            <input className="field-input compact-field" value={refUrl} onChange={e => setRefUrl(e.target.value)} placeholder="Paste YouTube / MP4 URL" />
            <input className="field-input compact-field" value={refNote} onChange={e => setRefNote(e.target.value)} placeholder="e.g. use hook from this clip" />
            <button className="subtle-button full-width" onClick={addReference}><Plus size={13} /> Add reference</button>
            {referenceDraft.map(r => <div className="reference-item" key={r.id}><span>{new URL(r.url).hostname}</span><button onClick={() => setReferenceDraft(old => old.filter(x => x.id !== r.id))}><X size={12} /></button></div>)}
            <p className="tiny-note">Links and notes are saved as references. Remote videos are not automatically downloaded or analyzed.</p>
          </div>
          <div className="chat-composer">
            <textarea id="director-prompt" value={prompt} onChange={e => setPrompt(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void handleGenerate(); } }} placeholder="Describe your video…\n‘A 15s neon product launch’" rows={3} />
            <div className="composer-bottom"><span><Sparkles size={12} /> {modelReady ? activeProfile?.selectedModel : 'Local storyboard mode'}</span><button className="send-button" disabled={!prompt.trim() || isGenerating} onClick={() => void handleGenerate()} aria-label="Generate video"><Send size={15} /></button></div>
          </div>
        </aside>

        <section className="center-workspace">
          <div className="preview-toolbar"><div><span className="panel-kicker">CANVAS</span><span className="preview-title">Live composition</span><span className="preview-dimensions">{project.aspect} · {project.fps} FPS</span></div><div className="preview-toolbar-actions"><button className="icon-button" title="Import media" onClick={() => fileInputRef.current?.click()}><Upload size={16} /></button><button className="icon-button" title="Import project JSON" onClick={() => projectInputRef.current?.click()}><FolderOpen size={16} /></button><button className="icon-button" title="Fullscreen preview" onClick={() => void toggleFullscreen()}><Maximize2 size={16} /></button><button className="icon-button" title="Download project JSON" onClick={() => downloadProjectJson(project)}><FileJson size={16} /></button></div></div>
          <div className="preview-stage glass-panel">
            <CanvasPreview ref={canvasRef} project={project} time={time} playing={playing} selectedId={selectedId} onMoveSelected={(x, y) => { if (selectedId) updateClip(selectedId, { x, y }); }} onScaleSelected={scale => { if (selectedId) updateClip(selectedId, { scale }); }} />
            <div className="preview-controls"><div className="play-controls"><button className="play-button" onClick={() => { if (time >= project.duration) setTime(0); setPlaying(v => !v); }} aria-label={playing ? 'Pause' : 'Play'}>{playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}</button><button className="icon-button" onClick={() => { setPlaying(false); setTime(0); }} title="Restart"><RotateCcw size={15} /></button><span className="timecode">{durationLabel(time)} <i>/</i> {durationLabel(project.duration)}</span></div><div className="transport-status"><span className={playing ? 'playing-label' : ''}>{playing ? 'PLAYING' : 'PAUSED'}</span><span className="fps-chip">{project.fps} FPS</span></div></div>
          </div>
          <div className="quick-actions-row"><button onClick={() => fileInputRef.current?.click()}><Upload size={14} /> Add media</button><button onClick={addText}><Type size={14} /> Add text</button><button onClick={() => openTool('motion')}><WandSparkles size={14} /> Motion templates</button><button onClick={() => openTool('transitions')}><Repeat2 size={14} /> Transitions</button><button onClick={() => openTool('audio')}><Music2 size={14} /> Sound & SFX</button></div>
        </section>

        <aside className="right-inspector glass-panel">
          <div className="inspector-header"><div><span className="panel-kicker">PROPERTIES</span><strong>{selectedClip ? selectedClip.name : 'Inspector'}</strong></div><Settings2 size={17} /></div>
          {!selectedClip ? <div className="inspector-empty"><Layers size={25} /><strong>Select a layer</strong><p>Choose any clip in the timeline to edit its timing, motion, speed and effects.</p></div> : <div className="inspector-scroll">
            <label className="field-label">Layer name<input className="field-input" value={selectedClip.name} onChange={e => updateClip(selectedClip.id, { name: e.target.value })} /></label>
            {selectedClip.text !== undefined && <label className="field-label">Content<textarea className="field-input text-edit" value={selectedClip.text} onChange={e => updateClip(selectedClip.id, { text: e.target.value })} rows={3} /></label>}
            <div className="two-fields"><label className="field-label">Start (s)<input className="field-input" type="number" min="0" step="0.1" value={selectedClip.start} onChange={e => updateClip(selectedClip.id, { start: Math.max(0, Number(e.target.value)) })} /></label><label className="field-label">Duration (s)<input className="field-input" type="number" min="0.25" step="0.1" value={selectedClip.duration} onChange={e => { const d = Math.max(0.25, Number(e.target.value)); updateClip(selectedClip.id, { duration: d }); updateProject(old => ({ ...old, duration: Math.max(old.duration, selectedClip.start + d) })); }} /></label></div>
            <div className="inspector-divider" />
            <div className="field-label field-label-row"><span>Speed</span><strong>{selectedClip.speed.toFixed(2)}×</strong></div><input className="range-control" type="range" min="0.25" max="4" step="0.05" value={selectedClip.speed} onChange={e => updateClip(selectedClip.id, { speed: Number(e.target.value), speedPreset: 'custom' })} />
            <label className="field-label">Velocity preset<select className="field-input" value={selectedClip.speedPreset ?? 'normal'} onChange={e => { const value = e.target.value; updateClip(selectedClip.id, { speedPreset: value, speed: 1 }); }}><option value="normal">Normal</option><option value="montage">Montage</option><option value="hero-moment">Hero Moment</option><option value="bullet-time">Bullet Time</option><option value="jump-cut">Jump Cut</option><option value="flash-in-out">Flash In / Out</option></select></label>
            <div className="inspector-divider" />
            <label className="field-label">VFX treatment<select className="field-input" value={selectedClip.vfx} onChange={e => updateClip(selectedClip.id, { vfx: e.target.value as VfxKind })}><option value="none">None</option><option value="glow">Bloom / Glow</option><option value="vignette">Vignette</option><option value="glitch">RGB Glitch</option><option value="grain">Film Grain</option><option value="teal-orange">Teal & Orange</option><option value="cyberpunk">Cyberpunk</option></select></label>
            <div className="field-label field-label-row"><span>Effect intensity</span><strong>{Math.round(selectedClip.vfxIntensity * 100)}%</strong></div><input className="range-control" type="range" min="0" max="1" step="0.01" value={selectedClip.vfxIntensity} onChange={e => updateClip(selectedClip.id, { vfxIntensity: Number(e.target.value) })} />
            <div className="inspector-divider" />
            <div className="field-label field-label-row"><span>Opacity</span><strong>{Math.round(selectedClip.opacity * 100)}%</strong></div><input className="range-control" type="range" min="0" max="1" step="0.01" value={selectedClip.opacity} onChange={e => updateClip(selectedClip.id, { opacity: Number(e.target.value) })} />
            <div className="two-fields"><label className="field-label">Position X<input className="field-input" type="number" step="0.01" value={selectedClip.x} onChange={e => updateClip(selectedClip.id, { x: Number(e.target.value) })} /></label><label className="field-label">Position Y<input className="field-input" type="number" step="0.01" value={selectedClip.y} onChange={e => updateClip(selectedClip.id, { y: Number(e.target.value) })} /></label></div>
            <div className="field-label field-label-row"><span>Scale</span><strong>{selectedClip.scale.toFixed(2)}×</strong></div><input className="range-control" type="range" min="0.2" max="2.5" step="0.01" value={selectedClip.scale} onChange={e => updateClip(selectedClip.id, { scale: Number(e.target.value) })} />
            <div className="two-fields"><label className="field-label">Rotation<input className="field-input" type="number" value={selectedClip.rotation} onChange={e => updateClip(selectedClip.id, { rotation: Number(e.target.value) })} /></label><label className="field-label">Freeze at<input className="field-input" type="number" min="0" step="0.1" value={selectedClip.freezeAt ?? ''} placeholder="Off" onChange={e => updateClip(selectedClip.id, { freezeAt: e.target.value === '' ? undefined : Number(e.target.value) })} /></label></div>
            <button className="subtle-button full-width" onClick={() => updateClip(selectedClip.id, { keyframes: [...selectedClip.keyframes, { id: uid('kf'), time: Math.max(0, time - selectedClip.start), property: 'scale', value: selectedClip.scale }] })}><Plus size={13} /> Add scale keyframe ◆</button>
            <label className="toggle-line"><input type="checkbox" checked={!!selectedClip.reverse} onChange={e => updateClip(selectedClip.id, { reverse: e.target.checked })} /> Reverse playback flag</label>
            {selectedClip.assetUrl && selectedClip.assetType?.startsWith('audio/') && <div className="asset-audio-preview"><audio src={selectedClip.assetUrl} controls /></div>}
          </div>}
        </aside>

        <div className="timeline-wrap">
          <Timeline clips={project.clips} transitions={project.transitions} duration={project.duration} time={time} selectedId={selectedId} zoom={zoom} onTime={t => { setTime(t); setPlaying(false); }} onZoom={setZoom} onSelect={id => setSelectedId(id)} onSplit={splitSelected} onDuplicate={duplicateSelected} onDelete={deleteSelected} onTransition={addOrCycleTransition} onTrim={(clip, start, duration) => updateClip(clip.id, { start, duration })} />
        </div>
      </main>

      <nav className="mobile-dock glass-panel" aria-label="Editor tools">
        {availableTools.map(item => { const Icon = item.icon; return <button key={item.id} className={activeTool === item.id ? 'active' : ''} onClick={() => openTool(item.id)}><Icon size={18} /><span>{item.label === 'AI Director' ? 'AI' : item.label.replace(' Library', '')}</span></button>; })}
        <button className="more-tools" onClick={() => setShowAllTools(v => !v)}><MoreHorizontal size={18} /><span>More</span></button>
      </nav>

      {mobilePanel && activeTool && <div className="mobile-sheet-backdrop" onClick={() => setMobilePanel(false)}><section className="mobile-tool-sheet glass-panel" onClick={e => e.stopPropagation()}><div className="sheet-handle" /><div className="sheet-header"><strong>{TOOL_ITEMS.find(x => x.id === activeTool)?.label}</strong><button className="icon-button" onClick={() => setMobilePanel(false)}><X size={17} /></button></div>{renderToolPanel(activeTool, { addText, addSfx, addMotion, addToast, selectedClip, updateClip, fileInputRef, openApi: () => setShowApi(true), setExportOpen, project, setProject, setSelectedId, prompt, setPrompt, handleGenerate, isGenerating, referenceDraft, setReferenceDraft, refUrl, setRefUrl, refNote, setRefNote, addReference })}</section></div>}

      {showApi && <div className="modal-backdrop" onClick={() => setShowApi(false)}><section className="api-modal glass-panel" onClick={e => e.stopPropagation()}><div className="modal-heading"><div><span className="panel-kicker">CONNECT YOUR MODELS</span><h2>API & Model Hub</h2><p>Bring your own API keys. Tests run immediately on model selection.</p></div><button className="icon-button" onClick={() => setShowApi(false)}><X size={18} /></button></div>
        <div className="api-modal-layout"><div className="provider-list">{profiles.map(profile => <button key={profile.id} className={`provider-choice ${activeProfileId === profile.id ? 'selected' : ''}`} onClick={() => setActiveProfileId(profile.id)}><span className="provider-avatar">{profile.name.slice(0, 1)}</span><span><strong>{profile.name}</strong><small>{profile.models.length ? `${profile.models.length} models` : 'Not fetched'}</small></span><span className={`health-dot ${profile.health}`} /></button>)}</div>
          {activeProfile && <div className="provider-editor"><div className="provider-editor-title"><div><strong>{activeProfile.name}</strong><span className={`health-label ${activeProfile.health}`}>{activeProfile.health === 'healthy' ? `Connected · ${activeProfile.latencyMs ?? '—'}ms` : activeProfile.health === 'testing' ? 'Testing…' : activeProfile.health === 'error' ? 'Needs attention' : 'Not tested'}</span></div><label className="toggle-switch"><input type="checkbox" checked={activeProfile.enabled} onChange={e => updateProfile(activeProfile.id, { enabled: e.target.checked })} /><span /></label></div>
            <label className="field-label">Base URL<input className="field-input" value={activeProfile.baseUrl} onChange={e => updateProfile(activeProfile.id, { baseUrl: e.target.value })} /></label>
            <label className="field-label">API key<div className="key-input-wrap"><input className="field-input" type={showKey ? 'text' : 'password'} value={activeProfile.apiKey} onChange={e => updateProfile(activeProfile.id, { apiKey: e.target.value, health: 'idle' })} placeholder="Paste API key" /><button onClick={() => setShowKey(v => !v)}>{showKey ? <EyeOff size={15} /> : <Eye size={15} />}</button></div></label>
            <div className="two-fields"><label className="field-label">API mode<select className="field-input" value={activeProfile.mode} onChange={e => { const mode = e.target.value as ProviderProfile['mode']; updateProfile(activeProfile.id, { mode, baseUrl: mode === 'gemini-native' ? activeProfile.baseUrl.replace(/\/openai$/i, '') : activeProfile.baseUrl.includes('/openai') ? activeProfile.baseUrl : activeProfile.baseUrl.replace(/\/$/, '') + '/openai' }); }}><option value="openai">OpenAI compatible</option><option value="gemini-native">Gemini native</option></select></label><label className="field-label">Priority<input className="field-input" type="number" min="1" max="99" value={activeProfile.priority} onChange={e => updateProfile(activeProfile.id, { priority: Number(e.target.value) })} /></label></div>
            <div className="model-row"><label className="field-label">Model ID<select className="field-input" value={activeProfile.models.includes(activeProfile.selectedModel) ? activeProfile.selectedModel : ''} onChange={e => void runModelPing(activeProfile, e.target.value)}><option value="">Choose a model…</option>{activeProfile.models.map(model => <option key={model} value={model}>{model}</option>)}</select></label><button className="icon-button" title="Enter model manually" onClick={() => setShowManualModel(v => !v)}><Plus size={16} /></button></div>
            {showManualModel && <div className="manual-model-row"><input className="field-input" value={activeProfile.selectedModel} onChange={e => updateProfile(activeProfile.id, { selectedModel: e.target.value })} placeholder="e.g. deepseek-v4.1-flash" /><button className="button-secondary" onClick={() => void runModelPing(activeProfile, activeProfile.selectedModel)}>Test</button></div>}
            {activeProfile.lastError && <div className="api-error-line"><AlertCircle size={14} /><span>{activeProfile.lastError}</span></div>}
            <div className="api-buttons"><button className="button-secondary" onClick={() => void handleFetchModels(activeProfile)} disabled={!activeProfile.apiKey || activeProfile.health === 'testing'}>{activeProfile.health === 'testing' ? <LoaderCircle size={14} className="spin" /> : <Cloud size={14} />} Fetch Models</button><button className="button-primary" onClick={() => void runModelPing(activeProfile, activeProfile.selectedModel)} disabled={!activeProfile.apiKey || !activeProfile.selectedModel || activeProfile.health === 'testing'}><Zap size={14} /> Test Model</button></div>
            {activeProfile.models.some(m => /deepseek.*flash|flash.*deepseek/i.test(m)) && <div className="preferred-model-note"><CheckCircle2 size={14} /> DeepSeek Flash route detected. The router will prefer V4.1 Flash when that exact model ID is available.</div>}
          </div>}
        </div>
        <div className="custom-provider"><strong>+ Custom OpenAI-compatible endpoint</strong><div className="custom-provider-row"><input className="field-input" value={customName} onChange={e => setCustomName(e.target.value)} placeholder="Provider name" /><input className="field-input" value={customUrl} onChange={e => setCustomUrl(e.target.value)} placeholder="https://your-endpoint/v1" /><button className="button-secondary" onClick={handleAddCustom}>Add</button></div></div>
        <p className="api-security-note"><KeyRound size={13} /> Keys are stored in this browser's localStorage for this requested BYOK workflow. Use a protected server proxy for public deployments; browser storage is not a secure vault.</p>
      </section></div>}

      {exportOpen && <div className="modal-backdrop" onClick={() => !exporting && setExportOpen(false)}><section className="export-modal glass-panel" onClick={e => e.stopPropagation()}><div className="modal-heading"><div><span className="panel-kicker">RENDER YOUR PROJECT</span><h2>Export video</h2><p>Browser-side canvas render · source project stays editable</p></div><button className="icon-button" onClick={() => !exporting && setExportOpen(false)}><X size={18} /></button></div>
        <div className="export-option-grid"><label className="field-label">Format<select className="field-input" value={exportFormat} onChange={e => setExportFormat(e.target.value as ExportFormat)}><option value="webm">WebM · widest support</option><option value="mp4">MP4 · native or FFmpeg</option></select></label><label className="field-label">Resolution<select className="field-input" value={exportSize} onChange={e => setExportSize(e.target.value as '1080p' | '720p')}><option value="720p">720p · mobile-safe</option><option value="1080p">1080p · high quality</option></select></label><label className="field-label">Frame rate<select className="field-input" value={exportFps} onChange={e => setExportFps(Number(e.target.value) as 30 | 60)}><option value={30}>30 FPS</option><option value={60}>60 FPS</option></select></label><div className="export-summary"><span>Aspect ratio</span><strong>{project.aspect}</strong><span>Duration</span><strong>{project.duration.toFixed(1)} sec</strong></div></div>
        {exporting && <div className="export-progress"><div><span>Rendering frames…</span><strong>{exportProgress}%</strong></div><div className="progress-track"><span style={{ width: `${exportProgress}%` }} /></div></div>}
        <button className="button-primary full-width export-start" disabled={exporting} onClick={() => void startExport()}>{exporting ? <><LoaderCircle size={16} className="spin" /> Rendering…</> : <><Download size={16} /> Start export</>}</button>
        <button className="subtle-button full-width" onClick={() => downloadProjectJson(project)}><FileJson size={14} /> Download editable project JSON</button>
        <p className="tiny-note">Long or 1080p renders may exceed mobile browser memory or encoder limits. MP4 may require FFmpeg.wasm; WebM is the most reliable browser export.</p>
      </section></div>}

      <input ref={fileInputRef} className="visually-hidden" type="file" accept="image/*,video/*,audio/*" onChange={e => { handleImportFile(e.target.files?.[0]); e.currentTarget.value = ''; }} />
      <input ref={projectInputRef} className="visually-hidden" type="file" accept=".json,application/json" onChange={e => { importProject(e.target.files?.[0]); e.currentTarget.value = ''; }} />
      <div className="toast-stack">{toasts.map(toast => <div key={toast.id} className={`toast ${toast.tone}`}><span className="toast-icon">{toast.tone === 'success' ? <CheckCircle2 size={16} /> : toast.tone === 'error' ? <AlertCircle size={16} /> : <Sparkles size={16} />}</span>{toast.message}<button onClick={() => setToasts(old => old.filter(t => t.id !== toast.id))}><X size={13} /></button></div>)}</div>
    </div>
  );
}

interface ToolPanelProps {
  addText: () => void; addSfx: (type: SfxType) => void; addMotion: (id: string) => void; addToast: (message: string, tone?: ToastMessage['tone']) => void;
  selectedClip: Clip | null; updateClip: (id: string, patch: Partial<Clip>) => void; fileInputRef: RefObject<HTMLInputElement | null>;
  openApi: () => void; setExportOpen: (value: boolean) => void; project: VideoProject; setProject: Dispatch<SetStateAction<VideoProject>>; setSelectedId: (id: string | null) => void; prompt: string; setPrompt: (value: string) => void; handleGenerate: () => Promise<void>; isGenerating: boolean; referenceDraft: ReferenceLink[]; setReferenceDraft: Dispatch<SetStateAction<ReferenceLink[]>>; refUrl: string; setRefUrl: (value: string) => void; refNote: string; setRefNote: (value: string) => void; addReference: () => void;
}
function renderToolPanel(tool: ToolId, props: ToolPanelProps) {
  switch (tool) {
    case 'chat': return <div className="sheet-tool-content"><textarea className="field-input mobile-director-prompt" rows={4} value={props.prompt} onChange={e => props.setPrompt(e.target.value)} placeholder="Describe the video you want to create…" /><button className="button-primary full-width" disabled={!props.prompt.trim() || props.isGenerating} onClick={() => void props.handleGenerate()}>{props.isGenerating ? <LoaderCircle size={14} className="spin" /> : <Sparkles size={14} />} Generate & auto-play</button><div className="mobile-reference-add"><input className="field-input" value={props.refUrl} onChange={e => props.setRefUrl(e.target.value)} placeholder="Reference video URL" /><input className="field-input" value={props.refNote} onChange={e => props.setRefNote(e.target.value)} placeholder="Reference notes" /><button className="subtle-button full-width" onClick={props.addReference}><Plus size={13} /> Add reference link</button>{props.referenceDraft.map(r => <div className="reference-item" key={r.id}><span>{r.url}</span><button onClick={() => props.setReferenceDraft(old => old.filter(v => v.id !== r.id))}><X size={12} /></button></div>)}</div><button className="button-secondary full-width" onClick={props.openApi}><KeyRound size={14} /> Connect an AI model</button><p>Reference links and notes are stored in the project; remote video analysis requires a separate compliant service.</p></div>;
    case 'edit': return <div className="sheet-tool-content"><button className="button-primary full-width" onClick={props.addText}><Type size={15} /> Add text layer</button><button className="button-secondary full-width" onClick={() => props.fileInputRef.current?.click()}><Upload size={15} /> Import image / video / audio</button><p>Tap a clip in the timeline to select it. Use the inspector for trim, position, scale, speed, VFX and keyframes.</p></div>;
    case 'transitions': return <div className="sheet-tool-content"><div className="transition-preset-grid">{(['cross-dissolve', 'directional-wipe', 'zoom', 'spin', 'glitch', 'flash', 'light-leak', 'whip-pan'] as TransitionKind[]).map(type => <button key={type} onClick={() => { const scenes = props.project.clips.filter(c => c.track === 'video').sort((a, b) => a.start - b.start); if (scenes.length < 2) { props.addToast('Add at least two scene clips first.'); return; } const left = scenes[0]; const right = scenes[1]; props.setProject(old => ({ ...old, transitions: [...old.transitions.filter(t => !(t.leftClipId === left.id && t.rightClipId === right.id)), { id: uid('transition'), leftClipId: left.id, rightClipId: right.id, type, duration: 0.55 }] })); props.addToast(`${type} applied between first two scenes.`, 'success'); }}>{type.replace('-', ' ')}</button>)}</div>{props.project.transitions.map((transition, index) => <label className="field-label transition-duration-row" key={transition.id}><span>Transition {index + 1} · {transition.type}</span><div className="field-label-row"><input className="range-control" type="range" min="0.2" max="2" step="0.05" value={transition.duration} onChange={e => props.setProject(old => ({ ...old, transitions: old.transitions.map(t => t.id === transition.id ? { ...t, duration: Number(e.target.value) } : t) }))} /><strong>{transition.duration.toFixed(2)}s</strong></div></label>)}<p>Transition nodes appear between scene clips on the video track. Tap a node to cycle its preset.</p></div>;
    case 'speed': return <div className="sheet-tool-content"><p>Choose a layer in the timeline, then adjust its speed in the inspector.</p>{['normal', 'montage', 'hero-moment', 'bullet-time', 'jump-cut', 'flash-in-out'].map(preset => <button key={preset} className="preset-row" onClick={() => { if (!props.selectedClip) { props.addToast('Select a clip first.'); return; } const speed = preset === 'normal' ? 1 : preset === 'hero-moment' || preset === 'bullet-time' ? 0.5 : preset === 'montage' ? 1.8 : preset === 'flash-in-out' ? 2.2 : 1.4; props.updateClip(props.selectedClip.id, { speedPreset: preset, speed: 1 }); }}><Gauge size={15} /><span>{preset.replaceAll('-', ' ')}</span>{props.selectedClip?.speedPreset === preset && <CheckCircle2 size={15} />}</button>)}</div>;
    case 'vfx': return <div className="sheet-tool-content">{(['glow', 'vignette', 'glitch', 'grain', 'teal-orange', 'cyberpunk'] as VfxKind[]).map(effect => <button key={effect} className="preset-row" onClick={() => { if (props.selectedClip) props.updateClip(props.selectedClip.id, { vfx: effect }); else { const clip = clipDefaults({ name: `${effect} adjustment`, track: 'vfx', kind: 'effect', start: 0, duration: props.project.duration, color: '#8b5cf6', vfx: effect }); props.setProject(old => ({ ...old, clips: [...old.clips, clip] })); props.setSelectedId(clip.id); } }}><Aperture size={15} /><span>{effect.replace('-', ' & ')}</span></button>)}</div>;
    case 'motion': return <div className="sheet-tool-content motion-grid">{motionPresets.map(motion => <button key={motion.id} className="motion-card" onClick={() => props.addMotion(motion.id)}><span className="motion-art" style={{ background: `linear-gradient(135deg, ${motion.colors[0]}, ${motion.colors[1]})` }}><Sparkles size={18} /></span><strong>{motion.name}</strong><small>{motion.family} · {motion.duration}s</small><p>{motion.description}</p></button>)}<button className="subtle-button full-width" onClick={async () => { const runtime = await loadOpusMotionRuntime(); props.addToast(runtime ? 'Opus Motion runtime loaded.' : 'Upstream Opus Motion package is not bundled. See README integration steps.', runtime ? 'success' : 'info'); }}><WandSparkles size={14} /> Connect Opus Motion runtime</button></div>;
    case 'text': return <div className="sheet-tool-content"><button className="button-primary full-width" onClick={props.addText}><Plus size={15} /> Add title / caption</button><p>Animated text layers use a fade/scale entrance and can be individually edited in the inspector.</p></div>;
    case 'audio': return <div className="sheet-tool-content"><div className="sfx-grid">{(['whoosh', 'bass-drop', 'hit', 'riser', 'shutter', 'pop', 'glitch-zap'] as SfxType[]).map(type => <button key={type} onClick={() => props.addSfx(type)}><Volume2 size={15} /><span>{type.replace('-', ' ')}</span></button>)}</div><button className="button-secondary full-width" onClick={() => props.fileInputRef.current?.click()}><Upload size={14} /> Import BGM / audio file</button><p>Tap a preset to audition it and add an SFX clip at the playhead. Imported audio files are available as editable timeline assets.</p></div>;
    case 'replace': return <div className="sheet-tool-content"><p>{props.selectedClip ? `Replace the selected layer: ${props.selectedClip.name}` : 'Select a clip in the timeline, then choose an image/video/audio replacement.'}</p><button className="button-primary full-width" disabled={!props.selectedClip} onClick={() => props.fileInputRef.current?.click()}><Replace size={15} /> Choose replacement asset</button><p>Replacing an asset uses a new source file while retaining the selected clip's timing and transform settings.</p></div>;
    case 'api': return <div className="sheet-tool-content"><button className="button-primary full-width" onClick={props.openApi}><KeyRound size={14} /> Open API & Model Hub</button></div>;
  }
}

export default App;
