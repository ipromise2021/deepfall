// The floating panel: one to four lines of input with history, voice, stop, status and the reply. Plain
// dark window with Windows 11's own rounded corners; no layered (AllowsTransparency) software rendering.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Threading;
using Microsoft.Win32;
using Newtonsoft.Json.Linq;
using Forms = System.Windows.Forms;

namespace Deepfall
{
    sealed class PanelWindow : Window
    {
        static readonly Brush Back = Brush("#1F2023"), Field = Brush("#2B2D31"), Text = Brushes.White, Dim = Brush("#A0A4AB"), Warn = Brush("#FFB86B");
        readonly EventWaitHandle showSignal;
        readonly Prefs prefs = Prefs.Load();
        readonly Host host;
        readonly Hotkey hotkey = new Hotkey();
        readonly TextBlock status = new TextBlock { Foreground = Dim, FontSize = 13, VerticalAlignment = VerticalAlignment.Center, TextTrimming = TextTrimming.CharacterEllipsis };
        readonly TextBox input = new TextBox { MinLines = 1, MaxLines = 4, TextWrapping = TextWrapping.Wrap, AcceptsReturn = true, FontSize = 15, Padding = new Thickness(8, 6, 8, 6),
            Background = Field, Foreground = Text, CaretBrush = Text, BorderThickness = new Thickness(0), VerticalScrollBarVisibility = ScrollBarVisibility.Auto };
        readonly TextBox reply = new TextBox { IsReadOnly = true, TextWrapping = TextWrapping.Wrap, FontSize = 14, Background = Back, Foreground = Text, BorderThickness = new Thickness(0),
            MaxHeight = 240, VerticalScrollBarVisibility = ScrollBarVisibility.Auto, Visibility = Visibility.Collapsed, Margin = new Thickness(0, 8, 0, 0) };
        readonly Button mic, stop;
        Tray? tray;
        Settings? settings;
        Voice? voice;
        readonly Queue<byte[]> heard = new Queue<byte[]>();
        string? pending, notice;
        int pendingBytes, browsing = -1;
        // The host's view: phase, detail, the step's target app, and a handoff to the user's own input.
        string phase = "off", detail = "随时开始";
        string? target, yieldId;
        int yields;
        bool speech, waiting, hostUp;
        uint lastInput;
        double lastActivity;
        IntPtr previous;
        readonly Stopwatch clock = Stopwatch.StartNew();
        public JObject State = new JObject();
        public JArray Blocked = new JArray();
        public bool Animations = true;
        bool Working => phase == "active" || phase == "stopping" || phase == "blocked" || yieldId != null;

        public PanelWindow(EventWaitHandle showSignal)
        {
            this.showSignal = showSignal;
            host = new Host(SynchronizationContext.Current!);
            Title = "Deepfall";
            Width = 560; SizeToContent = SizeToContent.Height;
            WindowStyle = WindowStyle.None; ResizeMode = ResizeMode.NoResize; Topmost = true; ShowInTaskbar = false; Background = Back;
            mic = Glyph("\uE720", "语音（连续听，停顿自动发送）", (_, __) => ToggleVoice());
            stop = Glyph("\uE71A", "停止当前任务", (_, __) => StopTask());
            var bar = new DockPanel { LastChildFill = true };
            foreach (var b in new[] { Glyph("\uE711", "收起", (_, __) => Collapse()), Glyph("\uE713", "设置", (_, __) => OpenSettings(null)), stop, mic })
            { DockPanel.SetDock(b, Dock.Right); bar.Children.Add(b); }
            bar.Children.Add(status);
            bar.MouseLeftButtonDown += (_, e) => { if (e.ButtonState == MouseButtonState.Pressed) DragMove(); };
            var root = new StackPanel { Margin = new Thickness(12) };
            root.Children.Add(bar);
            root.Children.Add(new Border { Child = input, CornerRadius = new CornerRadius(6), Background = Field, Margin = new Thickness(0, 8, 0, 0) });
            root.Children.Add(reply);
            Content = root;
            input.PreviewKeyDown += OnKey;
            SourceInitialized += (_, __) => Native.RoundDark(new WindowInteropHelper(this).Handle);
            Closing += (_, e) => { e.Cancel = true; Collapse(); };
            host.Message += OnMessage;
            host.Failed += text => { hostUp = false; phase = "off"; Say(text + " 可在托盘菜单里点「重启后台」。", true); };
            hotkey.Pressed += OnHotkey;
            // Locking the screen pauses a running task, as on the Mac.
            SystemEvents.SessionSwitch += (_, e) => { if (e.Reason == SessionSwitchReason.SessionLock && Working) host.Send(new { action = "pause" }); };
            new DispatcherTimer(TimeSpan.FromMilliseconds(80), DispatcherPriority.Background, (_, __) => WatchInput(), Dispatcher).Start();
            new DispatcherTimer(TimeSpan.FromSeconds(5), DispatcherPriority.Background, (_, __) => { if (Updates.Pending && !Working && !IsVisible) Updates.Apply(host); }, Dispatcher).Start();
        }

        public void Boot()
        {
            tray = new Tray(this);
            if (!hotkey.Register(prefs.Hotkey)) Say("快捷键 " + prefs.Hotkey + " 被别的程序占用了，在设置里换一个。", true);
            var signal = new Thread(() => { while (true) { showSignal.WaitOne(); Dispatcher.BeginInvoke(new Action(() => Toggle(true))); } }) { IsBackground = true };
            signal.Start();
            Say("准备中…（第一次启动要装好后台，大约半分钟）");
            host.Start();
            // The first start: connect the account, then the shortcut.
            if (!prefs.Onboarded) { prefs.Onboarded = true; prefs.Save(); Autostart.Set(true); OpenSettings("account"); }
            Toggle(true);
            var later = new DispatcherTimer { Interval = TimeSpan.FromMinutes(1) };
            later.Tick += async (_, __) => { later.Interval = TimeSpan.FromHours(6); try { await Updates.Check(); } catch { } };
            later.Start();
        }

        static Brush Brush(string hex) => (Brush)new BrushConverter().ConvertFromString(hex)!;
        static Button Glyph(string glyph, string tip, RoutedEventHandler click)
        {
            var b = new Button { Content = glyph, ToolTip = tip, FontFamily = new FontFamily("Segoe Fluent Icons, Segoe MDL2 Assets"), FontSize = 14, Width = 30, Height = 28,
                Foreground = Dim, Background = Brushes.Transparent, BorderThickness = new Thickness(0), Margin = new Thickness(4, 0, 0, 0), Focusable = false };
            b.Click += click;
            return b;
        }

        // ---- showing and hiding ----
        public void Toggle(bool show)
        {
            if (IsVisible && !show) { Collapse(); return; }
            var front = Native.GetForegroundWindow();
            if (front != new WindowInteropHelper(this).Handle) previous = front;
            if (!IsVisible)
            {
                // Top centre of the screen under the pointer, in that monitor's own pixels.
                var area = Forms.Screen.FromPoint(Forms.Cursor.Position).WorkingArea;
                Show();
                var hwnd = new WindowInteropHelper(this).Handle;
                Native.GetWindowRect(hwnd, out var r);
                Native.SetWindowPos(hwnd, IntPtr.Zero, area.Left + (area.Width - (r.Right - r.Left)) / 2, area.Top + area.Height / 12, 0, 0, 0x0001 | 0x0004 | 0x0010);
            }
            Activate();
            input.Focus();
            if (hostUp) host.Send(new { action = "shown" });
        }
        void Collapse() { CancelVoice(); Hide(); }
        void OnHotkey()
        {
            if (IsVisible && IsActive && voice != null) { Collapse(); return; }
            if (IsVisible && IsActive) { ToggleVoice(); return; }
            Toggle(true);
            if (speech && voice == null) StartVoice();
        }

        // ---- typing ----
        void OnKey(object sender, KeyEventArgs e)
        {
            if (e.Key == Key.Escape) { Collapse(); e.Handled = true; }
            else if (e.Key == Key.Enter && !Keyboard.Modifiers.HasFlag(ModifierKeys.Shift)) { Submit(input.Text, false); e.Handled = true; }
            else if ((e.Key == Key.Up && input.GetLineIndexFromCharacterIndex(input.CaretIndex) == 0 || e.Key == Key.Down && input.GetLineIndexFromCharacterIndex(input.CaretIndex) == input.LineCount - 1)
                && prefs.History.Count > 0 && (input.Text.Length == 0 || browsing >= 0))
            {
                browsing = e.Key == Key.Up ? (browsing < 0 ? prefs.History.Count - 1 : Math.Max(0, browsing - 1)) : browsing + 1;
                if (browsing >= prefs.History.Count) { browsing = -1; input.Text = ""; } else input.Text = prefs.History[browsing];
                input.CaretIndex = input.Text.Length;
                e.Handled = true;
            }
            else if (e.Key != Key.Up && e.Key != Key.Down) browsing = -1;
        }

        void Submit(string text, bool spoken)
        {
            text = text.Trim();
            if (text.Length == 0) return;
            if (!hostUp) { Say("后台还没准备好，稍等一下再发。", true); return; }
            if (!spoken) { input.Clear(); browsing = -1; }
            prefs.History.Remove(text);
            prefs.History.Add(text);
            if (prefs.History.Count > 50) prefs.History.RemoveAt(0);
            prefs.Save();
            reply.Visibility = Visibility.Collapsed;
            host.Send(new { action = "submit", text });
            // Hand the foreground back: DSH's helper may need it, and the user's window is the default target.
            Native.AllowSetForegroundWindow(Native.AsfwAny);
            if (previous != IntPtr.Zero && voice == null) Native.SetForegroundWindow(previous);
        }
        public void StopTask() { CancelVoice(); host.Send(new { action = "stop" }); }
        public void Continue() { if (yieldId != null) host.Send(new { action = "idle", id = yieldId }); }

        // ---- voice: tap once, speak, pauses send ----
        void ToggleVoice() { if (voice != null) { CancelVoice(); Render(); } else StartVoice(); }
        void StartVoice()
        {
            if (!speech) { Say("语音还没准备好，等会儿再点麦克风。"); return; }
            if (!Voice.HasMicrophone()) { input.Focus(); Say("没找到麦克风，直接打字跟我说吧。"); return; }
            var v = new Voice(SynchronizationContext.Current!);
            v.Gate.Utterance += audio =>
            {
                if (voice != v || !IsVisible) return;
                if (heard.Count >= 2) { CancelVoice(); Say("说得太快我没跟上，先关麦了，后面几句没做。"); return; }
                heard.Enqueue(audio);
                TranscribeNext();
            };
            v.Lost += () => { if (voice == v) { CancelVoice(); Say("耳机或麦克风断开了，我先关麦，接好再按一次快捷键。"); } };
            v.Changed += Render;
            v.Gate.SpeakingChanged += _ => Render();
            try { v.Start(); }
            catch (Exception e) when (e is UnauthorizedAccessException || (e as COMException)?.ErrorCode == unchecked((int)0x80070005))
            { v.Dispose(); Say("麦克风权限没开：去 设置 › 隐私和安全性 › 麦克风，打开「让桌面应用访问你的麦克风」，或者直接打字。", true); return; }
            catch { v.Dispose(); Say("麦克风打不开，先打字跟我说吧。"); return; }
            voice = v;
            notice = null;
            host.Send(new { action = "shown" });
            Render();
        }
        void TranscribeNext()
        {
            if (voice == null || pending != null || heard.Count == 0) return;
            var audio = heard.Dequeue();
            string path;
            try { path = Wav.Save(audio, Paths.Voice); } catch { CancelVoice(); Say("录音没准备好，我先关麦了。"); return; }
            pendingBytes = audio.Length;
            pending = Guid.NewGuid().ToString();
            Render();
            host.Send(new { action = "voice", text = path, id = pending });
        }
        void CancelVoice()
        {
            voice?.Dispose();
            voice = null;
            heard.Clear();
            if (pending != null) { pending = null; host.Send(new { action = "voiceCancel" }); }
        }

        // ---- the host's messages ----
        void OnMessage(JObject m)
        {
            var text = (string?)m["text"] ?? "";
            switch ((string?)m["type"])
            {
                case "status":
                    hostUp = true;
                    waiting = false;
                    var id = (string?)m["yieldId"];
                    if (id != yieldId) { yieldId = id; lastActivity = clock.Elapsed.TotalSeconds; }
                    phase = (string?)m["phase"] ?? phase; detail = (string?)m["detail"] ?? detail; target = (string?)m["target"] ?? target; yields = (int?)m["yields"] ?? 0;
                    if (!Working) target = null;
                    notice = null;
                    Render();
                    break;
                case "reply": if (text.Length > 0) ShowReply(text, false); else if (m["stopped"]?.Value<bool>() == true) Say("已停下。"); break;
                case "done": Say("已完成"); break;
                case "error": ShowReply(text, true); break;
                case "unsent": if (input.Text.Length == 0) input.Text = text; Say("这句没发出去，还在输入框里。", true); break;
                case "voice":
                    if ((string?)m["id"] != pending || voice == null || !IsVisible) return;
                    pending = null;
                    if (m["error"]?.Value<bool>() == true) { CancelVoice(); ShowReply(text, true); return; }
                    // At least 0.8 s of speech that came back empty: say so; a cough stays quiet.
                    if (text.Length == 0) { if (pendingBytes >= 25600) Say("没听清，再说一次。"); else Render(); }
                    else { Submit(text, true); Say("已听清：" + text); }
                    TranscribeNext();
                    break;
                case "state": State = m; hostUp = true; settings?.Refresh(); break;
                case "blocklist": Blocked = m["apps"] as JArray ?? new JArray(); settings?.Refresh(); break;
                case "found": settings?.Found(m["items"] as JArray ?? new JArray()); break;
                case "animations": Animations = m["on"]?.Value<bool>() ?? true; settings?.Refresh(); break;
                case "speech": speech = m["on"]?.Value<bool>() == true; hostUp = true; Render(); break;
                case "trace": var beat = (string?)m["beat"]; if (!string.IsNullOrEmpty(beat) && phase == "active") { detail = beat!; Render(); } break;
                case "restart": host.Restart(); break;
            }
        }

        void Say(string text, bool warn = false) { notice = text; status.Foreground = warn ? Warn : Dim; Render(); }
        void ShowReply(string text, bool warn) { reply.Text = text; reply.Foreground = warn ? Warn : Text; reply.Visibility = Visibility.Visible; Render(); }
        void Render()
        {
            stop.Visibility = Working ? Visibility.Visible : Visibility.Collapsed;
            mic.Foreground = voice != null ? Text : Dim;
            var listening = pending != null ? "识别中" : voice == null ? null : !voice.Ready ? "准备中…" : voice.Gate.Speaking ? "在听你说…" : "正在听";
            var aside = yieldId != null ? (yields >= 4 ? "等你忙完，在托盘点「继续任务」" : "你先忙，停手几秒我接着弄") : null;
            status.Text = listening ?? aside ?? notice ?? (Working || phase == "paused" ? detail : "点击打字，或按 " + prefs.Hotkey + " 说话");
            if (notice == null) status.Foreground = Dim;
        }

        // ---- yielding to the user's own keyboard and mouse ----
        // GetLastInputInfo says some input came; it counts only in the step's target app in front.
        void WatchInput()
        {
            if (!Working) { waiting = false; return; }
            var tick = Native.LastInputTick();
            var fresh = tick != lastInput;
            lastInput = tick;
            var now = clock.Elapsed.TotalSeconds;
            if (waiting || IsActive || pending != null) { if (fresh) lastActivity = now; return; }
            var mine = target == null ? (bool?)null : Target.Matches(target, FrontNames());
            if (yieldId != null)
            {
                if (fresh && mine != false) lastActivity = now;
                var quiet = 3 * (1 << Math.Max(0, Math.Min(yields, 3) - 1));
                if (yields < 4 && now - lastActivity >= quiet) { waiting = true; host.Send(new { action = "idle", id = yieldId }); }
            }
            else if (fresh && mine == true && phase == "active") { waiting = true; host.Send(new { action = "activity" }); }
        }
        static int frontPid;
        static string?[] frontNames = new string?[0];
        static string?[] FrontNames()
        {
            Native.GetWindowThreadProcessId(Native.GetForegroundWindow(), out var pid);
            if (pid == frontPid) return frontNames;
            frontPid = pid;
            try
            {
                using var p = Process.GetProcessById(pid);
                var path = p.MainModule?.FileName;
                return frontNames = new[] { p.ProcessName, p.ProcessName + ".exe", path, path == null ? null : FileVersionInfo.GetVersionInfo(path).FileDescription };
            }
            catch { return frontNames = new string?[0]; }
        }

        // ---- settings, restart, quit ----
        public void OpenSettings(string? tab)
        {
            if (settings == null) { settings = new Settings(this); settings.Closed += (_, __) => settings = null; }
            settings.Show(tab);
            if (hostUp) host.Send(new { action = "settings" });
        }
        public void Send(object message) => host.Send(message);
        public bool SetHotkey(string gesture)
        {
            if (!hotkey.Register(gesture)) { hotkey.Register(prefs.Hotkey); return false; }
            prefs.Hotkey = gesture; prefs.Save(); Render();
            return true;
        }
        public string HotkeyText => prefs.Hotkey;
        public void RestartHost() { hostUp = false; phase = "off"; Say("正在重启后台…"); host.Restart(); }
        public void Quit()
        {
            CancelVoice();
            host.Stop();
            hotkey.Dispose();
            tray?.Dispose();
            Application.Current.Shutdown();
        }
    }
}
