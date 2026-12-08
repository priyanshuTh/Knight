import { CatalogueName } from './catalogue-names';
import {
  cleanName,
  decodeText,
  mapEntryForProgram,
  parseFile,
  parsePackageJson,
  parsePlainList,
  parseRequirements,
  possibleMatches,
} from './program-names';

describe('program names', () => {
  it('should read UTF-8, and the UTF-16 that PowerShell writes', () => {
    const utf8 = new TextEncoder().encode('\uFEFFGoogle Chrome\t131.0.6778.86');
    const text = 'Notepad++\t8.6.4';
    const utf16 = new Uint8Array(2 + text.length * 2);
    utf16.set([0xff, 0xfe]);
    [...text].forEach((char, i) => utf16.set([char.charCodeAt(0), 0], 2 + i * 2));

    expect(decodeText(utf8.buffer)).toBe('Google Chrome\t131.0.6778.86');
    expect(decodeText(utf16.buffer)).toBe('Notepad++\t8.6.4');
  });

  it('should clean what install lists add to a name', () => {
    expect(cleanName('Notepad++ (64-bit x64)')).toBe('Notepad++');
    expect(cleanName('7-Zip 23.01 (x64)')).toBe('7-Zip');
    expect(cleanName('Microsoft Visual C++ 2015-2022 Redistributable (x64) -')).toBe(
      'Microsoft Visual C++ 2015-2022 Redistributable',
    );
  });

  it('should read a plain list in each of its forms', () => {
    const text = [
      '# made on my laptop',
      'Google Chrome\t131.0.6778.86',
      'Windows SDK AddOn, Desktop Apps\t10.1.0.0',
      'WinRAR 6.24 (64-bit), 6.24.0',
      'Java 8 Update 401',
      'Mozilla Firefox 133.0',
      '',
      'VLC media player',
    ].join('\r\n');

    expect(parsePlainList(text)).toEqual([
      { name: 'Google Chrome', version: '131.0.6778.86' },
      { name: 'Windows SDK AddOn, Desktop Apps', version: '10.1.0.0' },
      { name: 'WinRAR', version: '6.24.0' },
      { name: 'Java 8 Update', version: '401' },
      { name: 'Mozilla Firefox', version: '133.0' },
      { name: 'VLC media player', version: '' },
    ]);
  });

  it('should read the packages in a package.json', () => {
    const json = JSON.stringify({
      dependencies: { '@angular/core': '^22.3.0', rxjs: '~7.8.2' },
      devDependencies: { prettier: 'latest' },
    });

    expect(parsePackageJson(json)).toEqual([
      { name: '@angular/core', version: '22.3.0' },
      { name: 'rxjs', version: '7.8.2' },
      { name: 'prettier', version: '' },
    ]);
    expect(() => parsePackageJson('{ not json')).toThrow();
  });

  it('should read the packages in a requirements.txt', () => {
    const text = [
      '-r base.txt',
      'Flask==3.1.2  # the web framework',
      'pymongo[srv]>=4.10',
      'bcrypt',
      'tomli; python_version < "3.11"',
    ].join('\n');

    expect(parseRequirements(text)).toEqual([
      { name: 'Flask', version: '3.1.2' },
      { name: 'pymongo', version: '4.10' },
      { name: 'bcrypt', version: '' },
      { name: 'tomli', version: '' },
    ]);
  });

  it('should choose how to read a file by its name', () => {
    expect(parseFile('my_software.txt', 'Google Chrome\t131.0.6778.86')).toEqual([
      { name: 'Google Chrome', version: '131.0.6778.86' },
    ]);
    expect(parseFile('requirements-dev.txt', 'pytest==8.4.1')).toEqual([
      { name: 'pytest', version: '8.4.1' },
    ]);
    expect(parseFile('web/package.json', '{"dependencies": {"vite": "7.1.0"}}')).toEqual([
      { name: 'vite', version: '7.1.0' },
    ]);
  });

  it('should find a program it knows by whole words only', () => {
    expect(mapEntryForProgram('Google Chrome')?.id).toBe('chrome');
    expect(mapEntryForProgram('Microsoft Word 2019')?.id).toBe('office');
    expect(mapEntryForProgram('Notepad++ (64-bit x64)')?.id).toBe('notepadpp');
    expect(mapEntryForProgram('Java(TM) SE Development Kit 21.0.2')?.id).toBe('java');
    expect(mapEntryForProgram('WordPress')).toBeUndefined();
    expect(mapEntryForProgram('JavaScript Tools')).toBeUndefined();
  });

  it("should not take a program's helpers for the program", () => {
    expect(mapEntryForProgram('Microsoft Windows')?.id).toBe('windows');
    expect(mapEntryForProgram('Microsoft Windows Desktop Runtime - 8.0.11 (x64)')).toBeUndefined();
    expect(
      mapEntryForProgram('Microsoft Windows Desktop Targeting Pack - 8.0.0 (x64)'),
    ).toBeUndefined();
    expect(mapEntryForProgram('Microsoft Edge Update')).toBeUndefined();
    expect(mapEntryForProgram('Java Auto Updater')).toBeUndefined();
    expect(mapEntryForProgram('Java 8 Update 401')?.id).toBe('java');
  });

  it('should leave phones to the phone itself', () => {
    expect(mapEntryForProgram('Cisco IOS')).toBeUndefined();
    expect(mapEntryForProgram('Android Studio')).toBeUndefined();
  });

  describe('possibleMatches', () => {
    const names: CatalogueName[] = [
      { vendor: 'Apache', product: 'Tomcat', flaws: 6 },
      { vendor: 'Apple', product: 'iOS', flaws: 8 },
      { vendor: 'Cisco', product: 'IOS', flaws: 2 },
      { vendor: 'Git', product: 'Git', flaws: 1 },
      { vendor: 'Kentico', product: 'Xperience', flaws: 1 },
      { vendor: 'Linux', product: 'Kernel', flaws: 32 },
      { vendor: 'Microsoft', product: 'Exchange Server', flaws: 15 },
      { vendor: 'Microsoft', product: 'Windows', flaws: 173 },
      { vendor: 'OpenSSL', product: 'OpenSSL', flaws: 1 },
      { vendor: 'Oracle', product: 'VirtualBox', flaws: 1 },
      { vendor: 'RARLAB', product: 'UnRAR', flaws: 1 },
      { vendor: 'Sangoma', product: 'FreePBX ', flaws: 1 },
    ];
    const products = (name: string) =>
      possibleMatches(name, names).map((match) => `${match.vendor} ${match.product}`);

    it('should offer names that are the same, or inside the name', () => {
      expect(products('OpenSSL 3.0.2')).toEqual(['OpenSSL OpenSSL']);
      expect(products('Apache Tomcat 9.0.80')).toEqual(['Apache Tomcat']);
      expect(products('git')).toEqual(['Git Git']);
      expect(products('Microsoft Exchange Server 2019 CU14')).toEqual([
        'Microsoft Exchange Server',
      ]);
    });

    it('should only count a short product name next to its vendor', () => {
      expect(products('RARLAB UnRAR 6.0')).toEqual(['RARLAB UnRAR']);
      expect(products('Bunrar Tool')).toEqual([]);
      expect(products('Digital Photo Professional')).toEqual([]);
    });

    it('should need the vendor next to a product name under 10 letters', () => {
      expect(products('Microsoft Windows SDK')).toEqual(['Microsoft Windows']);
      expect(products('Windows Driver Package - Intel Net')).toEqual([]);
      expect(products('NVIDIA GeForce Experience')).toEqual([]);
      expect(products('VirtualBox Guest Additions')).toEqual(['Oracle VirtualBox']);
    });

    it('should find a long name inside a product, but not a short one', () => {
      expect(products('Exchange')).toEqual(['Microsoft Exchange Server']);
      expect(products('Open')).toEqual([]);
    });

    it('should offer every name an unclear word could be', () => {
      expect(products('iOS 17.5')).toEqual(['Apple iOS', 'Cisco IOS']);
    });

    it('should not match on a general word or a name with a stray space', () => {
      expect(products('Windows Kernel Debugger')).toEqual([]);
      expect(products('FreePBX')).toEqual([]);
      expect(products('VLC media player')).toEqual([]);
    });
  });
});
