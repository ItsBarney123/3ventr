"use client";

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { LocateFixed, Minus, Plus } from "lucide-react";
import { CategoryIcon } from "@/components/category-icon";
import type { EventItem } from "@/lib/events";
import { CATEGORY_META, getEventLocationStatus, getPrimaryEventCategory } from "@/lib/events";

const TILE_SIZE = 256;
const MIN_ZOOM = 9.5;
const MAX_ZOOM = 18;

type Point = { x: number; y: number };
type ProjectedEvent = { event: EventItem; left: number; top: number; worldX: number; worldY: number };
type EventCluster = {
  id: string;
  events: EventItem[];
  left: number;
  top: number;
  lng: number;
  lat: number;
};

export type MapBounds = {
  north: number;
  south: number;
  east: number;
  west: number;
};

function lngLatToWorld(lng: number, lat: number, zoom: number): Point {
  const scale = 2 ** zoom * TILE_SIZE;
  const sin = Math.sin((Math.max(-85.0511, Math.min(85.0511, lat)) * Math.PI) / 180);
  return {
    x: ((lng + 180) / 360) * scale,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale,
  };
}

function worldToLngLat(x: number, y: number, zoom: number): [number, number] {
  const scale = 2 ** zoom * TILE_SIZE;
  const lng = (x / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * y) / scale;
  const lat = (180 / Math.PI) * Math.atan(Math.sinh(n));
  return [lng, lat];
}

function tileUrl(x: number, y: number, zoom: number) {
  const count = 2 ** zoom;
  const wrappedX = ((x % count) + count) % count;
  return `https://tile.openstreetmap.org/${zoom}/${wrappedX}/${y}.png`;
}

export const EventMap = memo(function EventMap({
  events,
  center,
  selectedId,
  onSelect,
  onOpenDetails,
  onViewChange,
}: {
  events: EventItem[];
  center: [number, number];
  selectedId?: string;
  onSelect: (id: string) => void;
  onOpenDetails: (id: string) => void;
  onViewChange?: (bounds: MapBounds, zoom: number) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<
    | { pointerId: number; startX: number; startY: number; centerWorld: Point; moved: boolean }
    | undefined
  >(undefined);
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const pinchRef = useRef<{
    distance: number;
    zoom: number;
    centerWorld: Point;
    midpoint: Point;
  } | undefined>(undefined);
  const [size, setSize] = useState({ width: 800, height: 600 });
  const [zoom, setZoom] = useState(12);
  const zoomRef = useRef(zoom);
  const [mapCenter, setMapCenter] = useState(center);
  const mapCenterRef = useRef(mapCenter);
  const viewFrameRef = useRef<number | undefined>(undefined);
  const focusKey = `${center[0]}:${center[1]}:${selectedId ?? ""}`;
  const appliedFocusKeyRef = useRef(focusKey);

  useLayoutEffect(() => {
    mapCenterRef.current = mapCenter;
    zoomRef.current = zoom;
  }, [mapCenter, zoom]);

  const scheduleView = useCallback((nextCenter: [number, number], nextZoom: number) => {
    mapCenterRef.current = nextCenter;
    zoomRef.current = nextZoom;
    if (viewFrameRef.current !== undefined) return;
    viewFrameRef.current = window.requestAnimationFrame(() => {
      viewFrameRef.current = undefined;
      setMapCenter(mapCenterRef.current);
      setZoom(zoomRef.current);
    });
  }, []);

  const commitView = useCallback((nextCenter: [number, number], nextZoom: number) => {
    if (viewFrameRef.current !== undefined) {
      window.cancelAnimationFrame(viewFrameRef.current);
      viewFrameRef.current = undefined;
    }
    mapCenterRef.current = nextCenter;
    zoomRef.current = nextZoom;
    setMapCenter(nextCenter);
    setZoom(nextZoom);
  }, []);

  useEffect(() => {
    if (focusKey === appliedFocusKeyRef.current) return;
    const selected = events.find((event) => event.id === selectedId);
    appliedFocusKeyRef.current = focusKey;
    if (!selected) {
      commitView(center, zoomRef.current);
      return;
    }
    const selectedWorld = lngLatToWorld(selected.lng, selected.lat, zoomRef.current);
    const currentWorld = lngLatToWorld(mapCenterRef.current[0], mapCenterRef.current[1], zoomRef.current);
    const horizontalMargin = Math.max(48, size.width * 0.08);
    const verticalMargin = Math.max(48, size.height * 0.08);
    const alreadyVisible = Math.abs(selectedWorld.x - currentWorld.x) <= size.width / 2 - horizontalMargin
      && Math.abs(selectedWorld.y - currentWorld.y) <= size.height / 2 - verticalMargin;
    if (!alreadyVisible) commitView([selected.lng, selected.lat], zoomRef.current);
  }, [center, commitView, events, focusKey, selectedId, size.height, size.width]);

  useEffect(() => () => {
    if (viewFrameRef.current !== undefined) window.cancelAnimationFrame(viewFrameRef.current);
  }, []);

  useEffect(() => {
    if (!containerRef.current) return;
    const observer = new ResizeObserver(([entry]) => {
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, []);

  const centerWorld = useMemo(
    () => lngLatToWorld(mapCenter[0], mapCenter[1], zoom),
    [mapCenter, zoom],
  );

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      event.stopPropagation();
      const currentZoom = zoomRef.current;
      const currentCenter = mapCenterRef.current;
      const deltaPixels = event.deltaY * (
        event.deltaMode === WheelEvent.DOM_DELTA_LINE
          ? 16
          : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
            ? element.clientHeight
            : 1
      );
      const sensitivity = event.ctrlKey ? 0.013 : 0.009;
      const rawDelta = -deltaPixels * sensitivity;
      const delta = Math.max(-0.82, Math.min(0.82, rawDelta));
      if (Math.abs(delta) < 0.002) return;
      const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, currentZoom + delta));
      if (nextZoom === currentZoom) return;
      const rect = element.getBoundingClientRect();
      const offsetX = event.clientX - rect.left - rect.width / 2;
      const offsetY = event.clientY - rect.top - rect.height / 2;
      const currentCenterWorld = lngLatToWorld(currentCenter[0], currentCenter[1], currentZoom);
      const scale = 2 ** (nextZoom - currentZoom);
      const nextCenterWorld = {
        x: (currentCenterWorld.x + offsetX) * scale - offsetX,
        y: (currentCenterWorld.y + offsetY) * scale - offsetY,
      };
      const nextCenter = worldToLngLat(nextCenterWorld.x, nextCenterWorld.y, nextZoom);
      scheduleView(nextCenter, nextZoom);
    };
    element.addEventListener("wheel", handleWheel, { passive: false });
    return () => element.removeEventListener("wheel", handleWheel);
  }, [scheduleView]);

  useEffect(() => {
    if (!onViewChange || size.width <= 0 || size.height <= 0) return;
    const [west, north] = worldToLngLat(
      centerWorld.x - size.width / 2,
      centerWorld.y - size.height / 2,
      zoom,
    );
    const [east, south] = worldToLngLat(
      centerWorld.x + size.width / 2,
      centerWorld.y + size.height / 2,
      zoom,
    );
    const timeout = window.setTimeout(
      () => onViewChange({ north, south, east, west }, zoom),
      120,
    );
    return () => window.clearTimeout(timeout);
  }, [centerWorld, onViewChange, size, zoom]);

  const tiles = useMemo(() => {
    const tileZoom = Math.floor(zoom);
    const tileScale = 2 ** (zoom - tileZoom);
    const tileSpan = TILE_SIZE * tileScale;
    const minX = Math.floor((centerWorld.x - size.width / 2) / tileSpan) - 1;
    const maxX = Math.floor((centerWorld.x + size.width / 2) / tileSpan) + 1;
    const minY = Math.max(0, Math.floor((centerWorld.y - size.height / 2) / tileSpan) - 1);
    const maxY = Math.min(2 ** tileZoom - 1, Math.floor((centerWorld.y + size.height / 2) / tileSpan) + 1);
    const result: Array<{ x: number; y: number; left: number; top: number }> = [];
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        result.push({
          x,
          y,
          left: x * tileSpan - centerWorld.x + size.width / 2,
          top: y * tileSpan - centerWorld.y + size.height / 2,
        });
      }
    }
    return { items: result, tileZoom, tileSpan };
  }, [centerWorld, size, zoom]);

  const allProjectedEvents = useMemo(() => events.map((event): ProjectedEvent => {
    const point = lngLatToWorld(event.lng, event.lat, zoom);
    const left = point.x - centerWorld.x + size.width / 2;
    const top = point.y - centerWorld.y + size.height / 2;
    return { event, left, top, worldX: point.x, worldY: point.y };
  }), [centerWorld, events, size, zoom]);

  const projectedEvents = useMemo(() => allProjectedEvents.filter((item) => (
    item.left >= -60
    && item.top >= -60
    && item.left <= size.width + 60
    && item.top <= size.height + 60
  )), [allProjectedEvents, size]);

  const markerClusters = useMemo(() => {
    const selected = allProjectedEvents.find((item) => item.event.id === selectedId);
    const clusterSize = zoom < 11.5 ? 72 : zoom < 13 ? 56 : zoom < 14.5 ? 44 : 30;
    const groups = new Map<string, ProjectedEvent[]>();
    allProjectedEvents.forEach((item) => {
      if (item.event.id === selectedId) return;
      const key = `${Math.floor(item.worldX / clusterSize)}:${Math.floor(item.worldY / clusterSize)}`;
      const group = groups.get(key);
      if (group) group.push(item);
      else groups.set(key, [item]);
    });
    const clusters: EventCluster[] = Array.from(groups.values()).map((group) => ({
      id: group.map((item) => item.event.id).sort()[0],
      events: group.map((item) => item.event),
      left: group.reduce((sum, item) => sum + item.left, 0) / group.length,
      top: group.reduce((sum, item) => sum + item.top, 0) / group.length,
      lng: group.reduce((sum, item) => sum + item.event.lng, 0) / group.length,
      lat: group.reduce((sum, item) => sum + item.event.lat, 0) / group.length,
    }));
    if (selected) {
      clusters.push({
        id: `selected-${selected.event.id}`,
        events: [selected.event],
        left: selected.left,
        top: selected.top,
        lng: selected.event.lng,
        lat: selected.event.lat,
      });
    }
    return clusters.filter((cluster) => (
      cluster.left >= -80
      && cluster.top >= -80
      && cluster.left <= size.width + 80
      && cluster.top <= size.height + 80
    ));
  }, [allProjectedEvents, selectedId, size, zoom]);

  function changeZoom(nextZoom: number) {
    const clampedZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, nextZoom));
    scheduleView(mapCenterRef.current, clampedZoom);
  }

  function handlePointerDown(event: React.PointerEvent<HTMLDivElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointersRef.current.size >= 2) {
      const [first, second] = Array.from(pointersRef.current.values());
      const distance = Math.hypot(second.x - first.x, second.y - first.y);
      pinchRef.current = {
        distance: Math.max(1, distance),
        zoom: zoomRef.current,
        centerWorld: lngLatToWorld(mapCenterRef.current[0], mapCenterRef.current[1], zoomRef.current),
        midpoint: { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 },
      };
      dragRef.current = undefined;
      return;
    }
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      centerWorld: lngLatToWorld(mapCenterRef.current[0], mapCenterRef.current[1], zoomRef.current),
      moved: false,
    };
  }

  function handlePointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (pointersRef.current.has(event.pointerId)) {
      pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    }
    if (pointersRef.current.size >= 2 && pinchRef.current) {
      const [first, second] = Array.from(pointersRef.current.values());
      const distance = Math.max(1, Math.hypot(second.x - first.x, second.y - first.y));
      const midpoint = { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 };
      const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM,
        pinchRef.current.zoom + Math.log2(distance / pinchRef.current.distance),
      ));
      const scale = 2 ** (nextZoom - pinchRef.current.zoom);
      const startOffsetX = pinchRef.current.midpoint.x - (containerRef.current?.getBoundingClientRect().left ?? 0) - size.width / 2;
      const startOffsetY = pinchRef.current.midpoint.y - (containerRef.current?.getBoundingClientRect().top ?? 0) - size.height / 2;
      const nextOffsetX = midpoint.x - (containerRef.current?.getBoundingClientRect().left ?? 0) - size.width / 2;
      const nextOffsetY = midpoint.y - (containerRef.current?.getBoundingClientRect().top ?? 0) - size.height / 2;
      const nextCenterWorld = {
        x: (pinchRef.current.centerWorld.x + startOffsetX) * scale - nextOffsetX,
        y: (pinchRef.current.centerWorld.y + startOffsetY) * scale - nextOffsetY,
      };
      scheduleView(worldToLngLat(nextCenterWorld.x, nextCenterWorld.y, nextZoom), nextZoom);
      return;
    }
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
    const nextCenter = worldToLngLat(drag.centerWorld.x - dx, drag.centerWorld.y - dy, zoomRef.current);
    scheduleView(nextCenter, zoomRef.current);
  }

  function handlePointerUp(event: React.PointerEvent<HTMLDivElement>) {
    pointersRef.current.delete(event.pointerId);
    pinchRef.current = undefined;
    if (pointersRef.current.size === 1) {
      const [pointerId, pointer] = Array.from(pointersRef.current.entries())[0];
      dragRef.current = {
        pointerId,
        startX: pointer.x,
        startY: pointer.y,
        centerWorld: lngLatToWorld(mapCenterRef.current[0], mapCenterRef.current[1], zoomRef.current),
        moved: false,
      };
    } else if (dragRef.current?.pointerId === event.pointerId || pointersRef.current.size === 0) {
      dragRef.current = undefined;
    }
  }

  return (
    <div
      ref={containerRef}
      className="relative h-full min-h-[240px] w-full touch-none select-none overflow-hidden bg-[#161c1e] sm:min-h-[320px]"
      aria-label="Budapesti eventtérkép"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onDoubleClick={() => changeZoom(zoomRef.current + 0.65)}
    >
      <div className="absolute inset-0 cursor-grab active:cursor-grabbing">
        {tiles.items.map((tile) => (
          // OpenStreetMap tiles must retain their exact tile dimensions and source URLs.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={`${tiles.tileZoom}-${tile.x}-${tile.y}`}
            src={tileUrl(tile.x, tile.y, tiles.tileZoom)}
            alt=""
            draggable={false}
            className="pointer-events-none absolute max-w-none opacity-90 saturate-[1.12] contrast-[1.08] brightness-[0.79]"
            style={{
              left: `${tile.left.toFixed(3)}px`,
              top: `${tile.top.toFixed(3)}px`,
              width: `${tiles.tileSpan.toFixed(3)}px`,
              height: `${tiles.tileSpan.toFixed(3)}px`,
            }}
          />
        ))}
      </div>

      <div className="absolute inset-0 bg-[#071012]/10" aria-hidden="true" />

      {markerClusters.map((cluster) => {
        if (cluster.events.length > 1) {
          const representative = cluster.events[0];
          const primaryCategory = getPrimaryEventCategory(representative);
          const meta = CATEGORY_META[primaryCategory];
          return (
            <button
              key={`cluster-${cluster.id}`}
              type="button"
              className="map-event-cluster"
              style={{
                left: `${cluster.left.toFixed(3)}px`,
                top: `${cluster.top.toFixed(3)}px`,
                "--marker-color": meta.color,
              } as CSSProperties}
              title={`${cluster.events.length} event ezen a területen`}
              aria-label={`${cluster.events.length} event ezen a területen; nagyítás`}
              onPointerDown={(pointerEvent) => pointerEvent.stopPropagation()}
              onClick={(clickEvent) => {
                clickEvent.stopPropagation();
                if (zoomRef.current < MAX_ZOOM - 0.1) {
                  commitView([cluster.lng, cluster.lat], Math.min(MAX_ZOOM, zoomRef.current + 1.1));
                }
                onSelect(representative.id);
              }}
              onDoubleClick={(clickEvent) => {
                clickEvent.preventDefault();
                clickEvent.stopPropagation();
                if (zoomRef.current >= MAX_ZOOM - 0.1) onOpenDetails(representative.id);
              }}
            >
              <span>{cluster.events.length}</span>
            </button>
          );
        }
        const event = cluster.events[0];
        const active = selectedId === event.id;
        const approximateLocation = getEventLocationStatus(event) !== "verified";
        const primaryCategory = getPrimaryEventCategory(event);
        const meta = CATEGORY_META[primaryCategory];
        return (
          <button
            key={event.id}
            type="button"
            className={`map-event-marker ${active ? "map-event-marker-active" : ""} ${approximateLocation ? "map-event-marker-approximate" : ""}`}
            style={{
              left: `${cluster.left.toFixed(3)}px`,
              top: `${cluster.top.toFixed(3)}px`,
              "--marker-color": meta.color,
            } as CSSProperties}
            title={`${event.title} – ${event.venue}${approximateLocation ? " (közelítő hely)" : ""}`}
            aria-label={`${event.title}, ${event.venue}${approximateLocation ? ", közelítő hely" : ""}`}
            onPointerDown={(pointerEvent) => pointerEvent.stopPropagation()}
            onClick={(clickEvent) => {
              clickEvent.stopPropagation();
              onSelect(event.id);
            }}
            onDoubleClick={(clickEvent) => {
              clickEvent.preventDefault();
              clickEvent.stopPropagation();
              onOpenDetails(event.id);
            }}
          >
            <CategoryIcon category={primaryCategory} className="size-3.5" strokeWidth={2.5} />
            <span className="sr-only">{meta.short}</span>
          </button>
        );
      })}

      <div
        className="absolute z-10 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-[#0c1011] bg-white shadow-[0_0_0_2px_rgba(255,255,255,0.35)]"
        style={{
          left: `${(lngLatToWorld(center[0], center[1], zoom).x - centerWorld.x + size.width / 2).toFixed(3)}px`,
          top: `${(lngLatToWorld(center[0], center[1], zoom).y - centerWorld.y + size.height / 2).toFixed(3)}px`,
        }}
        title="Kiindulópont"
        aria-label="Kiindulópont"
      />

      <div className="pointer-events-none absolute left-4 top-4 z-20 rounded-md border border-white/10 bg-[#0d1113]/88 px-3 py-2 text-xs text-white/72 shadow-lg backdrop-blur">
        <span className="mr-2 inline-block size-2 rounded-full bg-[#72d7ff]" />
        {projectedEvents.length} event a térképen · {markerClusters.length} jelölő
      </div>

      <div className="absolute bottom-8 left-4 z-20 overflow-hidden rounded-md border border-white/12 bg-[#0d1113]/92 shadow-lg">
        <button
          type="button"
          className="grid size-9 place-items-center border-b border-white/10 text-white/70 hover:bg-white/10 hover:text-white"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() => changeZoom(zoomRef.current + 0.5)}
          aria-label="Nagyítás"
          title="Nagyítás"
        >
          <Plus className="size-4" />
        </button>
        <button
          type="button"
          className="grid size-9 place-items-center border-b border-white/10 text-white/70 hover:bg-white/10 hover:text-white"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() => changeZoom(zoomRef.current - 0.5)}
          aria-label="Kicsinyítés"
          title="Kicsinyítés"
        >
          <Minus className="size-4" />
        </button>
        <button
          type="button"
          className="grid size-9 place-items-center text-white/70 hover:bg-white/10 hover:text-white"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() => {
            scheduleView(center, zoomRef.current);
          }}
          aria-label="Vissza a kiindulóponthoz"
          title="Kiindulópont"
        >
          <LocateFixed className="size-4" />
        </button>
      </div>

      <div className="absolute bottom-0 right-0 z-20 bg-[#0d1113]/80 px-2 py-1 text-[10px] text-white/55">
        © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="underline hover:text-white">OpenStreetMap</a> közreműködők
      </div>
    </div>
  );
});
