// Continuous listening, as on the Mac: the default microphone through WASAPI, resampled to 16 kHz mono
// PCM16, cut into utterances by Segmenter. A device change (a Bluetooth headset switching to its call
// profile, a plugged or unplugged mic) rebuilds the capture after it settles; no audio for 3 s rebuilds once,
// and 3 more silent seconds after that (a receiver whose headset is off sends only zeros) end listening with a hint.
using System;
using System.Threading;
using NAudio.CoreAudioApi;
using NAudio.CoreAudioApi.Interfaces;
using NAudio.Wave;
using NAudio.Wave.SampleProviders;

namespace Deepfall
{
    sealed class Voice : IMMNotificationClient, IDisposable
    {
        readonly SynchronizationContext ui;
        readonly MMDeviceEnumerator devices = new MMDeviceEnumerator();
        public readonly Segmenter Gate = new Segmenter();
        WasapiCapture? capture;
        BufferedWaveProvider? buffer;
        ISampleProvider? resampled;
        Timer? retry, watch;
        bool active, rebuilt;
        int failures;
        public bool Ready { get; private set; }
        public event Action? Changed;
        public event Action? Lost;
        public event Action? Silent;

        public Voice(SynchronizationContext ui) { this.ui = ui; }
        public static bool HasMicrophone() { using var d = new MMDeviceEnumerator(); return d.HasDefaultAudioEndpoint(DataFlow.Capture, Role.Communications); }

        public void Start()
        {
            active = true;
            devices.RegisterEndpointNotificationCallback(this);
            Run();
        }

        void Run()
        {
            var device = devices.GetDefaultAudioEndpoint(DataFlow.Capture, Role.Communications);
            var c = new WasapiCapture(device, true, 50);
            // Float at the device's own rate and channels: always accepted in shared mode, whatever its mix format's layout.
            using (var client = device.AudioClient) c.WaveFormat = WaveFormat.CreateIeeeFloatWaveFormat(client.MixFormat.SampleRate, client.MixFormat.Channels);
            buffer = new BufferedWaveProvider(c.WaveFormat) { DiscardOnBufferOverflow = true, ReadFully = false, BufferDuration = TimeSpan.FromSeconds(5) };
            resampled = new WdlResamplingSampleProvider(new Downmix(buffer.ToSampleProvider()), Segmenter.Rate);
            var floats = new float[4096];
            c.DataAvailable += (_, e) =>
            {
                if (capture != c) return;
                buffer.AddSamples(e.Buffer, 0, e.BytesRecorded);
                int n;
                while ((n = resampled.Read(floats, 0, floats.Length)) > 0)
                {
                    var pcm = new short[n];
                    var real = false;
                    for (var i = 0; i < n; i++) { pcm[i] = (short)Math.Max(-32768, Math.Min(32767, floats[i] * 32767)); real |= pcm[i] != 0; }
                    ui.Post(_ => { if (capture != c) return; if (!Ready && real) { Ready = true; rebuilt = false; Changed?.Invoke(); } Gate.Feed(pcm); }, null);
                }
            };
            c.RecordingStopped += (_, e) => { if (capture == c && active) ui.Post(__ => Rebuild(e.Exception == null ? 200 : 500), null); };
            capture = c;
            Ready = false;
            c.StartRecording();
            // No audio within 3 s: rebuild once; still none 3 s after that: tell the panel. Audio coming through resets both.
            watch?.Dispose();
            watch = new Timer(_ => ui.Post(__ =>
            {
                if (!active || capture != c || Ready) return;
                if (!rebuilt) { rebuilt = true; Rebuild(0); } else { Stop(); Silent?.Invoke(); }
            }, null), null, 3000, Timeout.Infinite);
            Changed?.Invoke();
        }

        void Rebuild(int delay)
        {
            retry?.Dispose();
            retry = new Timer(_ => ui.Post(__ =>
            {
                if (!active) return;
                Halt();
                try { Run(); failures = 0; }
                catch { if (++failures < 3) Rebuild(500); else { Stop(); Lost?.Invoke(); } }
            }, null), null, delay, Timeout.Infinite);
        }

        void Halt()
        {
            var c = capture;
            capture = null;
            if (c == null) return;
            try { c.StopRecording(); } catch { }
            c.Dispose();
        }

        public void Stop()
        {
            active = false;
            retry?.Dispose();
            watch?.Dispose();
            try { devices.UnregisterEndpointNotificationCallback(this); } catch { }
            Halt();
        }
        public void Dispose() { Stop(); devices.Dispose(); }

        // Device notifications arrive on a system thread; debounce on the UI thread.
        public void OnDefaultDeviceChanged(DataFlow flow, Role role, string id) { if (flow == DataFlow.Capture && role == Role.Communications) ui.Post(_ => { if (active) { Ready = false; Changed?.Invoke(); Rebuild(300); } }, null); }
        public void OnDeviceStateChanged(string id, DeviceState state) { if (active && state != DeviceState.Active) ui.Post(_ => Rebuild(300), null); }
        public void OnDeviceAdded(string id) { }
        public void OnDeviceRemoved(string id) { }
        public void OnPropertyValueChanged(string id, PropertyKey key) { }

        // Any channel count to mono by averaging, as the Mac converter's downmix does.
        sealed class Downmix : ISampleProvider
        {
            readonly ISampleProvider source;
            float[] frame = new float[0];
            public Downmix(ISampleProvider source) { this.source = source; WaveFormat = WaveFormat.CreateIeeeFloatWaveFormat(source.WaveFormat.SampleRate, 1); }
            public WaveFormat WaveFormat { get; }
            public int Read(float[] output, int offset, int count)
            {
                var channels = source.WaveFormat.Channels;
                if (frame.Length < count * channels) frame = new float[count * channels];
                var read = source.Read(frame, 0, count * channels) / channels;
                for (var i = 0; i < read; i++)
                {
                    float sum = 0;
                    for (var k = 0; k < channels; k++) sum += frame[i * channels + k];
                    output[offset + i] = sum / channels;
                }
                return read;
            }
        }
    }
}
