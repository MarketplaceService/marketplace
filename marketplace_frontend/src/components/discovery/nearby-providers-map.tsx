"use client";

import {
  BASE_MAP_OPTIONS,
  createBaseLayer,
  HAS_WEBGL,
  watchBaseMap,
} from "@/components/map/map-config";
import { MapZoomButtons, RadiusControls, useMapRings } from "@/components/map/map-rings";
import type { NearbyServiceItem } from "@/types/discovery.types";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { LocateFixed } from "lucide-react";
import type { Map as MapLibreMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef } from "react";

const MAP_OPTIONS: L.MapOptions = {
  ...BASE_MAP_OPTIONS,
  maxZoom: 18,
};

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function createUserIcon(label: string): L.DivIcon {
  return L.divIcon({
    className: "",
    html: `
      <div style="display:flex; flex-direction:column; align-items:center; transform:translate(-50%, -100%);">
        <div style="width:28px; height:28px; border-radius:6px; background:#1A4D3E; color:#F7FAF8; border:2px solid #FFFFFF; box-shadow:0 1px 4px rgba(21,28,24,0.22); display:flex; align-items:center; justify-content:center;">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>
        </div>
        <div style="margin-top:4px; padding:2px 8px; border-radius:6px; background:#172721; color:#F5F7F5; font-size:11px; font-weight:600; white-space:nowrap; border:1px solid #2B3833;">
          ${escapeHtml(label)}
        </div>
      </div>
    `,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

export interface NearbyProvidersMapProps {
  centerLat: number;
  centerLng: number;
  centerLabel?: string;
  radiusKm: number;
  items: NearbyServiceItem[];
  selectedServiceId: string | null;
  selectionTrigger?: number;
  onSelectService: (serviceId: string) => void;
  onChangeCenter?: (lat: number, lng: number) => void;
  onRequestMyLocation?: () => void;
}

export default function NearbyProvidersMap({
  centerLat,
  centerLng,
  centerLabel = "Vị trí của bạn",
  radiusKm,
  items,
  selectedServiceId,
  selectionTrigger = 0,
  onSelectService,
  onChangeCenter,
  onRequestMyLocation,
}: NearbyProvidersMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const userMarkerRef = useRef<L.Marker | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const markerPosMapRef = useRef<Map<string, L.LatLngTuple>>(new Map());

  const onChangeCenterRef = useRef(onChangeCenter);
  useEffect(() => {
    onChangeCenterRef.current = onChangeCenter;
  }, [onChangeCenter]);

  const onSelectServiceRef = useRef(onSelectService);
  useEffect(() => {
    onSelectServiceRef.current = onSelectService;
  }, [onSelectService]);

  // Khởi tạo bản đồ 1 lần duy nhất khi mount
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const start: L.LatLngTuple = [centerLat, centerLng];
    const map = L.map(container, {
      ...MAP_OPTIONS,
      zoomControl: false,
    }).setView(start, 13);

    const glLayer = createBaseLayer();
    let rafId = 0;
    const rawLayer = glLayer as unknown as {
      _map: L.Map | null;
      _glMap: MapLibreMap | null;
      _resizeContainer: () => void;
      _zoomEnd: () => void;
      _transitionEnd: () => void;
    };

    const origZoomEnd = rawLayer._zoomEnd.bind(rawLayer);
    rawLayer._zoomEnd = () => {
      if (rawLayer._map && rawLayer._glMap) origZoomEnd();
    };

    rawLayer._transitionEnd = () => {
      if (rafId) L.Util.cancelAnimFrame(rafId);
      rafId = L.Util.requestAnimFrame(() => {
        rafId = 0;
        if (!rawLayer._map || !rawLayer._glMap) return;
        const zoom = rawLayer._map.getZoom();
        const center = rawLayer._map.getCenter();
        const offset = rawLayer._map.latLngToContainerPoint(
          rawLayer._map.getBounds().getNorthWest(),
        );
        rawLayer._resizeContainer();
        const canvas = (
          rawLayer._glMap as unknown as { _actualCanvas?: HTMLElement }
        )._actualCanvas;
        if (canvas) L.DomUtil.setTransform(canvas, offset, 1);
        rawLayer._glMap.once("moveend", () => rawLayer._zoomEnd());
        rawLayer._glMap.jumpTo({
          center: [center.lng, center.lat],
          zoom: zoom - 1,
        });
      });
    };

    const baseMap = glLayer.addTo(map).getMaplibreMap();
    watchBaseMap(baseMap);

    // Marker Vị trí khách hàng
    const userMarker = L.marker(start, {
      draggable: Boolean(onChangeCenterRef.current),
      icon: createUserIcon(centerLabel),
      zIndexOffset: 800,
    }).addTo(map);

    // Layer chứa các Marker Nhà cung cấp
    const markersLayer = L.layerGroup().addTo(map);

    // Tương tác kéo hoặc click bản đồ để thay đổi tâm
    userMarker.on("dragend", () => {
      const { lat, lng } = userMarker.getLatLng();
      onChangeCenterRef.current?.(
        parseFloat(lat.toFixed(6)),
        parseFloat(lng.toFixed(6)),
      );
    });

    map.on("click", ({ latlng }: L.LeafletMouseEvent) => {
      onChangeCenterRef.current?.(
        parseFloat(latlng.lat.toFixed(6)),
        parseFloat(latlng.lng.toFixed(6)),
      );
    });

    const resizeObserver = new ResizeObserver(() => {
      if (
        container.isConnected &&
        container.clientWidth > 0 &&
        container.clientHeight > 0
      ) {
        map.invalidateSize();
      }
    });
    resizeObserver.observe(container);

    mapRef.current = map;
    userMarkerRef.current = userMarker;
    markersLayerRef.current = markersLayer;

    return () => {
      resizeObserver.disconnect();
      if (rafId) L.Util.cancelAnimFrame(rafId);
      markersLayer.clearLayers();
      glLayer.remove();
      map.remove();
      mapRef.current = null;
      userMarkerRef.current = null;
      markersLayerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const rings = useMapRings(mapRef, centerLat, centerLng, radiusKm);

  // Cập nhật vị trí tâm bản đồ khi tọa độ thay đổi
  useEffect(() => {
    const map = mapRef.current;
    const userMarker = userMarkerRef.current;
    if (!map || !userMarker) return;
    if (!Number.isFinite(centerLat) || !Number.isFinite(centerLng)) return;

    const pos: L.LatLngTuple = [centerLat, centerLng];
    userMarker.setLatLng(pos);
    map.panTo(pos);
  }, [centerLat, centerLng]);

  // Cập nhật nhãn icon vị trí khách hàng khi địa chỉ mặc định/GPS thay đổi
  useEffect(() => {
    const userMarker = userMarkerRef.current;
    if (!userMarker) return;
    userMarker.setIcon(createUserIcon(centerLabel));
  }, [centerLabel]);

  // Cập nhật các Marker Nhà cung cấp khi danh sách items hoặc selectedServiceId thay đổi
  useEffect(() => {
    const map = mapRef.current;
    const markersLayer = markersLayerRef.current;
    if (!map || !markersLayer) return;

    markersLayer.clearLayers();
    markerPosMapRef.current.clear();

    // API trả về từng dịch vụ, còn bản đồ chỉ vẽ một ghim cho mỗi thợ
    const servicesByProvider = new Map<string, NearbyServiceItem[]>();
    for (const item of items) {
      const services = servicesByProvider.get(item.provider.id);
      if (services) services.push(item);
      else servicesByProvider.set(item.provider.id, [item]);
    }
    const providerGroups = [...servicesByProvider.values()];

    // Rải các thợ trùng tọa độ theo vòng tròn (~120m), tránh đè ghim
    const coordCounts = new Map<string, number>();
    const coordSlot = new Map<string, number>();
    for (const [item] of providerGroups) {
      const key = `${item.location.latitude.toFixed(5)}:${item.location.longitude.toFixed(5)}`;
      coordCounts.set(key, (coordCounts.get(key) ?? 0) + 1);
    }

    providerGroups.forEach((services, index) => {
      const selectedItem = services.find(
        ({ service }) => service.id === selectedServiceId,
      );
      const isSelected = Boolean(selectedItem);
      const item = selectedItem ?? services[0];
      const baseLat = item.location.latitude;
      const baseLng = item.location.longitude;
      const coordKey = `${baseLat.toFixed(5)}:${baseLng.toFixed(5)}`;
      const groupTotal = coordCounts.get(coordKey) ?? 1;
      const slotIndex = coordSlot.get(coordKey) ?? 0;
      coordSlot.set(coordKey, slotIndex + 1);

      let pos: L.LatLngTuple = [baseLat, baseLng];
      if (groupTotal > 1) {
        const angle = (2 * Math.PI * slotIndex) / groupTotal;
        const radiusDegLat = 0.0011; // ~122m
        const cosLat = Math.max(0.2, Math.cos((baseLat * Math.PI) / 180));
        pos = [
          baseLat + radiusDegLat * Math.sin(angle),
          baseLng + (radiusDegLat / cosLat) * Math.cos(angle),
        ];
      }

      const avatarInitial = escapeHtml(
        (item.provider.displayName.trim().charAt(0) || "?").toUpperCase(),
      );
      const avatarContentHtml = item.provider.avatar
        ? `<img src="${escapeHtml(item.provider.avatar)}" alt="${escapeHtml(item.provider.displayName)}" style="width: 100%; height: 100%; object-fit: cover;" />`
        : `<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:#E3ECE8;color:#1A4D3E;font-weight:700;font-size:${isSelected ? "15px" : "13px"};">${avatarInitial}</div>`;

      const pinHtml = `
        <div style="display:flex; flex-direction:column; align-items:center; transform:translate(-50%, -100%); cursor:pointer;">
          <div style="
            margin-bottom: 4px;
            padding: 3px 8px;
            border-radius: 6px;
            font-size: 11px;
            font-weight: 600;
            white-space: nowrap;
            display: flex;
            align-items: center;
            gap: 6px;
            transition: transform 150ms ease, background-color 150ms ease, border-color 150ms ease;
            background: ${isSelected ? "#1A4D3E" : "#FFFFFF"};
            color: ${isSelected ? "#F7FAF8" : "#151C18"};
            border: 1px solid ${isSelected ? "#123B2F" : "#D4DDD7"};
            transform: ${isSelected ? "scale(1.04)" : "scale(1)"};
          ">
            <span>${escapeHtml(item.provider.displayName)}</span>
            <span style="
              width: 1px;
              height: 10px;
              background: ${isSelected ? "rgba(247,250,248,0.35)" : "#D4DDD7"};
            "></span>
            <span style="
              font-weight: 700;
              font-variant-numeric: tabular-nums;
              color: ${
                isSelected
                  ? "#F7FAF8"
                  : item.distance.isFreeShipping
                    ? "#1A4D3E"
                    : "#B3671F"
              };
            ">
              ${item.distance.distanceKm} km
            </span>
          </div>

          <div style="
            width: ${isSelected ? "40px" : "34px"};
            height: ${isSelected ? "40px" : "34px"};
            border-radius: 6px;
            overflow: hidden;
            border: ${isSelected ? "2px solid #1A4D3E" : "2px solid #FFFFFF"};
            box-shadow: 0 1px 4px rgba(21,28,24,0.22);
            transition: transform 150ms ease, border-color 150ms ease;
            background: #EBF0EC;
          ">
            ${avatarContentHtml}
          </div>
        </div>
      `;

      const providerIcon = L.divIcon({
        className: "",
        html: pinHtml,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });

      const marker = L.marker(pos, {
        icon: providerIcon,
        zIndexOffset: isSelected ? 1200 : 200 + index,
      });

      marker.on("click", (e) => {
        L.DomEvent.stopPropagation(e);
        onSelectServiceRef.current(item.service.id);
      });

      marker.addTo(markersLayer);
      for (const { service } of services) {
        markerPosMapRef.current.set(service.id, pos);
      }
    });
  }, [items, selectedServiceId]);

  // Chỉ pan tới marker khi người dùng chủ động click chọn thẻ hoặc marker
  useEffect(() => {
    if (selectionTrigger === 0 || !selectedServiceId) return;
    const map = mapRef.current;
    const pos = markerPosMapRef.current.get(selectedServiceId);
    if (map && pos) {
      map.panTo(pos);
    }
  }, [selectionTrigger, selectedServiceId]);

  if (!HAS_WEBGL) {
    return (
      <div className="flex h-full w-full items-center justify-center rounded-[10px] border border-border bg-muted p-6 text-center text-sm text-muted-foreground">
        Trình duyệt không hỗ trợ WebGL2 để hiển thị bản đồ vector. Tọa độ: <span className="font-mono tabular-nums">{centerLat}, {centerLng}</span> — Bán kính <span className="font-mono tabular-nums">{radiusKm}</span> km.
      </div>
    );
  }

  return (
    <div className="relative h-full w-full overflow-hidden select-none">
      {/* Container Leaflet map */}
      <div ref={containerRef} className="isolate h-full w-full" />

      <RadiusControls {...rings} />

      {/* Điều khiển thu phóng & định vị (Góc dưới phải) */}
      <div className="absolute bottom-6 right-6 z-20 flex flex-col gap-2">
        <MapZoomButtons mapRef={mapRef} />
        {onRequestMyLocation && (
          <button
            type="button"
            onClick={onRequestMyLocation}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-md border border-border bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-primary"
            title="Vị trí của tôi"
          >
            <LocateFixed className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}
