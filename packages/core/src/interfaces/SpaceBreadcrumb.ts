import { SpaceSummary } from "./models/Space";

/**
 * A space on the path that the viewer can see: a space summary (its
 * `avatarFile` with include "files") with `hidden: false`.
 */
export interface VisibleSpaceBreadcrumbEntry extends SpaceSummary {
  hidden: false;
}

/**
 * A space above the requested one that the viewer can't see (a private space
 * they aren't an active member of, or one under it). Carries nothing else.
 */
export interface HiddenSpaceBreadcrumbEntry {
  hidden: true;
}

export type SpaceBreadcrumbEntry =
  | VisibleSpaceBreadcrumbEntry
  | HiddenSpaceBreadcrumbEntry;

export interface SpaceBreadcrumb {
  /**
   * The path from the top-level space down to the requested one, root first.
   * The requested space is the last entry; its depth is `data.length - 1`
   * (0 for a top-level space).
   */
  data: SpaceBreadcrumbEntry[];
}
