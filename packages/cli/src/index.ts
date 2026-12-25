#!/usr/bin/env node

import fs from 'fs';
import path from 'path';
import axios from 'axios';
import ora from 'ora';

const API_URL = (process.env.SERVX_API_URL || 'https://servx-ofak.onrender.com').replace(/\/+$/, '');
const SITE = 'https://servx.vercel.app';
const VERSION = '1.0.1';
// The first request may have to wait for the server to start
axios.defaults.timeout = 60_000;

const args = process.argv.slice(2);
const command = args[0];

// Support both `init <pin>` and `init --key=<pin>`
let pin = '';
if (args[1] && !args[1].startsWith('--')) {
    pin = args[1];
} else {
    const keyArg = args.find(a => a.startsWith('--key='));
    if (keyArg) pin = keyArg.split('=')[1];
}

const colors = {
    reset: "\x1b[0m",
    green: "\x1b[32m",
    blue: "\x1b[34m",
    yellow: "\x1b[33m",
    red: "\x1b[31m",
    cyan: "\x1b[36m",
    bold: "\x1b[1m",
};

function logInfo(msg: string) {
    console.log(`${colors.cyan}ℹ${colors.reset} ${msg}`);
}

function logError(msg: string) {
    console.error(`${colors.red}✖${colors.reset} ${msg}`);
}

if (command !== 'init') {
    console.log(`
${colors.blue}${colors.bold}ServX Command Line Interface${colors.reset}

Usage:
  npx ${SITE}/sdk/servx-cli-${VERSION}.tgz init --key=<SERVX_PIN>
`);
    process.exit(1);
}

if (!pin) {
    logError('Missing required --key=<SERVX_PIN> parameter.');
    console.log(`Copy the full command from Operations in the ServX console.`);
    process.exit(1);
}


interface App {
    name: string;
    react: string;
    framework: 'next' | 'vite' | 'other';
}

/** The React SDK only works in a React app, so this is the test that matters. */
function readApp(): App {
    const file = path.join(process.cwd(), 'package.json');
    if (!fs.existsSync(file)) throw new Error('There is no package.json here. Run the command in the folder of your React app.');
    const pkg = JSON.parse(fs.readFileSync(file, 'utf-8'));
    const packages = { ...pkg.peerDependencies, ...pkg.devDependencies, ...pkg.dependencies };
    if (!packages.react) throw new Error('This package.json does not use React, which the maintenance screen needs. Run the command in the folder of your React app.');
    return {
        name: String(pkg.name || 'unknown-project'),
        react: String(packages.react),
        framework: packages.next ? 'next' : packages.vite ? 'vite' : 'other',
    };
}

/** Writes the variable, over an older PIN if there is one: an app with a removed PIN never hears its switch. */
function writePin(variable: string): string {
    const name = fs.existsSync(path.join(process.cwd(), '.env.local')) ? '.env.local' : '.env';
    const file = path.join(process.cwd(), name);
    const before = fs.existsSync(file) ? fs.readFileSync(file, 'utf-8') : '';
    const line = `${variable}=${pin}`;
    const existing = new RegExp(`^[ \\t]*${variable}[ \\t]*=.*$`, 'gm');

    if (existing.test(before)) {
        const after = before.replace(existing, line);
        if (after === before) return `${name} already has this PIN.`;
        fs.writeFileSync(file, after);
        return `Replaced the older PIN in ${name}.`;
    }
    const gap = before && !before.endsWith('\n') ? '\n' : '';
    fs.appendFileSync(file, `${gap}\n# ServX maintenance switch\n${line}\n`);
    return `Added ${variable} to ${name}.`;
}

const reason = (err: any) => err.response?.data?.message || err.message;

async function test<T>(title: string, passed: string, work: () => Promise<T>): Promise<T> {
    const spinner = ora(title).start();
    try {
        const result = await work();
        spinner.succeed(passed);
        return result;
    } catch (err: any) {
        spinner.fail(`${title} ${reason(err)}`);
        process.exit(1);
    }
}

async function performHandshake() {
    console.log(`\n${colors.bold}Connecting this app to its ServX maintenance switch${colors.reset}\n`);

    await test('Test 1: Checking the PIN.', 'Test 1 passed: ServX knows this PIN.', () =>
        axios.post(`${API_URL}/api/verify/auth`, { pin }));

    const app = await test('Test 2: Reading your app.', 'Test 2 passed: this is a React app.', async () => {
        const found = readApp();
        await axios.post(`${API_URL}/api/verify/env`, { pin, frameworkData: { ...found, nodeVersion: process.version } });
        return found;
    });

    await test('Test 3: Testing the connection your app will use.', 'Test 3 passed: the switch can be read from here.', async () => {
        // The very address the React SDK asks
        const status = await axios.get(`${API_URL}/api/repositories/sdk/${encodeURIComponent(pin)}/status`);
        if (typeof status.data?.isMaintenance !== 'boolean') throw new Error('ServX did not answer as expected.');
        // The server closes this stream after 3 seconds
        const response = await axios.get(`${API_URL}/api/verify/stream?pin=${encodeURIComponent(pin)}`);
        if (!String(response.data).includes('VERIFIED')) throw new Error('ServX did not confirm the connection. Run the command again.');
    });

    // Only variables with these names reach the browser
    const variable = { next: 'NEXT_PUBLIC_SERVX_PIN', vite: 'VITE_SERVX_PIN', other: '' }[app.framework];
    const key = { next: `{process.env.${variable}}`, vite: `{import.meta.env.${variable}}`, other: `"${pin}"` }[app.framework];
    if (variable) console.log(`\n${colors.green}✔${colors.reset} ${writePin(variable)}`);

    const steps = [
        `Install the React SDK:\n   ${colors.yellow}npm install ${SITE}/sdk/servx-react-${VERSION}.tgz${colors.reset}`,
        `Wrap your app, for example in ${app.framework === 'next' ? 'app/layout.tsx' : 'main.tsx'}:

   ${colors.cyan}import { ServXProvider } from '@servx/react';

   <ServXProvider projectKey=${key}>
     {/* your app */}
   </ServXProvider>${colors.reset}`,
        ...(variable
            ? [`Add ${colors.yellow}${variable}=${pin}${colors.reset} to the environment variables of your host
   (Vercel, Netlify, Render …), then deploy. Without it the live site does not hear the switch.
   The PIN is not a secret: it can only read the switch.`]
            : []),
        'Open the live site once. Global Operations then lists it under "Sites that listen".',
    ];
    console.log(`\n${colors.bold}Next steps${colors.reset}`);
    steps.forEach((step, i) => console.log(`${i + 1}. ${step}\n`));
}

performHandshake();
