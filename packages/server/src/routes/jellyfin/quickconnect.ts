import { Router } from 'express';
import {
  config as appConfig,
  quickConnectAuthorize,
  quickConnectBySecret,
  quickConnectInitiate,
} from '@aiostreams/core';
import { jf, jfOptional, qs } from './context.js';

const router: Router = Router({ mergeParams: true });

function toResult(entry: {
  secret: string;
  code: string;
  deviceId: string;
  deviceName: string;
  appName: string;
  appVersion: string;
  dateAdded: string;
  uuid?: string;
}) {
  return {
    Authenticated: !!entry.uuid,
    Secret: entry.secret,
    Code: entry.code,
    DeviceId: entry.deviceId,
    DeviceName: entry.deviceName,
    AppName: entry.appName,
    AppVersion: entry.appVersion,
    DateAdded: entry.dateAdded,
  };
}

// A signed-in user who may not approve codes is told it is off.
router.all(
  '/QuickConnect/Enabled',
  jfOptional(async (req, res) => {
    res.json(
      appConfig.jellyfin.enabled === true &&
        req.jf?.profile.quickConnect !== false
    );
  })
);

const initiate = jfOptional(async (req, res) => {
  const client = req.jfClient ?? {
    name: 'Unknown',
    device: 'Unknown',
    deviceId: 'unknown',
    version: '0',
  };
  res.json(toResult(await quickConnectInitiate(client)));
});
router.get('/QuickConnect/Initiate', initiate);
router.post('/QuickConnect/Initiate', initiate);

router.get(
  '/QuickConnect/Connect',
  jfOptional(async (req, res) => {
    const secret = qs(req, 'secret') ?? '';
    const entry = secret ? await quickConnectBySecret(secret) : undefined;
    if (!entry) {
      res.status(404).json({ Message: 'Unknown secret' });
      return;
    }
    res.json(toResult(entry));
  })
);

/*
 * Approval from a signed-in Jellyfin client, always as itself: it cannot hand a
 * device another profile, nor approve at all once its settings say not. The
 * SPA has its own route.
 */
router.post(
  '/QuickConnect/Authorize',
  jf(async (req, res, ctx) => {
    if (ctx.profile.quickConnect === false) {
      res.status(403).json({ Message: 'Quick Connect is off for this user' });
      return;
    }
    const code = qs(req, 'code') ?? '';
    const entry = code
      ? await quickConnectAuthorize(code, {
          uuid: ctx.uuid,
          encryptedPassword: ctx.encryptedPassword,
          profile: ctx.profile.id || undefined,
        })
      : null;
    res.json(!!entry);
  })
);

export default router;
