// a program found on this device: its software map id, the version the browser
// shows (empty when it hides it) and, for Windows, which Windows it is
export interface DetectedProgram {
  id: string;
  version: string;
  name?: string;
}

export interface Brand {
  brand: string;
  version: string;
}

// client hints, the newer way Chromium browsers describe themselves; TypeScript's
// DOM types don't have them yet
interface UserAgentData {
  platform: string;
  getHighEntropyValues(
    hints: string[],
  ): Promise<{ platformVersion?: string; fullVersionList?: Brand[] }>;
}

const BRANDS = new Map([
  ['Google Chrome', 'chrome'],
  ['Microsoft Edge', 'edge'],
  ['Opera', 'opera'],
  ['Brave', 'brave'],
]);

export function fromClientHints(
  platform: string,
  platformVersion: string,
  fullVersionList: Brand[],
): DetectedProgram[] {
  const found: DetectedProgram[] = [];
  // the list also holds Chromium and a made-up brand, so take the one Knight knows
  const browser = fullVersionList.find((item) => BRANDS.has(item.brand));
  if (browser) {
    found.push({ id: BRANDS.get(browser.brand)!, version: browser.version });
  }
  if (platform === 'Windows') {
    // no browser shows the build number that Microsoft's records use
    found.push({ id: 'windows', version: '', name: windowsName(platformVersion) });
  } else if (platform === 'macOS') {
    found.push({ id: 'macos', version: platformVersion });
  } else if (platform === 'Android') {
    found.push({ id: 'android', version: platformVersion });
  } else if (platform === 'Linux') {
    found.push({ id: 'linux', version: '' });
  }
  return found;
}

function windowsName(platformVersion: string): string {
  // 13 and up is Windows 11, 1 to 10 is Windows 10, and 0 is Windows 7, 8 or 8.1
  const major = parseInt(platformVersion, 10);
  if (major >= 13) {
    return 'Windows 11';
  }
  if (major >= 1) {
    return 'Windows 10';
  }
  return major === 0 ? 'Windows 7, 8 or 8.1' : 'Windows';
}

// the user-agent text, for browsers without client hints, such as Firefox and Safari
export function fromUserAgent(userAgent: string): DetectedProgram[] {
  // every browser on an iPhone or iPad uses Safari's engine, which updates with iOS
  const ios = userAgent.match(/(?:iPhone|iPad).*? OS ([\d_]+)/);
  if (ios) {
    return [{ id: 'ios', version: ios[1].replaceAll('_', '.') }];
  }
  const found: DetectedProgram[] = [];
  const browser = browserIn(userAgent);
  if (browser) {
    found.push(browser);
  }
  if (userAgent.includes('Android')) {
    // Chrome writes every Android as Android 10
    found.push({ id: 'android', version: '' });
  } else if (userAgent.includes('Windows NT')) {
    // Windows 10 and 11 both say Windows NT 10.0
    found.push({ id: 'windows', version: '', name: 'Windows' });
  } else if (userAgent.includes('Mac OS X')) {
    // stuck at 10.15.7 in every browser
    found.push({ id: 'macos', version: '' });
  } else if (userAgent.includes('Linux')) {
    found.push({ id: 'linux', version: '' });
  }
  return found;
}

function browserIn(userAgent: string): DetectedProgram | null {
  const firefox = userAgent.match(/Firefox\/([\d.]+)/);
  if (firefox) {
    return { id: 'firefox', version: firefox[1] };
  }
  // Chromium browsers write only their main version here, such as 131.0.0.0
  if (userAgent.includes('Edg')) {
    return { id: 'edge', version: '' };
  }
  if (userAgent.includes('OPR/')) {
    return { id: 'opera', version: '' };
  }
  if (userAgent.includes('Chrome/')) {
    return { id: 'chrome', version: '' };
  }
  const safari = userAgent.match(/Version\/([\d.]+).*Safari\//);
  return safari ? { id: 'safari', version: safari[1] } : null;
}

// what this browser tells a page about itself and its system
export async function detectDevice(navigator: Navigator): Promise<DetectedProgram[]> {
  const hints = (navigator as Navigator & { userAgentData?: UserAgentData }).userAgentData;
  if (hints) {
    try {
      const { platformVersion = '', fullVersionList = [] } = await hints.getHighEntropyValues([
        'platformVersion',
        'fullVersionList',
      ]);
      const found = fromClientHints(hints.platform, platformVersion, fullVersionList);
      // empty hints, as a user-agent switcher can leave them, say less than the text
      if (found.length) {
        return found;
      }
    } catch {
      // a browser may refuse the full versions; the user-agent text still works
    }
  }
  return fromUserAgent(navigator.userAgent);
}
