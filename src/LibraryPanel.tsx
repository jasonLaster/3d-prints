import { CloudOff } from "lucide-react";
import type { ReactNode } from "react";

export function LibraryUnavailableMessage({ children }: { children: ReactNode }) {
  return (
    <p className="library-note">
      <CloudOff aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}
