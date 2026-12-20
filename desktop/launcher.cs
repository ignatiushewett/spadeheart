// Spadeheart.exe: the game in its own window, no browser. It starts the copy of Electron in desktop/node_modules on this folder and gets
// out of the way. The first run fetches Electron (once; needs Node.js installed), in a console so it can be seen getting on with it.
// Build it again with: node desktop/make-exe.js
using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;

[assembly: AssemblyTitle("Spadeheart")]
[assembly: AssemblyProduct("Spadeheart")]
[assembly: AssemblyVersion("1.0.0.0")]

static class Launcher
{
    [DllImport("kernel32.dll")] static extern bool AllocConsole();
    [DllImport("kernel32.dll")] static extern bool FreeConsole();
    [DllImport("user32.dll")] static extern bool AllowSetForegroundWindow(int pid);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int MessageBoxW(IntPtr owner, string text, string title, uint kind);

    static int Main(string[] args)
    {
        string desktop = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "desktop");
        string electron = Path.Combine(desktop, @"node_modules\electron\dist\electron.exe");
        if (!File.Exists(Path.Combine(desktop, "main.js")))
        {
            MessageBoxW(IntPtr.Zero, "Spadeheart.exe has to stay in the game's folder, next to index.html. To start it from somewhere else, make a shortcut to it.", "Spadeheart", 0x30);
            return 1;
        }
        if (!File.Exists(electron) && !FirstRun(desktop, electron)) return 1;

        // From Steam (launch options --steam, or Steam's own launch variables), wait for the game to close instead of letting go of it
        // straight away: Steam counts playtime, and draws its overlay, only while the program it started is still running.
        bool steam = Defined("SteamGameId") || Defined("SteamAppId");
        foreach (string a in args) if (a.Equals("--steam", StringComparison.OrdinalIgnoreCase)) steam = true;
        // Anything Steam adds goes on to the game too: an invite accepted with the game closed comes as +connect_lobby and the lobby.
        Process game = Process.Start(new ProcessStartInfo(electron, (steam ? ". --steam " : ". ") + AsTyped()) { WorkingDirectory = desktop, UseShellExecute = false });
        AllowSetForegroundWindow(game.Id);
        if (steam) game.WaitForExit();
        return 0;
    }

    static bool Defined(string name) { return !string.IsNullOrEmpty(Environment.GetEnvironmentVariable(name)); }

    // What came after the program's own name, quotes and all.
    static string AsTyped()
    {
        string line = Environment.CommandLine;
        int end = line.StartsWith("\"") ? line.IndexOf('"', 1) + 1 : line.IndexOf(' ');
        return end <= 0 ? "" : line.Substring(end).Trim();
    }

    static bool FirstRun(string desktop, string electron)
    {
        AllocConsole();
        Console.WriteLine("First run: getting the game window ready. This happens once.");
        Run(Environment.GetEnvironmentVariable("ComSpec") ?? "cmd.exe", "/d /c npm install --no-audit --no-fund", desktop);
        // Newer versions of Node can stop Electron's own unpacking part way: unpack the download it fetched with Windows' tar instead.
        string cache = Path.Combine(Environment.GetEnvironmentVariable("LOCALAPPDATA") ?? "", @"electron\Cache"), dist = Path.GetDirectoryName(electron);
        if (!File.Exists(electron) && Directory.Exists(cache))
            foreach (string zip in Directory.GetFiles(cache, "electron-v*-win32-x64.zip", SearchOption.AllDirectories))
            {
                if (Directory.Exists(dist)) Directory.Delete(dist, true);
                Directory.CreateDirectory(dist);
                Run(Path.Combine(Environment.SystemDirectory, "tar.exe"), "-xf \"" + zip + "\" -C \"" + dist + "\"", desktop);
                File.WriteAllText(Path.Combine(Path.GetDirectoryName(dist), "path.txt"), "electron.exe");
                if (File.Exists(electron)) break;
            }
        if (File.Exists(electron)) { FreeConsole(); return true; }
        Console.WriteLine();
        Console.WriteLine("Could not get the game window ready. Is Node.js installed? (https://nodejs.org)");
        Console.WriteLine("You can still play in the browser: https://ignatiushewett.github.io/spadeheart/");
        Console.WriteLine("Press any key to close this.");
        try { Console.ReadKey(true); } catch (InvalidOperationException) { }
        return false;
    }

    static void Run(string program, string arguments, string folder)
    {
        try { using (Process p = Process.Start(new ProcessStartInfo(program, arguments) { WorkingDirectory = folder, UseShellExecute = false })) p.WaitForExit(); }
        catch (Exception e) { Console.WriteLine(e.Message); }
    }
}
