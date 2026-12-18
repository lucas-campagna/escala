// Credential storage and invitation handling
// AC-1, AC-2, AC-6

import type { StoredCredentials } from './types';

const STORAGE_KEY = 'escala_credentials_v1';
const DEPLOYMENT_ID_PATTERN = /^[A-Za-z0-9_-]{20,}$/;

/**
 * Accept a raw Apps Script deployment ID or a stable Web App URL.
 * Reject short placeholders such as "Page" before they become API URLs.
 */
export function isValidDeploymentTarget(value: unknown): boolean {
  const target = String(value ?? '').trim();
  if (!target) return false;

  let deploymentId = target;
  if (/^https?:\/\//i.test(target)) {
    let url: URL;
    try {
      url = new URL(target);
    } catch {
      return false;
    }

    if (
      url.protocol !== 'https:' ||
      url.hostname.toLowerCase() !== 'script.google.com' ||
      url.search ||
      url.hash
    ) {
      return false;
    }

    const match = url.pathname.match(
      /^\/(?:macros(?:\/u\/\d+)?|a\/macros\/[^/]+)\/s\/([A-Za-z0-9_-]+)\/(?:exec|dev)\/?$/i,
    );
    if (!match) return false;
    deploymentId = match[1];
  }

  return DEPLOYMENT_ID_PATTERN.test(deploymentId);
}

/**
 * Decodes a base64url-encoded string
 */
function base64UrlDecode(str: string): string {
  // Add padding if needed
  let padded = str.replace(/-/g, '+').replace(/_/g, '/');
  while (padded.length % 4) {
    padded += '=';
  }
  return atob(padded);
}

/**
 * Parses the invitation token from the URL query parameter
 * Expected format: base64url(deployment_id:access_token)
 * Also accepts full Apps Script URLs as deployment_id (including /dev deployments).
 */
export function parseInvitationToken(tokenParam: string): { deployment_id: string; access_token: string } | null {
  try {
    const decoded = base64UrlDecode(tokenParam);
    const sep = decoded.lastIndexOf(':');
    if (sep <= 0) return null;
    const deployment_id = decoded.slice(0, sep).trim();
    const access_token = decoded.slice(sep + 1).trim();
    if (!isValidDeploymentTarget(deployment_id) || !access_token) {
      return null;
    }
    return { deployment_id, access_token };
  } catch {
    return null;
  }
}

/**
 * Removes the token query parameter from the URL using history.replaceState
 */
export function cleanInvitationUrl(): void {
  if (typeof window !== 'undefined' && window.history && window.location.search) {
    const url = new URL(window.location.href);
    if (url.searchParams.has('token')) {
      url.searchParams.delete('token');
      window.history.replaceState({}, document.title, url.toString());
    }
  }
}

/**
 * Saves credentials to localStorage
 */
export function saveCredentials(credentials: StoredCredentials): void {
  if (typeof window !== 'undefined') {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(credentials));
  }
}

/**
 * Loads credentials from localStorage
 */
export function loadCredentials(): StoredCredentials | null {
  if (typeof window === 'undefined') return null;
  
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) return null;
    
    const parsed = JSON.parse(stored) as StoredCredentials;
    
    // Validate required fields
    if (
      !isValidDeploymentTarget(parsed.deployment_id) ||
      !parsed.access_token ||
      !parsed.access_token_rotated_at
    ) {
      return null;
    }
    
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Clears credentials from localStorage
 */
export function clearCredentials(): void {
  if (typeof window !== 'undefined') {
    localStorage.removeItem(STORAGE_KEY);
  }
}

/**
 * Checks if credentials are valid (have all required fields)
 */
export function hasValidCredentials(creds: StoredCredentials | null): creds is StoredCredentials {
  return !!creds &&
    isValidDeploymentTarget(creds.deployment_id) &&
    !!creds.access_token &&
    !!creds.access_token_rotated_at;
}

/**
 * Updates the access token and rotation timestamp after successful rotation
 */
export function updateTokenAfterRotation(creds: StoredCredentials, newToken: string): StoredCredentials {
  return {
    ...creds,
    access_token: newToken,
    access_token_rotated_at: new Date().toISOString(),
  };
}

/**
 * Checks if token rotation is due (30 minutes since last rotation)
 * AC-4: Frontend 30-minute rotation cadence
 */
export function isRotationDue(creds: StoredCredentials): boolean {
  const rotatedAt = new Date(creds.access_token_rotated_at).getTime();
  const now = Date.now();
  const thirtyMinutes = 30 * 60 * 1000;
  return now - rotatedAt >= thirtyMinutes;
}

/**
 * Builds the Apps Script API URL from deployment ID.
 * Accepts a deployment ID, a full /exec URL, or a /dev (test deployment) URL.
 */
export function buildApiUrl(deploymentId: string): string {
  const value = String(deploymentId || '').trim();
  if (!isValidDeploymentTarget(value)) {
    throw new Error('Implantação do Apps Script inválida. Solicite um novo convite ao administrador.');
  }
  if (/^https?:\/\//i.test(value)) {
    return value;
  }
  return `https://script.google.com/macros/s/${value}/exec`;
}
