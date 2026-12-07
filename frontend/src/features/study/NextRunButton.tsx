/**
 * "Next Unit →" / "Next Section →" for results screens: relaunches the same
 * mode with the same options on the following unit or section, for
 * uninterrupted back-to-back study. Reads mode and options from the current
 * route, so every results screen can drop it in without plumbing. Renders
 * nothing for band / topic / all-random runs or after the last section.
 */
import { Button } from "@/components";
import { useHotkeys } from "@/lib/hotkeys";
import { navigate, parseRoute, useLocation } from "@/lib/router";
import { useManifest } from "@/lib/useWordData";
import { needsEnriched, playHref } from "./launch";
import { describeScope, nextScope, scopeFromParams, withScope } from "./scope";

export function NextRunButton({ primary = false, className }: { primary?: boolean; className?: string }) {
  const route = parseRoute(useLocation());
  const manifest = useManifest();
  const play = route.name === "play" ? route : null;
  const scope = play ? scopeFromParams(play.params) : null;
  const next =
    play && scope && manifest.status === "ready" ? nextScope(manifest.data, scope, needsEnriched(play.mode, play.params)) : null;
  const href = play && next ? playHref(play.mode, withScope(play.params, next.scope)) : null;

  useHotkeys("n", () => href && navigate(href), { enabled: href !== null });

  if (!next || !href || manifest.status !== "ready") return null;
  return (
    <Button
      variant={primary ? "primary" : "secondary"}
      size="lg"
      iconRight="chevronRight"
      kbd="N"
      title={`Continue with ${describeScope(next.scope, manifest.data)}`}
      onClick={() => navigate(href)}
      className={className}
    >
      {next.step === "unit" ? "Next Unit" : "Next Section"}
    </Button>
  );
}
