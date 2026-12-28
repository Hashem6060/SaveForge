// Desktop only: where saves go. Without a project folder every save asks.
interface Props {
  project: string | undefined;
  onChoose(): void;
  onCloseProject(): void;
}

export function ProjectBar({ project, onChoose, onCloseProject }: Props) {
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-edge py-2 text-sm">
      {project ? (
        <>
          <span className="font-medium">Project folder</span>
          <span className="font-mono text-xs break-all">{project}</span>
          <button type="button" className="btn ml-auto" onClick={onChoose}>
            Change…
          </button>
          <button type="button" className="btn" onClick={onCloseProject}>
            Close project
          </button>
        </>
      ) : (
        <>
          <span className="opacity-70">No project folder: you are asked where to save.</span>
          <button type="button" className="btn ml-auto" onClick={onChoose}>
            Set project folder…
          </button>
        </>
      )}
    </div>
  );
}
