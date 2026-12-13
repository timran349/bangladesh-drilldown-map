export function formatArea(areaSqKm: number | null | undefined): string {
  if (typeof areaSqKm !== 'number' || !Number.isFinite(areaSqKm) || areaSqKm <= 0) {
    return 'Est. N/A';
  }
  return `${areaSqKm.toLocaleString('en-US', {
    maximumFractionDigits: areaSqKm >= 100 ? 0 : 1,
  })} km²`;
}

export function formatPopulation(population: number | null | undefined): {
  value: string;
  isPlaceholder: boolean;
} {
  if (typeof population !== 'number' || !Number.isFinite(population) || population <= 0) {
    return { value: 'Census N/A', isPlaceholder: true };
  }
  return {
    value: population.toLocaleString('en-US'),
    isPlaceholder: false,
  };
}

export function formatCompactNumber(num: number | null | undefined): string {
  if (typeof num !== 'number' || !Number.isFinite(num) || num <= 0) {
    return '—';
  }
  if (num >= 1_000_000) {
    return `${(num / 1_000_000).toFixed(2)}M`;
  }
  if (num >= 1_000) {
    return `${(num / 1_000).toFixed(1)}K`;
  }
  return String(num);
}

export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}
