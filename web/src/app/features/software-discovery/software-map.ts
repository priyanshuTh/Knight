// a CISA name belongs to a program when the vendor is the same and the product
// holds this text, ignoring capitals, as the API's list filters match
export interface Search {
  vendor: string;
  product: string;
}

export interface SoftwareMapEntry {
  id: string;
  label: string;
  // whole words that find it in an imported list
  keywords: string[];
  // whole words that mean another program with the same start, such as .NET's
  // Microsoft Windows Desktop Runtime
  notKeywords?: string[];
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
    keywords: ['google chrome', 'chrome'],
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
    keywords: ['microsoft edge'],
    notKeywords: ['update'],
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
    keywords: ['opera'],
    searches: [],
    chromium: true,
    internetFacing: true,
    howToUpdate: 'Opera menu > Update & Recovery > Check for update.',
  },
  {
    id: 'brave',
    label: 'Brave',
    keywords: ['brave'],
    searches: [],
    chromium: true,
    internetFacing: true,
    howToUpdate: 'Brave menu > Help > About Brave. Then press Relaunch.',
  },
  {
    // 3 names, 12 flaws
    id: 'firefox',
    label: 'Mozilla Firefox',
    keywords: ['firefox'],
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
    keywords: ['safari'],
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
    keywords: ['microsoft windows'],
    notKeywords: ['runtime', 'targeting pack'],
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
    keywords: ['macos', 'mac os x'],
    searches: [
      { vendor: 'Apple', product: 'macOS' },
      { vendor: 'Apple', product: 'OS X' },
    ],
    internetFacing: false,
    findVersion: 'Apple menu > About This Mac.',
    howToUpdate: 'Apple menu > System Settings > General > Software Update.',
  },
  {
    // 6 names, 33 flaws; a phone is found on the phone itself, and the
    // keyword ios would also find Cisco IOS in a list
    id: 'ios',
    label: 'Apple iOS or iPadOS',
    keywords: [],
    searches: [{ vendor: 'Apple', product: 'iOS' }],
    internetFacing: true,
    findVersion: 'Settings > General > About.',
    howToUpdate: 'Settings > General > Software Update.',
  },
  {
    // 6 names, 17 flaws; the keyword android would also find Android Studio
    id: 'android',
    label: 'Android',
    keywords: [],
    searches: [{ vendor: 'Android', product: '' }],
    internetFacing: true,
    findVersion: 'Settings > About phone > Android version.',
    howToUpdate: 'Settings > System > Software update (the names differ a little by phone maker).',
  },
  {
    // 1 name, 32 flaws
    id: 'linux',
    label: 'Linux kernel',
    keywords: ['linux kernel'],
    searches: [{ vendor: 'Linux', product: 'Kernel' }],
    internetFacing: false,
    findVersion: 'Run uname -r in a terminal.',
    howToUpdate:
      'Use your system updater, for example: sudo apt update && sudo apt upgrade, then restart.',
  },
  // only found in an imported list
  {
    // 8 names, 42 flaws
    id: 'office',
    label: 'Microsoft Office',
    keywords: ['microsoft office', 'microsoft 365', 'word', 'excel', 'powerpoint', 'outlook'],
    searches: ['Office', 'Word', 'Excel', 'PowerPoint', 'Outlook'].map((product) => ({
      vendor: 'Microsoft',
      product,
    })),
    internetFacing: false,
    howToUpdate: 'Open Word > File > Account > Update Options > Update Now.',
  },
  {
    // 5 names, 24 flaws
    id: 'acrobat',
    label: 'Adobe Acrobat and Reader',
    keywords: ['acrobat', 'adobe reader'],
    searches: [
      { vendor: 'Adobe', product: 'Acrobat' },
      { vendor: 'Adobe', product: 'Reader' },
    ],
    internetFacing: false,
    howToUpdate: 'Open Acrobat or Reader > Help > Check for Updates.',
  },
  {
    // 2 names, 5 flaws
    id: 'winrar',
    label: 'WinRAR',
    keywords: ['winrar'],
    searches: [{ vendor: 'RARLAB', product: 'RAR' }],
    internetFacing: false,
    howToUpdate:
      "WinRAR doesn't update itself: download the latest version from win-rar.com and install it over the old one.",
  },
  {
    // 1 name, 1 flaw
    id: '7zip',
    label: '7-Zip',
    keywords: ['7-zip'],
    searches: [{ vendor: '7-Zip', product: '7-Zip' }],
    internetFacing: false,
    howToUpdate:
      "7-Zip doesn't update itself: download the latest version from 7-zip.org and install it.",
  },
  {
    // 4 names, 13 flaws
    id: 'java',
    label: 'Oracle Java',
    keywords: ['java'],
    notKeywords: ['updater'],
    searches: [{ vendor: 'Oracle', product: 'Java' }],
    internetFacing: false,
    howToUpdate:
      'Install the latest Java from java.com or oracle.com, then remove the old versions.',
  },
  {
    // 1 name, 1 flaw
    id: 'notepadpp',
    label: 'Notepad++',
    keywords: ['notepad++'],
    searches: [{ vendor: 'Notepad++', product: 'Notepad++' }],
    internetFacing: false,
    howToUpdate: 'Notepad++ menu ? > Update Notepad++.',
  },
];
