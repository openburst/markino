/*
 * Markino on the computer: the same app as the web one (build/), in a window, with the notes saved as files in a folder
 * the user chooses. The page is served from "app://markino"; each folder has a database of its own (a session), made
 * from its files.
 */
import { app, BrowserWindow, dialog, ipcMain, Menu, protocol, session, shell } from 'electron';
import { createHash } from 'node:crypto';
import { readFileSync, watch } from 'node:fs';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MARKER, vaultDisk } from './disk.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const pages = join(here, '..', 'build');
const ORIGIN = 'app://markino';
const TYPES = {
	'.html': 'text/html; charset=utf-8',
	'.js': 'text/javascript; charset=utf-8',
	'.css': 'text/css; charset=utf-8',
	'.json': 'application/json',
	'.webmanifest': 'application/manifest+json',
	'.wasm': 'application/wasm',
	'.png': 'image/png',
	'.svg': 'image/svg+xml',
	'.ico': 'image/x-icon',
	'.woff2': 'font/woff2'
};
/** How long a window waits to be saved before it closes anyway: what isn't saved is in the page's journal. */
const SAVE_WAIT_MS = 4000;

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } }]);

/** { folder, demo }: kept in the app's own data. */
let config = { folder: null, demo: false };
const configFile = () => join(app.getPath('userData'), 'desktop.json');
const saveConfig = () => writeFile(configFile(), JSON.stringify(config, null, '\t'));

let disk = null;
let watcher = null;
let soon = null;
/** The folders the user chose in a dialog: the only ones the page can ask for. */
const chosen = new Set();
const served = new WeakSet();
/** The windows whose page saves before closing. */
const saving = new WeakSet();

async function page(request) {
	const path = decodeURIComponent(new URL(request.url).pathname);
	let file = join(pages, path);
	try {
		if (!file.startsWith(pages + sep) || !(await stat(file)).isFile()) throw new Error('a page of the app');
	} catch {
		file = join(pages, 'index.html');
	}
	return new Response(await readFile(file), { headers: { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' } });
}

function sessionOf(folder) {
	const name = folder ? `vault-${createHash('sha256').update(folder).digest('hex').slice(0, 16)}` : 'welcome';
	const s = session.fromPartition(`persist:${name}`);
	if (!served.has(s)) {
		served.add(s);
		s.protocol.handle('app', page);
		s.setPermissionRequestHandler((_contents, permission, done) => done(permission === 'clipboard-sanitized-write'));
	}
	return s;
}

const windowOptions = () => ({
	width: 1240,
	height: 840,
	minWidth: 480,
	minHeight: 420,
	title: 'Markino',
	icon: join(pages, 'icons', 'icon-512.png'),
	backgroundColor: '#2A2A33',
	webPreferences: { preload: join(here, 'preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: true }
});

function openWindow() {
	const options = windowOptions();
	const window = new BrowserWindow({ ...options, webPreferences: { ...options.webPreferences, session: sessionOf(config.folder) } });
	void window.loadURL(`${ORIGIN}/`);
	return window;
}

/** Each window: links open in the computer's browser, and it closes once its page has saved. */
app.on('web-contents-created', (_event, contents) => {
	const outside = (url) => {
		if (/^(https?|mailto):/i.test(url)) void shell.openExternal(url);
	};
	contents.setWindowOpenHandler(({ url }) => {
		if (url.startsWith(`${ORIGIN}/`)) return { action: 'allow', overrideBrowserWindowOptions: windowOptions() };
		outside(url);
		return { action: 'deny' };
	});
	contents.on('will-navigate', (event, url) => {
		if (url.startsWith(`${ORIGIN}/`)) return;
		event.preventDefault();
		outside(url);
	});
});

app.on('browser-window-created', (_event, window) => {
	window.setMenuBarVisibility(false);
	let saved = false;
	window.on('close', (event) => {
		const contents = window.webContents;
		if (saved || !saving.has(contents)) return;
		event.preventDefault();
		const close = () => {
			if (saved) return;
			saved = true;
			clearTimeout(timer);
			ipcMain.off('saved', done);
			if (!window.isDestroyed()) window.close();
		};
		const done = (e) => e.sender === contents && close();
		const timer = setTimeout(close, SAVE_WAIT_MS);
		ipcMain.on('saved', done);
		contents.send('closing');
	});
});

/** The folder shown from now on: watched, so that what other apps write comes in. */
function useFolder(folder) {
	watcher?.close();
	watcher = null;
	disk = folder ? vaultDisk(folder, (file) => shell.trashItem(file)) : null;
	if (!folder) return;
	try {
		watcher = watch(folder, { recursive: true }, (_type, name) => {
			if (name?.startsWith('.')) return;
			clearTimeout(soon);
			soon = setTimeout(() => {
				for (const w of BrowserWindow.getAllWindows()) w.webContents.send('disk-changed');
			}, 250);
		});
		// gone, or too many folders to watch: the page looks now and then anyway
		watcher.on('error', (e) => console.error('Markino: the folder is not watched', e));
	} catch (e) {
		console.error('Markino: the folder is not watched', e);
	}
}

function metaOf(folder) {
	try {
		return JSON.parse(readFileSync(join(folder, ...MARKER), 'utf8'));
	} catch {
		return null;
	}
}

/** Makes [folder] one of Markino's, if it isn't, with [name] as its space's. */
async function mark(folder, name) {
	const file = join(folder, ...MARKER);
	await mkdir(dirname(file), { recursive: true });
	await writeFile(file, JSON.stringify({ space: name, icons: {} }, null, '\t') + '\n', { flag: 'wx' }).catch((e) => {
		if (e.code !== 'EEXIST') throw e;
	});
}

/** The windows, again, on the folder of [config]. */
async function reopen() {
	await saveConfig();
	const old = BrowserWindow.getAllWindows();
	useFolder(config.folder);
	openWindow();
	for (const w of old) w.destroy();
}

async function choose(window) {
	const r = await dialog.showOpenDialog(window, {
		title: 'A folder for your notes',
		defaultPath: config.folder ?? app.getPath('documents'),
		properties: ['openDirectory', 'createDirectory']
	});
	const folder = r.canceled ? null : r.filePaths[0];
	if (folder) chosen.add(folder);
	return folder;
}

/** Only the app's own pages, on the folder shown, are answered. */
const trusted = (event) => !!event.senderFrame?.url.startsWith(`${ORIGIN}/`) && event.sender.session === sessionOf(config.folder);
const handle = (channel, f) =>
	ipcMain.handle(channel, (event, ...args) => {
		if (!trusted(event)) throw new Error('Not from Markino');
		return f(event, ...args);
	});

ipcMain.on('info', (event) => {
	const folder = trusted(event) ? config.folder : null;
	event.returnValue = {
		folder,
		name: folder ? metaOf(folder)?.space || basename(folder) : null,
		demo: config.demo,
		base: join(app.getPath('documents'), 'Markino')
	};
});
ipcMain.on('saves-on-closing', (event) => saving.add(event.sender));

handle('disk', (_event, op, args) => {
	if (!disk || !Object.hasOwn(disk, op)) throw new Error('No folder');
	return disk[op](...args);
});
handle('choose-folder', (event) => choose(BrowserWindow.fromWebContents(event.sender)));
handle('start', async (_event, { name, folder, demo }) => {
	const own = String(name).trim();
	if (!own) throw new Error('A space needs a name');
	if (folder !== null && !chosen.has(folder)) throw new Error('Choose the folder first');
	const to = folder ?? join(app.getPath('documents'), 'Markino', own.replace(/[\\/:*?"<>|]+/g, ' ').replace(/^\.+/, '').trim() || 'Notes');
	await mark(to, own);
	config = { folder: to, demo: !!demo };
	await reopen();
});
handle('show-folder', () => config.folder && shell.openPath(config.folder));
handle('change-folder', async (event) => {
	const folder = await choose(BrowserWindow.fromWebContents(event.sender));
	if (!folder) return;
	await mark(folder, basename(folder));
	config = { folder, demo: false };
	await reopen();
});
handle('demo-taken', () => {
	config.demo = false;
	return saveConfig();
});

// one Markino at a time: two would write in the same folder
if (!app.requestSingleInstanceLock()) app.quit();
else {
	app.on('second-instance', () => {
		const [window] = BrowserWindow.getAllWindows();
		if (window?.isMinimized()) window.restore();
		window?.focus();
	});
	app.on('window-all-closed', () => app.quit());
	app.whenReady().then(async () => {
		try {
			config = { ...config, ...JSON.parse(await readFile(configFile(), 'utf8')) };
		} catch {
			// the first start
		}
		// its shortcuts (copy, zoom, full screen); the bar itself stays out of sight, and Alt is the app's
		Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: 'editMenu' }, { role: 'viewMenu' }, { role: 'windowMenu' }]));
		useFolder(config.folder);
		openWindow();
	});
}
