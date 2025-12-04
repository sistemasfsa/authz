// src/express/factory.ts

import type { RequestHandler } from 'express';
import type { AuthModuleOptions, AuthzPolicy } from '../shared/contracts';
import { authJwt } from './authJwt';
import {
  authorize,
  authorizeWithClientPerms,
  clientPerms as clientPermsInner,
} from './authorize';

export type ExpressAuthz = {
  /**
   * Middleware global de JWT.
   * Equivalente a ApiJwtGuard global en Nest.
   */
  jwt: RequestHandler;

  /**
   * Equivalente a @ClientPerms('perm1', 'perm2', ...)
   * usando los defaults de AuthModuleOptions.
   */
  clientPerms: (...perms: string[]) => RequestHandler;

  /**
   * Equivalente a @Authz({...}) + @ClientPerms(...)
   */
  authorize: (policy: AuthzPolicy, perms?: string[]) => RequestHandler;
};

export function createExpressAuthz(opts: AuthModuleOptions): ExpressAuthz {
  return {
    jwt: authJwt(opts),

    clientPerms: (...perms: string[]) => clientPermsInner(opts, ...perms),

    authorize: (policy: AuthzPolicy, perms: string[] = []): RequestHandler =>
      authorizeWithClientPerms(opts, policy, perms),
  };
}
