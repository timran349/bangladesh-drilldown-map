import L from 'leaflet';

/**
 * Lightweight cartographic Lat/Lon Graticule canvas overlay.
 * Adapts grid interval dynamically based on zoom level and labels coordinates along the edges.
 */
export class GraticuleLayer extends L.Layer {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private rafPending = false;

  onAdd(map: L.Map): this {
    const canvas = L.DomUtil.create(
      'canvas',
      'leaflet-layer leaflet-zoom-animated pointer-events-none'
    ) as HTMLCanvasElement;
    canvas.style.position = 'absolute';
    canvas.style.top = '0';
    canvas.style.left = '0';
    canvas.style.zIndex = '435';

    const pane = map.getPane('overlayPane');
    pane?.appendChild(canvas);

    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');

    map.on('move moveend zoom zoomend viewreset resize', this.scheduleDraw, this);
    this.scheduleDraw();
    return this;
  }

  onRemove(map: L.Map): this {
    map.off('move moveend zoom zoomend viewreset resize', this.scheduleDraw, this);
    if (this.canvas?.parentNode) {
      this.canvas.parentNode.removeChild(this.canvas);
    }
    this.canvas = null;
    this.ctx = null;
    return this;
  }

  private scheduleDraw = (): void => {
    if (this.rafPending) return;
    this.rafPending = true;
    requestAnimationFrame(() => {
      this.rafPending = false;
      this.draw();
    });
  };

  private getStep(zoom: number): number {
    if (zoom >= 12) return 0.1;
    if (zoom >= 10) return 0.25;
    if (zoom >= 8.5) return 0.5;
    return 1.0;
  }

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

    const bounds = map.getBounds();
    const step = this.getStep(map.getZoom());
    const decimals = step < 0.2 ? 1 : step < 1 ? 2 : 0;

    const minLat = Math.floor(bounds.getSouth() / step) * step;
    const maxLat = Math.ceil(bounds.getNorth() / step) * step;
    const minLng = Math.floor(bounds.getWest() / step) * step;
    const maxLng = Math.ceil(bounds.getEast() / step) * step;

    ctx.strokeStyle = 'rgba(51, 65, 85, 0.12)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 4]);

    ctx.font = '500 10px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillStyle = 'rgba(51, 65, 85, 0.55)';

    // Parallels (Latitude)
    for (let lat = minLat; lat <= maxLat + 1e-6; lat += step) {
      const y = map.latLngToContainerPoint([lat, bounds.getWest()]).y;
      if (y < 0 || y > size.y) continue;

      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size.x, y);
      ctx.stroke();

      if (y > 88 && y < size.y - 42) {
        ctx.fillText(`${lat.toFixed(decimals)}°N`, 10, y - 4);
      }
    }

    // Meridians (Longitude)
    for (let lng = minLng; lng <= maxLng + 1e-6; lng += step) {
      const x = map.latLngToContainerPoint([bounds.getSouth(), lng]).x;
      if (x < 0 || x > size.x) continue;

      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, size.y);
      ctx.stroke();

      if (x > 280 && x < size.x - 45) {
        ctx.fillText(`${lng.toFixed(decimals)}°E`, x + 4, size.y - 10);
      }
    }

    ctx.setLineDash([]);
  }
}
