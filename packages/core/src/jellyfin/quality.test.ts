import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { lighterVersions, standingInFor } from './quality.js';
import { defaultTrackIndexes, trackPreferencesFrom } from './track-defaults.js';
import type {
  JellyfinMediaSource,
  JellyfinMediaStream,
  MediaSourceRecord,
} from './types.js';

const audio = (
  Index: number,
  Language: string,
  IsDefault = false
): JellyfinMediaStream =>
  ({ Type: 'Audio', Index, Language, IsDefault }) as JellyfinMediaStream;

const version = (
  msid: string,
  mbps: number,
  languages: string[] = []
): MediaSourceRecord =>
  ({
    msid,
    bitrate: mbps * 1e6,
    parsedFile: { languages },
    extension: {},
  }) as unknown as MediaSourceRecord;

describe('the audio track a client names', () => {
  const streams = [audio(1, 'ukr', true), audio(2, 'eng')];
  const prefs = trackPreferencesFrom(null);

  it('wins over the file default', () => {
    assert.equal(defaultTrackIndexes(streams, prefs, 'en', 2).audio, 2);
  });

  it('falls back to the default when the version lacks it', () => {
    assert.equal(defaultTrackIndexes(streams, prefs, 'en', 9).audio, 1);
  });
});

describe('a quality below the version picked', () => {
  const chosen = version('uhd', 68);
  const ids = (list: MediaSourceRecord[]) => list.map((s) => s.msid);

  it('takes the heaviest that fits, then the lightest over it', () => {
    const sources = [
      chosen,
      version('a', 4),
      version('b', 7),
      version('c', 20),
    ];
    assert.deepEqual(ids(lighterVersions(sources, chosen, 8e6)), [
      'b',
      'a',
      'c',
    ]);
    assert.deepEqual(ids(lighterVersions(sources, chosen, 80e6)), []);
  });

  it('puts versions known to lack the language last', () => {
    const sources = [
      chosen,
      version('ukr', 7, ['Ukrainian']),
      version('eng', 4, ['English']),
    ];
    assert.deepEqual(ids(lighterVersions(sources, chosen, 8e6, 'English')), [
      'eng',
      'ukr',
    ]);
  });

  it('keeps the picked version’s id and track numbers', () => {
    const source = (Id: string, MediaStreams: JellyfinMediaStream[]) =>
      ({
        Id,
        MediaStreams,
        DefaultAudioStreamIndex: 2,
        DefaultSubtitleStreamIndex: -1,
        TranscodingUrl: Id,
      }) as unknown as JellyfinMediaSource;
    const shown = standingInFor(
      source('picked', [audio(1, 'ukr', true), audio(2, 'eng')]),
      source('light', [audio(1, 'eng', true)])
    );
    assert.equal(shown.Id, 'picked');
    assert.equal(shown.TranscodingUrl, 'light');
    assert.deepEqual(
      (shown.MediaStreams as JellyfinMediaStream[]).map((s) => [
        s.Index,
        s.Language,
      ]),
      [[2, 'eng']]
    );
  });
});
