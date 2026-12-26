"use client";

import { MapZoomButtons, RadiusControls, useMapRings } from "@/components/map/map-rings";
import { FREE_TRAVEL_KM } from "@/lib/travel-fee";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { Map as MapLibreMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef } from "react";
import { LocateButton } from "../map/locate-button";
import {
  BASE_MAP_OPTIONS,
  createBaseLayer,
  HAS_WEBGL,
  watchBaseMap,
} from "../map/map-config";

const MAP_OPTIONS: L.MapOptions = { ...BASE_MAP_OPTIONS, maxZoom: 18, zoomControl: false };
const CIRCLE_PADDING: L.PointExpression = [24, 24];

const pinIcon = L.divIcon({
  className: "",
  html: `<div style="background-color: #1A4D3E; width: 30px; height: 30px; border-radius: 6px; border: 2px solid #FFFFFF; box-shadow: 0 1px 4px rgba(21,28,24,0.22); display: flex; align-items: center; justify-content: center; color: #F7FAF8;">
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>
  </div>`,
  iconSize: [30, 30],
  iconAnchor: [15, 15],
});

interface ServiceAreaMapPickerProps {
  latitude: number;
  longitude: number;
  radiusKm: number;
  onChangeCenter: (lat: number, lng: number) => void;
  /** Gọi sau khi người dùng bấm nút định vị và tâm đã tới vị trí hiện tại */
  onLocated?: (lat: number, lng: number) => void;
  interactive?: boolean;
}

export default function ServiceAreaMapPicker({
  latitude,
  longitude,
  radiusKm,
  onChangeCenter,
  onLocated,
  interactive = true,
}: ServiceAreaMapPickerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const radiusRef = useRef<number | null>(null);
  const onChangeCenterRef = useRef(onChangeCenter);

  useEffect(() => {
    onChangeCenterRef.current = onChangeCenter;
  }, [onChangeCenter]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const start: L.LatLngTuple = [latitude, longitude];
    const map = L.map(container, MAP_OPTIONS).setView(start, 13);

    // Chặn lớp MapLibre gọi getZoom sau khi bản đồ đã bị gỡ (PR #147)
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
        const canvas = (rawLayer._glMap as unknown as { _actualCanvas?: HTMLElement })._actualCanvas;
        if (canvas) L.DomUtil.setTransform(canvas, offset, 1);
        rawLayer._glMap.once("moveend", () => rawLayer._zoomEnd());
        rawLayer._glMap.jumpTo({ center: [center.lng, center.lat], zoom: zoom - 1 });
      });
    };

    const baseMap = glLayer.addTo(map).getMaplibreMap();
    watchBaseMap(baseMap);

    const marker = L.marker(start, {
      draggable: interactive,
      icon: pinIcon,
    }).addTo(map);

    if (interactive) {
      marker.on("dragend", () => {
        const { lat, lng } = marker.getLatLng();
        onChangeCenterRef.current(
          parseFloat(lat.toFixed(6)),
          parseFloat(lng.toFixed(6)),
        );
      });

      map.on("click", ({ latlng }: L.LeafletMouseEvent) => {
        onChangeCenterRef.current(
          parseFloat(latlng.lat.toFixed(6)),
          parseFloat(latlng.lng.toFixed(6)),
        );
      });
    }

    const resizeObserver = new ResizeObserver(() => {
      if (container.isConnected && container.clientWidth > 0 && container.clientHeight > 0) {
        map.invalidateSize();
      }
    });
    resizeObserver.observe(container);

    mapRef.current = map;
    markerRef.current = marker;

    return () => {
      resizeObserver.disconnect();
      if (rafId) L.Util.cancelAnimFrame(rafId);
      glLayer.remove();
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
      radiusRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const rings = useMapRings(mapRef, latitude, longitude, radiusKm);

  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    if (!map || !marker) return;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;

    const pos: L.LatLngTuple = [latitude, longitude];
    marker.setLatLng(pos);

    if (radiusRef.current !== radiusKm) {
      // Giữ trọn hai vòng kể cả khi bán kính nhận việc nhỏ hơn 3 km.
      const diameter = Math.max(radiusKm, FREE_TRAVEL_KM) * 2000;
      map.fitBounds(L.latLng(pos).toBounds(diameter), {
        padding: CIRCLE_PADDING,
        animate: false,
      });
      radiusRef.current = radiusKm;
    } else {
      map.panTo(pos);
    }
  }, [latitude, longitude, radiusKm]);

  const handleLocated = (lat: number, lng: number) => {
    const center = { lat: parseFloat(lat.toFixed(6)), lng: parseFloat(lng.toFixed(6)) };
    onChangeCenter(center.lat, center.lng);
    onLocated?.(center.lat, center.lng);
  };

  if (!HAS_WEBGL) {
    return (
      <div className="flex h-80 w-full items-center justify-center rounded-[10px] border border-border bg-muted p-4 text-center text-sm text-muted-foreground">
        Trình duyệt không hỗ trợ WebGL2 để hiển thị bản đồ vector. Tọa độ hiện tại: <span className="font-mono tabular-nums">{latitude}, {longitude}</span> — Bán kính <span className="font-mono tabular-nums">{radiusKm}</span> km.
      </div>
    );
  }

  return (
    <div>
      <div className="relative">
        <div
          ref={containerRef}
          className="isolate h-80 w-full overflow-hidden rounded-[10px] border border-border"
        />
        <div className="absolute right-3 bottom-6 z-10 flex flex-col gap-2">
          <MapZoomButtons mapRef={mapRef} />
          {interactive && <LocateButton onLocated={handleLocated} />}
        </div>
      </div>
      <RadiusControls {...rings} compact />
    </div>
  );
}
