# List the programs on your computer

A website can't see what is installed on your computer, so this script makes the list for it.
`list_installed_software.py` writes `my_software.txt`, one `Name<TAB>version` line for each
program. Read the file, then import it on Knight's Find my software page, which checks each
program against the catalogue.

    python tools/list_installed_software.py

It needs Python 3.10 or later and nothing else. To write the list somewhere else, give a file
name: `python tools/list_installed_software.py Desktop/my_software.txt`.

## What it reads

| System  | Where the list comes from                                                                                                                                                                      |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Windows | The registry's Uninstall keys, the list behind Settings > Apps: 64-bit and 32-bit programs for every user, then yours. It leaves out parts of Windows and updates, and adds the Windows build. |
| macOS   | Each app in `/Applications` and `~/Applications`, with the version from its `Info.plist`, then the macOS version.                                                                              |
| Linux   | Installed packages from `dpkg-query` (Debian, Ubuntu) or `rpm` (Fedora, Red Hat), then the kernel version.                                                                                     |

## What it never does

- It sends nothing over the network. You read the file and choose what to import.
- It needs no admin rights and asks for no password.
- It changes nothing on the computer apart from writing the one file.

`my_software.txt` lists your own programs, so `.gitignore` keeps it out of git.

## Tests

    python -m unittest discover tools

The `tools` workflow runs the tests and then the script itself on Windows, macOS and Linux.
