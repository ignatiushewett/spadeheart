// Spadeheart as a desktop app: its own window, no browser around it. No tabs, no address bar, no right-click menu, no shortcuts that
// close or reload the page by accident, and no "press Esc to show your cursor" bubble. It runs the very same files the web version
// does, straight from the folder above this one, so GitHub Pages and `node tools/server.js` carry on exactly as before.
const { app, BrowserWindow, protocol, net, Menu, shell, powerSaveBlocker, ipcMain, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.txt': 'text/plain', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.mp3': 'audio/mpeg' };

// The game is served from app://spadeheart/ rather than file://, so its modules and workers load the way they do on the web, with the two
// headers tools/server.js sends (they let the chunk workers share the city layout instead of each holding a copy).
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);

// One copy at a time. Two windows would share the same saves and trip over each other, so a second launch just brings the first one back.
if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }

// On a laptop with two graphics chips, use the fast one.
app.commandLine.appendSwitch('force_high_performance_gpu');

// The desktop app's own settings, kept beside its saves. V-sync is on unless turned off: with it off the frame rate is not held to the
// screen's refresh rate (the game's own FPS limit still applies). These switches only work before the app starts, hence a restart.
const CONFIG = path.join(app.getPath('userData'), 'spadeheart-desktop.json');
let config = {};
try { config = JSON.parse(fs.readFileSync(CONFIG, 'utf8')) || {}; } catch { config = {}; }
if (config.uncapped === true) {
  app.commandLine.appendSwitch('disable-frame-rate-limit');
  app.commandLine.appendSwitch('disable-gpu-vsync');
}

const keepConfig = () => { try { fs.writeFileSync(CONFIG, JSON.stringify(config)); } catch (err) { console.warn('settings not saved', err && err.message); } };

// --- The window ------------------------------------------------------------------------------------------------------------------------
// Full screen, maximised or a window of a set size, on any monitor, as the game's Display settings ask, and the same again next time.
// Sizes are in the monitor's own pixels, which Windows' scaling (125%, 150%) makes smaller than the units a window is placed in.
function windowDisplay(win) {
  let busy = 0, held = 0, size = win.getContentSize();
  const now = () => screen.getDisplayMatching(win.getBounds());
  const mode = () => (win.isFullScreen() ? 'full' : win.isMaximized() ? 'max' : 'window');
  const state = () => ({
    mode: mode(), at: now().id, uncapped: config.uncapped === true,
    displays: screen.getAllDisplays().map((d, i) => {
      const width = Math.round(d.size.width * d.scaleFactor), height = Math.round(d.size.height * d.scaleFactor);
      return { id: d.id, width, height, name: `${i + 1}: ${d.label || `${width} \u00d7 ${height}`}` };
    }),
  });
  const tell = () => { if (!win.isDestroyed()) win.webContents.send('app:display', state()); };
  const apply = (want) => {
    const d = screen.getAllDisplays().find((s) => s.id === want.at) || now(), area = d.workArea;
    // A window goes where it is told only once it is one: out of full screen first, and on from there when that is done.
    if (win.isFullScreen() && (want.mode !== 'full' || d.id !== now().id)) { win.once('leave-full-screen', () => setImmediate(() => apply(want))); win.setFullScreen(false); return; }
    if (d.id !== now().id || want.mode === 'window') {
      if (win.isMaximized()) win.unmaximize();
      win.setPosition(area.x + 40, area.y + 40);
      const fit = (px, room, usual) => Math.round(Math.min(px ? px / d.scaleFactor : usual, room));
      win.setContentSize(fit(want.width, area.width, Math.min(1600, area.width * .8)), fit(want.height, area.height - 32, Math.min(900, area.height * .8)));
      size = win.getContentSize();
      const [w, h] = win.getSize();
      win.setPosition(Math.round(area.x + (area.width - w) / 2), Math.max(area.y, Math.round(area.y + (area.height - h) / 2)));
    }
    if (want.mode === 'max') win.maximize();
    if (want.mode === 'full') win.setFullScreen(true);
  };
  const set = (want) => {
    config.display = { mode: ['full', 'max', 'window'].includes(want.mode) ? want.mode : 'max', at: want.at, width: +want.width || 0, height: +want.height || 0 };
    keepConfig();
    clearTimeout(busy);
    busy = setTimeout(() => { busy = 0; tell(); }, 700);
    apply(config.display);
  };
  // Changed from the window itself (F11, its corner buttons, moved to another monitor): remembered too, and the settings page is told.
  const changed = () => { if (busy) return; config.display = { ...config.display, mode: mode(), at: now().id }; keepConfig(); tell(); };
  for (const k of ['maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen', 'moved']) win.on(k, () => changed());
  // Its edges cannot be dragged, and a window Windows has snapped to a side goes back to its size: that is the settings' to set, or F11's.
  // (Not `resizable: false`: with that, full screen and maximised come out the wrong size.)
  win.on('will-resize', (e) => e.preventDefault());
  win.on('resize', () => {
    clearTimeout(held);
    held = setTimeout(() => {
      if (busy || win.isDestroyed() || win.isMinimized() || mode() !== 'window') return;
      const [w, h] = win.getContentSize();
      if (Math.abs(w - size[0]) > 2 || Math.abs(h - size[1]) > 2) win.setContentSize(...size);
    }, 200);
  });
  ipcMain.handle('app:display', state);
  ipcMain.on('app:setDisplay', (e, want) => set(want || {}));
  return { start: () => apply(config.display || { mode: 'max' }) };
}

// Steam. Run with --steam (put it in the game's launch options in Steam) and the window is drawn the way Steam's overlay (Shift+Tab) can
// draw on top of. That costs a little, so it stays off otherwise. Steam's own launch variables switch it on too, as a fallback.
const STEAM = process.argv.includes('--steam') || !!(process.env.SteamGameId || +process.env.SteamAppId);
let steamClient = null;
if (STEAM) {
  app.commandLine.appendSwitch('in-process-gpu');
  app.commandLine.appendSwitch('disable-direct-composition');
  // The game also signs in to Steam through steamworks.js, so it shows as Spadeheart and its playtime counts. The App ID comes from Steam
  // itself when the store build is launched from your library (no steam_appid.txt needed, and none should ship in the depot); for a test
  // run outside Steam, put it in desktop/steam_appid.txt. With no ID, or Steam closed, sign-in fails quietly and the game runs as normal.
  // Never fall back to 480 (Steam's test game, Spacewar): that would log the hours against your real account under the wrong game.
  let appId = +process.env.SteamAppId || 0;
  try { appId = appId || +fs.readFileSync(path.join(__dirname, 'steam_appid.txt'), 'utf8').trim() || 0; } catch {}
  let steamworks = null;
  try { steamworks = require('steamworks.js'); } catch (e) { console.warn('Steam: steamworks.js is missing, overlay only.', e && e.message); }
  if (steamworks) {
    // Repaints the window even when the page is still (a menu, say), so the overlay always has a frame to draw on.
    steamworks.electronEnableSteamOverlay();
    // Signs in and runs Steam's callbacks 30 times a second. Given no ID, it asks Steam which game launched it.
    try { steamClient = steamworks.init(appId || undefined); } catch (e) { console.warn('Steam: not signed in, running without it.', e && e.message); }
  }
}

// --- Co-op over Steam ----------------------------------------------------------------------------------------------------------------
// A lobby is how players find each other and how invites travel. Once in one, they talk peer to peer through Steam's relays, so nobody
// has to open a port. The game page reaches all of this through preload.js. The numbers are steamworks.js's enums, written out because
// they are TypeScript const enums and are not there at run time: lobby types (1 friends only, 2 public), send types (0 unreliable,
// 2 reliable) and callbacks (4 lobby data, 5 lobby members, 6 P2P session request, 8 join requested from the friends list or an invite).
const LOBBY_GAME = 'spadeheart-coop';
let lobby = null, gameWin = null;
const sid = (p) => (p && p.steamId64 !== undefined ? p.steamId64.toString() : '');
const toWin = (type, payload) => { if (gameWin && !gameWin.isDestroyed()) gameWin.webContents.send('steam:event', type, payload); };
const lobbyInfo = (l) => ({ id: l.id.toString(), owner: sid(l.getOwner()), members: l.getMembers().map(sid), data: l.getFullData() });
const inLobby = (id) => !!lobby && lobby.getMembers().some((m) => sid(m) === id);

function setupSteamIpc() {
  ipcMain.handle('steam:info', () => {
    if (!steamClient) return { available: false };
    try { return { available: true, id: sid(steamClient.localplayer.getSteamId()), name: steamClient.localplayer.getName() }; } catch (e) { return { available: false, error: e.message }; }
  });
  if (!steamClient) {
    for (const k of ['host', 'setData', 'lobbies', 'join', 'leave', 'invite', 'members']) ipcMain.handle(`steam:${k}`, () => null);
    ipcMain.on('steam:send', () => {});
    return;
  }
  const S = steamClient;
  ipcMain.handle('steam:host', async (e, visibility, max) => {
    if (lobby) { try { lobby.leave(); } catch {} lobby = null; }
    lobby = await S.matchmaking.createLobby(visibility === 'public' ? 2 : 1, Math.max(2, Math.min(4, max || 4)));
    lobby.mergeFullData({ game: LOBBY_GAME, name: S.localplayer.getName() });
    return lobbyInfo(lobby);
  });
  ipcMain.handle('steam:setData', (e, data) => (lobby ? lobby.mergeFullData(data) : false));
  ipcMain.handle('steam:lobbies', async () => {
    const list = await S.matchmaking.getLobbies();
    return list.filter((l) => l.getData('game') === LOBBY_GAME).map((l) => ({ id: l.id.toString(), n: Number(l.getMemberCount()), max: Number(l.getMemberLimit() || 4), data: l.getFullData() }));
  });
  ipcMain.handle('steam:join', async (e, id) => {
    if (lobby) { try { lobby.leave(); } catch {} lobby = null; }
    lobby = await S.matchmaking.joinLobby(BigInt(id));
    return lobbyInfo(lobby);
  });
  ipcMain.handle('steam:leave', () => { if (lobby) { try { lobby.leave(); } catch {} } lobby = null; return true; });
  ipcMain.handle('steam:invite', () => { if (lobby) lobby.openInviteDialog(); return !!lobby; });
  ipcMain.handle('steam:members', () => (lobby ? lobbyInfo(lobby) : null));
  // Small packets that can be lost (where everyone is) go unreliable; anything bigger than one datagram, or that must arrive, reliable.
  ipcMain.on('steam:send', (e, to, data, reliable) => {
    try {
      const buf = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
      S.networking.sendP2PPacket(BigInt(to), reliable || buf.length > 1200 ? 2 : 0, buf);
    } catch (err) { console.warn('Steam: send failed', err && err.message); }
  });
  // Only someone in the same lobby gets a connection.
  S.callback.register(6, ({ remote }) => { if (inLobby(remote.toString())) S.networking.acceptP2PSession(remote); });
  S.callback.register(5, ({ lobby: id }) => { if (lobby && lobby.id === id) toWin('lobby', lobbyInfo(lobby)); });
  S.callback.register(4, ({ lobby: id }) => { if (lobby && lobby.id === id) toWin('lobby', lobbyInfo(lobby)); });
  S.callback.register(8, ({ lobby_steam_id: id }) => toWin('invite', { lobby: id.toString() }));
  // Packets in, as fast as they come.
  setInterval(() => {
    for (let guard = 0; guard < 256; guard++) {
      const size = S.networking.isP2PPacketAvailable();
      if (!size) break;
      const p = S.networking.readP2PPacket(size);
      toWin('packet', { from: sid(p.steamId), data: new Uint8Array(p.data) });
    }
  }, 5);
  app.on('before-quit', () => { if (lobby) { try { lobby.leave(); } catch {} lobby = null; } });
}

// Started from a friend's invite with the game closed: Steam passes the lobby on the command line.
const launchLobby = (() => { const i = process.argv.indexOf('+connect_lobby'); return i >= 0 ? process.argv[i + 1] : null; })();

// Its own name and icon on the taskbar, not Electron's. (icon.ico and icon.png are drawn from the web page's favicon by make-icon.js.)
app.setAppUserModelId('com.spadeheart.game');

app.whenReady().then(() => {
  protocol.handle('app', async (req) => {
    const p = decodeURIComponent(new URL(req.url).pathname);
    const file = path.normalize(path.join(ROOT, p === '/' ? 'index.html' : p));
    if (!file.startsWith(ROOT) || file.includes(`${path.sep}desktop${path.sep}`)) return new Response('Not found', { status: 404 });
    const res = await net.fetch(pathToFileURL(file).toString()).catch(() => null);
    if (!res || !res.ok) return new Response('Not found', { status: 404 });
    return new Response(res.body, {
      status: 200,
      headers: {
        'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream',
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Cross-Origin-Embedder-Policy': 'require-corp',
        'Cache-Control': 'no-store',
      },
    });
  });

  // No menu bar, and with it none of the browser's shortcuts (Ctrl+R, Ctrl+W and the rest).
  Menu.setApplicationMenu(null);
  const win = new BrowserWindow({
    width: 1600, height: 900,
    backgroundColor: '#000000', title: 'Spadeheart', autoHideMenuBar: true, show: false,
    icon: path.join(__dirname, process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    webPreferences: { contextIsolation: true, sandbox: true, backgroundThrottling: false, spellcheck: false, preload: path.join(__dirname, 'preload.js') },
  });
  gameWin = win;
  setupSteamIpc();
  // Quit on the title screen, and Exit to desktop when paused.
  // If anything (the Steam library, say) holds the app open after quitting, it is made to exit, so the console it ran from closes too.
  ipcMain.on('app:quit', () => { app.quit(); setTimeout(() => app.exit(0), 2000).unref(); });
  ipcMain.handle('app:config', () => config);
  ipcMain.on('app:setVsync', (e, on) => { delete config.vsync; config.uncapped = !on; keepConfig(); });
  const display = windowDisplay(win);
  if (launchLobby) win.webContents.once('did-finish-load', () => setTimeout(() => toWin('invite', { lobby: launchLobby }), 1500));
  win.once('ready-to-show', () => { display.start(); win.show(); });
  win.loadURL('app://spadeheart/index.html');
  // Launching it again brings this window back instead of opening a second one.
  app.on('second-instance', () => { if (win.isMinimized()) win.restore(); win.show(); win.focus(); });
  // The screen does not go to sleep mid-game (on a controller, say, with the mouse and keyboard untouched).
  const awake = powerSaveBlocker.start('prevent-display-sleep');
  win.on('closed', () => { if (powerSaveBlocker.isStarted(awake)) powerSaveBlocker.stop(awake); });
  // F11 for full screen, and the game's own title on the window.
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
  });
  win.on('page-title-updated', (e) => { e.preventDefault(); win.setTitle('Spadeheart'); });
  // Any link out (the GitHub page, say) opens in your normal browser, never in the game window.
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('app://spadeheart/')) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); } });
});

app.on('window-all-closed', () => app.quit());
