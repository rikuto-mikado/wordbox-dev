import { Icon } from "@/components";
import { Logo } from "./Logo";

const GITHUB_URL = "https://github.com/rikuto-mikado";

/**
 * Minimal studio footer. Sits in normal document flow after the workspace, so
 * the home screen's sticky LaunchBar (scoped to the workspace) never covers it.
 */
export function AppFooter() {
  return (
    <footer className="border-t border-line">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 pt-8 pb-[max(2rem,env(safe-area-inset-bottom))] sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
        <div className="min-w-0">
          <p className="flex items-center gap-2.5">
            <Logo size={22} />
            <span className="text-[15px] font-semibold tracking-tight text-fg">Lexflare</span>
          </p>
          <p className="mt-2 text-sm text-fg-muted">Academic English vocabulary, sharpened in seconds.</p>
          <p className="mt-1.5 text-2xs text-fg-subtle">
            Public Domain / CC0 <Dot /> Stateless <Dot /> Zero tracking
          </p>
        </div>

        <a
          href={GITHUB_URL}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Lexflare on GitHub, @rikuto-mikado (opens in a new tab)"
          className="group flex items-center gap-3 self-stretch rounded-xl border border-line bg-surface-2/50 py-2.5 pr-3.5 pl-2.5 transition-[background-color,border-color,box-shadow] duration-200 ease-out-quint hover:border-line-strong hover:bg-surface-2 hover:shadow-md active:bg-surface-3 sm:self-auto"
        >
          <span className="grid size-9 place-items-center rounded-lg bg-surface-3 text-fg transition-colors duration-200 group-hover:bg-accent group-hover:text-accent-fg">
            <GithubMark />
          </span>
          <span className="flex flex-col">
            <span className="text-2xs text-fg-subtle">GitHub</span>
            <span className="text-sm font-medium text-fg">@rikuto-mikado</span>
          </span>
          <Icon
            name="arrowUpRight"
            size={16}
            className="ml-auto text-fg-subtle transition-[transform,color] sm:ml-1 duration-200 ease-out-quint group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-accent-text"
          />
        </a>
      </div>
    </footer>
  );
}

function Dot() {
  return (
    <span aria-hidden="true" className="mx-1.5 text-fg-subtle/60">
      ·
    </span>
  );
}

/** GitHub mark (Octicons `mark-github`, MIT). */
function GithubMark() {
  return (
    <svg width={18} height={18} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" focusable="false">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
    </svg>
  );
}
