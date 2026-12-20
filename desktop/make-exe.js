// Builds Spadeheart.exe from launcher.cs, with the game's icon: node desktop/make-exe.js
// It uses the C# compiler that comes with Windows, so there is nothing to install. Only needed after changing launcher.cs or icon.ico.
const { execFileSync } = require('child_process');
const path = require('path');

const CSC = path.join(process.env.SystemRoot || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
const OUT = path.resolve(__dirname, '..', 'Spadeheart.exe');
execFileSync(CSC, ['/nologo', '/target:winexe', '/platform:x64', '/optimize+', `/win32icon:${path.join(__dirname, 'icon.ico')}`, `/out:${OUT}`, path.join(__dirname, 'launcher.cs')], { stdio: 'inherit' });
console.log(OUT);
