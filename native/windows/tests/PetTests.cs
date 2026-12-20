using System;
using System.IO;
using System.Linq;
using Deepfall;
using Newtonsoft.Json.Linq;
using Xunit;

// The pet's plain logic: its state, where it and the panel go (at 100 % and 200 %), skins read and imported safely.
public class PetTests
{
    static Native.Rect R(int l, int t, int r, int b) => new Native.Rect { Left = l, Top = t, Right = r, Bottom = b };
    static string Folder() { var d = Path.Combine(Path.GetTempPath(), "df-pet-" + Guid.NewGuid().ToString("N")); Directory.CreateDirectory(d); return d; }
    // A PNG header is all the reader looks at for the size; the WPF test below decodes real pictures.
    static void Png(string path, int w, int h)
    {
        var b = new byte[33];
        new byte[] { 0x89, (byte)'P', (byte)'N', (byte)'G', 13, 10, 26, 10, 0, 0, 0, 13, (byte)'I', (byte)'H', (byte)'D', (byte)'R' }.CopyTo(b, 0);
        for (var i = 0; i < 4; i++) { b[16 + i] = (byte)(w >> (24 - 8 * i)); b[20 + i] = (byte)(h >> (24 - 8 * i)); }
        File.WriteAllBytes(path, b);
    }

    [Fact]
    public void TheMoodKeepsTheMacsOrder()
    {
        Assert.Equal(("wait", true), Pet.Mood("stopping", false, true, true, true, true, true));
        Assert.Equal(("wait", true), Pet.Mood("ready", true, true, false, false, false, true));
        // Speech heard is listening; an open, quiet microphone never covers recognising, working or a sent line.
        Assert.Equal(("listening", true), Pet.Mood("active", false, true, true, false, false, true));
        Assert.Equal(("thinking", true), Pet.Mood("active", false, false, true, false, false, true));
        Assert.Equal(("working", true), Pet.Mood("active", false, false, false, false, false, true));
        Assert.Equal(("thinking", true), Pet.Mood("ready", false, false, false, true, false, true));
        Assert.Equal(("wait", false), Pet.Mood("paused", false, false, false, false, true, true));
        Assert.Equal(("thinking", false), Pet.Mood("ready", false, false, false, false, true, true));
        Assert.Equal(("listening", false), Pet.Mood("ready", false, false, false, false, false, true));
        Assert.Equal(("idle", false), Pet.Mood("off", false, false, false, false, false, false));
    }

    [Theory]
    [InlineData(1)]
    [InlineData(2)]
    public void ThePanelOpensBesideThePetAndStaysOnItsMonitor(int scale)
    {
        // A 1920 × 1040 work area (taskbar below), in pixels at 100 % or 200 %.
        var work = R(0, 0, 1920 * scale, 1040 * scale);
        int pet = 128 * scale, w = 520 * scale, h = 46 * scale, m = 4 * scale, gap = 8 * scale;
        // Bottom right, where it starts: the card above it, its right edge kept inside, clear of the pet.
        var low = R(work.Right - pet - 16 * scale, work.Bottom - pet - 16 * scale, work.Right - 16 * scale, work.Bottom - 16 * scale);
        var (x, y) = Pet.Anchor(w, h, low, work, m, gap);
        Assert.Equal(work.Right - w - m, x);
        Assert.Equal(low.Top - gap - h, y);
        // Near the top: below it.
        var high = R(800 * scale, 10 * scale, 800 * scale + pet, 10 * scale + pet);
        (x, y) = Pet.Anchor(w, h, high, work, m, gap);
        Assert.Equal(high.Bottom + gap, y);
        Assert.Equal((high.Left + high.Right) / 2 - w / 2, x);
        // At the left edge, the card is pulled inside; a card taller than the room above goes below and is kept whole.
        var left = R(-pet / 2, 500 * scale, pet / 2, 500 * scale + pet);
        Assert.Equal(m, Pet.Anchor(w, h, left, work, m, gap).x);
        var (_, ty) = Pet.Anchor(w, 900 * scale, R(0, 100 * scale, pet, 100 * scale + pet), work, m, gap);
        Assert.InRange(ty, work.Top + m, work.Bottom - m - 900 * scale);
    }

    [Fact]
    public void ADropIsKeptAsAShareOfItsMonitorAndPulledToEdges()
    {
        var work = R(1920, 0, 1920 + 3840, 2100);
        var (x, y) = Pet.Snap(R(1920 + 10, 900, 1920 + 266, 1156), work, 8, 48);
        Assert.Equal((1920 + 8, 900), (x, y));
        var share = Pet.Share(x, y, 256, 256, work, 8);
        Assert.Equal((x, y), Pet.Origin(share, 256, 256, work, 8));
        // The same share on a smaller monitor stays inside it.
        var small = R(0, 0, 1280, 680);
        var (sx, sy) = Pet.Origin(new[] { 1.0, 1.0 }, 128, 128, small, 4);
        Assert.Equal((1280 - 128 - 4, 680 - 128 - 4), (sx, sy));
        Assert.Equal((8, 8), Pet.Origin(new[] { -3.0, -1.0 }, 128, 128, R(4, 4, 1000, 1000), 4));
        // Dragged off the screen, it comes back inside.
        Assert.Equal((4, 680 - 128 - 4), Pet.Snap(R(-500, 900, -372, 1028), small, 4, 24));
    }

    [Fact]
    public void AtTheLeftRightOrTopEdgeItHidesByHalfAndComesOutWhole()
    {
        var work = R(0, 0, 1920, 1040);
        Assert.Equal("left", Pet.Edge(R(10, 400, 138, 528), work, 24));
        Assert.Equal("right", Pet.Edge(R(1920 - 140, 400, 1920 - 12, 528), work, 24));
        Assert.Equal("top", Pet.Edge(R(900, 3, 1028, 131), work, 24));
        Assert.Equal("left", Pet.Edge(R(-60, 400, 68, 528), work, 24));
        Assert.Null(Pet.Edge(R(900, 400, 1028, 528), work, 24));
        // The bottom edge (the taskbar) is no hiding place.
        Assert.Null(Pet.Edge(R(900, 1040 - 130, 1028, 1038), work, 24));
        var pet = R(4, 400, 132, 528);
        Assert.Equal((-64, 400), Pet.Tuck(pet, work, "left", true, 4));
        Assert.Equal((4, 400), Pet.Tuck(R(-64, 400, 64, 528), work, "left", false, 4));
        Assert.Equal((1920 - 64, 400), Pet.Tuck(pet, work, "right", true, 4));
        Assert.Equal((1920 - 128 - 4, 400), Pet.Tuck(pet, work, "right", false, 4));
        Assert.Equal((900, -64), Pet.Tuck(R(900, 4, 1028, 132), work, "top", true, 4));
        // At 200 %: a 256-pixel pet peeks 128 pixels.
        Assert.Equal((3840 - 128, 600), Pet.Tuck(R(3000, 600, 3256, 856), R(0, 0, 3840, 2100), "right", true, 8));
    }

    [Fact]
    public void OnlyAWindowCoveringItsWholeMonitorIsFullScreen()
    {
        var monitor = R(0, 0, 1920, 1080);
        Assert.True(Pet.Covers(R(0, 0, 1920, 1080), monitor));
        // A maximized window's frame reaches 8 pixels past its monitor, which Covers counts; the caption check rules it out.
        Assert.True(Pet.Covers(R(-8, -8, 1928, 1088), monitor));
        Assert.False(Pet.Covers(R(0, 0, 1920, 1040), monitor));
        Assert.False(Pet.Covers(R(1920, 0, 3840, 1080), monitor));
    }

    [Fact]
    public void ASkinReadsPngGridsAndAnActionThatBreaksPlaysIdle()
    {
        var dir = Folder();
        Png(Path.Combine(dir, "idle.png"), 1536, 1536);
        Png(Path.Combine(dir, "done.png"), 1536, 1280);
        Png(Path.Combine(dir, "wait.png"), 4096, 256);
        File.WriteAllText(Path.Combine(dir, "thinking.png"), "not a png");
        File.WriteAllText(Path.Combine(dir, "skin.json"), new JObject { ["scale"] = 2, ["states"] = new JObject {
            ["idle"] = new JObject { ["file"] = "idle.png", ["columns"] = 6, ["count"] = 36, ["ms"] = 100 },
            ["done"] = new JObject { ["file"] = "done.png", ["columns"] = 6, ["count"] = 30, ["ms"] = new JArray(Enumerable.Repeat(60, 30)) },
            ["wait"] = new JObject { ["file"] = "wait.png", ["columns"] = 16, ["count"] = 16 },
            ["thinking"] = new JObject { ["file"] = "thinking.png" },
            ["working"] = new JObject { ["file"] = "../idle.png", ["columns"] = 6 } } }.ToString());
        var skin = Skin.Load(dir)!;
        Assert.Equal(new[] { "done", "idle" }, skin.Clips.Keys.OrderBy(k => k));
        // 256-pixel cells at scale 2: 128 DIP, so 256 sharp pixels at 200 %.
        Assert.Equal((128.0, 128.0), (skin.Width, skin.Height));
        var idle = skin.Clips["idle"];
        Assert.Equal(36, idle.Count);
        Assert.Equal(0.1, idle.Delays[0]);
        Assert.Equal((0, 0, 256, 256), idle.Cell(0));
        Assert.Equal((256 * 5, 0, 256, 256), idle.Cell(5));
        Assert.Equal((0, 256, 256, 256), idle.Cell(6));
        Assert.Equal((256 * 5, 256 * 5, 256, 256), idle.Cell(35));
        Assert.Equal(0.06, skin.Clips["done"].Delays[29]);
        // Frame times never go below 40 ms; a grid count that does not match its times is refused.
        Assert.Equal(0.04, Skin.Read(dir, "idle.png", new JObject { ["columns"] = 6, ["count"] = 36, ["ms"] = 5 }).Delays[0]);
        Assert.Throws<Refusal>(() => Skin.Read(dir, "idle.png", new JObject { ["columns"] = 6, ["count"] = 3, ["ms"] = new JArray(1, 2) }));
        // Without a readable idle there is no skin.
        File.WriteAllText(Path.Combine(dir, "idle.png"), "broken");
        Assert.Null(Skin.Load(dir));
        Assert.Null(Skin.Load(Path.Combine(dir, "missing")));
        Directory.Delete(dir, true);
    }

    [Fact]
    public void OnlyPlainPicturesInsideTheFolderAreRead()
    {
        var dir = Folder();
        Png(Path.Combine(dir, "a.png"), 64, 64);
        Directory.CreateDirectory(Path.Combine(dir, "sub"));
        Png(Path.Combine(dir, "sub", "b.png"), 64, 64);
        Assert.EndsWith("a.png", Skin.File(dir, "a.png"));
        Assert.EndsWith("b.png", Skin.File(dir, "sub/b.png"));
        foreach (var bad in new[] { "../a.png", "sub/../a.png", "/etc/a.png", "C:/a.png", @"sub\b.png", "./a.png", "a.gif", "", "sub//b.png", "missing.png", "a.png:x.png" })
            Assert.Throws<Refusal>(() => Skin.File(dir, bad));
        using (var f = File.Create(Path.Combine(dir, "big.png"))) f.SetLength((8 << 20) + 1);
        Assert.Throws<Refusal>(() => Skin.File(dir, "big.png"));
#if NET
        // A link inside the folder (where this machine may make one) is never followed.
        try { File.CreateSymbolicLink(Path.Combine(dir, "link.png"), Path.Combine(dir, "a.png")); } catch (Exception) { }
        if (File.Exists(Path.Combine(dir, "link.png"))) Assert.Throws<Refusal>(() => Skin.File(dir, "link.png"));
        try { Directory.CreateSymbolicLink(Path.Combine(dir, "out"), Path.Combine(dir, "sub")); } catch (Exception) { }
        if (Directory.Exists(Path.Combine(dir, "out"))) Assert.Throws<Refusal>(() => Skin.File(dir, "out/b.png"));
#endif
        Directory.Delete(dir, true);
    }

    [Fact]
    public void AnImportIsCheckedInStagingAndOnlyThenBecomesASkin()
    {
        var shelf = Folder();
        // skin.json: the pictures it names are copied under action names; other keys and files stay behind.
        var src = Folder();
        Png(Path.Combine(src, "sit.png"), 512, 256);
        File.WriteAllText(Path.Combine(src, "run.exe"), "MZ");
        File.WriteAllText(Path.Combine(src, "skin.json"), new JObject { ["name"] = "猫", ["author"] = "me", ["license"] = "CC0", ["run"] = "run.exe",
            ["states"] = new JObject { ["idle"] = new JObject { ["file"] = "sit.png", ["columns"] = 2, ["count"] = 2, ["ms"] = 200 } } }.ToString());
        var id = Shelf.Install(src, (_, __, ___) => throw new InvalidOperationException(), shelf);
        var dir = Shelf.Folder("skin:" + id, shelf)!;
        Assert.Equal(new[] { "idle.png", "skin.json" }, Directory.GetFiles(dir).Select(Path.GetFileName).OrderBy(n => n, StringComparer.Ordinal));
        Assert.Null(Skin.Manifest(dir)!["run"]);
        Assert.Equal(new[] { id, "猫", "me", "CC0" }, Shelf.List(shelf).Single());
        // A single PNG becomes idle.
        var one = Folder();
        Png(Path.Combine(one, "pet.png"), 200, 200);
        var still = Skin.Load(Shelf.Folder("skin:" + Shelf.Install(one, (_, __, ___) => { }, shelf), shelf)!)!;
        Assert.Equal(0, still.Clips["idle"].Columns);
        Assert.Equal(100, still.Width);
        // pet.json: the cutter gets its atlas and size and writes the strips; the manifest names every classic row.
        var pet = Folder();
        Png(Path.Combine(pet, "sheet.png"), 1536, 2288);
        File.WriteAllText(Path.Combine(pet, "pet.json"), "{\"displayName\":\"狗\",\"spriteVersionNumber\":2,\"spritesheetPath\":\"sheet.png\"}");
        var cut = Shelf.Install(pet, (atlas, tall, stage) =>
        {
            Assert.Equal(2288, tall);
            Assert.EndsWith("sheet.png", atlas);
            foreach (var (act, _, ms) in Shelf.Classic) Png(Path.Combine(stage, act + ".png"), 192 * ms.Length, 208);
        }, shelf);
        var dog = Skin.Load(Shelf.Folder("skin:" + cut, shelf)!)!;
        Assert.Equal(5, dog.Clips.Count);
        Assert.Equal(Math.Round(192 / 1.625), dog.Width);
        // A refused folder leaves nothing behind; a leftover staging folder goes at the next listing, unless an import runs.
        var empty = Folder();
        Assert.Throws<Refusal>(() => Shelf.Install(empty, (_, __, ___) => { }, shelf));
        File.WriteAllText(Path.Combine(empty, "skin.json"), "{\"states\":{\"idle\":{\"file\":\"../sit.png\"}}}");
        Assert.Throws<Refusal>(() => Shelf.Install(empty, (_, __, ___) => { }, shelf));
        Assert.Equal(3, Directory.GetDirectories(shelf).Length);
        Directory.CreateDirectory(Path.Combine(shelf, ".staging-left"));
        Assert.Equal(3, Shelf.List(shelf, importing: true).Count);
        Assert.True(Directory.Exists(Path.Combine(shelf, ".staging-left")));
        Assert.Equal(3, Shelf.List(shelf).Count);
        Assert.False(Directory.Exists(Path.Combine(shelf, ".staging-left")));
        foreach (var d in new[] { shelf, src, one, pet, empty }) Directory.Delete(d, true);
    }

    [Fact]
    public void BluebellIsTheDefaultLookAndOnlyRealSkinIdsAreFolders()
    {
        var folder = Folder();
        var path = Path.Combine(folder, "panel.json");
        File.WriteAllText(path, "{\"Hotkey\":\"Ctrl+Space\",\"Theme\":\"dark\"}");
        var old = Prefs.Load(path);
        Assert.Equal("bluebell", old.Appearance);
        Assert.True(old.MascotAnimate);
        old.MascotPos.Screen = @"\\.\DISPLAY2";
        old.MascotPos.Edge = "left";
        old.MascotPos.At[@"\\.\DISPLAY2"] = new[] { 0.25, 1.0 };
        old.Appearance = "capsule";
        old.Save(path);
        var back = Prefs.Load(path);
        Assert.Equal(("capsule", "left", 0.25), (back.Appearance, back.MascotPos.Edge, back.MascotPos.At[@"\\.\DISPLAY2"][0]));
        Directory.Delete(folder, true);

        Assert.Equal("B", Shelf.Folder("bluebell", "S", "B"));
        Assert.Equal("B", Shelf.Folder(null, "S", "B"));
        Assert.Null(Shelf.Folder("capsule", "S", "B"));
        var id = Guid.NewGuid().ToString("N");
        Assert.Equal(Path.Combine("S", id), Shelf.Folder("skin:" + id, "S", "B"));
        foreach (var bad in new[] { "skin:", "skin:..", "skin:../x", "skin:.staging-" + id, "skin:" + id + "/..", "purple" }) Assert.Null(Shelf.Folder(bad, "S", "B"));
    }

#if NETFRAMEWORK
    // WPF's own PNG decoder and cropping, as the pet plays a grid; a community atlas cut into strips.
    static string Grid(string path, int w, int h, int columns, int count)
    {
        var pixels = new byte[w * h * 4];
        for (var i = 0; i < count; i++)
            for (var y = 0; y < h / ((count + columns - 1) / columns); y++)
                for (var x = 0; x < w / columns; x++)
                {
                    var o = ((i / columns * (h / ((count + columns - 1) / columns)) + y) * w + i % columns * (w / columns) + x) * 4;
                    pixels[o] = (byte)i; pixels[o + 3] = 255;
                }
        var png = new System.Windows.Media.Imaging.PngBitmapEncoder();
        png.Frames.Add(System.Windows.Media.Imaging.BitmapFrame.Create(System.Windows.Media.Imaging.BitmapSource.Create(w, h, 96, 96, System.Windows.Media.PixelFormats.Bgra32, null, pixels, w * 4)));
        using (var f = File.Create(path)) png.Save(f);
        return path;
    }

    [Fact]
    public void AGridIsDecodedOnceAndCutFrameByFrame()
    {
        var dir = Folder();
        Grid(Path.Combine(dir, "idle.png"), 6 * 32, 2 * 32, 6, 8);
        var clip = Skin.Read(dir, "idle.png", new JObject { ["columns"] = 6, ["count"] = 8, ["ms"] = 100 });
        var atlas = Mascot.Decode(clip);
        Assert.True(atlas.IsFrozen);
        for (var i = 0; i < clip.Count; i++)
        {
            var frame = Mascot.Cut(atlas, clip, i);
            var px = new byte[4];
            frame.CopyPixels(new System.Windows.Int32Rect(5, 5, 1, 1), px, 4, 0);
            Assert.Equal((32, 32, (byte)i), (frame.PixelWidth, frame.PixelHeight, px[0]));
        }
        // A grid that claims more cells than the picture holds is refused before it plays.
        Assert.Throws<Refusal>(() => Mascot.Decode(new Clip { File = clip.File, Columns = 6, Width = 32, Height = 64, Delays = new double[8] }));
        Directory.Delete(dir, true);
    }

    // As the pet does it: the grid read on a worker thread, then cut, frozen and shown on a UI thread of its own.
    [Fact]
    public async System.Threading.Tasks.Task AGridReadOnAWorkerThreadPlaysOnAnotherUiThread()
    {
        var dir = Folder();
        Grid(Path.Combine(dir, "idle.png"), 6 * 32, 2 * 32, 6, 8);
        var clip = Skin.Read(dir, "idle.png", new JObject { ["columns"] = 6, ["count"] = 8, ["ms"] = 100 });
        var atlas = await System.Threading.Tasks.Task.Run(() => Mascot.Decode(clip));
        Exception? error = null;
        var ui = new System.Threading.Thread(() =>
        {
            var dispatcher = System.Windows.Threading.Dispatcher.CurrentDispatcher;
            dispatcher.BeginInvoke(new Action(() =>
            {
                try
                {
                    var pic = new System.Windows.Controls.Image();
                    for (var i = 0; i < clip.Count; i++)
                    {
                        pic.Source = Mascot.Cut(atlas, clip, i);
                        var px = new byte[4];
                        ((System.Windows.Media.Imaging.BitmapSource)pic.Source).CopyPixels(new System.Windows.Int32Rect(5, 5, 1, 1), px, 4, 0);
                        Assert.Equal((byte)i, px[0]);
                    }
                }
                catch (Exception e) { error = e; }
                finally { dispatcher.InvokeShutdown(); }
            }));
            System.Windows.Threading.Dispatcher.Run();
        });
        ui.SetApartmentState(System.Threading.ApartmentState.STA);
        ui.Start();
        Assert.True(ui.Join(TimeSpan.FromSeconds(30)));
        Assert.Null(error);
        Directory.Delete(dir, true);
    }

    [Fact]
    public void ACommunityAtlasIsCutIntoOneStripPerAction()
    {
        var dir = Folder();
        var stage = Directory.CreateDirectory(Path.Combine(dir, "stage")).FullName;
        Grid(Path.Combine(dir, "sheet.png"), 1536, 1872, 8, 72);
        Mascot.CutClassic(Path.Combine(dir, "sheet.png"), 1872, stage);
        foreach (var (act, _, ms) in Shelf.Classic) Assert.Equal((192 * ms.Length, 208), Skin.Png(Path.Combine(stage, act + ".png")));
        Assert.Throws<Refusal>(() => Mascot.CutClassic(Path.Combine(dir, "sheet.png"), 2288, stage));
        File.WriteAllText(Path.Combine(dir, "bad.webp"), "RIFF");
        Assert.Throws<Refusal>(() => Mascot.CutClassic(Path.Combine(dir, "bad.webp"), 1872, stage));
        Directory.Delete(dir, true);
    }
#endif
}
