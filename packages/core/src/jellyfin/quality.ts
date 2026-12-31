import { matchingTrack } from './track-defaults.js';
import type {
  JellyfinMediaSource,
  JellyfinMediaStream,
  MediaSourceRecord,
} from './types.js';

/*
 * A quality below what a version streams at plays a lighter version of the
 * title, as nothing here converts video. The client goes on seeing the version
 * it picked, with that one's track numbers, so its next choice of quality or
 * track still counts from there.
 */

/**
 * The versions to play in place of `chosen` under `maxBitrate`, best first:
 * the heaviest that fit, else the lightest there is. Those not known to lack
 * `language` come before the rest. Empty when `chosen` fits.
 */
export function lighterVersions(
  sources: MediaSourceRecord[],
  chosen: MediaSourceRecord,
  maxBitrate: number,
  language?: string
): MediaSourceRecord[] {
  const own = chosen.bitrate;
  if (!own || own <= maxBitrate) return [];
  const lacks = (s: MediaSourceRecord) => {
    const languages = s.parsedFile?.languages ?? [];
    return !!language && !!languages.length && !languages.includes(language);
  };
  const over = (s: MediaSourceRecord) => s.bitrate! > maxBitrate;
  return sources
    .filter(
      (s) =>
        !s.notice &&
        !s.needs &&
        !s.live &&
        s.extension.cached !== false &&
        !!s.bitrate &&
        s.bitrate < own
    )
    .sort(
      (a, b) =>
        Number(lacks(a)) - Number(lacks(b)) ||
        Number(over(a)) - Number(over(b)) ||
        (over(a) ? a.bitrate! - b.bitrate! : b.bitrate! - a.bitrate!)
    );
}

/**
 * `played` under the id and track numbers of `chosen`. A track it has no
 * counterpart for is left out; subtitles from addons stay as they were.
 */
export function standingInFor(
  chosen: JellyfinMediaSource,
  played: JellyfinMediaSource
): JellyfinMediaSource {
  const own = (played.MediaStreams ?? []) as JellyfinMediaStream[];
  const streams = (
    (chosen.MediaStreams ?? []) as JellyfinMediaStream[]
  ).flatMap((stream) => {
    if (stream.IsExternal) return [stream];
    const match =
      stream.Type === 'Video'
        ? own.find((s) => s.Type === 'Video')
        : matchingTrack(own, stream);
    return match ? [{ ...match, Index: stream.Index }] : [];
  });
  const subtitle = chosen.DefaultSubtitleStreamIndex;
  return {
    ...played,
    Id: chosen.Id,
    MediaStreams: streams,
    DefaultAudioStreamIndex: chosen.DefaultAudioStreamIndex,
    DefaultSubtitleStreamIndex: streams.some((s) => s.Index === subtitle)
      ? subtitle
      : -1,
  };
}
