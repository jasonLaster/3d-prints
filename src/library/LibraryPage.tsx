import { useEffect, useMemo } from "react";
import { formatCount, groupByPurpose, searchModels } from "./catalog";
import { LibraryShell, type LibraryShellProps } from "./LibraryShell";
import { ModelCard } from "./ModelCard";

/** Wide cards fill the last row of three: the first one, then also the last. */
function isWide(index: number, count: number) {
  const gaps = (3 - (count % 3)) % 3;
  return (gaps > 0 && index === 0) || (gaps > 1 && index === count - 1 && count > 1);
}

export function LibraryPage(props: LibraryShellProps) {
  const { models, query } = props;
  const searching = query.trim() !== "";
  const groups = useMemo(() => groupByPurpose(searchModels(models, query)), [models, query]);

  // The sections do not exist yet when the browser looks for the link's target.
  useEffect(() => {
    const scroll = () => {
      const id = window.location.hash.slice(1);
      if (id) document.getElementById(id)?.scrollIntoView();
      else document.querySelector(".library-page")?.scrollTo(0, 0);
    };
    scroll();
    window.addEventListener("3d-prints:navigate", scroll);
    return () => window.removeEventListener("3d-prints:navigate", scroll);
  }, []);

  return (
    <LibraryShell {...props} title="3D Prints">
      <h1 className="page-title">3D Prints</h1>
      <p className="page-desc">
        Parametric models for the workshop and the house. Open any part to adjust its dimensions
        and export an STL.
      </p>
      <div className="library-groups">
        {groups.map((group) => (
          <section aria-labelledby={`${group.key}-title`} id={group.key} key={group.key}>
            <div className="group-header">
              <h2 id={`${group.key}-title`}>{group.name}</h2>
              <span>{formatCount(group.models.length)}</span>
            </div>
            <div className="group-grid">
              {group.models.map((model, index) => (
                <ModelCard
                  key={model.id}
                  model={model}
                  wide={!searching && isWide(index, group.models.length)}
                />
              ))}
            </div>
          </section>
        ))}
      </div>
      {groups.length === 0 ? (
        <p className="index-empty" role="status">No models match that search.</p>
      ) : null}
    </LibraryShell>
  );
}
