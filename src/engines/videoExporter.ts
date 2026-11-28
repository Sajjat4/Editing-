import type { Clip, VideoProject } from '../types';
import { createExportAudioTrack, type SfxType } from './audioSfxEngine';

export type ExportFormat = 'webm' | 'mp4';
export interface ExportOptions { format: ExportFormat; fps: 30 | 60; width: number; height: number; }
export type FrameRenderer = (time: number) => void;

function supportedMime(format: ExportFormat): string | undefined {
  const candidates = format === 'mp4'
    ? ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4']
    : ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  return candidates.find(type => MediaRecorder.isTypeSupported(type));
}

function collectSfx(clips: Clip[]): Array<{ time: number; type: SfxType }> {
  const allowed: SfxType[] = ['whoosh', 'bass-drop', 'hit', 'riser', 'shutter', 'pop', 'glitch-zap'];
  return clips.filter(c => c.track === 'audio' && c.kind === 'audio' && !c.assetUrl).map(c => ({ time: c.start, type: (allowed.includes(c.text as SfxType) ? c.text : 'pop') as SfxType }));
}


async function recordCanvas(canvas: HTMLCanvasElement, project: VideoProject, renderFrame: FrameRenderer, options: ExportOptions, onProgress: (progress: number) => void): Promise<Blob> {
  if (!canvas.captureStream) throw new Error('This browser does not support canvas recording. Try a recent Chrome/Edge browser.');
  const mimeType = supportedMime(options.format) ?? (options.format === 'mp4' ? supportedMime('webm') : undefined);
  if (!mimeType) throw new Error('No supported MediaRecorder video codec was found in this browser.');
  const videoStream = canvas.captureStream(options.fps);
  const audioTrack = await createExportAudioTrack(collectSfx(project.clips), project.clips.filter(c => c.track === 'audio' && c.assetUrl && c.assetType?.startsWith('audio/')).map(c => ({ time: c.start, duration: c.duration, url: c.assetUrl! })));
  if (audioTrack) videoStream.addTrack(audioTrack);
  const chunks: BlobPart[] = [];
  const recorder = new MediaRecorder(videoStream, { mimeType, videoBitsPerSecond: options.width >= 1080 ? 8_000_000 : 4_500_000 });
  const done = new Promise<Blob>((resolve, reject) => {
    recorder.ondataavailable = e => { if (e.data.size > 0) chunks.push(e.data); };
    recorder.onerror = () => reject(new Error('The browser recorder failed. Try 720p or a lower frame rate.'));
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
  });
  recorder.start(250);
  const frameCount = Math.ceil(project.duration * options.fps);
  const frameDelay = 1000 / options.fps;
  for (let frame = 0; frame <= frameCount; frame++) {
    renderFrame(Math.min(project.duration, frame / options.fps));
    onProgress(Math.round((frame / frameCount) * 88));
    await new Promise(resolve => window.setTimeout(resolve, frameDelay));
  }
  recorder.stop();
  videoStream.getTracks().forEach(track => { if (track !== audioTrack) track.stop(); });
  const blob = await done;
  if (audioTrack) audioTrack.stop();
  return blob;
}

async function transcodeToMp4(webm: Blob, onProgress: (progress: number) => void): Promise<Blob> {
  const { FFmpeg } = await import('@ffmpeg/ffmpeg');
  const { fetchFile, toBlobURL } = await import('@ffmpeg/util');
  const ffmpeg = new FFmpeg();
  ffmpeg.on('progress', ({ progress }) => onProgress(88 + Math.min(10, Math.round(progress * 10))));
  const version = '0.12.10';
  const base = `https://unpkg.com/@ffmpeg/core@${version}/dist/umd`;
  await ffmpeg.load({ coreURL: await toBlobURL(`${base}/ffmpeg-core.js`, 'text/javascript'), wasmURL: await toBlobURL(`${base}/ffmpeg-core.wasm`, 'application/wasm') });
  await ffmpeg.writeFile('input.webm', await fetchFile(webm));
  await ffmpeg.exec(['-i', 'input.webm', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', 'output.mp4']);
  const result = await ffmpeg.readFile('output.mp4');
  await ffmpeg.terminate();
  return new Blob([result as Uint8Array], { type: 'video/mp4' });
}

export async function exportVideo(canvas: HTMLCanvasElement, project: VideoProject, renderFrame: FrameRenderer, options: ExportOptions, onProgress: (progress: number) => void): Promise<Blob> {
  const mime = supportedMime(options.format);
  const recorded = await recordCanvas(canvas, project, renderFrame, options, onProgress);
  if (options.format === 'mp4' && !mime?.startsWith('video/mp4')) {
    try { const mp4 = await transcodeToMp4(recorded, onProgress); onProgress(100); return mp4; }
    catch (error) { throw new Error(`MP4 conversion was unavailable: ${error instanceof Error ? error.message : 'FFmpeg could not load'}. WebM was rendered successfully; choose WebM or try desktop Chrome.`); }
  }
  onProgress(100); return recorded;
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob); const anchor = document.createElement('a');
  anchor.href = url; anchor.download = filename; anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function downloadProjectJson(project: VideoProject): void {
  const safe = { ...project, clips: project.clips.map(({ assetUrl: _assetUrl, ...clip }) => clip) };
  downloadBlob(new Blob([JSON.stringify(safe, null, 2)], { type: 'application/json' }), `${project.name.replace(/[^a-z0-9-_]+/gi, '-').toLowerCase()}.frameforge.json`);
}
