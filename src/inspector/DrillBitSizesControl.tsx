import { useEffect, useState } from "react";
import type { LengthUnit } from "../models/types";
import {
  UNIT_OPTIONS,
  formatLength,
  formatLengthInput,
  parseLengthInput,
} from "../units";

export function DrillBitSizesControl({
  bitDiameters,
  maximumBitCount,
  maximumBitDiameter,
  minimumBitDiameter,
  onChange,
  unit,
}: {
  bitDiameters: number[];
  maximumBitCount: number;
  maximumBitDiameter: number;
  minimumBitDiameter: number;
  onChange: (values: number[]) => void;
  unit: LengthUnit;
}) {
  const formatValues = () =>
    bitDiameters.map((value) => formatLengthInput(value, unit)).join(", ");
  const [draft, setDraft] = useState(formatValues);
  const [error, setError] = useState("");

  useEffect(() => {
    setDraft(formatValues());
    setError("");
  }, [bitDiameters, unit]);

  const apply = () => {
    const entries = draft
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean);
    if (entries.length === 0) {
      setError("Enter at least one bit diameter.");
      return;
    }
    if (entries.length > maximumBitCount) {
      setError(`Use no more than ${maximumBitCount} bit diameters.`);
      return;
    }
    const values = entries.map((entry) => parseLengthInput(entry, unit));
    if (values.some((value) => value === null)) {
      setError("Separate valid dimensions with commas.");
      return;
    }
    const parsed = values as number[];
    if (
      parsed.some(
        (value) => value < minimumBitDiameter || value > maximumBitDiameter,
      )
    ) {
      setError(
        `Each bit must be between ${formatLength(minimumBitDiameter, unit)} and ${formatLength(maximumBitDiameter, unit)}.`,
      );
      return;
    }
    setError("");
    onChange(parsed.map((value) => Number(value.toFixed(4))));
  };

  return (
    <div className="drill-bit-list-control">
      <label htmlFor="drill-bit-sizes">
        Bit diameters ({UNIT_OPTIONS[unit].label})
      </label>
      <input
        aria-describedby="drill-bit-sizes-help"
        aria-invalid={error ? "true" : "false"}
        id="drill-bit-sizes"
        onBlur={apply}
        onChange={(event) => setDraft(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            apply();
          }
        }}
        spellCheck={false}
        type="text"
        value={draft}
      />
      <small id="drill-bit-sizes-help">
        Comma-separated, left to right. Add an entry for a hole; delete one to
        remove it. The largest entry sets the box width. Press Enter or leave
        the field to apply.
      </small>
      {error ? <p role="alert">{error}</p> : null}
    </div>
  );
}
