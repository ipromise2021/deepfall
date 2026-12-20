// The few Win32 calls WPF and .NET Framework do not wrap.
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text;

namespace Deepfall
{
    static class Native
    {
        // A job that ends Deepfall's own Node host with the panel, yet lets DSH's shared Windows helper break
        // away (it starts with CREATE_BREAKAWAY_FROM_JOB and outlives any one client).
        const int JobObjectExtendedLimitInformation = 9, KillOnJobClose = 0x2000, BreakawayOk = 0x800;
        [StructLayout(LayoutKind.Sequential)]
        struct BasicLimit { public long PerProcessUserTimeLimit, PerJobUserTimeLimit; public int LimitFlags; public UIntPtr MinimumWorkingSetSize, MaximumWorkingSetSize; public int ActiveProcessLimit; public UIntPtr Affinity; public int PriorityClass, SchedulingClass; }
        [StructLayout(LayoutKind.Sequential)]
        struct IoCounters { public ulong a, b, c, d, e, f; }
        [StructLayout(LayoutKind.Sequential)]
        struct ExtendedLimit { public BasicLimit Basic; public IoCounters Io; public UIntPtr ProcessMemoryLimit, JobMemoryLimit, PeakProcessMemoryUsed, PeakJobMemoryUsed; }
        [DllImport("kernel32", SetLastError = true, CharSet = CharSet.Unicode)] static extern IntPtr CreateJobObject(IntPtr attributes, string? name);
        [DllImport("kernel32", SetLastError = true)] static extern bool SetInformationJobObject(IntPtr job, int type, ref ExtendedLimit info, int size);
        [DllImport("kernel32", SetLastError = true)] public static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
        [DllImport("kernel32", SetLastError = true)] public static extern bool TerminateJobObject(IntPtr job, uint exitCode);
        public const int JobFlags = KillOnJobClose | BreakawayOk;
        public static IntPtr CreateKillOnCloseJob()
        {
            var job = CreateJobObject(IntPtr.Zero, null);
            var info = new ExtendedLimit { Basic = new BasicLimit { LimitFlags = JobFlags } };
            if (job == IntPtr.Zero || !SetInformationJobObject(job, JobObjectExtendedLimitInformation, ref info, Marshal.SizeOf(info)))
                throw new Win32Exception();
            return job;
        }

        [DllImport("user32", SetLastError = true)] public static extern bool RegisterHotKey(IntPtr hwnd, int id, uint modifiers, uint vk);
        [DllImport("user32")] public static extern bool UnregisterHotKey(IntPtr hwnd, int id);
        public const uint ModAlt = 1, ModControl = 2, ModShift = 4, ModWin = 8, ModNoRepeat = 0x4000;

        [StructLayout(LayoutKind.Sequential)] struct LastInput { public int Size; public uint Time; }
        [DllImport("user32")] static extern bool GetLastInputInfo(ref LastInput info);
        public static uint LastInputTick() { var i = new LastInput { Size = 8 }; return GetLastInputInfo(ref i) ? i.Time : 0; }
        [DllImport("user32")] public static extern IntPtr GetForegroundWindow();
        [DllImport("user32")] public static extern bool SetForegroundWindow(IntPtr hwnd);
        [StructLayout(LayoutKind.Sequential)] public struct Rect { public int Left, Top, Right, Bottom; }
        [DllImport("user32")] public static extern bool GetWindowRect(IntPtr hwnd, out Rect rect);
        [DllImport("user32")] public static extern bool SetWindowPos(IntPtr hwnd, IntPtr after, int x, int y, int cx, int cy, uint flags);
        [DllImport("user32")] public static extern uint GetWindowThreadProcessId(IntPtr hwnd, out int pid);
        // ASFW_ANY: the next foreground request of any process (DSH's helper) is honored.
        [DllImport("user32")] public static extern bool AllowSetForegroundWindow(int pid);
        public const int AsfwAny = -1;

        // The work area of the monitor under the pointer, in its own pixels (the app is per-monitor DPI aware).
        [StructLayout(LayoutKind.Sequential)] struct Point { public int X, Y; }
        [StructLayout(LayoutKind.Sequential)] struct MonitorInfo { public int Size; public Rect Monitor, Work; public int Flags; }
        [DllImport("user32")] static extern bool GetCursorPos(out Point point);
        [DllImport("user32")] static extern IntPtr MonitorFromPoint(Point point, int flags);
        [DllImport("user32")] static extern bool GetMonitorInfo(IntPtr monitor, ref MonitorInfo info);
        public static Rect WorkAreaUnderPointer()
        {
            GetCursorPos(out var p);
            var info = new MonitorInfo { Size = Marshal.SizeOf(typeof(MonitorInfo)) };
            GetMonitorInfo(MonitorFromPoint(p, 2), ref info);
            return info.Work;
        }

        // Credential Manager: a generic credential of this user, encrypted by Windows (DPAPI); never a plain file.
        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        struct Credential { public int Flags, Type; public string TargetName; public string? Comment; public long LastWritten; public int BlobSize; public IntPtr Blob; public int Persist, AttributeCount; public IntPtr Attributes; public string? TargetAlias, UserName; }
        [DllImport("advapi32", SetLastError = true, CharSet = CharSet.Unicode)] static extern bool CredWrite(ref Credential credential, int flags);
        [DllImport("advapi32", SetLastError = true, CharSet = CharSet.Unicode)] static extern bool CredRead(string target, int type, int flags, out IntPtr credential);
        [DllImport("advapi32", SetLastError = true, CharSet = CharSet.Unicode)] static extern bool CredDelete(string target, int type, int flags);
        [DllImport("advapi32")] static extern void CredFree(IntPtr buffer);
        const int Generic = 1, LocalMachine = 2;
        public const string KeyTarget = "Deepfall/DeepSeekApiKey";
        public static void SaveSecret(string target, string secret)
        {
            var bytes = Encoding.UTF8.GetBytes(secret);
            var blob = Marshal.AllocHGlobal(bytes.Length);
            try
            {
                Marshal.Copy(bytes, 0, blob, bytes.Length);
                var c = new Credential { Type = Generic, TargetName = target, BlobSize = bytes.Length, Blob = blob, Persist = LocalMachine, UserName = "Deepfall" };
                if (!CredWrite(ref c, 0)) throw new Win32Exception();
            }
            finally { Marshal.FreeHGlobal(blob); }
        }
        public static string? ReadSecret(string target)
        {
            if (!CredRead(target, Generic, 0, out var p)) return null;
            try
            {
                var c = Marshal.PtrToStructure<Credential>(p);
                var bytes = new byte[c.BlobSize];
                Marshal.Copy(c.Blob, bytes, 0, c.BlobSize);
                return Encoding.UTF8.GetString(bytes);
            }
            finally { CredFree(p); }
        }
        public static void DeleteSecret(string target) => CredDelete(target, Generic, 0);
    }
}
