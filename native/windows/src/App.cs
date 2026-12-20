// Entry: Velopack's install hooks first, one instance per user session, then the floating panel with
// its tray icon and global shortcut. Settings the panel keeps live in %LOCALAPPDATA%\Deepfall\Data.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Input;
using System.Windows.Interop;
using Microsoft.Win32;
using Newtonsoft.Json;
using Velopack;
using Forms = System.Windows.Forms;

namespace Deepfall
{
    static class Program
    {
        [STAThread]
        static void Main()
        {
            // Uninstall removes the install folder only; the data folder stays, as the Mac keeps the user's choices.
            VelopackApp.Build().OnBeforeUninstallFastCallback(_ => Autostart.Set(false)).Run();
            using var single = new Mutex(true, @"Local\Deepfall.Panel", out var first);
            using var show = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\Deepfall.Show");
            if (!first) { show.Set(); return; }
            Directory.CreateDirectory(Paths.Data);
            var app = new Application { ShutdownMode = ShutdownMode.OnExplicitShutdown };
            app.Startup += (_, __) => new PanelWindow(show).Boot();
            app.Run();
        }
    }

    sealed class Prefs
    {
        public string Hotkey = "Alt+Space";
        public bool Onboarded;
        public List<string> History = new List<string>();
        public static Prefs Load() { try { return JsonConvert.DeserializeObject<Prefs>(File.ReadAllText(Paths.Prefs)) ?? new Prefs(); } catch { return new Prefs(); } }
        public void Save() { try { File.WriteAllText(Paths.Prefs, JsonConvert.SerializeObject(this, Formatting.Indented)); } catch (IOException) { } }
    }

    // Start at sign-in through the user's own Run key: no service, no scheduled task, no elevation.
    static class Autostart
    {
        const string Key = @"Software\Microsoft\Windows\CurrentVersion\Run";
        static string Exe => Assembly.GetEntryAssembly()!.Location;
        public static bool On { get { using var k = Registry.CurrentUser.OpenSubKey(Key); return k?.GetValue("Deepfall") is string; } }
        public static void Set(bool on)
        {
            using var k = Registry.CurrentUser.CreateSubKey(Key);
            if (on) k.SetValue("Deepfall", "\"" + Exe + "\""); else k.DeleteValue("Deepfall", false);
        }
    }

    // One global shortcut through RegisterHotKey (default Alt+Space): only the key-down message, no polling or hook.
    sealed class Hotkey : IDisposable
    {
        readonly HwndSource window = new HwndSource(new HwndSourceParameters("Deepfall hotkey") { ParentWindow = new IntPtr(-3) });
        public event Action? Pressed;
        public Hotkey() => window.AddHook((IntPtr h, int msg, IntPtr w, IntPtr l, ref bool handled) => { if (msg == 0x0312 && w == (IntPtr)1) { Pressed?.Invoke(); handled = true; } return IntPtr.Zero; });
        public bool Register(string gesture)
        {
            Native.UnregisterHotKey(window.Handle, 1);
            if (!Valid(gesture) || !(new KeyGestureConverter().ConvertFromInvariantString(gesture) is KeyGesture g)) return false;
            uint mods = Native.ModNoRepeat;
            if (g.Modifiers.HasFlag(ModifierKeys.Alt)) mods |= Native.ModAlt;
            if (g.Modifiers.HasFlag(ModifierKeys.Control)) mods |= Native.ModControl;
            if (g.Modifiers.HasFlag(ModifierKeys.Shift)) mods |= Native.ModShift;
            if (g.Modifiers.HasFlag(ModifierKeys.Windows)) mods |= Native.ModWin;
            return Native.RegisterHotKey(window.Handle, 1, mods, (uint)KeyInterop.VirtualKeyFromKey(g.Key));
        }
        public static bool Valid(string gesture) { try { return new KeyGestureConverter().ConvertFromInvariantString(gesture) is KeyGesture; } catch { return false; } }
        public void Dispose() { Native.UnregisterHotKey(window.Handle, 1); window.Dispose(); }
    }

    // Velopack's own check, download and apply-and-restart. The feed URL is set at build time; none in the source.
    static class Updates
    {
        static readonly string Feed = Assembly.GetExecutingAssembly().GetCustomAttributes<AssemblyMetadataAttribute>().FirstOrDefault(a => a.Key == "Feed")?.Value ?? "";
        static UpdateInfo? ready;
        public static bool Pending => ready != null;
        public static string Version => Assembly.GetExecutingAssembly().GetName().Version.ToString(3);
        public static async Task<string> Check()
        {
            if (Feed == "") return "这个版本没有配置更新源。";
            var manager = new UpdateManager(Feed);
            if (!manager.IsInstalled) return "直接运行的副本不自动更新，请用安装包安装。";
            var info = await manager.CheckForUpdatesAsync();
            if (info == null) return "已经是最新版 " + manager.CurrentVersion + "。";
            await manager.DownloadUpdatesAsync(info);
            ready = info;
            return "新版 " + info.TargetFullRelease.Version + " 下载好了，手上没事时自动重启安装。";
        }
        // Only when no task runs and the panel is down; Velopack ends whatever still runs from the old folder.
        public static void Apply(Host host)
        {
            var target = ready!.TargetFullRelease;
            ready = null;
            host.Stop();
            new UpdateManager(Feed).ApplyUpdatesAndRestart(target);
        }
    }

    sealed class Tray : IDisposable
    {
        readonly Forms.NotifyIcon icon = new Forms.NotifyIcon { Text = "Deepfall", Visible = true };
        public Tray(PanelWindow panel)
        {
            try { icon.Icon = System.Drawing.Icon.ExtractAssociatedIcon(Assembly.GetEntryAssembly()!.Location); } catch { icon.Icon = System.Drawing.SystemIcons.Application; }
            var menu = new Forms.ContextMenuStrip();
            menu.Items.Add("显示或收起小窗", null, (_, __) => panel.Toggle(false));
            menu.Items.Add("继续任务", null, (_, __) => panel.Continue());
            menu.Items.Add("停止当前任务", null, (_, __) => panel.StopTask());
            menu.Items.Add("设置…", null, (_, __) => panel.OpenSettings(null));
            menu.Items.Add("重启后台", null, (_, __) => panel.RestartHost());
            menu.Items.Add("退出 Deepfall", null, (_, __) => panel.Quit());
            icon.ContextMenuStrip = menu;
            icon.MouseClick += (_, e) => { if (e.Button == Forms.MouseButtons.Left) panel.Toggle(false); };
        }
        public void Dispose() { icon.Visible = false; icon.Dispose(); }
    }
}
