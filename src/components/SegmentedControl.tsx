import { useLayoutEffect, useRef, useState } from 'react';

export interface SegmentOption<T extends string> {
  id: T;
  label: string;
  disabled?: boolean;
}

interface SegmentedControlProps<T extends string> {
  options: SegmentOption<T>[];
  value: T;
  onChange: (next: T) => void;
  disabled?: boolean;
  compact?: boolean;
  columnsClass?: string;
}

/**
 * Segmented control dengan indikator geser halus (transform + width).
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  disabled = false,
  compact = false,
  columnsClass,
}: SegmentedControlProps<T>) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const btnRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [indicator, setIndicator] = useState<{ x: number; width: number; ready: boolean }>({
    x: 0,
    width: 0,
    ready: false,
  });

  useLayoutEffect(() => {
    const updatePosition = () => {
      const idx = options.findIndex((o) => o.id === value);
      const track = trackRef.current;
      const activeBtn = idx >= 0 ? btnRefs.current[idx] : null;
      if (!track || !activeBtn) return;

      const x = activeBtn.offsetLeft - 4;
      const width = activeBtn.offsetWidth;
      setIndicator({ x, width, ready: width > 0 });
    };

    updatePosition();

    const observer = new ResizeObserver(updatePosition);
    if (trackRef.current) observer.observe(trackRef.current);
    return () => observer.disconnect();
  }, [options, value]);

  const gridCols =
    columnsClass ??
    (options.length === 2 ? 'grid-cols-2' : options.length === 3 ? 'grid-cols-3' : 'grid-cols-1');

  return (
    <div ref={trackRef} className={`seg-track ${gridCols}`}>
      <div
        aria-hidden="true"
        className="seg-indicator"
        style={{
          width: `${indicator.width}px`,
          transform: `translateX(${indicator.x}px)`,
          opacity: indicator.ready ? 1 : 0,
        }}
      />
      {options.map((item, i) => {
        const isActive = item.id === value;
        return (
          <button
            key={item.id}
            ref={(el) => {
              btnRefs.current[i] = el;
            }}
            type="button"
            disabled={disabled || item.disabled}
            onClick={() => onChange(item.id)}
            className={`seg-btn ${compact ? 'is-compact' : ''} ${isActive ? 'is-active' : ''}`}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}
