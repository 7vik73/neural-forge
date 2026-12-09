'use client';
import { useId, useMemo } from 'react';
export function TimezoneField({
  label = 'Timezone',
  value,
  onChange,
  disabled = false,
}: {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const id = useId();
  const zones = useMemo(
    () => [...new Set(['UTC', 'Asia/Kolkata', ...Intl.supportedValuesOf('timeZone')])].sort(),
    [],
  );
  return (
    <label>
      {label}
      <input
        aria-label={label}
        disabled={disabled}
        list={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Search a city or region"
      />
      <datalist id={id}>
        {zones.map((zone) => (
          <option key={zone} value={zone} />
        ))}
      </datalist>
      <small>Search by city or region. Any valid IANA timezone is accepted.</small>
    </label>
  );
}
