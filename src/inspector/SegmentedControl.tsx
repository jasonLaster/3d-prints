import type { ReactNode } from "react";

/** A row of buttons where one is active, for view modes. */
export function SegmentedControl<Value extends string>({
  className = "",
  name,
  onChange,
  options,
  value,
}: {
  className?: string;
  name: string;
  onChange: (value: Value) => void;
  options: { value: Value; label: string; icon?: ReactNode }[];
  value: Value;
}) {
  return (
    <div
      aria-label={name}
      className={`segmented-control ${className}`.trim()}
      role="group"
    >
      {options.map((option) => (
        <button
          aria-pressed={value === option.value}
          className={value === option.value ? "active" : ""}
          data-mode={option.value}
          key={option.value}
          onClick={() => onChange(option.value)}
          type="button"
        >
          {option.icon}
          {option.icon ? <span>{option.label}</span> : option.label}
        </button>
      ))}
    </div>
  );
}
