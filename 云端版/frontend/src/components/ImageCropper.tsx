'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Crop, Minus, Plus, X } from 'lucide-react';

type Size = { width: number; height: number };

export default function ImageCropper({ file, initialAspect = 1, aspects = [1], title = '裁切图片', onCancel, onConfirm }: {
  file: File;
  initialAspect?: number;
  aspects?: number[];
  title?: string;
  onCancel: () => void;
  onConfirm: (file: File, aspect: number) => void | Promise<void>;
}) {
  const [source, setSource] = useState('');
  const [imageSize, setImageSize] = useState<Size>({ width: 1, height: 1 });
  const [viewport, setViewport] = useState<Size>({ width: 520, height: 520 / initialAspect });
  const [aspect, setAspect] = useState(initialAspect);
  const [zoom, setZoom] = useState(1);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [saving, setSaving] = useState(false);
  const viewportRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ x: number; y: number; positionX: number; positionY: number } | null>(null);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    setSource(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    const update = () => {
      const width = viewportRef.current?.clientWidth || 520;
      setViewport({ width, height: width / aspect });
    };
    update();
    const observer = new ResizeObserver(update);
    if (viewportRef.current) observer.observe(viewportRef.current);
    return () => observer.disconnect();
  }, [aspect]);

  const geometry = useMemo(() => {
    const imageRatio = imageSize.width / imageSize.height;
    const baseWidth = imageRatio > aspect ? viewport.height * imageRatio : viewport.width;
    const baseHeight = imageRatio > aspect ? viewport.height : viewport.width / imageRatio;
    const width = baseWidth * zoom;
    const height = baseHeight * zoom;
    const maxX = Math.max(0, (width - viewport.width) / 2);
    const maxY = Math.max(0, (height - viewport.height) / 2);
    return { width, height, maxX, maxY, offsetX: position.x * maxX, offsetY: position.y * maxY };
  }, [aspect, imageSize, position, viewport, zoom]);

  const changeAspect = (next: number) => {
    setAspect(next); setZoom(1); setPosition({ x: 0, y: 0 });
  };

  const finish = async () => {
    setSaving(true);
    try {
      const scale = geometry.width / imageSize.width;
      const sourceWidth = viewport.width / scale;
      const sourceHeight = viewport.height / scale;
      const sourceX = Math.max(0, Math.min(imageSize.width - sourceWidth, (imageSize.width - sourceWidth) / 2 - geometry.offsetX / scale));
      const sourceY = Math.max(0, Math.min(imageSize.height - sourceHeight, (imageSize.height - sourceHeight) / 2 - geometry.offsetY / scale));
      const outputWidth = aspect >= 1 ? 1280 : Math.round(1280 * aspect);
      const outputHeight = Math.round(outputWidth / aspect);
      const canvas = document.createElement('canvas');
      canvas.width = outputWidth; canvas.height = outputHeight;
      const context = canvas.getContext('2d');
      const image = new Image();
      image.src = source;
      await image.decode();
      context?.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, 0, 0, outputWidth, outputHeight);
      const mime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('图片裁切失败')), mime, .92));
      const extension = mime === 'image/png' ? 'png' : 'jpg';
      await onConfirm(new File([blob], `${file.name.replace(/\.[^.]+$/, '')}-cropped.${extension}`, { type: mime }), aspect);
    } finally { setSaving(false); }
  };

  const move = (event: React.PointerEvent) => {
    if (!dragRef.current) return;
    const dx = event.clientX - dragRef.current.x;
    const dy = event.clientY - dragRef.current.y;
    setPosition({
      x: geometry.maxX ? Math.max(-1, Math.min(1, dragRef.current.positionX + dx / geometry.maxX)) : 0,
      y: geometry.maxY ? Math.max(-1, Math.min(1, dragRef.current.positionY + dy / geometry.maxY)) : 0,
    });
  };

  const aspectLabel = (value: number) => value === 1 ? '1:1' : Math.abs(value - 4 / 3) < .01 ? '4:3' : Math.abs(value - 16 / 9) < .01 ? '16:9' : '自由';

  return (
    <div className="cropper-backdrop" role="dialog" aria-modal="true" aria-label={title}>
      <div className="cropper-card">
        <div className="cropper-heading"><span><Crop size={18} />{title}</span><button type="button" onClick={onCancel} aria-label="关闭"><X size={19} /></button></div>
        <p className="cropper-help">拖动图片选择位置，使用滑杆调整缩放。</p>
        <div ref={viewportRef} className="cropper-viewport" style={{ aspectRatio: String(aspect) }}
          onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); dragRef.current = { x: event.clientX, y: event.clientY, positionX: position.x, positionY: position.y }; }}
          onPointerMove={move} onPointerUp={() => { dragRef.current = null; }} onPointerCancel={() => { dragRef.current = null; }}>
          {source && <img src={source} alt="裁切预览" draggable={false} onLoad={event => setImageSize({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
            style={{ width: geometry.width, height: geometry.height, left: `calc(50% + ${geometry.offsetX}px)`, top: `calc(50% + ${geometry.offsetY}px)` }} />}
          <span className="cropper-grid" />
        </div>
        <div className="cropper-controls">
          <Minus size={15} /><input type="range" min="1" max="3" step="0.01" value={zoom} onChange={event => setZoom(Number(event.target.value))} aria-label="图片缩放" /><Plus size={15} />
        </div>
        {aspects.length > 1 && <div className="cropper-aspects">{aspects.map(value => <button type="button" key={value} className={Math.abs(value - aspect) < .01 ? 'active' : ''} onClick={() => changeAspect(value)}>{aspectLabel(value)}</button>)}</div>}
        <div className="cropper-actions"><button type="button" onClick={onCancel}>取消</button><button type="button" className="primary" onClick={finish} disabled={saving}>{saving ? '处理中…' : '使用此裁切'}</button></div>
      </div>
    </div>
  );
}
