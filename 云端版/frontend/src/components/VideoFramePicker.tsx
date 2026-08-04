'use client';

import { useEffect, useRef, useState } from 'react';
import { Crop, Film, Image as ImageIcon, X } from 'lucide-react';

export type VideoCrop = { aspect: number; x: number; y: number; zoom: number };

interface VideoFramePickerProps {
  sourceUrl: string;
  fileName: string;
  onCancel: () => void;
  onConfirm: (poster: File, time: number, crop: VideoCrop) => Promise<void> | void;
}

function formatTime(value: number) {
  const safe = Number.isFinite(value) ? Math.max(0, value) : 0;
  const minutes = Math.floor(safe / 60);
  const seconds = Math.floor(safe % 60).toString().padStart(2, '0');
  return `${minutes}:${seconds}`;
}

export default function VideoFramePicker({ sourceUrl, fileName, onCancel, onConfirm }: VideoFramePickerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [duration, setDuration] = useState(0);
  const [time, setTime] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [aspect, setAspect] = useState(16 / 9);
  const [zoom, setZoom] = useState(1);
  const [focus, setFocus] = useState({ x: 50, y: 50 });
  const dragRef = useRef<{ clientX: number; clientY: number; x: number; y: number; width: number; height: number } | null>(null);

  useEffect(() => { setDuration(0); setTime(0); setError(''); setAspect(16 / 9); setZoom(1); setFocus({ x: 50, y: 50 }); }, [sourceUrl]);

  function seek(next: number) {
    const video = videoRef.current;
    if (!video) return;
    const bounded = Math.min(Math.max(next, 0), duration || next);
    setTime(bounded);
    video.currentTime = bounded;
    video.pause();
  }

  function captureFrame() {
    return new Promise<File>((resolve, reject) => {
      const video = videoRef.current;
      if (!video || !video.videoWidth || !video.videoHeight) {
        reject(new Error('视频画面尚未加载完成'));
        return;
      }
      const sourceAspect = video.videoWidth / video.videoHeight;
      let sourceWidth = video.videoWidth;
      let sourceHeight = video.videoHeight;
      let sourceX = 0;
      let sourceY = 0;
      if (sourceAspect > aspect) sourceWidth = video.videoHeight * aspect;
      else if (sourceAspect < aspect) sourceHeight = video.videoWidth / aspect;
      sourceWidth /= zoom;
      sourceHeight /= zoom;
      sourceX = (video.videoWidth - sourceWidth) * focus.x / 100;
      sourceY = (video.videoHeight - sourceHeight) * focus.y / 100;
      const maxWidth = 1280;
      const outputWidth = Math.max(1, Math.min(maxWidth, Math.round(sourceWidth)));
      const canvas = document.createElement('canvas');
      canvas.width = outputWidth;
      canvas.height = Math.max(1, Math.round(outputWidth / aspect));
      const context = canvas.getContext('2d');
      if (!context) {
        reject(new Error('当前浏览器无法截取视频画面'));
        return;
      }
      context.drawImage(video, sourceX, sourceY, sourceWidth, sourceHeight, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(blob => {
        if (!blob) {
          reject(new Error('视频封面生成失败'));
          return;
        }
        const baseName = fileName.replace(/\.[^.]+$/, '') || 'video';
        resolve(new File([blob], `${baseName}-poster.jpg`, { type: 'image/jpeg' }));
      }, 'image/jpeg', 0.88);
    });
  }

  async function confirm() {
    setSaving(true);
    setError('');
    try {
      await onConfirm(await captureFrame(), time, { aspect, ...focus, zoom });
    } catch (cause: any) {
      setError(cause?.message || '视频封面生成失败');
      setSaving(false);
    }
  }

  return (
    <div className="video-frame-backdrop" role="dialog" aria-modal="true" aria-label="选择视频展示画面">
      <section className="video-frame-card">
        <header>
          <div><Film size={18} /><span><strong>选择视频展示画面</strong><small>拖动时间轴，可截取视频中的任意一帧</small></span></div>
          <button type="button" onClick={onCancel} aria-label="关闭"><X size={18} /></button>
        </header>
        <div className="video-frame-preview" style={{ aspectRatio: String(aspect) }}
          onPointerDown={event => {
            event.currentTarget.setPointerCapture(event.pointerId);
            dragRef.current = { clientX:event.clientX, clientY:event.clientY, x:focus.x, y:focus.y, width:event.currentTarget.clientWidth, height:event.currentTarget.clientHeight };
          }}
          onPointerMove={event => {
            const drag = dragRef.current;
            if (!drag) return;
            setFocus({
              x: Math.max(0, Math.min(100, drag.x - (event.clientX - drag.clientX) / Math.max(1, drag.width) * 100)),
              y: Math.max(0, Math.min(100, drag.y - (event.clientY - drag.clientY) / Math.max(1, drag.height) * 100)),
            });
          }}
          onPointerUp={() => { dragRef.current = null; }} onPointerCancel={() => { dragRef.current = null; }}>
          {sourceUrl && <video ref={videoRef} src={sourceUrl} muted playsInline preload="auto"
            style={{ objectPosition: `${focus.x}% ${focus.y}%`, transform:`scale(${zoom})`, transformOrigin:`${focus.x}% ${focus.y}%` }}
            onLoadedMetadata={event => {
              const value = Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0;
              setDuration(value);
              seek(Math.min(.08, value));
            }}
            onError={() => setError('服务器已接收视频，但浏览器无法读取转码后的画面，请重试或联系管理员')}
            onTimeUpdate={event => setTime(event.currentTarget.currentTime)} />}
        </div>
        <div className="video-frame-crop-tools">
          <span><Crop size={14} />裁切画面</span>
          <div>{[{ value:16/9, label:'16:9' }, { value:4/3, label:'4:3' }, { value:1, label:'1:1' }].map(option =>
            <button type="button" key={option.label} className={Math.abs(aspect - option.value) < .01 ? 'active' : ''}
              onClick={() => { setAspect(option.value); setFocus({ x:50, y:50 }); }}>{option.label}</button>)}</div>
          <small>拖动画面调整保留区域</small>
        </div>
        <div className="video-frame-crop-sliders">
          <label><span>自由画幅 <b>{aspect.toFixed(2)}</b></span><input aria-label="自由画幅比例" type="range" min="0.5" max="2" step="0.01" value={aspect} onChange={event => setAspect(Number(event.target.value))} /></label>
          <label><span>画面缩放 <b>{zoom.toFixed(1)}×</b></span><input aria-label="视频画面缩放" type="range" min="1" max="3" step="0.05" value={zoom} onChange={event => setZoom(Number(event.target.value))} /></label>
        </div>
        <div className="video-frame-timeline">
          <span>{formatTime(time)}</span>
          <input aria-label="视频封面时间" type="range" min="0" max={Math.max(duration, .1)} step="0.05" value={Math.min(time, Math.max(duration, .1))} onChange={event => seek(Number(event.target.value))} />
          <span>{formatTime(duration)}</span>
        </div>
        <div className="video-frame-quick">
          <button type="button" onClick={() => seek(Math.min(.08, duration))}>使用首帧</button>
          <span><ImageIcon size={14} /> 当前截取位置：{formatTime(time)}</span>
        </div>
        {error && <p className="video-frame-error">{error}</p>}
        <footer>
          <button type="button" onClick={onCancel}>取消</button>
          <button type="button" className="primary" disabled={saving || !duration} onClick={confirm}>{saving ? '正在处理…' : '使用当前画面并上传'}</button>
        </footer>
      </section>
    </div>
  );
}
