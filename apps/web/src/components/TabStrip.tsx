// The row of open files. Middle-click or × closes one.
export interface TabLabel {
  readonly id: number;
  readonly label: string;
  /** Shown on hover: tabs can share a file name. */
  readonly title: string;
  readonly dirty: boolean;
}

interface Props {
  tabs: readonly TabLabel[];
  active: number;
  canCompare: boolean;
  onSelect(id: number): void;
  onClose(id: number): void;
  onNew(): void;
  onCompare(): void;
}

export function TabStrip({ tabs, active, canCompare, ...on }: Props) {
  return (
    <div className="flex flex-wrap items-center gap-1 border-b border-edge pt-2">
      <div role="tablist" aria-label="Open files" className="contents">
        {tabs.map((tab) => (
          <span
            key={tab.id}
            className={`-mb-px flex items-center border-x border-t ${
              tab.id === active ? "border-accent bg-panel" : "border-edge opacity-60"
            }`}
          >
            <button
              type="button"
              role="tab"
              id={`file-tab-${tab.id}`}
              aria-selected={tab.id === active}
              aria-controls={`file-panel-${tab.id}`}
              title={tab.title}
              className="max-w-56 cursor-pointer truncate py-1.5 pl-3 text-sm font-medium"
              onClick={() => on.onSelect(tab.id)}
              onAuxClick={(event) => {
                if (event.button === 1) on.onClose(tab.id);
              }}
            >
              {tab.dirty && (
                <span role="img" aria-label="Unsaved changes:" className="text-accent-text">
                  ●{" "}
                </span>
              )}
              {tab.label}
            </button>
            <button
              type="button"
              aria-label={`Close ${tab.label}`}
              className="cursor-pointer px-2 py-1.5 text-sm opacity-60 hover:opacity-100"
              onClick={() => on.onClose(tab.id)}
            >
              ×
            </button>
          </span>
        ))}
      </div>
      <button
        type="button"
        className="btn"
        aria-label="New tab"
        aria-keyshortcuts="Control+T"
        title="New tab (Ctrl+T)"
        onClick={on.onNew}
      >
        +
      </button>
      <button type="button" className="btn ml-auto" disabled={!canCompare} onClick={on.onCompare}>
        Compare
      </button>
    </div>
  );
}
