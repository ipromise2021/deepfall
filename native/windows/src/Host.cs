// The panel is the parent of Deepfall's own headless DSH host: one private Node process, in a job that
// ends it with the panel, talking JSON lines over one private named pipe. No port, service or driver.
using System;
using System.Diagnostics;
using System.IO;
using System.IO.Pipes;
using System.Linq;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Newtonsoft.Json.Linq;

namespace Deepfall
{
    sealed class Host : IDisposable
    {
        static readonly string App = AppDomain.CurrentDomain.BaseDirectory;
        static string Node => Path.Combine(App, "node", "node.exe");
        static string Dsh => Path.Combine(App, "host", "node_modules", "@deepseek-ai", "dsh", "lib", "bin.js");
        readonly IntPtr job = Native.CreateKillOnCloseJob();
        readonly SynchronizationContext ui;
        readonly object gate = new object();
        Process? node;
        NamedPipeServerStream? pipe;
        StreamWriter? writer;
        int generation;
        public event Action<JObject>? Message;
        public event Action<string>? Failed;

        public Host(SynchronizationContext ui) { this.ui = ui; }

        public void Start()
        {
            int mine;
            lock (gate) mine = ++generation;
            Task.Run(async () =>
            {
                try { await Launch(mine); }
                catch (Exception e) { if (mine == generation) ui.Post(_ => Failed?.Invoke(e.Message), null); }
            });
        }

        async Task Launch(int mine)
        {
            Directory.CreateDirectory(Path.Combine(Paths.Home, "logs"));
            Directory.CreateDirectory(Path.Combine(Paths.Home, "agents"));
            await InstallPlugin();
            var name = Lines.PipeName();
            var security = new PipeSecurity();
            security.AddAccessRule(new PipeAccessRule(WindowsIdentity.GetCurrent().User!, PipeAccessRights.FullControl, AccessControlType.Allow));
            var server = new NamedPipeServerStream(name, PipeDirection.InOut, 1, PipeTransmissionMode.Byte, PipeOptions.Asynchronous, 0, 0, security);
            var process = Run(new[] { Dsh, "--profile", "deepfall" }, name);
            lock (gate) { if (mine != generation) { server.Dispose(); Kill(process); return; } node = process; pipe = server; }
            var connected = server.WaitForConnectionAsync();
            if (await Task.WhenAny(connected, Task.Delay(120_000), Task.Run(() => process.WaitForExit())) != connected || process.HasExited)
                throw new Exception("后台没有启动起来，看一眼日志：" + Paths.Log);
            var output = new StreamWriter(server, new UTF8Encoding(false)) { AutoFlush = true, NewLine = "\n" };
            lock (gate) { if (mine != generation) return; writer = output; }
            Send(new { action = "ready" }, mine);
            using var reader = new StreamReader(server, new UTF8Encoding(false));
            string? line;
            while ((line = await reader.ReadLineAsync()) != null)
            {
                var message = Lines.Decode(line);
                if (message != null && mine == generation) ui.Post(_ => { if (mine == generation) Message?.Invoke(message); }, null);
            }
            if (mine == generation) ui.Post(_ => Failed?.Invoke("后台已退出。"), null);
        }

        // DSH's own plugin install, offline from the package this release carries, only when its version changed.
        async Task InstallPlugin()
        {
            var tgz = Directory.GetFiles(Path.Combine(App, "plugin"), "dsh-flash-control-*.tgz").Single();
            var version = Path.GetFileNameWithoutExtension(tgz).Substring("dsh-flash-control-".Length);
            var modules = Path.Combine(Paths.Home, "profiles", "deepfall", "node_modules");
            var installed = Path.Combine(modules, "dsh-flash-control");
            var current = File.Exists(Path.Combine(installed, "package.json"))
                ? (string?)JObject.Parse(File.ReadAllText(Path.Combine(installed, "package.json")))["version"] : null;
            if (current == version) return;
            // Dependencies linked from another pnpm store (installed before Deepfall kept its own) are rebuilt whole.
            Modules.Reset(modules, Paths.Pnpm);
            // pnpm takes a same-version copy as current even with files missing: start from a clean folder.
            if (Directory.Exists(installed)) Directory.Delete(installed, true);
            var add = Run(new[] { Dsh, "plugin", "--profile", "deepfall", "add", tgz, "--config.update-notifier=false" }, null);
            await Task.Run(() => add.WaitForExit(300_000));
            if (!add.HasExited || add.ExitCode != 0) { Kill(add); throw new Exception("Deepfall 插件没装上，看一眼日志：" + Paths.Log); }
        }

        Process Run(string[] args, string? pipeName)
        {
            var start = new ProcessStartInfo(Node, string.Join(" ", args.Select(Quote)))
            {
                UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true,
                WorkingDirectory = Paths.Data, StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8,
            };
            var env = start.EnvironmentVariables;
            env["DSH_HOME"] = Paths.Home;
            env["DSH_AGENTS_HOME"] = Path.Combine(Paths.Home, "agents");
            env["DEEPFALL_DATA"] = Paths.Data;
            // pnpm 11 keeps its store at $PNPM_HOME/store and its metadata cache where pnpm_config_cache_dir says:
            // both inside the data folder, not the shared %LOCALAPPDATA%\pnpm and pnpm-cache.
            env["PNPM_HOME"] = Paths.Pnpm;
            env["pnpm_config_cache_dir"] = Path.Combine(Paths.Pnpm, "cache");
            env["PATH"] = Path.Combine(App, "node") + ";" + Path.Combine(App, "host", "node_modules", ".bin") + ";" + env["PATH"];
            env.Remove("DEEPSEEK_API_KEY");
            // The key goes from Credential Manager into this one child's environment, never an argument or a file.
            var key = Native.ReadSecret(Native.KeyTarget);
            if (!string.IsNullOrEmpty(key)) env["DEEPSEEK_API_KEY"] = key;
            if (pipeName != null) env["DEEPFALL_PANEL_PIPE"] = @"\\.\pipe\" + pipeName;
            var process = new Process { StartInfo = start };
            var log = TextWriter.Synchronized(new StreamWriter(new FileStream(Paths.Log, FileMode.Append, FileAccess.Write, FileShare.ReadWrite), new UTF8Encoding(false)) { AutoFlush = true });
            process.OutputDataReceived += (_, e) => { if (e.Data != null) log.WriteLine(e.Data); };
            process.ErrorDataReceived += (_, e) => { if (e.Data != null) log.WriteLine(e.Data); };
            process.Start();
            // Node needs several hundred ms before its first child; assigning right after start is in time.
            if (!Native.AssignProcessToJobObject(job, process.Handle)) { Kill(process); throw new System.ComponentModel.Win32Exception(); }
            process.BeginOutputReadLine();
            process.BeginErrorReadLine();
            return process;
        }

        static string Quote(string arg) => arg.Length > 0 && arg.IndexOfAny(new[] { ' ', '\t', '"' }) < 0 ? arg : "\"" + arg.Replace("\"", "\\\"") + "\"";

        public void Send(object message) { lock (gate) Send(message, generation); }
        void Send(object message, int mine)
        {
            lock (gate)
            {
                if (mine != generation || writer == null) return;
                try { writer.Write(Lines.Encode(message)); } catch (IOException) { }
            }
        }

        // Closing the pipe lets the plugin run DSH's own shutdown; the job ends whatever is left.
        public void Stop(int waitMs = 3000)
        {
            Process? old;
            lock (gate) { generation++; old = node; node = null; writer = null; pipe?.Dispose(); pipe = null; }
            if (old != null) old.WaitForExit(waitMs);
            // Whatever is left of this host (Node, its commands) ends; DSH's shared helper broke away and stays.
            Native.TerminateJobObject(job, 0);
        }
        public void Restart() { Stop(); Start(); }
        static void Kill(Process p) { try { if (!p.HasExited) p.Kill(); } catch { } }
        public void Dispose() => Stop();
    }
}
