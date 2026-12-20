// Deepfall's look on Windows, shared by the panel, the settings window and the tray menu: Windows 11's own
// Fluent controls from WPF-UI in their dark theme, the Mac panel's colours, the DSH whale and one font.
using System;
using System.IO;
using System.Reflection;
using System.Text.RegularExpressions;
using System.Windows;
using System.Windows.Media;
using System.Windows.Media.Animation;
using Path = System.Windows.Shapes.Path;
using Wpf.Ui.Appearance;
using Wpf.Ui.Markup;
using Ui = Wpf.Ui.Controls;

namespace Deepfall
{
    static class Look
    {
        public static readonly FontFamily Font = new FontFamily("Segoe UI Variable Text, Microsoft YaHei UI");
        public static readonly Color Accent = Color.FromRgb(0x3B, 0x82, 0xF6), Deep = Color.FromRgb(0x25, 0x63, 0xEB);
        public static readonly Brush Text = Frozen("#F3F5F8"), Dim = Frozen("#9AA3B2"), Warm = Frozen("#FDBA74"), Listen = Frozen("#22D3EE"),
            Busy = Frozen("#3B82F6"), Aside = Frozen("#FBBF24"), Quiet = Frozen("#64748B"), Line = Frozen("#1AFFFFFF");

        // The whole app in WPF-UI's dark theme with Deepfall blue as the accent.
        public static void Apply(Application app)
        {
            app.Resources.MergedDictionaries.Add(new ThemesDictionary { Theme = ApplicationTheme.Dark });
            app.Resources.MergedDictionaries.Add(new ControlsDictionary());
            // Deepfall blue as is (the dark theme would lighten it), with white text on it as on the Mac.
            ApplicationAccentColorManager.Apply(Accent, Deep, Accent, Color.FromRgb(0x60, 0xA5, 0xFA));
            app.Resources["TextOnAccentFillColorPrimary"] = Colors.White;
            app.Resources["TextOnAccentFillColorPrimaryBrush"] = Brushes.White;
            app.Resources["ContentControlThemeFontFamily"] = Font;
        }

        public static Brush Frozen(string hex) { var b = (Brush)new BrushConverter().ConvertFromString(hex)!; b.Freeze(); return b; }

        // DSH's whale from the Mac panel's own Whale.svg, parsed once.
        static Geometry? whale;
        public static Path Whale(double height)
        {
            if (whale == null)
            {
                using var s = new StreamReader(Assembly.GetExecutingAssembly().GetManifestResourceStream("Whale.svg")!);
                whale = Geometry.Parse("F1 " + Regex.Match(s.ReadToEnd(), " d=\"([^\"]+)\"").Groups[1].Value);
                whale.Freeze();
            }
            return new Path { Data = whale, Fill = Frozen("#578AFF"), Stretch = Stretch.Uniform, Height = height, VerticalAlignment = VerticalAlignment.Center, SnapsToDevicePixels = true };
        }

        public static Ui.SymbolIcon Icon(Ui.SymbolRegular symbol, double size = 16) => new Ui.SymbolIcon { Symbol = symbol, FontSize = size };

        // A round, borderless icon button with WPF-UI's own hover and pressed fill.
        public static Ui.Button Round(Ui.SymbolRegular symbol, string tip, Action click)
        {
            var b = new Ui.Button { Icon = Icon(symbol, 17), ToolTip = tip, Appearance = Ui.ControlAppearance.Transparent, Width = 32, Height = 32, Padding = new Thickness(0),
                CornerRadius = new CornerRadius(16), BorderThickness = new Thickness(0), Foreground = Dim, Focusable = false, Margin = new Thickness(2, 0, 0, 0),
                HorizontalContentAlignment = HorizontalAlignment.Center, VerticalContentAlignment = VerticalAlignment.Center };
            b.Click += (_, __) => click();
            return b;
        }

        // A soft opacity breath while thinking or getting ready; none when still.
        public static void Breathe(UIElement e, double seconds)
        {
            if (seconds <= 0) { e.BeginAnimation(UIElement.OpacityProperty, null); e.Opacity = 1; return; }
            e.BeginAnimation(UIElement.OpacityProperty, new DoubleAnimation(1, 0.3, TimeSpan.FromSeconds(seconds))
                { AutoReverse = true, RepeatBehavior = RepeatBehavior.Forever, EasingFunction = new SineEase { EasingMode = EasingMode.EaseInOut } });
        }
    }
}
