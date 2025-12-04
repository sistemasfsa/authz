// src/express/authorize.ts

import type { Request, Response, NextFunction, RequestHandler } from 'express';
import type { AuthModuleOptions, AuthzPolicy } from '../shared/contracts';

/**
 * Versión simple: sólo usa la policy tal cual viene.
 * Compatible con la implementación inicial que ya tenías.
 */
export function authorize(policy: AuthzPolicy): RequestHandler {
  return function authorizeMiddleware(
    req: Request,
    res: Response,
    next: NextFunction,
  ) {
    const auth = req.auth;
    if (!auth) return res.status(401).json({ error: 'Unauthenticated' });

    // allowedAzp
    if (policy.allowedAzp?.length) {
      if (!auth.azp || !policy.allowedAzp.includes(auth.azp)) {
        return res.status(403).json({ error: 'AZP not allowed for this route' });
      }
    }

    // realm roles
    if (policy.requiredRealmRoles?.length) {
      const ok = policy.requiredRealmRoles.every((r) => auth.roles.includes(r));
      if (!ok) {
        return res
          .status(403)
          .json({ error: 'Missing required realm role(s)' });
      }
    }

    // client roles
    if (policy.requiredClientRoles) {
      const clientRolesMap = auth.clientRoles ?? {};
      for (const [clientId, roles] of Object.entries(
        policy.requiredClientRoles,
      )) {
        const clientRoles = clientRolesMap[clientId] ?? [];
        const ok = roles.every((r) => clientRoles.includes(r));
        if (!ok) {
          return res.status(403).json({
            error: `Missing client role(s) on ${clientId}`,
          });
        }
      }
    }

    // sucursal
    if (policy.requireSucursalData) {
      if (!auth.sucursalId || !auth.codigoExt) {
        return res.status(403).json({ error: 'Missing sucursal codes' });
      }
    }

    return next();
  };
}

/**
 * Helper interno: replica la lógica del ApiJwtGuard (Nest) para fusionar:
 * - defaults desde AuthModuleOptions
 * - AuthzPolicy base
 * - clientPerms (permisos declarados vía "ClientPerms")
 */
function buildEffectivePolicy(
  opts: AuthModuleOptions,
  basePolicy: AuthzPolicy = {},
  clientPerms: string[] = [],
): AuthzPolicy {
  // Defaults desde AuthModuleOptions
  const defaultPolicy: AuthzPolicy = {
    allowedAzp: opts.allowedAzpDefault,
    requireSucursalData: opts.requireSucursalDataDefault ?? false,
  };

  // policyRaw ≈ (defaults + @Authz)
  const policyRaw: AuthzPolicy = {
    ...defaultPolicy,
    ...basePolicy,
  };

  // Normalizar requiredClientRoles y sumar clientPerms al audience actual
  const audience = opts.audience;
  const normalizedReqClientRoles: Record<string, string[]> =
    policyRaw.requiredClientRoles ? { ...policyRaw.requiredClientRoles } : {};

  if (clientPerms.length) {
    const prev = normalizedReqClientRoles[audience] ?? [];
    normalizedReqClientRoles[audience] = Array.from(
      new Set([...prev, ...clientPerms]),
    );
  }

  const requiredClientRoles =
    Object.keys(normalizedReqClientRoles).length > 0
      ? normalizedReqClientRoles
      : policyRaw.requiredClientRoles;

  return {
    ...policyRaw,
    requiredClientRoles,
  };
}

/**
 * Versión "completa": equivalente en Express a:
 *
 *   @Authz({...})
 *   @ClientPerms(...)
 *
 * sobre la misma ruta.
 */
export function authorizeWithClientPerms(
  opts: AuthModuleOptions,
  basePolicy: AuthzPolicy = {},
  clientPerms: string[] = [],
): RequestHandler {
  const effectivePolicy = buildEffectivePolicy(opts, basePolicy, clientPerms);

  return function authorizeWithClientPermsMiddleware(
    req: Request,
    res: Response,
    next: NextFunction,
  ) {
    const auth = req.auth;
    if (!auth) return res.status(401).json({ error: 'Unauthenticated' });

    // allowedAzp (con defaults ya aplicados)
    if (effectivePolicy.allowedAzp?.length) {
      if (!auth.azp || !effectivePolicy.allowedAzp.includes(auth.azp)) {
        return res.status(403).json({ error: 'AZP not allowed for this route' });
      }
    }

    // realm roles
    if (effectivePolicy.requiredRealmRoles?.length) {
      const ok = effectivePolicy.requiredRealmRoles.every((r) =>
        auth.roles.includes(r),
      );
      if (!ok) {
        return res
          .status(403)
          .json({ error: 'Missing required realm role(s)' });
      }
    }

    // client roles
    if (effectivePolicy.requiredClientRoles) {
      const clientRolesMap = auth.clientRoles ?? {};
      for (const [clientId, roles] of Object.entries(
        effectivePolicy.requiredClientRoles,
      )) {
        const clientRoles = clientRolesMap[clientId] ?? [];
        const ok = roles.every((r) => clientRoles.includes(r));
        if (!ok) {
          return res.status(403).json({
            error: `Missing client role(s) on ${clientId}`,
          });
        }
      }
    }

    // sucursal (con fallback a defaults)
    const mustSucursal =
      effectivePolicy.requireSucursalData ??
      opts.requireSucursalDataDefault ??
      false;

    if (mustSucursal) {
      if (!auth.sucursalId || !auth.codigoExt) {
        return res.status(403).json({ error: 'Missing sucursal codes' });
      }
    }

    return next();
  };
}

/**
 * Caso simple: equivalente a @ClientPerms('perm1', 'perm2', ...)
 * usando defaults de AuthModuleOptions.
 */
export function clientPerms(
  opts: AuthModuleOptions,
  ...perms: string[]
): RequestHandler {
  return authorizeWithClientPerms(opts, {}, perms);
}
