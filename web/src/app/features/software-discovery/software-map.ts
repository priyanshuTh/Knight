// a CISA name belongs to a program when the vendor is the same and the product
// holds this text, ignoring capitals, as the API's list filters match
export interface Search {
  vendor: string;
  product: string;
}

export interface SoftwareMapEntry {
  id: string;
  label: string;
  searches: Search[];
  // built on Chromium, so the flaws in Chrome's engine reach it too
  chromium?: boolean;
  internetFacing: boolean;
  findVersion?: string;
  howToUpdate: string;
  note?: string;
}

// Chrome's engine; a browser built on it gets these names without a version,
// because its version numbers aren't Chrome's
export const CHROMIUM: Search = { vendor: 'Google', product: 'Chromium' };

// the flaw counts are from the catalogue of 2026.10.23
export const SOFTWARE_MAP: SoftwareMapEntry[] = [
  {
    // 22 names, 71 flaws
    id: 'chrome',
    label: 'Google Chrome',
    searches: [{ vendor: 'Google', product: 'Chrom' }],
    internetFacing: true,
    findVersion: 'Chrome menu > Help > About Google Chrome shows it.',
    howToUpdate:
      'Chrome menu > Help > About Google Chrome. It downloads the update; then press Relaunch.',
  },
  {
    // 3 names, 5 flaws, and Chromium's 16 names, 65 flaws
    id: 'edge',
    label: 'Microsoft Edge',
    searches: [{ vendor: 'Microsoft', product: 'Edge' }],
    chromium: true,
    internetFacing: true,
    findVersion: 'Edge menu > Settings > About Microsoft Edge shows it.',
    howToUpdate:
      'Edge menu > Settings > About Microsoft Edge. It updates itself; then press Restart.',
  },
  {
    id: 'opera',
    label: 'Opera',
    searches: [],
    chromium: true,
    internetFacing: true,
    howToUpdate: 'Opera menu > Update & Recovery > Check for update.',
  },
  {
    id: 'brave',
    label: 'Brave',
    searches: [],
    chromium: true,
    internetFacing: true,
    howToUpdate: 'Brave menu > Help > About Brave. Then press Relaunch.',
  },
  {
    // 3 names, 12 flaws
    id: 'firefox',
    label: 'Mozilla Firefox',
    searches: [{ vendor: 'Mozilla', product: 'Firefox' }],
    internetFacing: true,
    findVersion: 'Firefox menu > Help > About Firefox shows it.',
    howToUpdate:
      'Firefox menu > Help > About Firefox. It downloads the update; then press Restart.',
  },
  {
    // 1 name, 54 flaws
    id: 'safari',
    label: 'Apple Safari',
    searches: [{ vendor: 'Apple', product: 'Multiple Products' }],
    internetFacing: true,
    findVersion: 'Safari menu > About Safari shows it.',
    howToUpdate:
      'Safari updates with macOS: Apple menu > System Settings > General > Software Update.',
    note: "CISA lists most of Safari's flaws under Apple Multiple Products, a name that covers other Apple software too.",
  },
  {
    // 5 names, 201 flaws
    id: 'windows',
    label: 'Microsoft Windows',
    searches: [{ vendor: 'Microsoft', product: 'Win' }],
    internetFacing: false,
    findVersion:
      'Press Windows + R, type winver and press Enter. If it says OS Build 22631.4460, type 10.0.22631.4460.',
    howToUpdate: 'Start > Settings > Windows Update > Check for updates. Restart when it asks.',
  },
  {
    // 5 names, 24 flaws
    id: 'macos',
    label: 'Apple macOS',
    searches: [
      { vendor: 'Apple', product: 'macOS' },
      { vendor: 'Apple', product: 'OS X' },
    ],
    internetFacing: false,
    findVersion: 'Apple menu > About This Mac.',
    howToUpdate: 'Apple menu > System Settings > General > Software Update.',
  },
  {
    // 6 names, 33 flaws
    id: 'ios',
    label: 'Apple iOS or iPadOS',
    searches: [{ vendor: 'Apple', product: 'iOS' }],
    internetFacing: true,
    findVersion: 'Settings > General > About.',
    howToUpdate: 'Settings > General > Software Update.',
  },
  {
    // 6 names, 17 flaws
    id: 'android',
    label: 'Android',
    searches: [{ vendor: 'Android', product: '' }],
    internetFacing: true,
    findVersion: 'Settings > About phone > Android version.',
    howToUpdate: 'Settings > System > Software update (the names differ a little by phone maker).',
  },
  {
    // 1 name, 32 flaws
    id: 'linux',
    label: 'Linux kernel',
    searches: [{ vendor: 'Linux', product: 'Kernel' }],
    internetFacing: false,
    findVersion: 'Run uname -r in a terminal.',
    howToUpdate:
      'Use your system updater, for example: sudo apt update && sudo apt upgrade, then restart.',
  },
];
