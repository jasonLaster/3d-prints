import { getParam } from "../../../src/models/shared";
import { inLeftSlot, tableSaw } from "./tableSaw";
import type { SetBuilder } from "./solids";

export const sets: Record<string, SetBuilder> = {
  "in-slot": (params) => inLeftSlot(tableSaw({ slot: { width: getParam(params, "miterSlotWidth"), depth: 9.7 }, height: 40 }), 9.2),
};
