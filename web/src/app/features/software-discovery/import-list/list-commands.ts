// one command for each system that writes the installed programs to my_software.txt,
// one Name<TAB>version line each; the user runs it themselves and reads the file first
export interface ListCommand {
  system: string;
  where: string;
  text: string;
}

export const LIST_COMMANDS: ListCommand[] = [
  {
    system: 'Windows',
    where: 'In Windows PowerShell:',
    text: 'Get-ItemProperty HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*, HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*, HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\* | Where-Object DisplayName | ForEach-Object { "$($_.DisplayName)`t$($_.DisplayVersion)" } | Out-File my_software.txt -Encoding utf8',
  },
  {
    system: 'macOS',
    where: 'In Terminal:',
    text: `for a in /Applications/*.app; do printf '%s\\t%s\\n' "$(basename "$a" .app)" "$(defaults read "$a/Contents/Info" CFBundleShortVersionString 2>/dev/null)"; done > my_software.txt`,
  },
  {
    system: 'Linux',
    where: 'In a terminal, on Debian or Ubuntu:',
    text: "dpkg-query -W -f='${Package}\\t${Version}\\n' > my_software.txt",
  },
];
