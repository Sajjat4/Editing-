export type AspectRatio = '9:16' | '16:9' | '1:1';
export type TrackKind = 'video' | 'overlay' | 'text' | 'vfx' | 'audio';
export type TransitionKind = 'cross-dissolve' | 'directional-wipe' | 'zoom' | 'spin' | 'glitch' | 'flash' | 'light-leak' | 'whip-pan';
export type VfxKind = 'none' | 'glow' | 'vignette' | 'glitch' | 'grain' | 'teal-orange' | 'cyberpunk';

export interface Keyframe {
  id: string;
  time: number;
  property: 'x' | 'y' | 'scale' | 'rotation' | 'opacity' | 'intensity';
  value: number;
}

export interface Clip {
  id: string;
  track: TrackKind;
  name: string;
  start: number;
  duration: number;
  color: string;
  kind: 'text' | 'image' | 'video' | 'audio' | 'effect' | 'motion';
  text?: string;
  assetUrl?: string;
  assetType?: string;
  speed: number;
  reverse?: boolean;
  freezeAt?: number;
  opacity: number;
  x: number;
  y: number;
  scale: number;
  rotation: number;
  vfx: VfxKind;
  vfxIntensity: number;
  speedPreset?: string;
  keyframes: Keyframe[];
}

export interface SceneTransition {
  id: string;
  leftClipId: string;
  rightClipId: string;
  type: TransitionKind;
  duration: number;
}

export interface ReferenceLink {
  id: string;
  url: string;
  note: string;
}

export interface VideoProject {
  id: string;
  name: string;
  aspect: AspectRatio;
  width: number;
  height: number;
  fps: 30 | 60;
  duration: number;
  clips: Clip[];
  transitions: SceneTransition[];
  references: ReferenceLink[];
  createdAt: string;
  updatedAt: string;
}

export interface ToastMessage {
  id: string;
  message: string;
  tone: 'success' | 'error' | 'info';
}
