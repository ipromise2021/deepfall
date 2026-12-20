using System;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using Deepfall;
using Xunit;

public class CoreTests
{
    // The same checks as DSH's validateWave (dsh-experimental-speech-to-text/src/wave.ts).
    static bool Canonical(byte[] d) =>
        d.Length >= 46 && Encoding.ASCII.GetString(d, 0, 4) == "RIFF" && Encoding.ASCII.GetString(d, 8, 4) == "WAVE" && Encoding.ASCII.GetString(d, 12, 4) == "fmt "
        && BitConverter.ToUInt32(d, 16) == 16 && BitConverter.ToUInt16(d, 20) == 1 && BitConverter.ToUInt16(d, 22) == 1
        && BitConverter.ToUInt32(d, 24) == 16000 && BitConverter.ToUInt32(d, 28) == 32000 && BitConverter.ToUInt16(d, 32) == 2 && BitConverter.ToUInt16(d, 34) == 16
        && Encoding.ASCII.GetString(d, 36, 4) == "data" && BitConverter.ToUInt32(d, 4) == d.Length - 8 && BitConverter.ToUInt32(d, 40) == d.Length - 44 && (d.Length - 44) % 2 == 0;

    [Fact]
    public void WavHasTheCanonical44ByteHeader()
    {
        var pcm = new byte[32000];
        var wav = Wav.Encode(pcm);
        Assert.Equal(44 + pcm.Length, wav.Length);
        Assert.True(Canonical(wav));
        var folder = Path.Combine(Path.GetTempPath(), "df-wav-" + Guid.NewGuid().ToString("N"));
        var path = Wav.Save(pcm, folder);
        Assert.Matches(new Regex(@"^deepfall-voice-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.wav$"), Path.GetFileName(path));
        Assert.True(Canonical(File.ReadAllBytes(path)));
        Directory.Delete(folder, true);
    }

    static short[] Tone(double seconds, double amplitude, int seed = 1)
    {
        var random = new Random(seed);
        return Enumerable.Range(0, (int)(seconds * 16000)).Select(i => (short)(32767 * (amplitude * Math.Sin(2 * Math.PI * 220 * i / 16000) + 0.0008 * (random.NextDouble() - 0.5)))).ToArray();
    }

    static (int count, int[] lengths, string events) Run(params short[][] parts)
    {
        var gate = new Segmenter();
        var lengths = new System.Collections.Generic.List<int>();
        var events = new StringBuilder();
        gate.Utterance += b => lengths.Add(b.Length / 2);
        gate.SpeakingChanged += s => events.Append(s ? "+" : "-");
        foreach (var p in parts) for (var i = 0; i < p.Length; i += 1600) gate.Feed(p.Skip(i).Take(1600).ToArray());
        return (lengths.Count, lengths.ToArray(), events.ToString());
    }

    [Fact]
    public void OneUtteranceAfterAPauseWithLeadInAndTail()
    {
        var (count, lengths, events) = Run(Tone(2, 0), Tone(1, 0.2), Tone(2, 0));
        Assert.Equal(1, count);
        Assert.Equal("+-", events);
        // 1 s of speech, the lead-in kept before the first voiced frames (up to 1.25 s) and 0.25 s after the last.
        Assert.InRange(lengths[0], (int)(1.2 * 16000), (int)(2.6 * 16000));
    }

    [Fact]
    public void QuietRoomAndShortClicksSendNothing()
    {
        var click = Tone(0.06, 0.3);
        Assert.Equal(0, Run(Tone(3, 0), click, Tone(3, 0)).count);
        Assert.Equal(0, Run(Tone(5, 0)).count);
    }

    [Fact]
    public void A115SecondMonologueIsSentNotDropped()
    {
        var (count, lengths, _) = Run(Tone(117, 0.2));
        Assert.True(count >= 1);
        Assert.InRange(lengths[0], Segmenter.Limit, Segmenter.Limit + Segmenter.Frame);
    }

    [Fact]
    public void OneLinePerMessage()
    {
        var line = Lines.Encode(new { action = "submit", text = "第一行\n第二行" });
        Assert.EndsWith("\n", line);
        Assert.Equal(1, line.Count(c => c == '\n'));
        Assert.Equal("status", (string?)Lines.Decode("{\"type\":\"status\",\"phase\":\"active\"}")!["type"]);
        Assert.Null(Lines.Decode("{\"phase\":\"active\"}"));
        Assert.Null(Lines.Decode("not json"));
        Assert.Null(Lines.Decode(""));
        Assert.Matches(new Regex("^deepfall-[0-9a-f]{32}$"), Lines.PipeName());
        Assert.NotEqual(Lines.PipeName(), Lines.PipeName());
    }

    [Fact]
    public void YieldOnlyToTheTargetApp()
    {
        Assert.True(Target.Matches("WPS Office", "wps", "wps.exe", @"C:\Program Files\WPS\wps.exe", "wps office"));
        Assert.True(Target.Matches(@"C:\Windows\notepad.exe", "notepad", null, @"c:\windows\NOTEPAD.EXE"));
        Assert.False(Target.Matches("记事本", "chrome", "chrome.exe", null, "Google Chrome"));
        Assert.False(Target.Matches(null, "notepad"));
    }

    [Fact]
    public void DataStaysOutsideTheInstallFolder()
    {
        Assert.NotEqual("Deepfall", Paths.PackId);
        Assert.False(Paths.Inside(Paths.Data, Paths.InstallRoot));
        Assert.True(Paths.Inside(Paths.Voice, Paths.Data));
        Assert.True(Paths.Inside(Paths.Home, Paths.Data));
        Assert.True(Paths.Inside(Paths.Pnpm, Paths.Data));
        Assert.EndsWith(Path.Combine("Deepfall", "Data"), Paths.Data);
    }

    [Fact]
    public void TheJobEndsTheHostButLetsDshsHelperBreakAway()
    {
        Assert.Equal(0x2000 | 0x800, Native.JobFlags);
        Assert.Equal(0, Native.JobFlags & 0x1000);
    }
}
