import type { ScultaEngine, ScultaSession, ScultaInvariants } from "sculta-3d";

export function inspectStl(
  engine: ScultaEngine,
  bytes: Uint8Array,
  render: (session: ScultaSession, mesh: ScultaInvariants) => void,
  previewOnly?: boolean,
): {
  mesh: ScultaInvariants;
  finding?: string;
  warnings: string[];
  inspectMs: number;
  renderMs: number;
};
