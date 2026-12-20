// 桌宠 on Windows: the pet's own small window that the panel opens beside. The capsule look creates none of this: no
// window, no picture read, no timer. One action's PNG grid is held at a time and cut frame by frame; the pet never
// takes the foreground, and while a task runs (DSH clicks with SendInput) it fades and lets every click through.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Media.Imaging;
using System.Windows.Threading;
using Microsoft.Win32;

namespace Deepfall
{
    sealed class Mascot : Window
    {
        public readonly string Dir;
        readonly Skin skin;
        readonly PetPlace place;
        readonly Func<bool> motion, held;
        readonly Image pic = new Image { Stretch = Stretch.Uniform, RenderTransformOrigin = new Point(0.5, 0.5) };
        // Hidden at the top edge it hangs upside down, so its face and eyes peek out, as on the Mac.
        readonly RotateTransform turn = new RotateTransform();
        readonly DispatcherTimer timer = new DispatcherTimer(DispatcherPriority.Render), glide = new DispatcherTimer(DispatcherPriority.Render),
            watch = new DispatcherTimer(DispatcherPriority.Background) { Interval = TimeSpan.FromSeconds(0.5) };
        static readonly int self = Process.GetCurrentProcess().Id;
        readonly Stopwatch clock = Stopwatch.StartNew();
        readonly HashSet<string> off = new HashSet<string>();
        readonly Random random = new Random();
        public event Action? Clicked, Moved, Dropped, Broken;
        Clip? clip;
        BitmapSource? atlas;
        string? atlasFile, cue;
        string act = "", mood = "idle";
        int gen;
        bool looped, napping, running, closed, moved, tucked, fullscreen;
        double napAt, awayAt, glideAt;
        (int x, int y) from, to;
        Action? then;
        (int x, int y, Native.Rect at)? press;
        IntPtr hwnd;

        public Mascot(string dir, Skin skin, PetPlace place, Func<bool> motion, Func<bool> held, ContextMenu menu)
        {
            (Dir, this.skin, this.place, this.motion, this.held) = (dir, skin, place, motion, held);
            Title = "Deepfall 桌宠"; Width = skin.Width; Height = skin.Height; ContextMenu = menu;
            WindowStyle = WindowStyle.None; AllowsTransparency = true; Background = Brushes.Transparent; ResizeMode = ResizeMode.NoResize;
            Topmost = true; ShowInTaskbar = false; ShowActivated = false;
            RenderOptions.SetBitmapScalingMode(pic, BitmapScalingMode.HighQuality);
            AutomationProperties.SetName(this, "Deepfall 桌宠，点一下输入指令");
            Content = pic;
            pic.RenderTransform = turn;
            // The tray icon's way: the pet takes the foreground for its menu, so Esc or a click anywhere else closes it.
            // A left click still never activates it; when the menu goes with the pet still in front, the window the
            // user had gets the foreground back.
            var before = IntPtr.Zero;
            ContextMenuOpening += (_, __) => { before = Native.GetForegroundWindow(); if (hwnd != IntPtr.Zero) Native.SetForegroundWindow(hwnd); };
            menu.Closed += (_, __) => Dispatcher.BeginInvoke(DispatcherPriority.Background, new Action(() =>
            {
                if (before != IntPtr.Zero && before != hwnd && Native.GetForegroundWindow() == hwnd) Native.SetForegroundWindow(before);
                before = IntPtr.Zero;
            }));
            timer.Tick += (_, __) => { timer.Stop(); var next = then; then = null; next?.Invoke(); };
            SourceInitialized += (_, __) => { hwnd = new WindowInteropHelper(this).Handle; Native.ExStyle(hwnd, Native.ExNoActivate | Native.ExToolWindow, 0); };
            // A press moves the pet only past 3 DIP, so a shaky click stays a click; the window follows the pointer until the button is up.
            MouseLeftButtonDown += (_, e) => { var (x, y) = Native.Cursor(); press = (x, y, Bounds); moved = false; CaptureMouse(); e.Handled = true; };
            MouseMove += (_, __) =>
            {
                if (!(press is (int px, int py, Native.Rect at))) return;
                var (x, y) = Native.Cursor();
                if (!moved && Math.Sqrt((x - px) * (x - px) + (y - py) * (y - py)) <= Px(3)) return;
                moved = true;
                Move(at.Left + x - px, at.Top + y - py);
                Moved?.Invoke();
            };
            MouseLeftButtonUp += (_, __) =>
            {
                if (press == null) return;
                press = null;
                ReleaseMouseCapture();
                if (moved) { Land(); Moved?.Invoke(); } else { Poke(); Clicked?.Invoke(); }
            };
            LostMouseCapture += (_, __) => press = null;
            MouseEnter += (_, __) => Poke();
            MouseLeave += (_, __) => awayAt = Now;
            glide.Interval = TimeSpan.FromMilliseconds(15);
            glide.Tick += (_, __) =>
            {
                var t = Math.Min(1, (Now - glideAt) / 0.18);
                var e = 1 - Math.Pow(1 - t, 3);
                Move((int)Math.Round(from.x + (to.x - from.x) * e), (int)Math.Round(from.y + (to.y - from.y) * e));
                if (t >= 1) glide.Stop();
                Moved?.Invoke();
            };
            watch.Tick += (_, __) => Watch();
            watch.Start();
            IsVisibleChanged += (_, __) => Refresh();
            // A move to a monitor of another scale resizes the window; the saved share puts it back in place.
            DpiChanged += (_, __) => Dispatcher.BeginInvoke(new Action(() => { if (press == null && !closed) Place(); }));
            SystemEvents.SessionSwitch += OnSession;
            SystemEvents.PowerModeChanged += OnPower;
            SystemEvents.DisplaySettingsChanged += OnDisplay;
            Show();
            Place();
            Start(mood);
        }

        public Native.Rect Bounds { get { Native.GetWindowRect(hwnd, out var r); return r; } }
        int Px(double dip) => (int)Math.Round(dip * VisualTreeHelper.GetDpi(this).DpiScaleX);
        void Move(int x, int y) => Native.SetWindowPos(hwnd, IntPtr.Zero, x, y, 0, 0, 0x0001 | 0x0004 | 0x0010);

        public void Dispose()
        {
            if (closed) return;
            closed = true;
            Halt();
            watch.Stop();
            glide.Stop();
            SystemEvents.SessionSwitch -= OnSession;
            SystemEvents.PowerModeChanged -= OnPower;
            SystemEvents.DisplaySettingsChanged -= OnDisplay;
            (pic.Source, atlas, atlasFile, clip) = (null, null, null, null);
            Close();
        }

        // ---- the action: the panel's mood, one-offs for events, a nap after three quiet minutes ----
        public void Update(string act, bool urgent, bool dim)
        {
            if (hwnd != IntPtr.Zero) Native.ExStyle(hwnd, dim ? Native.ExTransparent : 0, dim ? 0 : Native.ExTransparent);
            Opacity = dim ? 0.25 : 1;
            if (urgent) cue = null;
            mood = act;
            if ((cue ?? act) != this.act) Start(cue ?? act);
        }
        // A one-off for an event, played once and then back to the mood.
        public void Flash(string act) { cue = act; Start(act); }
        // Hover, a click or a drag wakes a napping pet.
        public void Poke() { (napAt, awayAt) = (Now + 180, Now); if (napping) Start(act); Peek(false); }

        double Now => clock.Elapsed.TotalSeconds;
        bool Playing => off.Count == 0 && !napping && IsVisible && motion() && SystemParameters.ClientAreaAnimation;
        // From the first frame; while it may not move, that frame stands still and a one-off has nothing to play.
        void Start(string name)
        {
            if (closed) return;
            if (cue == name && !Playing) { cue = null; name = mood; }
            (act, napping, napAt, looped) = (name, false, Now + 180, false);
            Halt();
            running = Playing;
            var c = clip = skin.Clips.TryGetValue(name, out var found) ? found : skin.Clips["idle"];
            if (atlasFile == c.File && atlas != null) { Show(0); return; }
            // The action's grid, read off the UI thread; the one before is let go at once.
            (atlas, atlasFile) = (null, null);
            var g = gen;
            Task.Run(() => Decode(c)).ContinueWith(t => Dispatcher.BeginInvoke(new Action(() =>
            {
                if (closed || g != gen) return;
                if (t.Status != TaskStatus.RanToCompletion) { Failed(); return; }
                (atlas, atlasFile) = (t.Result, c.File);
                Show(0);
            })));
        }
        void Halt() { gen++; timer.Stop(); then = null; }
        // A broken action plays idle from then on; a broken idle gives up the skin.
        void Failed()
        {
            if (act == "idle" || !skin.Clips.Remove(act)) { Broken?.Invoke(); return; }
            Start(act);
        }
        void Show(int i)
        {
            if (atlas == null || clip == null) return;
            pic.Source = Cut(atlas, clip, i);
            if (!running) return;
            var last = i == clip.Count - 1;
            if (last && cue != null) { Wait(clip.Count > 1 ? clip.Delays[i] : 1, () => { cue = null; Start(mood); }); return; }
            if (clip.Count <= 1) return;
            // A round of idle played: rest on its first frame for 12 to 18 seconds, or nap (no timer at all) after three quiet minutes.
            if (i == 0 && looped && act == "idle")
            {
                looped = false;
                if (Now >= napAt) { napping = true; running = false; return; }
                Wait(12 + random.NextDouble() * 6, () => Show(1));
                return;
            }
            if (last) looped = true;
            Wait(clip.Delays[i], () => Show(last ? 0 : i + 1));
        }
        void Wait(double seconds, Action next) { then = next; timer.Interval = TimeSpan.FromSeconds(seconds); timer.Start(); }

        // Locked, asleep, disconnected, hidden, Windows' animations off or the user's switch: stop on the frame shown;
        // when all clear, play the current action again.
        public void Refresh()
        {
            if (closed || Playing == running) return;
            if (Playing) { Start(act); return; }
            cue = null;
            Halt();
            running = false;
            if (act != mood) Start(mood);
        }
        void OnSession(object? sender, SessionSwitchEventArgs e) => Dispatcher.BeginInvoke(new Action(() =>
        {
            var r = e.Reason;
            Gate("lock", r == SessionSwitchReason.SessionLock, r == SessionSwitchReason.SessionUnlock);
            Gate("console", r == SessionSwitchReason.ConsoleDisconnect || r == SessionSwitchReason.RemoteDisconnect, r == SessionSwitchReason.ConsoleConnect || r == SessionSwitchReason.RemoteConnect);
            Refresh();
        }));
        void OnPower(object? sender, PowerModeChangedEventArgs e) => Dispatcher.BeginInvoke(new Action(() =>
        {
            Gate("sleep", e.Mode == PowerModes.Suspend, e.Mode == PowerModes.Resume);
            Refresh();
        }));
        void OnDisplay(object? sender, EventArgs e) => Dispatcher.BeginInvoke(new Action(() => { if (!closed) Place(); }));
        void Gate(string name, bool on, bool clear) { if (on) off.Add(name); else if (clear) off.Remove(name); }

        // ---- full screen and hiding at an edge, looked at twice a second ----
        // A full-screen video, game or remote desktop in front on the pet's monitor: out of sight, so no frames.
        void Watch()
        {
            var full = FullScreen();
            if (full != fullscreen) { fullscreen = full; if (full) Hide(); else Show(); }
            if (place.Edge != null && !tucked && !full && !IsMouseOver && press == null && !held() && Now - awayAt >= 1.5) Peek(true);
        }
        bool FullScreen()
        {
            var state = Native.NotificationState();
            if (state == 3 || state == 4) return true;
            var front = Native.GetForegroundWindow();
            Native.GetWindowThreadProcessId(front, out var pid);
            if (front == IntPtr.Zero || pid == self || Native.ClassName(front) is "Progman" or "WorkerW" or "Shell_TrayWnd" or "Shell_SecondaryTrayWnd") return false;
            Native.GetWindowRect(front, out var r);
            var (screen, _, area, _) = Native.MonitorAt((r.Left + r.Right) / 2, (r.Top + r.Bottom) / 2);
            var pet = Target;
            return Pet.Covers(r, area) && (!Native.Captioned(front) || state == 2) && Native.MonitorAt((pet.Left + pet.Right) / 2, (pet.Top + pet.Bottom) / 2).device == screen;
        }
        // Peeking from its edge: half out of sight, or (hovered, clicked, called or answering) wholly back in view.
        void Peek(bool hide)
        {
            if (place.Edge == null || tucked == hide || hwnd == IntPtr.Zero) return;
            Tuck(hide);
            var (x, y) = Pet.Tuck(Target, Screen().work, place.Edge, hide, Px(4));
            (from, to, glideAt) = ((Bounds.Left, Bounds.Top), (x, y), Now);
            glide.Start();
        }
        void Tuck(bool on)
        {
            tucked = on;
            turn.BeginAnimation(RotateTransform.AngleProperty, new DoubleAnimation(on && place.Edge == "top" ? 180 : 0, TimeSpan.FromSeconds(0.18)));
        }
        // Where it is going: the panel opens beside that, not beside a pet still sliding.
        public Native.Rect Target
        {
            get
            {
                var r = Bounds;
                return glide.IsEnabled ? new Native.Rect { Left = to.x, Top = to.y, Right = to.x + r.Right - r.Left, Bottom = to.y + r.Bottom - r.Top } : r;
            }
        }
        (string device, Native.Rect work, Native.Rect area, bool primary) Screen() =>
            Native.Monitors().FirstOrDefault(s => s.device == place.Screen) is var m && m.device != null ? m : Native.MonitorAt((Bounds.Left + Bounds.Right) / 2, (Bounds.Top + Bounds.Bottom) / 2);

        // ---- the place: the monitor it was last dropped on, at the same share of its work area; with that monitor
        // gone, the main monitor's bottom right above the taskbar, the old place kept for when it comes back ----
        public void Place()
        {
            var r = Bounds;
            int w = r.Right - r.Left, h = r.Bottom - r.Top;
            var screens = Native.Monitors();
            var last = screens.FirstOrDefault(s => place.Screen != null && s.device == place.Screen);
            glide.Stop();
            Tuck(false);
            if (last.device != null && place.At.TryGetValue(last.device, out var at) && at?.Length == 2)
            {
                var (x, y) = Pet.Origin(at, w, h, last.work, Px(4));
                Move(x, y);
                Peek(true);
                return;
            }
            var main = screens.FirstOrDefault(s => s.primary);
            if (main.device == null) main = Native.MonitorAt(0, 0);
            Move(main.work.Right - w - Px(16), main.work.Bottom - h - Px(16));
        }
        // Only a drop by the user is remembered, never a placement by the program.
        void Land()
        {
            var r = Bounds;
            var s = Native.MonitorAt((r.Left + r.Right) / 2, (r.Top + r.Bottom) / 2);
            var (x, y) = Pet.Snap(r, s.work, Px(4), Px(24));
            Move(x, y);
            place.At[s.device] = Pet.Share(x, y, r.Right - r.Left, r.Bottom - r.Top, s.work, Px(4));
            (place.Screen, place.Edge) = (s.device, Pet.Edge(r, s.work, Px(24)));
            Tuck(false);
            Dropped?.Invoke();
            Peek(true);
        }

        // ---- pictures ----
        // The grid, checked to hold every cell, read on a worker thread and shown on the UI thread. A decoder's frame,
        // even frozen, still asks its decoder (bound to the worker thread) whenever it is frozen into a cut frame, so
        // only its pixels leave here: copied once, in the premultiplied BGRA the screen draws, into a frozen bitmap of
        // their own.
        public static BitmapSource Decode(Clip c)
        {
            using var f = File.OpenRead(c.File);
            var b = new PngBitmapDecoder(f, BitmapCreateOptions.IgnoreColorProfile, BitmapCacheOption.None).Frames[0];
            var (x, y, w, h) = c.Cell(c.Count - 1);
            if (b.PixelWidth < x + w || b.PixelHeight < y + h) throw new Refusal("网格比图片大");
            var pixels = new byte[b.PixelWidth * b.PixelHeight * 4];
            new FormatConvertedBitmap(b, PixelFormats.Pbgra32, null, 0).CopyPixels(pixels, b.PixelWidth * 4, 0);
            var grid = BitmapSource.Create(b.PixelWidth, b.PixelHeight, b.DpiX, b.DpiY, PixelFormats.Pbgra32, null, pixels, b.PixelWidth * 4);
            grid.Freeze();
            return grid;
        }
        public static BitmapSource Cut(BitmapSource atlas, Clip c, int i)
        {
            var (x, y, w, h) = c.Cell(i);
            var frame = new CroppedBitmap(atlas, new Int32Rect(x, y, w, h));
            frame.Freeze();
            return frame;
        }
        // A community pet.json's atlas, in any format this Windows can read (WebP only with Microsoft's WebP Image Extensions),
        // cut into one PNG strip per action in the staging folder.
        public static void CutClassic(string path, int tall, string stage)
        {
            BitmapSource sheet;
            try { using var f = File.OpenRead(path); sheet = BitmapDecoder.Create(f, BitmapCreateOptions.IgnoreColorProfile, BitmapCacheOption.OnLoad).Frames[0]; }
            catch (Exception e) when (!(e is Refusal)) { throw new Refusal("这台电脑读不了这个图集：WebP 图集要先装微软商店的「WebP 图像扩展」，或换成 PNG"); }
            if (sheet.PixelWidth != 1536 || sheet.PixelHeight != tall) throw new Refusal("pet.json 的图集应为 1536×" + tall);
            foreach (var (act, row, ms) in Shelf.Classic)
            {
                var png = new PngBitmapEncoder();
                png.Frames.Add(BitmapFrame.Create(new CroppedBitmap(sheet, new Int32Rect(0, row * 208, 192 * ms.Length, 208))));
                using var o = File.Create(Path.Combine(stage, act + ".png"));
                png.Save(o);
            }
        }
    }
}
