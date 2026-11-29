// electron-builder configuration for Account Switcher for Claude.
//
// Windows signing (needed for Smart App Control and to avoid SmartScreen warnings)
// turns on automatically when one of these is configured:
//   - Azure Artifact Signing: AZURE_SIGNING_ENDPOINT, AZURE_SIGNING_ACCOUNT,
//     AZURE_SIGNING_PROFILE, AZURE_SIGNING_PUBLISHER plus AZURE_TENANT_ID,
//     AZURE_CLIENT_ID, AZURE_CLIENT_SECRET for authentication.
//   - A certificate file: WIN_CSC_LINK and WIN_CSC_KEY_PASSWORD. electron-builder reads
//     these for Windows targets; CSC_LINK and CSC_KEY_PASSWORD are kept for macOS only.
// Smart App Control blocks a single unsigned DLL just like an unsigned exe, so when
// signing is on, every .exe and .dll in the app is signed, plus the installer.

const PRODUCT_NAME = 'Account Switcher for Claude';
const ARTIFACT = 'Account-Switcher-for-Claude';

// macOS: with a Developer ID certificate (CSC_LINK plus APPLE_ID, APPLE_APP_SPECIFIC_PASSWORD
// and APPLE_TEAM_ID for notarization) the app is signed, hardened and notarized, and opens
// with a normal double-click. Without one it is ad-hoc signed. That matters: the fuses below
// rewrite the Electron binary, and an unsigned or broken signature makes macOS on Apple
// silicon call the app "damaged" and offer only "Move to Trash". An ad-hoc signed app opens
// after a one-time "Open Anyway" in System Settings > Privacy & Security.
// Mac builds only run on macOS, and CSC_LINK/CSC_NAME are the Mac certificate here (Windows
// uses WIN_CSC_LINK), so a Windows certificate can never switch the Mac build off ad-hoc.
const macDeveloperId = process.platform === 'darwin' && Boolean(process.env.CSC_LINK || process.env.CSC_NAME);

const azure = process.env.AZURE_SIGNING_ENDPOINT
  ? {
      publisherName: process.env.AZURE_SIGNING_PUBLISHER,
      endpoint: process.env.AZURE_SIGNING_ENDPOINT,
      codeSigningAccountName: process.env.AZURE_SIGNING_ACCOUNT,
      certificateProfileName: process.env.AZURE_SIGNING_PROFILE,
    }
  : null;

/** @type {import('electron-builder').Configuration} */
module.exports = {
  appId: 'dev.accountswitcher.claude', // must match APP_ID in src/shared/brand.ts
  productName: PRODUCT_NAME,
  executableName: ARTIFACT,
  copyright: "Copyright (c) 2026 Nazrul Huda Sakib, Sakib's Sphere",
  files: ['dist/**', 'package.json'],
  extraResources: [{ from: 'resources/icons', to: 'icons' }],
  directories: { output: 'release' },
  asar: true,
  // In-app updates read latest*.yml from GitHub Releases (see src/main/updater.ts).
  // Installer names carry no version, so releases/latest/download/<name> always points
  // at the newest build and the website's download links never go stale.
  publish: [{ provider: 'github', owner: 'sakibsphere', repo: 'account-switcher-for-claude', releaseType: 'release' }],
  // Lock down the Electron binary: it cannot be reused as a plain Node.js runtime,
  // ignores NODE_OPTIONS and --inspect, and only runs its own integrity-checked app.asar.
  electronFuses: {
    runAsNode: false,
    enableNodeOptionsEnvironmentVariable: false,
    enableNodeCliInspectArguments: false,
    enableEmbeddedAsarIntegrityValidation: true,
    onlyLoadAppFromAsar: true,
    enableCookieEncryption: true,
    // Re-sign (ad-hoc) after flipping fuses so the binary's signature stays valid on macOS.
    resetAdHocDarwinSignature: !macDeveloperId,
  },

  win: {
    target: [{ target: 'nsis', arch: ['x64'] }],
    icon: 'resources/icons/app.png',
    legalTrademarks: 'Unofficial. Not affiliated with Anthropic. Claude is a trademark of Anthropic.',
    requestedExecutionLevel: 'asInvoker',
    azureSignOptions: azure,
    signExts: ['.dll'],
  },
  nsis: {
    oneClick: false,
    perMachine: false,
    // Per-user only: with no elevation helper packed, an elevated install (say into Program
    // Files) could not be updated, so the installer never offers to elevate.
    allowElevation: false,
    allowToChangeInstallationDirectory: true,
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
    shortcutName: PRODUCT_NAME,
    runAfterFinish: true,
    deleteAppDataOnUninstall: false,
    // Installs and updates are per-user, so the elevation helper (an extra unsigned exe) is not needed.
    packElevateHelper: false,
    license: 'LICENSE',
    include: 'build/installer.nsh',
    // Brand sidebar on the welcome/finish pages instead of the generic default artwork.
    installerSidebar: 'build/installerSidebar.bmp',
    uninstallerSidebar: 'build/uninstallerSidebar.bmp',
    artifactName: `${ARTIFACT}-Setup.\${ext}`,
    uninstallDisplayName: PRODUCT_NAME,
  },

  mac: {
    // One universal build runs natively on Apple silicon and Intel, so there is a single
    // download with a fixed name the website can link to. The zip carries the update feed
    // (latest-mac.yml) the app checks for new versions.
    target: [
      { target: 'dmg', arch: ['universal'] },
      { target: 'zip', arch: ['universal'] },
    ],
    category: 'public.app-category.productivity',
    icon: 'resources/icons/app.png',
    // Mac apps are named like products ("Account Switcher for Claude.app"), not like files;
    // this is also the name macOS shows in Finder, the Dock and its security prompts.
    executableName: PRODUCT_NAME,
    minimumSystemVersion: '12.0',
    // "-" is ad-hoc signing (see macDeveloperId above). Hardened runtime needs a real
    // Team ID: with ad-hoc signing its library validation would refuse Electron's frameworks.
    identity: macDeveloperId ? undefined : '-',
    hardenedRuntime: macDeveloperId,
    artifactName: `${ARTIFACT}-mac.\${ext}`,
  },
  dmg: {
    title: PRODUCT_NAME,
    artifactName: `${ARTIFACT}-mac.\${ext}`,
    // Branded window with the drag arrow, the one-time "Open Anyway" steps and the credit
    // (scripts/render-dmg.cjs). The release workflow makes the Retina .tiff from the PNGs.
    background: 'build/dmg-background.tiff',
    iconSize: 96,
    window: { width: 660, height: 440 },
    contents: [
      { x: 170, y: 190, type: 'file' },
      { x: 490, y: 190, type: 'link', path: '/Applications' },
    ],
  },

  linux: {
    target: ['AppImage', 'deb'],
    category: 'Utility',
    icon: 'resources/icons/app.png',
    maintainer: "Nazrul Huda Sakib (Sakib's Sphere)",
    synopsis: 'Keep several Claude accounts signed in and switch in one click',
    artifactName: `${ARTIFACT}-linux-\${arch}.\${ext}`,
  },
};
