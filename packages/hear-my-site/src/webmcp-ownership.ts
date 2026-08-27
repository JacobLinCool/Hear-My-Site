import { HearMySiteError } from './errors';

export type WebMcpRegistrationOwner = 'site' | 'extension';

export interface WebMcpRegistrationLease {
  readonly owner: WebMcpRegistrationOwner;
  readonly controller: AbortController;
}

const REGISTRATION_KEY = Symbol.for('hear-my-site.webmcp.registration');

export function acquireWebMcpRegistration(
  scope: object,
  owner: WebMcpRegistrationOwner,
  controller: AbortController,
): WebMcpRegistrationLease | null {
  const registry = scope as Record<symbol, WebMcpRegistrationLease | undefined>;
  const existing = registry[REGISTRATION_KEY];
  if (existing && !existing.controller.signal.aborted) {
    if (existing.owner === 'site') {
      if (owner === 'extension') return null;
      throw new HearMySiteError(
        'WEBMCP_REGISTRATION_CONFLICT',
        'This page already has an active Hear My Site WebMCP registration.',
      );
    }
    existing.controller.abort();
  }

  const lease: WebMcpRegistrationLease = { owner, controller };
  registry[REGISTRATION_KEY] = lease;
  return lease;
}

export function releaseWebMcpRegistration(
  scope: object,
  lease: WebMcpRegistrationLease,
): boolean {
  lease.controller.abort();
  const registry = scope as Record<symbol, WebMcpRegistrationLease | undefined>;
  if (registry[REGISTRATION_KEY] !== lease) return false;
  delete registry[REGISTRATION_KEY];
  return true;
}
