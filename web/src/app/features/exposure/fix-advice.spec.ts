import { compareVersions, fixInfo, vendorLink, versionHint } from './fix-advice';

describe('fix advice', () => {
  it('should compare versions number by number', () => {
    expect(compareVersions('131.0.6778.86', '128.0.6613.84')).toBeGreaterThan(0);
    expect(compareVersions('131.0.9', '131.0.10')).toBeLessThan(0);
    expect(compareVersions('2.17.1', '2.17.1')).toBe(0);
    expect(compareVersions('10.0', '10.0.0')).toBe(0);
    expect(compareVersions('v2.1', '2.0.9')).toBeGreaterThan(0);
  });

  it('should name the one fixed version a record gives', () => {
    // Chrome's records write the fixed version at both ends
    const chrome = [
      { vendor: 'Google', product: 'Chrome', versions: ['128.0.6613.84 to before 128.0.6613.84'] },
    ];

    expect(fixInfo(chrome)).toEqual({
      text: 'Fixed in 128.0.6613.84.',
      fixedIn: '128.0.6613.84',
      seePage: false,
    });
    const ios = [
      { vendor: 'Apple', product: 'iOS', versions: ['unspecified to before iOS 12.1.4'] },
    ];
    expect(fixInfo(ios).text).toBe('Fixed in iOS 12.1.4.');
    // Microsoft lists Server Core as a product of its own, with the same fix
    const server = [
      {
        vendor: 'Microsoft',
        product: 'Windows Server 2019',
        versions: ['10.0.17763.0 to before 10.0.17763.4737'],
      },
      {
        vendor: 'Microsoft',
        product: 'Windows Server 2019 (Server Core installation)',
        versions: ['10.0.17763.0 to before 10.0.17763.4737'],
      },
    ];
    expect(fixInfo(server).text).toBe('Fixed in 10.0.17763.4737.');
  });

  it("should leave several fixed versions to the flaw's page", () => {
    const windows = [
      {
        vendor: 'Microsoft',
        product: 'Windows 10 Version 22H2',
        versions: ['10.0.19045.0 to before 10.0.19045.3324'],
      },
      {
        vendor: 'Microsoft',
        product: 'Windows 11 version 22H2',
        versions: ['10.0.22621.0 to before 10.0.22621.2134'],
      },
    ];

    expect(fixInfo(windows)).toEqual({
      text: 'The fixed version depends on the line of the product.',
      seePage: true,
    });
    expect(
      fixInfo([{ vendor: 'Ivanti', product: 'EPMM', versions: ['11.0 to 11.10', '12.0 to 12.1'] }])
        .seePage,
    ).toBe(true);
  });

  it('should say how far the flaw goes when no fixed version is given', () => {
    const ivanti = [{ vendor: 'Ivanti', product: 'Connect Secure', versions: ['9.0 to 9.1R18'] }];

    expect(fixInfo(ivanti)).toEqual({
      text: 'Affected up to 9.1R18, so you need a later version.',
      seePage: false,
    });
  });

  it('should send the member to the vendor when the record gives no fixed version', () => {
    const vendor = "The record doesn't name a fixed version: follow the vendor's advice.";
    const log4j = [
      {
        vendor: 'Apache Software Foundation',
        product: 'Apache Log4j2',
        versions: ['2.0-beta9 to before log4j-core*'],
      },
    ];

    expect(fixInfo(log4j)).toEqual({ text: vendor, seePage: false });
    expect(fixInfo([]).text).toBe(vendor);
    expect(
      fixInfo([{ vendor: 'Cisco', product: 'IOS', versions: ['15.2(4)M', '15.2(4)M1'] }]),
    ).toEqual({ text: vendor, seePage: false });
    // a number glued to letters isn't read: a git commit says nothing to a member, and
    // ColdFusion's CF2021U5 looks the same to Knight
    const commit = '1da177e4c3f4 to before f84eca5817390257cef78013d0112481c503b4a3';
    expect(fixInfo([{ vendor: 'Linux', product: 'Linux', versions: [commit] }]).text).toBe(vendor);
    const coldFusion = ['unspecified to CF2018U15', 'unspecified to CF2021U5'];
    expect(fixInfo([{ vendor: 'Adobe', product: 'ColdFusion', versions: coldFusion }]).text).toBe(
      vendor,
    );
  });

  it("should compare the member's version with the fix", () => {
    expect(versionHint('131.0.6778.86', '128.0.6613.84')).toBe(
      'Your version 131.0.6778.86 is the fixed one or newer, so the fix is probably in it. Check, then mark it as fixed.',
    );
    expect(versionHint('128.0.6613.84', '128.0.6613.84')).toContain('the fixed one or newer');
    expect(versionHint('128.0.6613.50', '128.0.6613.84')).toBe(
      'Your version 128.0.6613.50 is older than the fix, so update to 128.0.6613.84 or later.',
    );
    expect(versionHint(null, '128.0.6613.84')).toBe('');
    expect(versionHint('131.0.6778.86')).toBe('');
    expect(versionHint('2.0.9', 'v2.1')).toContain('older than the fix');
  });

  it('should not compare a fixed version that starts with a name', () => {
    expect(versionHint('6.2', 'Vancouver Patch 6 Hot Fix 2')).toBe('');
    expect(versionHint('12.1.2', 'iOS 12.1.4')).toBe('');
  });

  describe('vendorLink', () => {
    const log4shell = {
      cve_id: 'CVE-2021-44228',
      vendor: 'Apache',
      sources: ['https://nvd.nist.gov/vuln/detail/CVE-2021-44228'],
      references: [
        { url: 'http://www.openwall.com/lists/oss-security/2021/12/10/1', tags: ['mailing-list'] },
        {
          url: 'https://tools.cisco.com/security/center/content/CiscoSecurityAdvisory/cisco-sa-apache-log4j-qRuKNEbd',
          tags: ['vendor-advisory'],
        },
        { url: 'https://logging.apache.org/log4j/2.x/security.html', tags: [] },
      ],
    };

    it("should take CISA's notes first, but not NVD", () => {
      const notes = [
        'https://nvd.nist.gov/vuln/detail/CVE-2024-7971',
        'https://chromereleases.googleblog.com/2024/08/stable-channel-update-for-desktop_21.html',
      ];

      expect(vendorLink({ ...log4shell, sources: notes })).toEqual({
        url: notes[1],
        host: 'chromereleases.googleblog.com',
      });
    });

    it("should then take a reference on the vendor's own site", () => {
      expect(vendorLink(log4shell)).toEqual({
        url: 'https://logging.apache.org/log4j/2.x/security.html',
        host: 'logging.apache.org',
      });
    });

    it('should then take the first reference, and NVD last', () => {
      expect(vendorLink({ ...log4shell, vendor: 'Ivanti' }).host).toBe('www.openwall.com');
      // a short name such as HP is inside too many sites to count
      const hp = [
        { url: 'https://example.com/advisory', tags: [] },
        { url: 'https://www.php.net/ChangeLog-8.php', tags: [] },
      ];
      expect(vendorLink({ ...log4shell, vendor: 'HP', references: hp }).host).toBe('example.com');
      expect(vendorLink({ ...log4shell, references: [] })).toEqual({
        url: 'https://nvd.nist.gov/vuln/detail/CVE-2021-44228',
        host: 'nvd.nist.gov',
      });
    });

    it('should only take web links', () => {
      const odd = {
        ...log4shell,
        sources: ['javascript:alert(1)'],
        references: [
          { url: 'ftp://ftp.apache.org/log4j', tags: [] },
          { url: 'not a link', tags: [] },
        ],
      };

      expect(vendorLink(odd).host).toBe('nvd.nist.gov');
    });
  });
});
