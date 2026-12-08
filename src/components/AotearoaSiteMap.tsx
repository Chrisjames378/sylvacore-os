import React, { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Compass, Layers, MapPin, RefreshCw } from "lucide-react";
import {
  PILLARS,
  type GeoNetQuake,
  type LinzSiteDossier,
  type MapBasemapId,
  type PillarSpec,
} from "../types/sylvacore";

interface AotearoaSiteMapProps {
  selectedPillarId: string;
  onSelectPillar: (pillarId: string) => void;
  basemapId: MapBasemapId;
  onChangeBasemap: (basemapId: MapBasemapId) => void;
}

interface BasemapSpec {
  id: MapBasemapId;
  label: string;
  group: "Open" | "LINZ";
  url: string;
  fallbackUrl?: string;
  attribution: string;
  maxZoom: number;
}

const BASEMAPS: BasemapSpec[] = [
  {
    id: "carto-voyager",
    label: "CARTO Voyager",
    group: "Open",
    url: "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png",
    attribution: "© OpenStreetMap · © CARTO",
    maxZoom: 19,
  },
  {
    id: "osm",
    label: "OpenStreetMap",
    group: "Open",
    url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: "© OpenStreetMap contributors",
    maxZoom: 19,
  },
  {
    id: "esri-satellite",
    label: "Satellite Imagery",
    group: "Open",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    attribution: "Tiles © Esri, Maxar, Earthstar Geographics",
    maxZoom: 18,
  },
  {
    id: "opentopomap",
    label: "OpenTopo Contours",
    group: "Open",
    url: "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
    attribution: "© OpenTopoMap (CC-BY-SA) · SRTM",
    maxZoom: 17,
  },
  {
    id: "carto-dark",
    label: "CARTO Dark",
    group: "Open",
    url: "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
    attribution: "© OpenStreetMap · © CARTO",
    maxZoom: 19,
  },
  {
    id: "linz-aerial",
    label: "LINZ NZ Aerial",
    group: "LINZ",
    url: "/api/linz/tiles/aerial/{z}/{x}/{y}",
    fallbackUrl:
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    attribution: "LINZ Basemaps NZ Aerial · CC BY 4.0",
    maxZoom: 19,
  },
  {
    id: "linz-topo",
    label: "LINZ Topo50",
    group: "LINZ",
    url: "/api/linz/tiles/topo-raster/{z}/{x}/{y}",
    fallbackUrl: "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
    attribution: "LINZ NZ Topo50 Raster · CC BY 4.0",
    maxZoom: 17,
  },
];

function createSafePopupElement(title: string, lines: string[]): HTMLElement {
  const wrapper = document.createElement("div");
  wrapper.className = "text-xs space-y-1 min-w-[160px]";
  const heading = document.createElement("div");
  heading.className = "font-semibold text-[#101813]";
  heading.textContent = title;
  wrapper.appendChild(heading);

  for (const line of lines) {
    const row = document.createElement("div");
    row.className = "text-[#425248] font-mono text-[11px]";
    row.textContent = line;
    wrapper.appendChild(row);
  }
  return wrapper;
}

export function AotearoaSiteMap({
  selectedPillarId,
  onSelectPillar,
  basemapId,
  onChangeBasemap,
}: AotearoaSiteMapProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const overlayLayerRef = useRef<L.LayerGroup | null>(null);

  const [quakes, setQuakes] = useState<GeoNetQuake[]>([]);
  const [loadingQuakes, setLoadingQuakes] = useState(false);
  const [quakeError, setQuakeError] = useState<string | null>(null);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);

  const [linzConfigured, setLinzConfigured] = useState<boolean>(false);
  const [linzDossier, setLinzDossier] = useState<LinzSiteDossier | null>(null);
  const [loadingLinz, setLoadingLinz] = useState<boolean>(false);

  const selectedPillar: PillarSpec =
    PILLARS.find((p) => p.id === selectedPillarId) ?? PILLARS[0];

  const loadGeoNet = async () => {
    setLoadingQuakes(true);
    setQuakeError(null);
    try {
      const res = await fetch("/api/aotearoa/geonet");
      const data = (await res.json()) as {
        quakes?: GeoNetQuake[];
        fetchedAt?: string;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || "Unable to load GeoNet telemetry.");
      }
      setQuakes(data.quakes ?? []);
      setFetchedAt(data.fetchedAt ?? new Date().toISOString());
    } catch (err) {
      setQuakeError(err instanceof Error ? err.message : "GeoNet feed unreachable.");
    } finally {
      setLoadingQuakes(false);
    }
  };

  useEffect(() => {
    loadGeoNet();
    fetch("/api/linz/status")
      .then((r) => r.json())
      .then((d: { configured?: boolean }) => {
        setLinzConfigured(Boolean(d.configured));
      })
      .catch(() => {
        setLinzConfigured(false);
      });
  }, []);

  // Load LINZ NZTM2000, Topo50 Sheet, NZ 8m DEM & WFS Parcels for active pillar
  useEffect(() => {
    let active = true;
    setLoadingLinz(true);
    fetch(
      `/api/linz/site-dossier?lat=${encodeURIComponent(selectedPillar.lat)}&lon=${encodeURIComponent(selectedPillar.lon)}`
    )
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("LINZ lookup failed"))))
      .then((data: LinzSiteDossier) => {
        if (active) setLinzDossier(data);
      })
      .catch(() => {
        if (active) setLinzDossier(null);
      })
      .finally(() => {
        if (active) setLoadingLinz(false);
      });

    return () => {
      active = false;
    };
  }, [selectedPillar.lat, selectedPillar.lon]);

  // Initialize Leaflet Map instance once
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [-38.5, 175.4],
      zoom: 6,
      zoomControl: true,
      scrollWheelZoom: false,
    });

    const overlays = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;
    overlayLayerRef.current = overlays;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      tileLayerRef.current = null;
      overlayLayerRef.current = null;
    };
  }, []);

  // Switch active basemap tile layer (with automatic fallback for LINZ when key is unset)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    const spec = BASEMAPS.find((b) => b.id === basemapId) ?? BASEMAPS[0];
    const resolvedUrl =
      spec.group === "LINZ" && !linzConfigured && spec.fallbackUrl ? spec.fallbackUrl : spec.url;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }

    const nextTile = L.tileLayer(resolvedUrl, {
      attribution: spec.attribution,
      maxZoom: spec.maxZoom,
    }).addTo(map);
    tileLayerRef.current = nextTile;
  }, [basemapId, linzConfigured]);

  // Render Pillar markers, corridor spine, and live GeoNet seismic circles
  useEffect(() => {
    const overlay = overlayLayerRef.current;
    const map = mapInstanceRef.current;
    if (!overlay || !map) return;

    overlay.clearLayers();

    // Ecological Corridor Spine
    L.polyline(
      PILLARS.map((p) => [p.lat, p.lon] as [number, number]),
      {
        color: "#0D6E4E",
        weight: 2,
        dashArray: "5 5",
        opacity: 0.75,
      }
    ).addTo(overlay);

    // Live GeoNet seismic epicenters
    for (const q of quakes) {
      const marker = L.circleMarker([q.lat, q.lon], {
        radius: Math.max(6, q.magnitude * 2.6),
        color: "#D97706",
        fillColor: "#F59E0B",
        fillOpacity: 0.28,
        weight: 1.5,
      });
      marker.bindPopup(
        createSafePopupElement(`GeoNet M${q.magnitude.toFixed(1)}`, [
          q.locality,
          `Depth: ${q.depthKm.toFixed(1)} km · MMI ${q.mmi}`,
          new Date(q.time).toLocaleString(),
        ])
      );
      marker.addTo(overlay);
    }

    // 6 SylvaCore Pillar Markers
    for (const pillar of PILLARS) {
      const isSelected = pillar.id === selectedPillar.id;
      const el = document.createElement("div");
      el.className = `flex items-center justify-center rounded-full font-mono text-[10px] font-bold border-2 shadow-sm transition-transform ${
        isSelected
          ? "w-7 h-7 bg-[#0D6E4E] text-white border-white scale-110"
          : "w-6 h-6 bg-white text-[#101813] border-[#0D6E4E]"
      }`;
      el.textContent = pillar.index;

      const icon = L.divIcon({
        html: el,
        className: "sylvacore-map-pin",
        iconSize: isSelected ? [28, 28] : [24, 24],
        iconAnchor: isSelected ? [14, 14] : [12, 12],
      });

      const marker = L.marker([pillar.lat, pillar.lon], { icon });
      marker.on("click", () => {
        onSelectPillar(pillar.id);
      });
      marker.bindTooltip(`${pillar.index} · ${pillar.title}`, {
        direction: "top",
        offset: [0, -10],
      });
      marker.addTo(overlay);
    }
  }, [quakes, selectedPillar.id, onSelectPillar]);

  const handleFocusSelectedSite = () => {
    const map = mapInstanceRef.current;
    if (!map) return;
    map.flyTo([selectedPillar.lat, selectedPillar.lon], 12, { duration: 0.7 });
  };

  const handleResetOverview = () => {
    const map = mapInstanceRef.current;
    if (!map) return;
    map.flyTo([-38.5, 175.4], 6, { duration: 0.7 });
  };

  const activeBasemap = BASEMAPS.find((b) => b.id === basemapId) ?? BASEMAPS[0];
  const isUsingLinzFallback = activeBasemap.group === "LINZ" && !linzConfigured;

  return (
    <div className="bg-white border border-[#DCE2DD] rounded-xl p-6 space-y-5">
      {/* Header & Multi-Provider Basemap Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E6EBE7] pb-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-[#0D6E4E]">
            <Layers className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Multi-Provider Aotearoa Geospatial & LINZ Integration</span>
          </div>
          <h3 className="mt-1 font-display text-lg font-bold text-[#101813]">
            Interactive Basemaps, LINZ NZTM2000 & GeoNet Telemetry
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {BASEMAPS.map((bm) => {
            const active = bm.id === basemapId;
            return (
              <button
                key={bm.id}
                type="button"
                onClick={() => onChangeBasemap(bm.id)}
                className={`px-2.5 py-1.5 text-[11px] font-medium rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? "bg-[#0D6E4E] text-white border-[#0D6E4E]"
                    : "bg-[#F6F8F6] text-[#425248] border-[#DCE2DD] hover:bg-[#EFF3F0]"
                }`}
              >
                {bm.label}
              </button>
            );
          })}
        </div>
      </div>

      {isUsingLinzFallback && (
        <div className="px-3.5 py-2.5 rounded-lg bg-[#FEF9EC] border border-[#FCD34D] text-xs text-[#92400E] flex flex-wrap items-center justify-between gap-2">
          <span>
            Previewing open imagery/topographic fallback for <strong>{activeBasemap.label}</strong>.
            Add <span className="font-mono">LINZ_API_KEY</span> in Settings &gt; Secrets to stream
            official LINZ Basemaps WMTS tiles &amp; WFS cadastral parcels.
          </span>
          <span className="font-mono text-[11px]">NZTM2000 &amp; Topo50 Active</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Interactive Leaflet Web Map */}
        <div className="lg:col-span-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleFocusSelectedSite}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#101813] bg-[#F6F8F6] border border-[#DCE2DD] hover:bg-[#EFF3F0] rounded-md cursor-pointer"
              >
                <Compass className="w-3.5 h-3.5 text-[#0D6E4E]" aria-hidden="true" />
                <span>Zoom to Pillar {selectedPillar.index}</span>
              </button>
              <button
                type="button"
                onClick={handleResetOverview}
                className="px-2.5 py-1.5 text-xs font-medium text-[#425248] bg-white border border-[#DCE2DD] hover:bg-[#F6F8F6] rounded-md cursor-pointer"
              >
                North Island View
              </button>
            </div>

            <button
              type="button"
              onClick={loadGeoNet}
              disabled={loadingQuakes}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#101813] bg-[#F6F8F6] border border-[#DCE2DD] hover:bg-[#EFF3F0] rounded-md cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loadingQuakes ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              <span>Sync GeoNet</span>
            </button>
          </div>

          <div
            ref={mapContainerRef}
            className="w-full h-[380px] rounded-xl overflow-hidden border border-[#DCE2DD] z-0"
          />

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#5A6B60]">
            <span>Active Layer: {activeBasemap.label}</span>
            <span>Green Pin: Pillar Site · Amber Circle: GeoNet MMI ≥ 3</span>
          </div>
        </div>

        {/* Right: LINZ Geodetic / Topo50 / WFS Parcel Dossier + GeoNet Table */}
        <div className="lg:col-span-6 space-y-4">
          <div className="bg-[#FAFBF9] border border-[#E6EBE7] rounded-lg p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#101813]">
                <MapPin className="w-3.5 h-3.5 text-[#0D6E4E]" aria-hidden="true" />
                <span>
                  Pillar {selectedPillar.index}: {selectedPillar.title}
                </span>
              </div>
              <span className="text-xs font-mono tabular-nums text-[#526358]">
                {selectedPillar.lat.toFixed(4)}°, {selectedPillar.lon.toFixed(4)}° (WGS84)
              </span>
            </div>

            {/* LINZ Official Survey Grid Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
              <div className="bg-white border border-[#DCE2DD] rounded-md p-2.5">
                <div className="text-[10px] font-medium text-[#5A6B60]">LINZ Topo50 Sheet</div>
                <div className="mt-0.5 text-sm font-mono font-bold text-[#0D6E4E]">
                  {loadingLinz ? "..." : linzDossier?.topo50Sheet ?? "—"}
                </div>
              </div>
              <div className="bg-white border border-[#DCE2DD] rounded-md p-2.5">
                <div className="text-[10px] font-medium text-[#5A6B60]">NZTM2000 Easting</div>
                <div className="mt-0.5 text-xs font-mono font-semibold tabular-nums text-[#101813]">
                  {linzDossier ? `${linzDossier.nztm2000.easting.toLocaleString()} mE` : "—"}
                </div>
              </div>
              <div className="bg-white border border-[#DCE2DD] rounded-md p-2.5">
                <div className="text-[10px] font-medium text-[#5A6B60]">NZTM2000 Northing</div>
                <div className="mt-0.5 text-xs font-mono font-semibold tabular-nums text-[#101813]">
                  {linzDossier ? `${linzDossier.nztm2000.northing.toLocaleString()} mN` : "—"}
                </div>
              </div>
              <div className="bg-white border border-[#DCE2DD] rounded-md p-2.5">
                <div className="text-[10px] font-medium text-[#5A6B60]">LINZ NZ 8m DEM</div>
                <div className="mt-0.5 text-xs font-mono font-semibold tabular-nums text-[#101813]">
                  {linzDossier?.elevationMeters !== null && linzDossier?.elevationMeters !== undefined
                    ? `${linzDossier.elevationMeters.toFixed(1)} m ASL`
                    : "NZGD2000"}
                </div>
              </div>
            </div>

            {/* LINZ Cadastral WFS Parcel Status */}
            <div className="pt-2 border-t border-[#E6EBE7] space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-[#101813]">
                  LINZ Primary Parcel Registry (WFS Layer 50804)
                </span>
                <span className="font-mono text-[#526358]">
                  {linzDossier?.parcelSource === "linz-wfs-live"
                    ? "Live LINZ WFS"
                    : "EPSG:2193 Baseline"}
                </span>
              </div>
              {linzDossier?.parcels && linzDossier.parcels.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {linzDossier.parcels.map((parcel) => (
                    <div
                      key={parcel.id}
                      className="bg-white border border-[#DCE2DD] rounded p-2 text-[11px] font-mono"
                    >
                      <div className="font-semibold text-[#101813] truncate">
                        {parcel.appellation}
                      </div>
                      <div className="text-[#526358] truncate">
                        {parcel.landDistrict} ·{" "}
                        {parcel.areaHa !== null ? `${parcel.areaHa} ha` : parcel.titles}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] text-[#526358]">
                  {linzConfigured
                    ? "No cadastral parcel polygon intersected at this exact point."
                    : "NZTM2000 coordinates, Topo50 sheet grid, and NZ 8m DEM active. Add LINZ_API_KEY in Settings > Secrets for live LINZ WFS parcel polygons & WMTS aerial tiles."}
                </p>
              )}
            </div>
          </div>

          {/* Live GeoNet Feed */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#101813]">
                Live GeoNet Aotearoa Seismic Feed (A12 Sentinel Input)
              </span>
              {fetchedAt && (
                <span className="font-mono text-[11px] text-[#5A6B60]">
                  Synced{" "}
                  {new Date(fetchedAt).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              )}
            </div>

            {quakeError ? (
              <div className="p-3 rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-xs text-[#991B1B]">
                {quakeError}
              </div>
            ) : loadingQuakes && quakes.length === 0 ? (
              <div className="p-3.5 rounded-lg border border-[#E6EBE7] bg-[#FAFBF9] text-xs text-[#526358]">
                Loading live GeoNet seismic telemetry...
              </div>
            ) : quakes.length === 0 ? (
              <div className="p-3.5 rounded-lg border border-[#E6EBE7] bg-[#FAFBF9] text-xs text-[#526358]">
                No MMI ≥ 3 seismic events currently reported in GeoNet feed.
              </div>
            ) : (
              <div className="border border-[#DCE2DD] rounded-lg overflow-hidden">
                <table className="w-full text-xs">
                  <thead className="bg-[#F6F8F6] text-[#526358] border-b border-[#DCE2DD]">
                    <tr>
                      <th className="text-left font-medium px-3 py-2">Locality</th>
                      <th className="text-right font-medium px-3 py-2">Mag</th>
                      <th className="text-right font-medium px-3 py-2">Depth</th>
                      <th className="text-right font-medium px-3 py-2">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6EBE7] font-mono tabular-nums">
                    {quakes.slice(0, 5).map((q) => (
                      <tr key={q.id} className="hover:bg-[#FAFBF9]">
                        <td className="px-3 py-2 font-sans text-[#101813] truncate max-w-[190px]">
                          {q.locality}
                        </td>
                        <td className="px-3 py-2 text-right font-semibold text-[#B45309]">
                          M{q.magnitude.toFixed(1)}
                        </td>
                        <td className="px-3 py-2 text-right text-[#425248]">
                          {q.depthKm.toFixed(0)} km
                        </td>
                        <td className="px-3 py-2 text-right text-[#5A6B60]">
                          {new Date(q.time).toLocaleDateString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
