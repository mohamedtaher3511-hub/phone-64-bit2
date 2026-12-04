import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Download,
  Grid,
  Image as ImageIcon,
  Trash2,
  Video,
  Zap,
} from 'lucide-react';
import { WALLPAPER_ASSETS } from '../../../data/deviceProfiles';
import { GalleryPhoto, HardwareState } from '../../../types/android';

interface CameraAppProps {
  hardware: HardwareState;
  onCapturePhoto: (photo: GalleryPhoto) => void;
  onOpenGallery: () => void;
  latestPhoto?: GalleryPhoto;
}

export const CameraApp: React.FC<CameraAppProps> = ({
  hardware,
  onCapturePhoto,
  onOpenGallery,
  latestPhoto,
}) => {
  const [zoom, setZoom] = useState<'0.5x' | '1x' | '2x'>('1x');
  const [showGrid, setShowGrid] = useState(true);
  const [flashOn, setFlashOn] = useState(false);
  const [useWebcam, setUseWebcam] = useState(true);
  const [webcamError, setWebcamError] = useState<string | null>(null);
  const [shutterFlash, setShutterFlash] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    let stream: MediaStream | null = null;
    if (useWebcam && navigator.mediaDevices?.getUserMedia) {
      navigator.mediaDevices
        .getUserMedia({ video: true })
        .then((s) => {
          stream = s;
          if (videoRef.current) {
            videoRef.current.srcObject = s;
          }
          setWebcamError(null);
        })
        .catch(() => {
          setWebcamError('Webcam permission unavailable — using emulated lens');
          setUseWebcam(false);
        });
    }
    return () => {
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, [useWebcam]);

  const handleCapture = () => {
    setShutterFlash(true);
    setTimeout(() => setShutterFlash(false), 180);

    let capturedSrc = WALLPAPER_ASSETS.cameraScene;
    if (useWebcam && videoRef.current && videoRef.current.videoWidth > 0) {
      const canvas = document.createElement('canvas');
      canvas.width = videoRef.current.videoWidth;
      canvas.height = videoRef.current.videoHeight;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(videoRef.current, 0, 0);
        capturedSrc = canvas.toDataURL('image/jpeg', 0.85);
      }
    }

    onCapturePhoto({
      id: `cam-${Date.now()}`,
      src: capturedSrc,
      caption: `IMG_${new Date().toTimeString().slice(0, 8).replace(/:/g, '')}.jpg`,
      timestamp: new Date().toLocaleTimeString(),
      resolution: `${zoom} · 12 MP`,
      kind: 'photo',
    });
  };

  const scaleClass =
    zoom === '0.5x' ? 'scale-100' : zoom === '1x' ? 'scale-110' : 'scale-135';

  return (
    <div dir="ltr" className="flex-1 flex flex-col bg-black text-white relative overflow-hidden">
      {/* Top camera controls */}
      <div className="flex items-center justify-between px-4 py-2.5 bg-black/60 z-20 text-xs">
        <button
          type="button"
          onClick={() => setFlashOn((f) => !f)}
          className={`p-1.5 rounded-full cursor-pointer ${
            flashOn ? 'text-amber-400 bg-amber-500/20' : 'text-white/80'
          }`}
          title="Flash"
        >
          <Zap className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => setUseWebcam((w) => !w)}
          className={`px-2.5 py-1 rounded-full text-[11px] font-medium flex items-center gap-1 cursor-pointer ${
            useWebcam ? 'bg-teal-500 text-slate-950' : 'bg-white/15 text-white'
          }`}
        >
          <Video className="w-3 h-3" />
          <span>{useWebcam ? 'Webcam Live' : 'Simulated Lens'}</span>
        </button>
        <button
          type="button"
          onClick={() => setShowGrid((g) => !g)}
          className={`p-1.5 rounded-full cursor-pointer ${
            showGrid ? 'text-teal-400 bg-teal-500/20' : 'text-white/80'
          }`}
          title="Grid"
        >
          <Grid className="w-4 h-4" />
        </button>
      </div>

      {/* Viewfinder */}
      <div className="relative flex-1 overflow-hidden bg-zinc-900">
        {useWebcam ? (
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`w-full h-full object-cover transition-transform duration-300 ${scaleClass}`}
          />
        ) : (
          <img
            src={WALLPAPER_ASSETS.cameraScene}
            alt="Emulated camera viewfinder"
            referrerPolicy="no-referrer"
            className={`w-full h-full object-cover transition-transform duration-300 ${scaleClass}`}
          />
        )}

        {/* Rule-of-thirds grid */}
        {showGrid && (
          <div className="absolute inset-0 pointer-events-none grid grid-cols-3 grid-rows-3">
            {Array.from({ length: 9 }).map((_, idx) => (
              <div key={idx} className="border border-white/15" />
            ))}
          </div>
        )}

        {/* Tilt sensor horizon bar */}
        <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 flex justify-center pointer-events-none">
          <div
            className="w-16 h-0.5 bg-teal-400/70 rounded-full transition-transform"
            style={{ transform: `rotate(${hardware.accelX * 2.5}deg)` }}
          />
        </div>

        {/* Shutter flash */}
        {shutterFlash && <div className="absolute inset-0 bg-white z-30" />}

        {webcamError && (
          <div className="absolute bottom-3 left-3 right-3 px-3 py-1.5 rounded-xl bg-black/80 text-[11px] text-amber-300 text-center">
            {webcamError}
          </div>
        )}
      </div>

      {/* Zoom & Shutter bar */}
      <div className="bg-black/90 px-5 py-4 space-y-3 z-20">
        <div className="flex items-center justify-center gap-2">
          {(['0.5x', '1x', '2x'] as const).map((z) => (
            <button
              key={z}
              type="button"
              onClick={() => setZoom(z)}
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold cursor-pointer ${
                zoom === z ? 'bg-white text-black' : 'bg-white/15 text-white/80'
              }`}
            >
              {z}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onOpenGallery}
            className="w-11 h-11 rounded-xl overflow-hidden border border-white/30 bg-zinc-800 flex items-center justify-center cursor-pointer"
          >
            {latestPhoto ? (
              <img
                src={latestPhoto.src}
                alt={latestPhoto.caption}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <ImageIcon className="w-5 h-5 text-white/60" />
            )}
          </button>

          <button
            type="button"
            onClick={handleCapture}
            className="w-14 h-14 rounded-full border-4 border-white flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
            aria-label="Take photo"
          >
            <div className="w-10 h-10 rounded-full bg-white" />
          </button>

          <div className="w-11 h-11 rounded-xl bg-white/10 flex items-center justify-center">
            <Camera className="w-5 h-5 text-white/70" />
          </div>
        </div>
      </div>
    </div>
  );
};

interface GalleryAppProps {
  hardware: HardwareState;
  photos: GalleryPhoto[];
  onDeletePhoto: (id: string) => void;
}

export const GalleryApp: React.FC<GalleryAppProps> = ({
  hardware,
  photos,
  onDeletePhoto,
}) => {
  const [selected, setSelected] = useState<GalleryPhoto | null>(null);
  const isDark = hardware.darkMode;

  return (
    <div
      dir="ltr"
      className={`flex-1 flex flex-col overflow-hidden ${
        isDark ? 'bg-slate-950 text-white' : 'bg-slate-50 text-slate-900'
      }`}
    >
      <div className="px-4 py-3 border-b border-slate-500/10 flex items-center justify-between">
        <span className="text-sm font-bold">Photos</span>
        <span className="text-[11px] opacity-60 tabular-nums">{photos.length} items</span>
      </div>

      {selected ? (
        <div className="flex-1 flex flex-col bg-black text-white">
          <div className="flex items-center justify-between px-4 py-2.5 text-xs">
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="text-teal-400 font-semibold cursor-pointer"
            >
              ← Grid
            </button>
            <span className="font-mono text-[11px] truncate max-w-[150px]">
              {selected.caption}
            </span>
            <div className="flex items-center gap-2">
              <a
                href={selected.src}
                download={selected.caption}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20"
                title="Download"
              >
                <Download className="w-3.5 h-3.5" />
              </a>
              <button
                type="button"
                onClick={() => {
                  onDeletePhoto(selected.id);
                  setSelected(null);
                }}
                className="p-1.5 rounded-lg bg-rose-500/20 text-rose-400 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          <div className="flex-1 flex items-center justify-center p-3 overflow-hidden">
            <img
              src={selected.src}
              alt={selected.caption}
              referrerPolicy="no-referrer"
              className="max-h-full max-w-full rounded-xl object-contain"
            />
          </div>
          <div className="px-4 py-2 text-[11px] text-slate-400 flex justify-between">
            <span>{selected.kind === 'screenshot' ? 'Screenshot' : 'Camera'}</span>
            <span className="tabular-nums">{selected.timestamp} · {selected.resolution}</span>
          </div>
        </div>
      ) : photos.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center text-xs opacity-60 p-6 text-center">
          <ImageIcon className="w-8 h-8 mb-2 opacity-50" />
          <p>No photos yet. Open Camera or press Screenshot to capture.</p>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto emulator-scroll p-2.5 grid grid-cols-3 gap-1.5 content-start">
          {photos.map((photo) => (
            <button
              key={photo.id}
              type="button"
              onClick={() => setSelected(photo)}
              className="aspect-square rounded-xl overflow-hidden bg-slate-800 relative group cursor-pointer"
            >
              <img
                src={photo.src}
                alt={photo.caption}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover group-hover:scale-105 transition-transform"
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
