"use client";

import { Switch } from "@/components/ui/switch";
import { FREE_TRAVEL_KM } from "@/lib/travel-fee";
import L from "leaflet";
import { Minus, Plus } from "lucide-react";
import { useEffect, useState, type RefObject } from "react";

type MapRef = RefObject<L.Map | null>;

const ringStyle = {
  color: "#1A4D3E",
  fill: false,
  interactive: false,
  weight: 2,
};

// Gọi sau effect khởi tạo bản đồ. Ẩn vòng không thay đổi bán kính đã chọn.
export function useMapRings(mapRef: MapRef, lat: number, lng: number, radiusKm: number) {
  const [showFreeCircle, setShowFreeCircle] = useState(true);
  const [showSweepCircle, setShowSweepCircle] = useState(true);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !Number.isFinite(lat) || !Number.isFinite(lng)) return;

    const rings = L.layerGroup().addTo(map);
    if (showFreeCircle) {
      L.circle([lat, lng], {
        ...ringStyle,
        radius: FREE_TRAVEL_KM * 1000,
      }).addTo(rings);
    }
    if (showSweepCircle) {
      L.circle([lat, lng], {
        ...ringStyle,
        dashArray: "6, 6",
        // Khi trùng bán kính, nét đứt nhô ra hai bên nét liền.
        weight: showFreeCircle && radiusKm === FREE_TRAVEL_KM ? 4 : 2,
        radius: radiusKm * 1000,
      }).addTo(rings);
    }
    return () => {
      rings.remove();
    };
  }, [mapRef, lat, lng, radiusKm, showFreeCircle, showSweepCircle]);

  return { radiusKm, showFreeCircle, setShowFreeCircle, showSweepCircle, setShowSweepCircle };
}

export function RadiusControls({
  radiusKm,
  showFreeCircle,
  setShowFreeCircle,
  showSweepCircle,
  setShowSweepCircle,
  compact = false,
}: ReturnType<typeof useMapRings> & { compact?: boolean }) {
  return (
    <div
      role="group"
      aria-label="Vòng hiển thị trên bản đồ"
      className={compact
        ? "mt-2 flex flex-wrap rounded-[10px] border border-border bg-card text-xs font-medium [&>label]:grow [&>label]:px-2"
        : "absolute bottom-7 left-3 z-20 flex max-w-[calc(100%-5rem)] flex-col divide-y divide-border rounded-[10px] border border-border bg-card/95 text-xs font-medium min-[380px]:flex-row min-[380px]:divide-x min-[380px]:divide-y-0 sm:left-6"
      }
    >
      <label className="flex min-h-11 cursor-pointer items-center gap-2 px-2.5 sm:px-3">
        <span aria-hidden="true" className="w-5 shrink-0 border-t-2 border-primary" />
        <span className="flex-1">Miễn phí <span className="font-mono tabular-nums">{FREE_TRAVEL_KM}</span> km</span>
        <Switch
          size="sm"
          aria-label="Hiện vòng miễn phí di chuyển"
          checked={showFreeCircle}
          onCheckedChange={setShowFreeCircle}
        />
      </label>
      <label className="flex min-h-11 cursor-pointer items-center gap-2 px-2.5 sm:px-3">
        <span aria-hidden="true" className="w-5 shrink-0 border-t-2 border-dashed border-primary" />
        <span className="flex-1">
          {compact ? "Nhận việc" : (
            <>
              <span className="hidden sm:inline">Bán kính quét</span>
              <span className="sm:hidden">Quét</span>
            </>
          )} <span className="font-mono tabular-nums">{radiusKm}</span> km
        </span>
        <Switch
          size="sm"
          aria-label={compact ? "Hiện vòng bán kính nhận việc" : "Hiện vòng bán kính quét"}
          checked={showSweepCircle}
          onCheckedChange={setShowSweepCircle}
        />
      </label>
    </div>
  );
}

export function MapZoomButtons({ mapRef }: { mapRef: MapRef }) {
  return (
    <div className="flex flex-col divide-y divide-border overflow-hidden rounded-md border border-border bg-card/95">
      <button
        type="button"
        onClick={() => mapRef.current?.zoomIn()}
        className="flex h-9 w-9 cursor-pointer items-center justify-center text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        title="Phóng to"
      >
        <Plus className="h-4 w-4" />
      </button>
      <button
        type="button"
        onClick={() => mapRef.current?.zoomOut()}
        className="flex h-9 w-9 cursor-pointer items-center justify-center text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        title="Thu nhỏ"
      >
        <Minus className="h-4 w-4" />
      </button>
    </div>
  );
}
