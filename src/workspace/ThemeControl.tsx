import { Monitor, Moon, Sun } from "lucide-react";
import type { ThemeChoice } from "../appTypes";

const CHOICES = [
  { value: "light", label: "Light", Icon: Sun },
  { value: "dark", label: "Dark", Icon: Moon },
  { value: "system", label: "System", Icon: Monitor },
] as const;

export function ThemeControl({
  choice,
  onChange,
}: {
  choice: ThemeChoice;
  onChange: (choice: ThemeChoice) => void;
}) {
  return (
    <div aria-label="Theme" className="theme-control" role="radiogroup">
      {CHOICES.map(({ value, label, Icon }) => (
        <label key={value} title={`${label} theme`}>
          <input
            aria-label={label}
            checked={choice === value}
            name="theme"
            onChange={() => onChange(value)}
            type="radio"
          />
          <Icon aria-hidden="true" />
        </label>
      ))}
    </div>
  );
}
