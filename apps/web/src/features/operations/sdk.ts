// Served from public/sdk by this site: the packages are not on npm. `npm run pack:sdk` rebuilds the files;
// raise the version for any change, because the lockfile of an app that installed one pins its contents.
export const SDK_VERSION = '1.0.1';

const file = (name: string) => `${window.location.origin}/sdk/servx-${name}-${SDK_VERSION}.tgz`;

export const SDK_INSTALL = `npm install ${file('react')}`;
export const cliCommand = (pin: string) => `npx ${file('cli')} init --key=${pin}`;
