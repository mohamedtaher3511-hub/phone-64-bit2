import React, { useRef, useState } from 'react';
import {
  Compass,
  FolderUp,
  MapPin,
  Minus,
  Navigation,
  Plus,
  Video,
  Volume2,
  WifiOff,
} from 'lucide-react';
import { GPS_PRESETS } from '../../../data/deviceProfiles';
import { HardwareState } from '../../../types/android';

interface MapsAppProps {
  hardware: HardwareState;
  onUpdateHardware: (patch: Partial<HardwareState>, logTag?: string, logMsg?: string) => void;
}

export const MapsApp: React.FC<MapsAppProps> = ({ hardware, onUpdateHardware }) => {
  const [zoom, setZoom] = useState(13);
  const [routeActive, setRouteActive] = useState(false);
  const isDark = hardware.darkMode;
  const isOffline =
    hardware.airplaneMode || (!hardware.wifiEnabled && hardware.cellularType === 'Offline');

  // Compute OpenStreetMap bounding box from GPS lat/lng & zoom level
  const delta = 0.08 / Math.pow(1.45, zoom - 11);
  const minLng = (hardware.gpsLng - delta).toFixed(5);
  const minLat = (hardware.gpsLat - delta).toFixed(5);
  const maxLng = (hardware.gpsLng + delta).toFixed(5);
  const maxLat = (hardware.gpsLat + delta).toFixed(5);
  const osmUrl = `https://www.openstreetmap.org/export/embed.html?bbox=${minLng}%2C${minLat}%2C${maxLng}%2C${maxLat}&layer=mapnik&marker=${hardware.gpsLat}%2C${hardware.gpsLng}`;

  return (
    <div
      dir="ltr"
      className={`flex-1 flex flex-col overflow-hidden ${
        isDark ? 'bg-slate-950 text-white' : 'bg-slate-50 text-slate-900'
      }`}
    >
      <div className="p-2.5 border-b border-slate-500/15 flex items-center gap-2 shrink-0">
        <MapPin className="w-4 h-4 text-rose-500 shrink-0" />
        <select
          value={hardware.gpsCity}
          onChange={(e) => {
            const p = GPS_PRESETS.find((x) => x.city === e.target.value);
            if (p) {
              onUpdateHardware(
                { gpsCity: p.city, gpsLat: p.lat, gpsLng: p.lng, locationEnabled: true },
                'GoogleMaps',
                `Centered real OpenStreetMap on ${p.city}`
              );
            }
          }}
          className={`flex-1 text-xs font-medium px-2.5 py-1.5 rounded-xl border ${
            isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
          }`}
        >
          {GPS_PRESETS.map((p) => (
            <option key={p.city} value={p.city}>
              {p.city}
            </option>
          ))}
        </select>
      </div>

      {/* Real OpenStreetMap Live Tile View */}
      <div className="relative flex-1 overflow-hidden bg-slate-900">
        {isOffline ? (
          <div className="h-full flex flex-col items-center justify-center p-6 text-center text-white">
            <WifiOff className="w-8 h-8 text-amber-400 mb-2" />
            <div className="text-xs font-bold">Offline — Map tiles unavailable</div>
          </div>
        ) : (
          <iframe
            src={osmUrl}
            title="Live OpenStreetMap"
            className="w-full h-full border-0"
          />
        )}

        <div className="absolute right-3 top-3 flex flex-col gap-1.5 z-10">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(17, z + 1))}
            className="w-8 h-8 rounded-xl bg-slate-900/90 text-white flex items-center justify-center cursor-pointer shadow"
            title="Zoom in"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(9, z - 1))}
            className="w-8 h-8 rounded-xl bg-slate-900/90 text-white flex items-center justify-center cursor-pointer shadow"
            title="Zoom out"
          >
            <Minus className="w-4 h-4" />
          </button>
        </div>

        <div className="absolute left-3 top-3 px-2.5 py-1 rounded-lg bg-black/75 text-white font-mono text-[10px] tabular-nums pointer-events-none">
          {hardware.locationEnabled
            ? `${hardware.gpsLat.toFixed(4)}, ${hardware.gpsLng.toFixed(4)} · Z${zoom}`
            : 'GPS Disabled'}
        </div>
      </div>

      <div className="p-3 border-t border-slate-500/15 flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <div className="text-xs font-bold truncate">{hardware.gpsCity}</div>
          <div className="text-[10px] opacity-60">
            {routeActive ? 'Live GPS tracking enabled' : 'Real OpenStreetMap street layer'}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setRouteActive((r) => !r)}
          className="px-3 py-1.5 rounded-full bg-teal-600 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
        >
          {routeActive ? <Compass className="w-3.5 h-3.5" /> : <Navigation className="w-3.5 h-3.5" />}
          <span>{routeActive ? 'Tracking' : 'Navigate'}</span>
        </button>
      </div>
    </div>
  );
};

interface YouTubeAppProps {
  hardware: HardwareState;
}

const VIDEOS = [
  {
    id: 'aqz-KE-bpKQ',
    title: 'Big Buck Bunny 60fps — Real YouTube Stream',
    channel: 'Blender Foundation',
  },
  {
    id: '2u4l2-8-3xI',
    title: 'Jetpack Compose — Android Developers',
    channel: 'Android Developers',
  },
];

export const YouTubeApp: React.FC<YouTubeAppProps> = ({ hardware }) => {
  const [selectedId, setSelectedId] = useState(VIDEOS[0].id);
  const [localVideoUrl, setLocalVideoUrl] = useState<string | null>(null);
  const [localVideoName, setLocalVideoName] = useState<string>('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const isDark = hardware.darkMode;
  const isOffline =
    hardware.airplaneMode || (!hardware.wifiEnabled && hardware.cellularType === 'Offline');

  const activeVideo = VIDEOS.find((v) => v.id === selectedId) || VIDEOS[0];

  const handleLocalFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (localVideoUrl) URL.revokeObjectURL(localVideoUrl);
    const url = URL.createObjectURL(file);
    setLocalVideoUrl(url);
    setLocalVideoName(file.name);
  };

  if (videoRef.current) {
    videoRef.current.volume = hardware.volume / 100;
  }

  return (
    <div
      dir="ltr"
      className={`flex-1 flex flex-col overflow-hidden ${
        isDark ? 'bg-slate-950 text-white' : 'bg-white text-slate-900'
      }`}
    >
      {/* Real HTML5 Video OR Live YouTube Embed */}
      <div className="relative h-48 bg-black shrink-0">
        {localVideoUrl ? (
          <video
            ref={videoRef}
            src={localVideoUrl}
            controls
            playsInline
            className="w-full h-full object-contain bg-black"
          />
        ) : isOffline ? (
          <div className="h-full flex flex-col items-center justify-center text-white text-xs">
            <WifiOff className="w-7 h-7 text-amber-400 mb-2" />
            <span>Offline — load local MP4 or turn on Wi-Fi</span>
          </div>
        ) : (
          <iframe
            src={`https://www.youtube.com/embed/${activeVideo.id}?rel=0`}
            title={activeVideo.title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            className="w-full h-full border-0"
          />
        )}
      </div>

      <div className="flex-1 overflow-y-auto emulator-scroll p-3.5 space-y-3">
        <div className="flex items-center justify-between">
          <div className="min-w-0">
            <div className="text-xs font-bold truncate">
              {localVideoUrl ? localVideoName : activeVideo.title}
            </div>
            <div className="text-[11px] opacity-65">
              {localVideoUrl ? 'Local Video File' : activeVideo.channel}
            </div>
          </div>
          <span className="text-[10px] font-mono tabular-nums flex items-center gap-1 opacity-70 shrink-0">
            <Volume2 className="w-3 h-3" /> {hardware.volume}%
          </span>
        </div>

        {/* Upload real local MP4/WebM video to play inside phone */}
        <label className="w-full py-2 px-3 rounded-xl border border-dashed border-slate-500/40 hover:border-teal-500 flex items-center justify-center gap-2 text-xs font-medium cursor-pointer">
          <FolderUp className="w-4 h-4 text-teal-500" />
          <span>Play real MP4 / Video file from your device</span>
          <input type="file" accept="video/*" onChange={handleLocalFile} className="hidden" />
        </label>

        <div className="space-y-2 pt-1">
          {VIDEOS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setLocalVideoUrl(null);
                setSelectedId(item.id);
              }}
              className={`w-full p-2.5 rounded-xl border text-left flex items-center gap-2.5 cursor-pointer ${
                isDark ? 'bg-slate-900 border-slate-800' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <Video className="w-4 h-4 text-red-500 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-semibold truncate">{item.title}</div>
                <div className="text-[10px] opacity-60">{item.channel}</div>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
