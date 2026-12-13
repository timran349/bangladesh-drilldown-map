import L from 'leaflet';
import type { VillagePoint } from '../types/geo';

interface VillageCanvasOptions {
  villages: VillagePoint[];
  isScoped: boolean;
  selectedId: string | null;
  hoveredId: string | null;
  onHover: (village: VillagePoint | null) => void;
  onSelect: (village: VillagePoint) => void;
}

/**
 * High-performance HiDPI HTML5 Canvas overlay for rendering up to 52,949+ villages
 * smoothly inside Leaflet without creating 50k DOM elements.
 */
export class VillageCanvasLayer extends L.Layer {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private tooltip: L.Tooltip | null = null;

  private villages: VillagePoint[] = [];
  private isScoped = false;
  private selectedId: string | null = null;
  private hoveredId: string | null = null;
  private onHover: (village: VillagePoint | null) => void;
  private onSelect: (village: VillagePoint) => void;

  // Screen-space projected coordinates of currently drawn points for fast O(N) hit-testing
  private screenPoints: Array<{ x: number; y: number; village: VillagePoint }> = [];
  private rafPending = false;

  constructor(options: VillageCanvasOptions) {
    super();
    this.villages = options.villages;
    this.isScoped = options.isScoped;
    this.selectedId = options.selectedId;
    this.hoveredId = options.hoveredId;
    this.onHover = options.onHover;
    this.onSelect = options.onSelect;
  }

  onAdd(map: L.Map): this {
    const canvas = L.DomUtil.create(
      'canvas',
      'leaflet-layer leaflet-zoom-animated pointer-events-none'
    ) as HTMLCanvasElement;
    canvas.style.position = 'absolute';
    canvas.style.top = '0';
    canvas.style.left = '0';
    canvas.style.zIndex = '440';

    const pane = map.getPane('overlayPane');
    pane?.appendChild(canvas);

    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.tooltip = L.tooltip({
      direction: 'top',
      offset: [0, -10],
      opacity: 1,
      className: 'bd-map-tooltip',
    });

    map.on('moveend zoomend viewreset resize', this.scheduleRedraw, this);
    map.on('mousemove', this.handleMouseMove, this);
    map.on('mouseout', this.handleMouseOut, this);
    map.on('click', this.handleClick, this);

    this.scheduleRedraw();
    return this;
  }

  onRemove(map: L.Map): this {
    map.off('moveend zoomend viewreset resize', this.scheduleRedraw, this);
    map.off('mousemove', this.handleMouseMove, this);
    map.off('mouseout', this.handleMouseOut, this);
    map.off('click', this.handleClick, this);

    if (this.tooltip) {
      map.closeTooltip(this.tooltip);
      this.tooltip = null;
    }

    if (this.canvas && this.canvas.parentNode) {
      this.canvas.parentNode.removeChild(this.canvas);
    }
    this.canvas = null;
    this.ctx = null;
    this.screenPoints = [];
    return this;
  }

  updateData(options: Partial<VillageCanvasOptions>): void {
    let needsRedraw = false;
    if (options.villages !== undefined && options.villages !== this.villages) {
      this.villages = options.villages;
      needsRedraw = true;
    }
    if (options.isScoped !== undefined && options.isScoped !== this.isScoped) {
      this.isScoped = options.isScoped;
      needsRedraw = true;
    }
    if (options.selectedId !== undefined && options.selectedId !== this.selectedId) {
      this.selectedId = options.selectedId;
      needsRedraw = true;
    }
    if (options.hoveredId !== undefined && options.hoveredId !== this.hoveredId) {
      this.hoveredId = options.hoveredId;
      needsRedraw = true;
      this.syncExternalTooltip();
    }
    if (options.onHover) this.onHover = options.onHover;
    if (options.onSelect) this.onSelect = options.onSelect;

    if (needsRedraw) {
      this.scheduleRedraw();
    }
  }

  private scheduleRedraw = (): void => {
    if (this.rafPending) return;
    this.rafPending = true;
    requestAnimationFrame(() => {
      this.rafPending = false;
      this.draw();
    });
  };

  private draw(): void {
    const map = this._map;
    const canvas = this.canvas;
    const ctx = this.ctx;
    if (!map || !canvas || !ctx) return;

    const size = map.getSize();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const topLeft = map.containerPointToLayerPoint([0, 0]);
    L.DomUtil.setPosition(canvas, topLeft);

    if (canvas.width !== size.x * dpr || canvas.height !== size.y * dpr) {
      canvas.width = size.x * dpr;
      canvas.height = size.y * dpr;
      canvas.style.width = `${size.x}px`;
      canvas.style.height = `${size.y}px`;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size.x, size.y);

    const zoom = map.getZoom();
    const bounds = map.getBounds().pad(0.08);
    const north = bounds.getNorth();
    const south = bounds.getSouth();
    const east = bounds.getEast();
    const west = bounds.getWest();

    const radius = this.isScoped
      ? zoom >= 12
        ? 5
        : zoom >= 10
          ? 4
          : 3.2
      : zoom >= 12
        ? 4.2
        : zoom >= 10
          ? 3
          : zoom >= 8.5
            ? 2.1
            : 1.4;

    const projected: Array<{ x: number; y: number; village: VillagePoint }> = [];
    let selectedPt: { x: number; y: number; village: VillagePoint } | null = null;
    let hoveredPt: { x: number; y: number; village: VillagePoint } | null = null;

    ctx.fillStyle = this.isScoped
      ? 'rgba(5, 150, 105, 0.78)'
      : zoom >= 10
        ? 'rgba(5, 150, 105, 0.65)'
        : 'rgba(16, 185, 129, 0.5)';

    for (let i = 0; i < this.villages.length; i++) {
      const v = this.villages[i];
      if (v.lat < south || v.lat > north || v.lng < west || v.lng > east) continue;
      const pt = map.latLngToContainerPoint([v.lat, v.lng]);
      const item = { x: pt.x, y: pt.y, village: v };
      projected.push(item);

      if (v.id === this.selectedId) {
        selectedPt = item;
        continue;
      }
      if (v.id === this.hoveredId) {
        hoveredPt = item;
        continue;
      }

      ctx.beginPath();
      ctx.arc(pt.x, pt.y, radius, 0, Math.PI * 2);
      ctx.fill();

      if (this.isScoped || zoom >= 10.5) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    // Draw subtle labels when zoomed deeply or viewing a small union set
    if ((this.isScoped && projected.length <= 40 && zoom >= 11) || (zoom >= 13 && projected.length <= 120)) {
      ctx.font = '500 11px Inter, sans-serif';
      ctx.textBaseline = 'middle';
      for (const item of projected) {
        if (item.village.id === this.selectedId || item.village.id === this.hoveredId) continue;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
        ctx.fillText(item.village.name, item.x + radius + 5, item.y);
      }
    }

    // Draw hovered point on top
    if (hoveredPt && hoveredPt !== selectedPt) {
      ctx.beginPath();
      ctx.arc(hoveredPt.x, hoveredPt.y, radius + 3, 0, Math.PI * 2);
      ctx.fillStyle = '#059669';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Draw selected village with distinct accent halo
    if (selectedPt) {
      ctx.beginPath();
      ctx.arc(selectedPt.x, selectedPt.y, radius + 7, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(16, 185, 129, 0.25)';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(selectedPt.x, selectedPt.y, radius + 3.2, 0, Math.PI * 2);
      ctx.fillStyle = '#047857';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.2;
      ctx.stroke();
    }

    this.screenPoints = projected;
  }

  private findNearest(containerPt: L.Point, maxDistPx = 11): VillagePoint | null {
    const maxDistSq = maxDistPx * maxDistPx;
    let best: VillagePoint | null = null;
    let bestDistSq = maxDistSq;

    for (let i = 0; i < this.screenPoints.length; i++) {
      const p = this.screenPoints[i];
      const dx = p.x - containerPt.x;
      const dy = p.y - containerPt.y;
      const d2 = dx * dx + dy * dy;
      if (d2 <= bestDistSq) {
        bestDistSq = d2;
        best = p.village;
      }
    }
    return best;
  }

  private showTooltipFor(v: VillagePoint): void {
    const map = this._map;
    if (!map || !this.tooltip) return;
    const html = `
      <div class="flex flex-col gap-0.5">
        <div class="flex items-center gap-1.5 font-semibold text-white">
          <span>${v.name}</span>
          ${v.bnName ? `<span class="text-[11px] font-normal text-slate-300">${v.bnName}</span>` : ''}
        </div>
        <div class="text-[11px] text-emerald-300">${
          v.unionName ? `${v.unionName} · Village` : 'Village / Settlement'
        }</div>
      </div>
    `;
    this.tooltip.setLatLng([v.lat, v.lng]).setContent(html);
    if (!map.hasLayer(this.tooltip)) {
      this.tooltip.addTo(map);
    }
  }

  private syncExternalTooltip(): void {
    const map = this._map;
    if (!map || !this.tooltip) return;
    if (!this.hoveredId) {
      map.closeTooltip(this.tooltip);
      return;
    }
    const found = this.villages.find((v) => v.id === this.hoveredId);
    if (found) {
      this.showTooltipFor(found);
    }
  }

  private handleMouseMove = (e: L.LeafletMouseEvent): void => {
    const map = this._map;
    if (!map) return;
    const hit = this.findNearest(e.containerPoint);
    const container = map.getContainer();
    container.style.cursor = hit ? 'pointer' : '';

    if ((hit?.id ?? null) !== this.hoveredId) {
      this.onHover(hit);
    }
    if (hit) {
      this.showTooltipFor(hit);
    } else if (this.tooltip) {
      map.closeTooltip(this.tooltip);
    }
  };

  private handleMouseOut = (): void => {
    const map = this._map;
    if (!map) return;
    map.getContainer().style.cursor = '';
    if (this.tooltip) {
      map.closeTooltip(this.tooltip);
    }
    if (this.hoveredId !== null) {
      this.onHover(null);
    }
  };

  private handleClick = (e: L.LeafletMouseEvent): void => {
    const hit = this.findNearest(e.containerPoint, 13);
    if (hit) {
      L.DomEvent.stopPropagation(e);
      this.onSelect(hit);
    }
  };
}
