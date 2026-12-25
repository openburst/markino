/*
 * All the page can ask of the computer, as window.markino (src/lib/desktop/desktop.ts): the folder of its notes and
 * nothing else.
 */
const { contextBridge, ipcRenderer } = require('electron');

const disk = {};
for (const op of ['list', 'read', 'exists', 'write', 'move', 'trash', 'makeFolder', 'renameFolder', 'removeFolder', 'readPicture', 'writePicture', 'readMeta', 'writeMeta']) {
	disk[op] = (...args) => ipcRenderer.invoke('disk', op, args);
}

contextBridge.exposeInMainWorld('markino', {
	...ipcRenderer.sendSync('info'),
	disk,
	chooseFolder: () => ipcRenderer.invoke('choose-folder'),
	start: (options) => ipcRenderer.invoke('start', options),
	showFolder: () => ipcRenderer.invoke('show-folder'),
	changeFolder: () => ipcRenderer.invoke('change-folder'),
	demoTaken: () => ipcRenderer.invoke('demo-taken'),
	onDiskChange(changed) {
		const listener = () => changed();
		ipcRenderer.on('disk-changed', listener);
		return () => ipcRenderer.off('disk-changed', listener);
	},
	/** [save] is waited for before the window closes. */
	onClosing(save) {
		ipcRenderer.send('saves-on-closing');
		ipcRenderer.on('closing', async () => {
			try {
				await save();
			} finally {
				ipcRenderer.send('saved');
			}
		});
	}
});
