import { libraryHref, linkTo } from "./route";

/** The mark and the name, linked to the library. The drawing is public/brand/mark.svg; see docs/brand.md. */
export function SiteName() {
  return (
    <a className="site-name" {...linkTo(libraryHref())}>
      <svg aria-hidden="true" height="16" viewBox="0 0 24 24" width="16">
        <rect fill="var(--brand)" height="6" rx="1" width="12" />
        <rect fill="currentColor" height="6" rx="1" width="18" y="9" />
        <rect fill="currentColor" height="6" rx="1" width="24" y="18" />
      </svg>
      3D Prints
    </a>
  );
}
