import { Brand, detectDevice, fromClientHints, fromUserAgent } from './device';

describe('device', () => {
  // browsers shuffle the list and add a made-up brand, so it can come first
  const edge: Brand[] = [
    { brand: 'Not?A_Brand', version: '99.0.0.0' },
    { brand: 'Chromium', version: '131.0.6778.86' },
    { brand: 'Microsoft Edge', version: '131.0.2903.86' },
  ];

  describe('fromClientHints', () => {
    it('should find the browser by its brand and say which Windows it is', () => {
      expect(fromClientHints('Windows', '15.0.0', edge)).toEqual([
        { id: 'edge', version: '131.0.2903.86' },
        { id: 'windows', version: '', name: 'Windows 11' },
      ]);
    });

    it('should tell the Windows versions apart by their platform version', () => {
      const name = (platformVersion: string) => fromClientHints('Windows', platformVersion, [])[0];

      expect(name('13.0.0').name).toBe('Windows 11');
      expect(name('10.0.0').name).toBe('Windows 10');
      expect(name('1.0.0').name).toBe('Windows 10');
      expect(name('0.3.0').name).toBe('Windows 7, 8 or 8.1');
      expect(name('').name).toBe('Windows');
    });

    it('should take the version of macOS and Android, but not of Linux', () => {
      const chrome = [{ brand: 'Google Chrome', version: '131.0.6778.86' }];

      expect(fromClientHints('macOS', '14.5.0', chrome)).toEqual([
        { id: 'chrome', version: '131.0.6778.86' },
        { id: 'macos', version: '14.5.0' },
      ]);
      expect(fromClientHints('Android', '14.0.0', [])).toEqual([
        { id: 'android', version: '14.0.0' },
      ]);
      expect(fromClientHints('Linux', '6.8.0', [])).toEqual([{ id: 'linux', version: '' }]);
    });

    it('should leave out a browser or system Knight does not know', () => {
      const chromium = [{ brand: 'Chromium', version: '131.0.6778.86' }];

      expect(fromClientHints('Chrome OS', '16093.0.0', chromium)).toEqual([]);
    });
  });

  describe('fromUserAgent', () => {
    it('should read Firefox and its version on Windows', () => {
      const firefox =
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0';

      expect(fromUserAgent(firefox)).toEqual([
        { id: 'firefox', version: '133.0' },
        { id: 'windows', version: '', name: 'Windows' },
      ]);
    });

    it('should read Safari on a Mac without the stuck macOS version', () => {
      const safari =
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';

      expect(fromUserAgent(safari)).toEqual([
        { id: 'safari', version: '18.1' },
        { id: 'macos', version: '' },
      ]);
    });

    it('should find only iOS on an iPhone', () => {
      const iphone =
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';

      expect(fromUserAgent(iphone)).toEqual([{ id: 'ios', version: '17.5' }]);
    });

    it('should find Chromium browsers without their hidden versions', () => {
      const chrome =
        'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
      const edge =
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0';
      const opera =
        'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 OPR/114.0.0.0';

      expect(fromUserAgent(chrome)).toEqual([
        { id: 'chrome', version: '' },
        { id: 'android', version: '' },
      ]);
      expect(fromUserAgent(edge)[0]).toEqual({ id: 'edge', version: '' });
      expect(fromUserAgent(opera)).toEqual([
        { id: 'opera', version: '' },
        { id: 'linux', version: '' },
      ]);
    });

    it('should find nothing in a text it does not know', () => {
      expect(fromUserAgent('curl/8.10.1')).toEqual([]);
    });
  });

  describe('detectDevice', () => {
    const firefox = 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0';

    it('should ask a Chromium browser for its full versions', async () => {
      const getHighEntropyValues = vi.fn().mockResolvedValue({
        platformVersion: '15.0.0',
        fullVersionList: edge,
      });
      const navigator = {
        userAgent: firefox,
        userAgentData: { platform: 'Windows', getHighEntropyValues },
      } as unknown as Navigator;

      expect(await detectDevice(navigator)).toEqual([
        { id: 'edge', version: '131.0.2903.86' },
        { id: 'windows', version: '', name: 'Windows 11' },
      ]);
      expect(getHighEntropyValues).toHaveBeenCalledWith(['platformVersion', 'fullVersionList']);
    });

    it('should read the user-agent text when the full versions are refused', async () => {
      const navigator = {
        userAgent: firefox,
        userAgentData: {
          platform: 'Linux',
          getHighEntropyValues: vi.fn().mockRejectedValue(new Error('NotAllowedError')),
        },
      } as unknown as Navigator;

      expect(await detectDevice(navigator)).toEqual([
        { id: 'firefox', version: '133.0' },
        { id: 'linux', version: '' },
      ]);
    });

    it('should read the user-agent text when the client hints are empty', async () => {
      const navigator = {
        userAgent: firefox,
        userAgentData: {
          platform: '',
          getHighEntropyValues: vi
            .fn()
            .mockResolvedValue({ platformVersion: '', fullVersionList: [] }),
        },
      } as unknown as Navigator;

      expect(await detectDevice(navigator)).toEqual([
        { id: 'firefox', version: '133.0' },
        { id: 'linux', version: '' },
      ]);
    });

    it('should read the user-agent text in a browser without client hints', async () => {
      const navigator = { userAgent: firefox } as Navigator;

      expect(await detectDevice(navigator)).toEqual([
        { id: 'firefox', version: '133.0' },
        { id: 'linux', version: '' },
      ]);
    });
  });
});
