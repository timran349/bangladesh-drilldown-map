import L from 'leaflet';

/**
 * Continuous, inertial fractional wheel zoom handler for Leaflet.
 * Eliminates choppy discrete wheel snapping on trackpads & mice.
 */
export class SmoothWheelZoom {
  private map: L.Map;
  private isZooming = false;
  private targetZoom = 7;
  private currentZoom = 7;
  private focusLatLng: L.LatLng | null = null;
  private focusPoint: L.Point | null = null;
  private rafId: number | null = null;
  private enabled = false;

  constructor(map: L.Map) {
    this.map = map;
  }

  enable(): void {
    if (this.enabled) return;
    this.enabled = true;
    this.map.scrollWheelZoom.disable();
    this.map
      .getContainer()
      .addEventListener('wheel', this.onWheel, { passive: false });
  }

  disable(): void {
    if (!this.enabled) return;
    this.enabled = false;
    this.map.getContainer().removeEventListener('wheel', this.onWheel);
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.isZooming = false;
  }

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    e.stopPropagation();

    const containerPoint = this.map.mouseEventToContainerPoint(e);
    const minZoom = this.map.getMinZoom();
    const maxZoom = this.map.getMaxZoom();

    // Normalize wheel delta across macOS trackpad (deltaMode 0, small values) and mice (larger values)
    let delta = -e.deltaY;
    if (e.deltaMode === 1) delta *= 32;
    else if (e.deltaMode === 2) delta *= 120;

    // Gentle sensitivity curve
    const zoomStep = Math.max(-0.45, Math.min(0.45, delta * 0.0028));
    if (Math.abs(zoomStep) < 1e-4) return;

    if (!this.isZooming) {
      this.currentZoom = this.map.getZoom();
      this.targetZoom = this.currentZoom;
      this.isZooming = true;
    }

    this.targetZoom = Math.max(minZoom, Math.min(maxZoom, this.targetZoom + zoomStep));
    this.focusPoint = containerPoint;
    this.focusLatLng = this.map.containerPointToLatLng(containerPoint);

    if (this.rafId === null) {
      this.rafId = requestAnimationFrame(this.animate);
    }
  };

  private animate = (): void => {
    this.rafId = null;
    if (!this.isZooming || !this.focusLatLng || !this.focusPoint) return;

    const diff = this.targetZoom - this.currentZoom;
    if (Math.abs(diff) < 0.002) {
      this.currentZoom = this.targetZoom;
      this.setZoomAroundPoint(this.currentZoom);
      this.isZooming = false;
      this.map.fire('zoomend');
      return;
    }

    // Smooth exponential interpolation
    this.currentZoom += diff * 0.24;
    this.setZoomAroundPoint(this.currentZoom);
    this.rafId = requestAnimationFrame(this.animate);
  };

  private setZoomAroundPoint(zoom: number): void {
    if (!this.focusLatLng) return;
    // Keep cursor anchored to the exact geographic coordinate while zooming
    this.map.setZoomAround(this.focusLatLng, zoom, { animate: false });
  }
}
