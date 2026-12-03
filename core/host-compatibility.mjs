import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Update bundles replace a shared core. In auto mode, check every installed
// macOS channel rather than letting the first plist stand in for both.
export const MIN_INSIDERS_BUILD = '20261203010653';
const MAC_APP_NAMES = { stable: 'Antigravity.app', insiders: 'Antigravity - Insiders.app' };
let cachedMacHosts;

export function readMacHostVersions({
  applicationDirs = ['/Applications', path.join(os.homedir(), 'Applications')]
} = {}) {
  const hosts = {};
  for (const [channel, appName] of Object.entries(MAC_APP_NAMES)) {
    for (const dir of applicationDirs) {
      const plist = path.join(dir, appName, 'Contents', 'Info.plist');
      if (!fs.existsSync(plist)) continue;
      hosts[channel] = null;
      try {
        const xml = fs.readFileSync(plist, 'utf8');
        const version = xml.match(/<key>CFBundleShortVersionString<\/key>\s*<string>([^<]+)<\/string>/)?.[1]?.trim();
        if (version) {
          hosts[channel] = version;
          break;
        }
      } catch {}
    }
  }
  return hosts;
}

export function checkHostVersions(hosts, channel, minStable, minInsidersBuild, satisfiesStable) {
  const selected = channel === 'stable' || channel === 'insiders' ? [channel] : Object.keys(hosts);
  const checks = selected.map((hostChannel) => {
    const version = hosts[hostChannel] ?? null;
    if (hostChannel === 'insiders' && minInsidersBuild) {
      const build = version?.match(/^1\.0\.(\d{14})$/)?.[1];
      return {
        channel: hostChannel, version, minimum: minInsidersBuild,
        compatible: Boolean(build && typeof minInsidersBuild === 'string' && /^\d{14}$/.test(minInsidersBuild) && build >= minInsidersBuild)
      };
    }
    const required = minStable || null;
    return {
      channel: hostChannel, version, minimum: required,
      compatible: !required || !version || satisfiesStable(version, required)
    };
  });
  const blocker = checks.find((check) => !check.compatible) ?? null;
  return { compatible: !blocker, blocker, version: (blocker || checks[0])?.version ?? null };
}

export function checkUpdateHost({ channel, legacyVersion, minStable, minInsidersBuild, satisfiesStable, cacheMs = 0 }) {
  if (process.platform !== 'darwin') {
    const version = legacyVersion ?? null;
    const compatible = !minStable || !version || satisfiesStable(version, minStable);
    return {
      compatible, version,
      blocker: compatible ? null : { channel: 'stable', version, minimum: minStable }
    };
  }
  const now = Date.now();
  if (!cachedMacHosts || now - cachedMacHosts.at >= cacheMs) {
    cachedMacHosts = { at: now, hosts: readMacHostVersions() };
  }
  return checkHostVersions(cachedMacHosts.hosts, channel, minStable, minInsidersBuild, satisfiesStable);
}

export function hostCompatibilityError(blocker) {
  const product = blocker.channel === 'insiders' ? 'Antigravity Insiders build' : 'Antigravity';
  return `${product} >= ${blocker.minimum} required (current: ${blocker.version || 'unknown'})`;
}
