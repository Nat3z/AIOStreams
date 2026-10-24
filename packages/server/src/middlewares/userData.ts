import { Request, Response, NextFunction } from 'express';
import {
  createLogger,
  APIError,
  constants,
  decryptString,
  Resource,
  StremioTransformer,
  UserRepository,
  isConfigUuid,
  resolveConfigAlias,
  recordClientAgent,
  resolveVariantSelector,
  VARIANT_QUERY_PARAM,
  VARIANT_PATH_PARAM,
  StremioTokenRepository,
  config as appConfig,
  type UserData,
} from '@aiostreams/core';
import {
  loadConfig,
  logVariants,
  type LoadedConfig,
} from '../utils/loaded-config.js';
import { buildVariantRequestContext } from '../utils/variant-context.js';

const logger = createLogger('server');

// Valid resources that require authentication
const VALID_RESOURCES = [
  ...constants.RESOURCES,
  'manifest.json',
  'configure',
  'manifest',
  'streams',
];

const RESOURCE_REGEX = new RegExp(`/(${VALID_RESOURCES.join('|')})`);

interface UserDataParams {
  uuid?: string;
  encryptedPassword?: string;
  /** A user's install link, which names its configuration and user itself. */
  stremioToken?: string;
  // match Express.Request<ParamsDictionary> to keep middleware flexible
  [key: string]: string | string[] | undefined;
}

export const userDataMiddleware = async (
  req: Request<UserDataParams>,
  res: Response,
  next: NextFunction
) => {
  let { uuid: uuidOrAlias, encryptedPassword } = req.params;
  // An install link serves the variants of the user it was minted for.
  let tokenPersona: string | null | undefined;
  let tokenVariants: string[] | undefined;
  if (req.params.stremioToken) {
    const target = await StremioTokenRepository.resolve(
      req.params.stremioToken
    );
    if (!target) {
      next(new APIError(constants.ErrorCode.USER_INVALID_DETAILS));
      return;
    }
    uuidOrAlias = target.uuid;
    encryptedPassword = target.encryptedPassword;
    tokenPersona = target.persona;
  }

  // Both uuid and encryptedPassword should be present since we mounted the router on this path
  if (!uuidOrAlias || !encryptedPassword) {
    next(new APIError(constants.ErrorCode.USER_INVALID_DETAILS));
    return;
  }
  // First check - validate path has two components followed by valid resource
  const resourceMatch = req.path.match(RESOURCE_REGEX);
  if (!resourceMatch) {
    next();
    return;
  }

  // Second check - validate UUID format (simpler regex that just checks UUID format)
  let uuid: string | undefined;
  if (!isConfigUuid(uuidOrAlias)) {
    const alias = await resolveConfigAlias(uuidOrAlias);
    if (alias) {
      uuid = alias.uuid;
    } else {
      next(new APIError(constants.ErrorCode.USER_INVALID_DETAILS));
      return;
    }
  } else {
    uuid = uuidOrAlias;
  }

  const resource = resourceMatch[1];
  const isResource = constants.RESOURCES.includes(resource as Resource);
  const refuse = (errorDescription: string, error: APIError) => {
    if (isResource) {
      res.status(200).json(
        StremioTransformer.createDynamicError(resource as Resource, {
          errorDescription,
        })
      );
      return;
    }
    next(error);
  };

  try {
    const { success, data: password } = decryptString(encryptedPassword);
    let loaded: LoadedConfig;
    try {
      if (!success) throw new APIError(constants.ErrorCode.ENCRYPTION_ERROR);
      loaded = await loadConfig(uuid, password);
    } catch (error) {
      if (!(await UserRepository.checkUserExists(uuid))) {
        refuse(
          'User not found',
          new APIError(constants.ErrorCode.USER_INVALID_DETAILS)
        );
        return;
      }
      if (!success) {
        refuse(
          'Invalid password',
          new APIError(constants.ErrorCode.ENCRYPTION_ERROR)
        );
        return;
      }
      throw error;
    }

    const fields: Pick<
      UserData,
      'encryptedPassword' | 'ip' | 'installUrl' | 'watchPersona'
    > = { encryptedPassword, ip: req.userIp };
    if (tokenPersona !== undefined) {
      const saved = loaded.saved;
      const persona = tokenPersona
        ? saved.jellyfin?.personas?.find((p) => p.id === tokenPersona)
        : null;
      if (tokenPersona && !persona) {
        next(new APIError(constants.ErrorCode.USER_INVALID_DETAILS));
        return;
      }
      tokenVariants = persona
        ? (persona.variants ?? [])
        : (saved.jellyfin?.primary?.variants ?? []);
      fields.installUrl = `${appConfig.bootstrap.baseUrl}/s/${req.params.stremioToken}`;
      fields.watchPersona = persona?.id;
    }

    if (resource === 'configure') {
      req.userData = { ...loaded.saved, ...fields };
    } else {
      try {
        // An install link's variants are its user's, whatever the URL asks.
        const { ids: selected, location } = tokenVariants
          ? { ids: tokenVariants, location: 'query' as const }
          : resolveVariantSelector(
              req.params[VARIANT_PATH_PARAM],
              req.query[VARIANT_QUERY_PARAM]
            );
        const context = buildVariantRequestContext(req, resource);
        void recordClientAgent(uuid, context.userAgent, resource);
        const config = await loaded.forRequest(selected, context, {
          ...fields,
          variantSelectorLocation:
            selected.length && !tokenVariants ? location : undefined,
        });
        logVariants(resource, config);
        req.userData = config.userData;
        req.setupKey = config.setupKey;
      } catch (error: any) {
        if (!isResource)
          logger.warn(`Invalid config for ${uuid}: ${error.message}`);
        refuse(
          error.message,
          new APIError(
            constants.ErrorCode.USER_INVALID_CONFIG,
            undefined,
            error.message
          )
        );
        return;
      }
    }

    req.uuid = uuid;
    next();
  } catch (error: any) {
    logger.error(error.message);
    if (error instanceof APIError) {
      next(error);
    } else {
      next(new APIError(constants.ErrorCode.INTERNAL_SERVER_ERROR));
    }
  }
};
