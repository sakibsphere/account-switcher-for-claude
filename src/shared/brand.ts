/**
 * Product naming in one place. "for Claude" describes what the tool works with;
 * the app is unofficial and not made by Anthropic, so "Claude" is never the
 * leading word of its name.
 */
export const PRODUCT_NAME = 'Account Switcher for Claude';
export const SHORT_NAME = 'Account Switcher';
/** Must match `appId` in electron-builder.config.cjs. */
export const APP_ID = 'dev.accountswitcher.claude';
/** Windows profiles live in %USERPROFILE%\<this>\profiles (see profilesRootFor). */
export const PROFILES_DIR_NAME = '.account-switcher';

/** Who made it. */
export const AUTHOR_NAME = 'Nazrul Huda Sakib';
export const BRAND_NAME = "Sakib's Sphere";
