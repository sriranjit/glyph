'use strict';

const fs = require('fs');
const path = require('path');

/**
 * Pure-Node Windows PE icon & version resource patcher using `resedit`.
 * Allows building Windows executables with the exact cursor icon & metadata
 * directly on Linux without requiring Wine.
 */
exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;

  const exePath = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.exe`);
  const altExePath = path.join(context.appOutDir, 'glyphdesk.exe');
  const legacyExePath = path.join(context.appOutDir, 'glyph.exe');
  const targetExe = fs.existsSync(exePath)
    ? exePath
    : fs.existsSync(altExePath)
      ? altExePath
      : fs.existsSync(legacyExePath)
        ? legacyExePath
        : null;
  const icoPath = path.join(context.packager.projectDir, 'build', 'icon.ico');

  if (!targetExe || !fs.existsSync(icoPath)) return;

  try {
    const ResEdit = require('resedit');
    const data = fs.readFileSync(targetExe);
    const exe = ResEdit.NtExecutable.from(data, { ignoreCert: true });
    const res = ResEdit.NtExecutableResource.from(exe);

    // 1. Replace icon group with our cursor icon.ico
    const iconFile = ResEdit.Data.IconFile.from(fs.readFileSync(icoPath));
    ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
      res.entries,
      1,    // Electron's primary icon group ID
      1033, // en-US
      iconFile.icons.map((item) => item.data)
    );

    // 2. Update Windows VersionInfo metadata
    const viList = ResEdit.Resource.VersionInfo.fromEntries(res.entries);
    if (viList.length > 0) {
      const vi = viList[0];
      const ver = String(context.packager.appInfo.version || '1.0.0').split('.').map((n) => parseInt(n, 10) || 0);
      vi.setFileVersion(ver[0] || 1, ver[1] || 0, ver[2] || 0, 0, 1033);
      vi.setProductVersion(ver[0] || 1, ver[1] || 0, ver[2] || 0, 0, 1033);
      vi.setStringValues(
        { lang: 1033, codepage: 1200 },
        {
          ProductName: 'GlyphDesk',
          FileDescription: 'GlyphDesk - Modern Desktop Text, Code, Excel & Draw Workspace',
          CompanyName: 'Sri Ranjit M',
          LegalCopyright: 'Created by Sri Ranjit M © 2026',
          InternalName: 'glyphdesk',
          OriginalFilename: path.basename(targetExe)
        }
      );
      vi.outputToResourceEntries(res.entries);
    }

    res.outputResource(exe);
    const outBuf = Buffer.from(exe.generate());
    fs.writeFileSync(targetExe, outBuf);
    console.log(`  • patched Windows PE icon & metadata: ${path.basename(targetExe)}`);
  } catch (err) {
    console.warn(`  • afterPack resedit warning (non-fatal): ${err.message}`);
  }
};
