// Settings and the first-start guide in one window: shortcut and start at sign-in, the DeepSeek key,
// the block list picked from DSH's own app catalog, the pointer animations, and about/update/uninstall.
using System;
using System.Diagnostics;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using Newtonsoft.Json.Linq;

namespace Deepfall
{
    sealed class Settings : Window
    {
        readonly PanelWindow panel;
        readonly TabControl tabs = new TabControl { Margin = new Thickness(8) };
        readonly TextBox hotkey = new TextBox { IsReadOnly = true, Width = 200, HorizontalAlignment = HorizontalAlignment.Left };
        readonly CheckBox autostart = new CheckBox { Content = "登录 Windows 时自动启动 Deepfall" };
        readonly TextBlock account = Line(""), welcome = Line("欢迎使用 Deepfall。先连上 DeepSeek：填好 API Key 点「验证并保存」，之后按唤醒快捷键呼出小窗，说话或打字都行。");
        readonly PasswordBox key = new PasswordBox { Width = 320, HorizontalAlignment = HorizontalAlignment.Left };
        readonly ListBox blocked = new ListBox { Height = 120 }, found = new ListBox { Height = 140 };
        readonly TextBox search = new TextBox { Width = 220 };
        readonly CheckBox animations = new CheckBox { Content = "电脑操作时显示窗口边框和光标动画" };
        readonly TextBlock note = Line("");
        string? asked;

        public Settings(PanelWindow panel)
        {
            this.panel = panel;
            Title = "Deepfall 设置"; Width = 520; Height = 480; WindowStartupLocation = WindowStartupLocation.CenterScreen;
            hotkey.PreviewKeyDown += (_, e) =>
            {
                var k = e.Key == Key.System ? e.SystemKey : e.Key;
                e.Handled = true;
                if (k is Key.LeftAlt or Key.RightAlt or Key.LeftCtrl or Key.RightCtrl or Key.LeftShift or Key.RightShift or Key.LWin or Key.RWin) return;
                var gesture = string.Join("+", new[] { (ModifierKeys.Control, "Ctrl"), (ModifierKeys.Alt, "Alt"), (ModifierKeys.Shift, "Shift"), (ModifierKeys.Windows, "Windows") }
                    .Where(m => Keyboard.Modifiers.HasFlag(m.Item1)).Select(m => m.Item2).Concat(new[] { k.ToString() }));
                Say(Hotkey.Valid(gesture) && panel.SetHotkey(gesture) ? "唤醒快捷键改成了 " + gesture + "。" : gesture + " 用不了（要带 Ctrl 或 Alt，且没被别的程序占用）。");
                hotkey.Text = panel.HotkeyText;
            };
            autostart.Click += (_, __) => Autostart.Set(autostart.IsChecked == true);
            animations.Click += (_, __) => panel.Send(new { action = animations.IsChecked == true ? "animations-on" : "animations-off" });
            tabs.Items.Add(Tab("general", "常规", Line("唤醒快捷键（点一下再按新组合，默认 Alt+Space）："), hotkey, autostart));
            tabs.Items.Add(Tab("account", "DeepSeek 账号", welcome, account, Line("API Key（只存进 Windows 凭据管理器，不写文件）："), key,
                Row(Act("验证并保存", async () => await SaveKey()), Act("删除密钥", () => { Native.DeleteSecret(Native.KeyTarget); Say("密钥已删除。"); panel.RestartHost(); }),
                    Act("去 DeepSeek 开放平台拿 Key", () => Open("https://platform.deepseek.com/api_keys")))));
            tabs.Items.Add(Tab("blocklist", "禁止名单", Line("名单里的应用 Deepfall 一律不碰："), blocked,
                Row(Act("移出名单", () => { if (blocked.SelectedItem is ListBoxItem { Tag: JObject a }) panel.Send(new { action = "unblock", text = a.ToString() }); })),
                Line("从电脑上的应用里挑（名字与 Windows 显示的一致）："), Row(search, Act("查找", Find)), found,
                Row(Act("加入禁止名单", () => { if (found.SelectedItem is ListBoxItem { Tag: JObject a }) panel.Send(new { action = "block", text = a.ToString() }); }))));
            tabs.Items.Add(Tab("experience", "体验", animations, Line("语音：点麦克风或按唤醒快捷键开始连续听，停顿约 1.5 秒自动发送；没有麦克风时直接打字。")));
            tabs.Items.Add(Tab("about", "关于", Line("Deepfall " + Updates.Version + " for Windows"),
                Row(Act("检查更新", async () => { Say("正在检查…"); try { Say(await Updates.Check()); } catch (Exception e) { Say("没检查成：" + e.Message); } }),
                    Act("打开数据文件夹", () => Open(Paths.Data)), Act("卸载…", () => Open("ms-settings:appsfeatures"))),
                Line("卸载只删程序，你的设置、禁止名单和小本子留在数据文件夹里；要彻底清除，卸载后删掉这个文件夹。")));
            var root = new DockPanel();
            DockPanel.SetDock(note, Dock.Bottom);
            note.Margin = new Thickness(16, 0, 16, 12);
            root.Children.Add(note);
            root.Children.Add(tabs);
            Content = root;
            search.KeyDown += (_, e) => { if (e.Key == Key.Enter) Find(); };
        }

        public void Show(string? tab)
        {
            welcome.Visibility = tab == "account" && Native.ReadSecret(Native.KeyTarget) == null ? Visibility.Visible : Visibility.Collapsed;
            if (tab != null) tabs.SelectedItem = tabs.Items.Cast<TabItem>().First(t => (string)t.Tag == tab);
            Refresh();
            Show();
            Activate();
        }

        public void Refresh()
        {
            hotkey.Text = panel.HotkeyText;
            autostart.IsChecked = Autostart.On;
            animations.IsChecked = panel.Animations;
            var stored = Native.ReadSecret(Native.KeyTarget) != null;
            var provider = (string?)panel.State["provider"];
            account.Text = stored ? "已连接：专用 API Key（存在 Windows 凭据管理器）" : provider != null ? "已连接：" + provider : "还没连接 DeepSeek。";
            blocked.Items.Clear();
            foreach (var a in panel.Blocked.OfType<JObject>()) blocked.Items.Add(new ListBoxItem { Content = (string?)a["name"], Tag = a });
        }

        void Find() { asked = Guid.NewGuid().ToString(); found.Items.Clear(); Say("正在找…"); panel.Send(new { action = "find", text = search.Text, id = asked }); }
        public void Found(JArray items)
        {
            found.Items.Clear();
            foreach (var a in items.OfType<JObject>()) found.Items.Add(new ListBoxItem { Content = (string?)a["name"], ToolTip = (string?)a["id"], Tag = a });
            Say(items.Count == 0 ? "没找到，换个名字试试。" : "找到 " + items.Count + " 个，选中后点「加入禁止名单」。");
        }

        // A free model-list call checks the key before it is stored, as the Mac does.
        async Task SaveKey()
        {
            var value = key.Password.Trim();
            if (value.Length == 0) { Say("先填 API Key。"); return; }
            Say("正在验证…");
            ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
            using var http = new HttpClient { Timeout = TimeSpan.FromSeconds(15) };
            http.DefaultRequestHeaders.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", value);
            HttpStatusCode code;
            try { code = (await http.GetAsync("https://api.deepseek.com/models")).StatusCode; }
            catch { Say("连不上 DeepSeek，检查一下网络再试。"); return; }
            if (code == HttpStatusCode.Unauthorized || code == HttpStatusCode.Forbidden) { Say("这个 API Key 无效，核对后再试。"); return; }
            if (code != HttpStatusCode.OK) { Say("DeepSeek 暂时没回应（" + (int)code + "），过一会儿再试。"); return; }
            Native.SaveSecret(Native.KeyTarget, value);
            key.Clear();
            Say("验证通过，已保存，后台正在用新密钥重启。");
            welcome.Visibility = Visibility.Collapsed;
            panel.RestartHost();
            Refresh();
        }

        void Say(string text) => note.Text = text;
        static void Open(string target) { try { Process.Start(new ProcessStartInfo(target) { UseShellExecute = true }); } catch { } }
        static TextBlock Line(string text) => new TextBlock { Text = text, TextWrapping = TextWrapping.Wrap, Margin = new Thickness(0, 6, 0, 6) };
        static Button Act(string text, Action click) { var b = new Button { Content = text, Padding = new Thickness(10, 3, 10, 3), Margin = new Thickness(0, 4, 8, 4) }; b.Click += (_, __) => click(); return b; }
        static Button Act(string text, Func<Task> click) { var b = new Button { Content = text, Padding = new Thickness(10, 3, 10, 3), Margin = new Thickness(0, 4, 8, 4) }; b.Click += async (_, __) => await click(); return b; }
        static StackPanel Row(params UIElement[] items) { var p = new StackPanel { Orientation = Orientation.Horizontal }; foreach (var i in items) p.Children.Add(i); return p; }
        static TabItem Tab(string tag, string header, params UIElement[] items)
        {
            var p = new StackPanel { Margin = new Thickness(12) };
            foreach (var i in items) p.Children.Add(i);
            return new TabItem { Header = header, Tag = tag, Content = new ScrollViewer { Content = p, VerticalScrollBarVisibility = ScrollBarVisibility.Auto } };
        }
    }
}
