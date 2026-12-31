import { t } from '@lingui/core/macro';
import React from 'react';
import { useLatest } from '@/hooks/use-latest';
import type { SourceInfo } from '@/lib/jellyfin/types';
import { settings, useSetting } from '@/lib/settings';
import { storedMap } from '@/lib/storage';
import { toast } from '@/lib/toast';
import type { PlayerController } from './controller';
import { lastVersions } from './sources';

/** Versions that kept stalling or broke off on this device, by item. */
const stalledVersions = storedMap<string[]>(
  'aiostreams-web-stalled-versions',
  300
);

/** Has plays that pick a version for themselves pass over this one. */
export function noteStalled(itemId: string, source: SourceInfo): void {
  if (!settings.playback.stallSwitch.read()) return;
  const stalled = stalledVersions.get(itemId) ?? [];
  stalledVersions.set(itemId, [...new Set([...stalled, source.Id!])]);
  if (lastVersions.get(itemId)?.id === source.Id)
    lastVersions.set(itemId, undefined);
}

/** The first version that hasn't stalled here, else the first. */
export function firstUnstalled(
  itemId: string,
  sources: SourceInfo[]
): SourceInfo | undefined {
  if (!settings.playback.stallSwitch.read()) return sources[0];
  const stalled = stalledVersions.get(itemId) ?? [];
  return sources.find((s) => !stalled.includes(s.Id!)) ?? sources[0];
}

/** A wait shorter than this is a hiccup. */
const STALL_MS = 1500;
/** This many stalls inside the window, and it moves on. */
const STALLS = 3;
const WINDOW_MS = 3 * 60_000;
/** A playhead jump this big is a seek, and waiting near one is it loading. */
const JUMP_MS = 3000;
const SEEK_GRACE_MS = 4000;
/** Per item while the app is open, so a bad connection doesn't walk every version. */
const MAX_SWITCHES = 2;
const switched = new Map<string, number>();

/**
 * Moves to the next version when the one playing stalls again and again,
 * each time too briefly for failover, which handles one that stops for good.
 */
export function useStallSwitch(
  player: PlayerController,
  opts: {
    itemId: string;
    /** Off where there is no list to move along, or others watch along. */
    enabled: boolean;
    next(positionMs: number): Promise<boolean>;
  }
): void {
  const [on] = useSetting(settings.playback.stallSwitch);
  const latest = useLatest({ player, ...opts });
  const seekedAt = React.useRef(0);
  const stalls = React.useRef<number[]>([]);
  const moved = React.useRef(false);

  const { playhead } = player;
  React.useEffect(() => {
    let last = playhead.positionMs;
    return playhead.subscribe(() => {
      const at = playhead.positionMs;
      if (Math.abs(at - last) > JUMP_MS) seekedAt.current = Date.now();
      last = at;
    });
  }, [playhead]);

  const { started, paused, waiting, error } = player.state;
  const stalling =
    on && opts.enabled && started && !paused && waiting && !error;
  React.useEffect(() => {
    if (!stalling) return;
    const since = Date.now();
    const timer = setTimeout(() => {
      if (seekedAt.current > since - SEEK_GRACE_MS) return;
      const now = Date.now();
      stalls.current = [
        ...stalls.current.filter((at) => now - at < WINDOW_MS),
        now,
      ];
      const { itemId, player, next } = latest.current;
      const count = switched.get(itemId) ?? 0;
      if (stalls.current.length < STALLS || moved.current) return;
      if (count >= MAX_SWITCHES) return;
      moved.current = true;
      void next(player.playhead.positionMs).then((ok) => {
        if (!ok) return;
        switched.set(itemId, count + 1);
        toast.info(t`This version kept stalling, so another one plays.`);
      });
    }, STALL_MS);
    return () => clearTimeout(timer);
  }, [stalling, latest]);
}
